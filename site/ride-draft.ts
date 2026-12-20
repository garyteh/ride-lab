import { localDateTime } from "./forecast.ts";
import { buildPacking, guidance, optionalNumber } from "./guide-model.ts";
import type { Container, Effort, RecipeOverrides } from "./guide-model.ts";
import { numeric } from "./mix.ts";

export type RideFields = {
  distance: string; climbing: string; hours: string; minutes: string; effort: Effort;
  paceLow: string; paceHigh: string; start: string; town: string; temperature: string;
  humidity: string; snack: string; fuelTarget: string; waterTarget: string;
};
export type DraftContainer = Omit<Container, "volume"> & { volume: number | null };
export interface RideDraft {
  form: RideFields;
  containers: DraftContainer[];
  overrides: RecipeOverrides;
  showRefill: boolean;
}

const storageKey = "fuel-lab-guided-v1";

export function newContainer(kind: Container["kind"], volume: number): Container {
  return { kind, volume, id: crypto.randomUUID() };
}

function defaultFields(): RideFields {
  return {
    distance: "", climbing: "", hours: "", minutes: "", effort: "steady",
    paceLow: "", paceHigh: "", start: localDateTime(), town: "", temperature: "",
    humidity: "", snack: "", fuelTarget: "", waterTarget: "",
  };
}

function restoreDraft(value?: RideDraft | null): RideDraft | null {
  if (!value?.form || !Array.isArray(value.containers)) return null;
  const defaults = defaultFields();
  return {
    form: {
      ...defaults, ...value.form,
      effort: value.form.effort === "easy" || value.form.effort === "hard" ? value.form.effort : "steady",
      start: value.form.start || defaults.start,
    },
    containers: value.containers.filter(bottle => bottle && typeof bottle.id === "string" &&
      (bottle.kind === "drink" || bottle.kind === "gel")),
    overrides: value.overrides ?? {},
    showRefill: Boolean(value.showRefill),
  };
}

export function initialRide() {
  let stored: { draft?: RideDraft; saved?: RideDraft } = {};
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

export function readTime(form: RideFields) {
  const hours = numeric(form.hours || 0);
  const minutes = numeric(form.minutes || 0);
  const total = hours * 60 + minutes;
  return Number.isInteger(hours) && Number.isInteger(minutes) && minutes < 60 &&
    Number.isSafeInteger(total) && total > 0 ? total : null;
}

function validContainer(container: DraftContainer): container is Container {
  return container.volume != null && Number.isSafeInteger(container.volume) && container.volume > 0;
}

export function planRide({ form, containers, overrides, showRefill }: RideDraft) {
  const minutes = readTime(form);
  const temperature = form.temperature === "" ? null : Number(form.temperature);
  const humidity = optionalNumber(form.humidity);
  const fuelTarget = optionalNumber(form.fuelTarget);
  const waterTarget = optionalNumber(form.waterTarget);
  const snack = optionalNumber(form.snack) ?? 0;
  const validNumbers = [humidity, fuelTarget, waterTarget, snack, optionalNumber(form.distance), optionalNumber(form.climbing)]
    .every(value => value == null || Number.isFinite(value));
  if (!minutes) return { error: "Enter a riding time or use the time estimate above." } as const;
  if (!containers.every(validContainer)) return { error: "Enter a positive size for each container." } as const;
  if (!validNumbers || (humidity ?? 0) > 100 || (temperature != null && !Number.isFinite(temperature))) {
    return { error: "Check that distances, targets, and snack amounts are positive and humidity is between 0 and 100." } as const;
  }

  const advice = guidance({ minutes, effort: form.effort, temperature, humidity, fuelTarget, waterTarget });
  return { minutes, snack, advice, packing: buildPacking(containers, advice, overrides, snack, showRefill) };
}

export type RidePlan = Exclude<ReturnType<typeof planRide>, { error: string }>;
