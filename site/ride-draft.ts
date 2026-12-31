import type { Place, RideConditions, SavedForecast } from "./forecast.ts";
import { buildPacking, estimateAtSpeed, estimateMinutes, guidance, optionalNumber, packagedFuel, sweatEstimate } from "./guide-model.ts";
import type { Adjustment, Container, Effort, FtpUnit, RecipeOverrides } from "./guide-model.ts";
import { numeric } from "./mix.ts";
import type { Citrate, Ratio, SodiumIngredient } from "./mix.ts";
import type { RecipeEdit } from "./recipe-edit.ts";
import type { CarbComponent, Ingredient } from "./ingredients.ts";

export interface PackagedItem {
  id: string;
  product: string;
  servings: string;
  carbs: string;
  carbBasis?: Ingredient["carbBasis"];
  name: string;
  sodium?: string;
  caffeine?: string;
  potassium?: string;
  magnesium?: string;
  calcium?: string;
  fibre?: string;
  polyols?: string;
  carbsInclude?: CarbComponent[];
  plannedServings?: string;
  ingredient?: Ingredient;
}

export type RideFields = {
  distance: string; climbing: string; hours: string; minutes: string; effort: Effort;
  timeMode: "ftp" | "manual";
  ftpUnit: FtpUnit; ftpWatts: string; ftpWattsPerKg: string; riderKg: string;
  estimateMethod?: "ftp" | "power" | "pace";
  plannedPower?: string;
  plannedPowerUnit?: "watts" | "percent";
  movingSpeed?: string;
  start: string; locationMode: "current" | "town"; manualWeather: boolean;
  town: string; townPlace: Place | null; temperature: string; temperatureHigh: string;
  humidity: string; humidityHigh: string; fuelTarget: string; waterTarget: string;
  fuelAdjustment: Adjustment; waterAdjustment: Adjustment;
  packedItems: PackagedItem[];
  intakeMinutes?: string;
  sodiumTarget?: string;
  toleratedCarbs?: string;
  measuredSweatRate?: string;
  sweatSodium?: string;
  sweatBeforeKg?: string;
  sweatAfterKg?: string;
  sweatFluidMl?: string;
  sweatUrineMl?: string;
  sweatTestMinutes?: string;
  sweatContext?: string;
};
export interface RecipeSettings {
  concentration: string;
  ratio: Ratio;
  sodiumIngredient: SodiumIngredient;
  sodiumRate: string;
  citrate: Citrate;
  citrateMgPerGram: string;
  dose: string;
}

export type BottleFill = "water" | "drink";
export type DraftContainer = Omit<Container, "volume"> & {
  volume: number | null;
  fill?: BottleFill | null;
  packedMl?: string;
  plannedMl?: string;
  settings?: RecipeSettings;
  ingredientRecipe?: RecipeEdit;
};

export interface RefillDraft {
  id: string;
  bottleId: string;
  volume: string;
  fill: BottleFill;
  confirmed: boolean;
  stop: string;
  afterMinutes?: string;
  plannedMl?: string;
  legUse?: Record<string, string>;
}
export interface RideDraft {
  planId?: string;
  form: RideFields;
  containers: DraftContainer[];
  overrides: RecipeOverrides;
  refills?: RefillDraft[];
  checked?: string[];
  forecast?: SavedForecast;
}

export type RideStage = "ride" | "pack" | "review";
interface JourneyProgress {
  draftStage: RideStage;
  openedStage: RideStage;
  viewingSaved: boolean;
  opened: RideDraft | null;
}

export function isRideStage(stage: unknown): stage is RideStage {
  return stage === "ride" || stage === "pack" || stage === "review";
}

const storageKey = "fuel-lab-guided-v1";
type StoredRide = Omit<RideDraft, "form"> & {
  form: Partial<RideFields> & { gelId?: string; gelQuantity?: string; customGelCarbs?: string; snack?: string };
  showRefill?: boolean;
};

export function newContainer(kind: Container["kind"], volume: number): DraftContainer {
  return { kind, volume, id: crypto.randomUUID(), ...(kind === "drink" && { fill: "water" as const }) };
}

export function newPackagedItem(fields: Partial<Omit<PackagedItem, "id">> = {}): PackagedItem {
  return { id: crypto.randomUUID(), product: "", servings: "1", carbs: "", name: "", ...fields };
}

function defaultFields(): RideFields {
  return {
    distance: "", climbing: "", hours: "", minutes: "", effort: "steady",
    timeMode: "manual", ftpUnit: "watts", ftpWatts: "", ftpWattsPerKg: "", riderKg: "",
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
  const restored: RideDraft = {
    planId: value.planId,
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
    refills: Array.isArray(value.refills) ? value.refills : [],
    checked: Array.isArray(value.checked) ? value.checked : [],
    forecast: value.forecast,
  };
  if (Array.isArray(value.refills)) return restored;

  // Older drafts stored container sizes and left their contents to the planner.
  const minutes = rideMinutes(restored.form);
  const forecast = value.forecast;
  const conditions = forecast?.minutes === minutes && forecast?.start === restored.form.start &&
    forecast?.mode === restored.form.locationMode ? forecast.conditions : null;
  const legacy = planRide({ ...restored, showRefill: value.showRefill }, minutes, conditions);
  if (legacy.error) return restored;

  const portions = new Map(legacy.packing.carry.portions.map(portion => [portion.bottle.id, portion]));
  return {
    ...restored,
    form: restored.form.timeMode === "ftp" ? {
      ...restored.form, timeMode: "manual", hours: String(Math.floor(legacy.minutes / 60)), minutes: String(legacy.minutes % 60),
    } : restored.form,
    containers: restored.containers.map(container => {
      const portion = portions.get(container.id);
      if (container.kind === "gel") return portion
        ? { ...container, plannedMl: String(portion.used) }
        : { ...container, packedMl: "0", plannedMl: "0" };
      if (!portion || portion.kind === "empty") return { ...container, fill: null };
      return portion.kind === "water"
        ? { ...container, fill: "water", packedMl: String(portion.used) }
        : { ...container, fill: "drink", plannedMl: String(portion.used) };
    }),
    refills: legacy.packing.refills.map(portion => ({
      id: `refill-${portion.bottle.id}`, bottleId: portion.bottle.id, volume: String(portion.used),
      fill: portion.kind === "drink" ? "drink" : "water", confirmed: false, stop: "",
    })),
  };
}

export function initialRide() {
  let stored: { draft?: StoredRide; saved?: StoredRide; journey?: JourneyProgress } = {};
  try {
    stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {};
  } catch {
    // Local storage is optional.
  }
  const saved = restoreDraft(stored.saved);
  if (saved && !saved.planId) saved.planId = crypto.randomUUID();
  return {
    draft: restoreDraft(stored.draft) ?? blankRide(),
    saved,
    opened: restoreDraft(stored.journey?.opened),
    viewingSaved: stored.journey?.viewingSaved === true,
    draftStage: isRideStage(stored.journey?.draftStage) ? stored.journey.draftStage : "ride" as const,
    openedStage: isRideStage(stored.journey?.openedStage) ? stored.journey.openedStage : "review" as const,
  };
}

export function blankRide(): RideDraft {
  return { form: defaultFields(), containers: [], overrides: {}, refills: [] };
}

export function storeRide(draft: RideDraft, saved: RideDraft | null, journey: JourneyProgress) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ draft, saved, journey }));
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
  const distanceKm = numeric(form.distance);
  const ftp = numeric(form.ftpUnit === "wattsPerKg" ? form.ftpWattsPerKg : form.ftpWatts);
  if (form.estimateMethod === "pace") return estimateAtSpeed(distanceKm, numeric(form.movingSpeed));
  const planned = numeric(form.plannedPower);
  const plannedWatts = form.estimateMethod === "power" ? form.plannedPowerUnit === "percent" ?
    planned / 100 * ftp * (form.ftpUnit === "wattsPerKg" ? riderKg : 1) : planned : undefined;
  return estimateMinutes({
    distanceKm, ascentM: numeric(form.climbing || 0), effort: form.effort, ftp, plannedWatts,
    ftpUnit: form.ftpUnit, riderKg: riderKg > 0 ? riderKg : null,
  });
}

function validContainer(container: DraftContainer): container is Container {
  return container.volume != null && Number.isSafeInteger(container.volume) && container.volume > 0;
}

export function rideMinutes(form: RideFields, estimate = estimateFor(form)) {
  return form.timeMode === "ftp" ? estimate?.middle ?? null : manualTime(form);
}

export function rideTargets(form: RideFields, minutes = rideMinutes(form), conditions: RideConditions | null = null, legacy = false) {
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
  if (!validNumbers || Math.max(humidity ?? 0, humidityLow ?? 0, humidityHigh ?? 0) > 100) {
    return { error: "Check that distances and targets are positive and humidity is between 0 and 100." } as const;
  }

  if ((temperatureLow != null && temperatureHigh != null && temperatureLow > temperatureHigh) ||
      (humidityLow != null && humidityHigh != null && humidityLow > humidityHigh)) {
    return { error: "Enter each weather range low to high." } as const;
  }

  const intakeMinutes = legacy || !form.intakeMinutes ? minutes : numeric(form.intakeMinutes);
  const sodiumRate = legacy || !form.sodiumTarget ? null : numeric(form.sodiumTarget);
  const tolerance = legacy || !form.toleratedCarbs ? undefined : numeric(form.toleratedCarbs);
  if (!Number.isSafeInteger(intakeMinutes) || intakeMinutes < minutes ||
      (sodiumRate != null && !Number.isFinite(sodiumRate)) || (tolerance != null && !Number.isFinite(tolerance))) {
    return { error: "Check the intake window and hourly targets. The intake window must cover the moving time." } as const;
  }
  const guide = guidance({ minutes, intakeMinutes, effort: form.effort, temperature, humidity, fuelTarget, waterTarget,
    fuelAdjustment: form.fuelAdjustment, waterAdjustment: form.waterAdjustment, tolerance, legacy });
  const fields = [form.sweatBeforeKg, form.sweatAfterKg, form.sweatFluidMl, form.sweatUrineMl, form.sweatTestMinutes];
  const test = sweatEstimate({
    beforeKg: numeric(form.sweatBeforeKg), afterKg: numeric(form.sweatAfterKg), drunkMl: numeric(form.sweatFluidMl),
    urineMl: form.sweatUrineMl ? numeric(form.sweatUrineMl) : 0, minutes: numeric(form.sweatTestMinutes),
  });
  const directRate = numeric(form.measuredSweatRate);
  const sweatRate = Number.isFinite(directRate) ? directRate : test?.rate ?? null;
  const sweatSodium = numeric(form.sweatSodium);
  const loss = sweatRate != null && Number.isFinite(sweatSodium) ? sweatRate * (sweatSodium / 1000) : null;
  const sodium = sodiumRate == null ? null : sodiumRate * guide.hours;
  const advice = {
    ...guide, intakeMinutes, sodiumRate, sodium, sweatRate, sodiumLoss: Number.isFinite(loss) ? loss : null,
    sweatMassChange: test?.massChangePercent ?? null,
    sweatInputIssue: (fields.some(Boolean) && !test) ||
      Boolean(form.measuredSweatRate && !Number.isFinite(directRate)) || Boolean(form.sweatSodium && !Number.isFinite(sweatSodium)),
  };
  if (!Number.isFinite(advice.carbs) || !Number.isFinite(advice.fluid) || (sodium != null && !Number.isFinite(sodium))) {
    return { error: "Check the ride time and hourly targets." } as const;
  }
  return { minutes, advice };
}

export type PlannerAdvice = NonNullable<ReturnType<typeof rideTargets>["advice"]>;

export function planRide({ form, containers, overrides, showRefill }: RideDraft & Pick<StoredRide, "showRefill">,
  minutes = rideMinutes(form), conditions: RideConditions | null = null) {
  if (!containers.every(validContainer)) return { error: "Enter a positive size for each container." } as const;
  const targets = rideTargets(form, minutes, conditions, true);
  if (targets.error) return targets;

  const packaged: Array<NonNullable<ReturnType<typeof packagedFuel>> & { id: string }> = [];
  for (const item of form.packedItems) {
    if (!item.product) continue;
    const food = packagedFuel(item.product, numeric(item.servings), optionalNumber(item.carbs));
    if (!food) return { error: "Enter a whole number of servings and positive carbs per serving for each gel or snack." } as const;
    packaged.push({ ...food, id: item.id, name: item.product === "custom" && item.name.trim() ? item.name.trim() : food.name });
  }
  const packagedCarbs = packaged.reduce((sum, food) => sum + food.carbs, 0);
  if (!Number.isFinite(packagedCarbs)) return { error: "Check the total servings and carbs for your gels and snacks." } as const;
  return { ...targets, packaged, packagedCarbs,
    packing: buildPacking(containers, targets.advice, overrides, packagedCarbs, showRefill) };
}
