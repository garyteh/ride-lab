import type { Place, RideConditions, SavedForecast } from "./forecast.ts";
import { buildPacking, estimateMinutes, guidance, optionalNumber, packagedFuel } from "./guide-model.ts";
import type { Adjustment, Container, Effort, FtpUnit, RecipeOverrides } from "./guide-model.ts";
import { numeric } from "./mix.ts";

export interface PackagedItem {
  id: string;
  product: string;
  servings: string;
  carbs: string;
  name: string;
}

export type RideFields = {
  distance: string; climbing: string; hours: string; minutes: string; effort: Effort;
  timeMode: "ftp" | "manual";
  ftpUnit: FtpUnit; ftpWatts: string; ftpWattsPerKg: string; riderKg: string;
  start: string; locationMode: "current" | "town"; manualWeather: boolean;
  town: string; townPlace: Place | null; temperature: string; temperatureHigh: string;
  humidity: string; humidityHigh: string; fuelTarget: string; waterTarget: string;
  fuelAdjustment: Adjustment; waterAdjustment: Adjustment;
  packedItems: PackagedItem[];
};
export type DraftContainer = Omit<Container, "volume"> & { volume: number | null };
export interface RideDraft {
  form: RideFields;
  containers: DraftContainer[];
  overrides: RecipeOverrides;
  showRefill: boolean;
  forecast?: SavedForecast;
}

const storageKey = "fuel-lab-guided-v1";
type StoredRide = Omit<RideDraft, "form"> & {
  form: Partial<RideFields> & { gelId?: string; gelQuantity?: string; customGelCarbs?: string; snack?: string };
};

export function newContainer(kind: Container["kind"], volume: number): Container {
  return { kind, volume, id: crypto.randomUUID() };
}

export function newPackagedItem(fields: Partial<Omit<PackagedItem, "id">> = {}): PackagedItem {
  return { id: crypto.randomUUID(), product: "", servings: "1", carbs: "", name: "", ...fields };
}

function defaultFields(): RideFields {
  return {
    distance: "", climbing: "", hours: "", minutes: "", effort: "steady",
    timeMode: "ftp", ftpUnit: "watts", ftpWatts: "", ftpWattsPerKg: "", riderKg: "",
    start: "", locationMode: "current", manualWeather: false, town: "", townPlace: null, temperature: "", temperatureHigh: "",
    humidity: "", humidityHigh: "", fuelTarget: "", waterTarget: "",
    fuelAdjustment: "estimate", waterAdjustment: "estimate", packedItems: [],
  };
}

function restoreDraft(value?: StoredRide | null): RideDraft | null {
  if (!value?.form || !Array.isArray(value.containers)) return null;
  const { gelId, gelQuantity, customGelCarbs, snack, packedItems, ...form } = value.form;
  const migratedItems: PackagedItem[] = [];
  if (gelId) migratedItems.push({ id: "saved-gel", product: gelId, servings: gelQuantity ?? "1", carbs: customGelCarbs ?? "", name: "" });
  if (snack && numeric(snack) > 0) migratedItems.push({ id: "saved-snack", product: "custom", servings: "1", carbs: snack, name: "Snack" });
  return {
    form: {
      ...defaultFields(), ...form,
      effort: form.effort === "easy" || form.effort === "hard" ? form.effort : "steady",
      ftpUnit: form.ftpUnit === "wattsPerKg" ? "wattsPerKg" : "watts",
      timeMode: form.timeMode ?? (manualTime(form) ? "manual" : "ftp"),
      manualWeather: form.manualWeather ?? Boolean(form.temperature || form.temperatureHigh || form.humidity || form.humidityHigh),
      packedItems: Array.isArray(packedItems) ? packedItems : migratedItems,
    },
    containers: value.containers.filter(bottle => bottle && typeof bottle.id === "string" &&
      (bottle.kind === "drink" || bottle.kind === "gel")),
    overrides: value.overrides ?? {},
    showRefill: Boolean(value.showRefill),
    forecast: value.forecast,
  };
}

export function initialRide() {
  let stored: { draft?: StoredRide; saved?: StoredRide } = {};
  try {
    stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {};
  } catch {
    // Local storage is optional.
  }
  return {
    draft: restoreDraft(stored.draft) ?? {
      form: defaultFields(),
      containers: [newContainer("drink", 750), newContainer("drink", 950), newContainer("gel", 150)],
      overrides: {},
      showRefill: false,
    },
    saved: restoreDraft(stored.saved),
  };
}

export function storeRide(draft: RideDraft, saved: RideDraft | null) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ draft, saved }));
    return true;
  } catch {
    return false;
  }
}

function manualTime(form: Partial<Pick<RideFields, "hours" | "minutes">>) {
  const hours = numeric(form.hours || 0);
  const minutes = numeric(form.minutes || 0);
  const total = hours * 60 + minutes;
  return Number.isInteger(hours) && Number.isInteger(minutes) && minutes < 60 &&
    Number.isSafeInteger(total) && total > 0 ? total : null;
}

export function estimateFor(form: RideFields) {
  const riderKg = numeric(form.riderKg);
  return estimateMinutes({
    distanceKm: numeric(form.distance), ascentM: numeric(form.climbing || 0), effort: form.effort,
    ftp: numeric(form.ftpUnit === "wattsPerKg" ? form.ftpWattsPerKg : form.ftpWatts),
    ftpUnit: form.ftpUnit, riderKg: riderKg > 0 ? riderKg : null,
  });
}

function validContainer(container: DraftContainer): container is Container {
  return container.volume != null && Number.isSafeInteger(container.volume) && container.volume > 0;
}

export function rideMinutes(form: RideFields, estimate = estimateFor(form)) {
  return form.timeMode === "ftp" ? estimate?.middle ?? null : manualTime(form);
}

export function planRide({ form, containers, overrides, showRefill }: RideDraft,
  minutes = rideMinutes(form), conditions: RideConditions | null = null) {
  const temperatureLow = form.manualWeather && form.temperature ? Number(form.temperature) : null;
  const temperatureHigh = form.manualWeather && form.temperatureHigh ? Number(form.temperatureHigh) : null;
  const humidityLow = form.manualWeather ? optionalNumber(form.humidity) : null;
  const humidityHigh = form.manualWeather ? optionalNumber(form.humidityHigh ?? "") : null;
  const temperature = form.manualWeather ? temperatureHigh ?? temperatureLow : conditions?.temperature ?? null;
  const humidity = form.manualWeather ? humidityHigh ?? humidityLow : conditions?.humidity ?? null;
  const fuelTarget = optionalNumber(form.fuelTarget);
  const waterTarget = optionalNumber(form.waterTarget);
  const validNumbers = [temperatureLow, temperatureHigh, temperature, humidityLow, humidityHigh, humidity,
    fuelTarget, waterTarget, optionalNumber(form.distance), optionalNumber(form.climbing)]
    .every(value => value == null || Number.isFinite(value));
  if (!minutes) return { error: form.timeMode === "ftp" ? "Enter distance and FTP to estimate your moving time." : "Enter your moving time above." } as const;
  if (!containers.every(validContainer)) return { error: "Enter a positive size for each container." } as const;
  if (!validNumbers || Math.max(humidity ?? 0, humidityLow ?? 0, humidityHigh ?? 0) > 100) {
    return { error: "Check that distances and targets are positive and humidity is between 0 and 100." } as const;
  }

  if ((temperatureLow != null && temperatureHigh != null && temperatureLow > temperatureHigh) ||
      (humidityLow != null && humidityHigh != null && humidityLow > humidityHigh)) {
    return { error: "Enter each weather range low to high." } as const;
  }

  const packaged: Array<NonNullable<ReturnType<typeof packagedFuel>> & { id: string }> = [];
  for (const item of form.packedItems) {
    if (!item.product) continue;
    const food = packagedFuel(item.product, numeric(item.servings), optionalNumber(item.carbs));
    if (!food) return { error: "Enter a whole number of servings and positive carbs per serving for each gel or snack." } as const;
    packaged.push({ ...food, id: item.id, name: item.product === "custom" && item.name.trim() ? item.name.trim() : food.name });
  }
  const packagedCarbs = packaged.reduce((sum, food) => sum + food.carbs, 0);
  if (!Number.isFinite(packagedCarbs)) return { error: "Check the total servings and carbs for your gels and snacks." } as const;
  const advice = guidance({ minutes, effort: form.effort, temperature, humidity, fuelTarget, waterTarget,
    fuelAdjustment: form.fuelAdjustment, waterAdjustment: form.waterAdjustment });
  return { minutes, packaged, packagedCarbs, advice, packing: buildPacking(containers, advice, overrides, packagedCarbs, showRefill) };
}

export type RidePlan = Exclude<ReturnType<typeof planRide>, { error: string }>;
