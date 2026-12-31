import { standardRecipe } from "./guide-model.ts";
import { analyseIngredients, extraNutrients } from "./ingredients.ts";
import type { IngredientAnalysis } from "./ingredients.ts";
import { numeric, recipeFor, recipeFromIngredients, weighedPreset } from "./mix.ts";
import type { Recipe } from "./mix.ts";
import { resolveRecipeEdit } from "./recipe-edit.ts";
import { labelServings, packedIngredient } from "./packaged-ingredients.ts";
import type { DraftContainer, PlannerAdvice, RecipeSettings, RefillDraft, RideDraft } from "./ride-draft.ts";

interface Nutrition {
  carbs: number;
  fluid: number;
  sodium: number;
  sodiumUnknown: boolean;
  carbsUnknown: boolean;
  carbsEstimated: boolean;
  sodiumEstimated: boolean;
  extras: Partial<Record<ExtraNutrient, { amount: number; unknown: boolean; estimated: boolean }>>;
}

type ExtraNutrient = typeof extraNutrients[number];

export interface PackItem {
  id: string;
  name: string;
  kind: "water" | "drink" | "gel" | "food" | "packaged-gel";
  amount: number;
  used: number;
  packed: Nutrition;
  planned: Nutrition;
  recipe?: Recipe;
  servingsPerPackage?: number;
}

interface RefillItem extends PackItem {
  bottleId: string;
  bottleCapacity: number;
  stop: string;
  afterMinutes: number | null;
  waterBeforeStop: number;
  spaceShort: number;
  spaceUncertain: boolean;
}

interface LegSource {
  id: string;
  name: string;
  available: number;
  unit: "mL" | "servings";
  servingsPerPackage?: number;
}

interface RideLeg {
  id: string;
  stop: string;
  from: number;
  to: number;
  sources: LegSource[];
  assigned: boolean;
  planned: Nutrition | null;
  targets: { carbs: number; fluid: number; sodium: number | null };
}

const emptyNutrition: Nutrition = {
  carbs: 0, fluid: 0, sodium: 0, sodiumUnknown: false, carbsUnknown: false,
  carbsEstimated: false, sodiumEstimated: false, extras: {},
};

function ingredientNutrition(details: IngredientAnalysis, fraction: number): Nutrition {
  const { nutrients } = details;
  const extras: Nutrition["extras"] = {};
  if (fraction > 0) for (const key of extraNutrients) {
    const value = nutrients[key];
    if (value.amount > 0 || value.unknown.length || details.rows.some(row => row.ingredient.nutrients[key] != null)) {
      extras[key] = { amount: value.amount * fraction, unknown: value.unknown.length > 0, estimated: value.estimated };
    }
  }
  return {
    ...emptyNutrition, extras, carbs: nutrients.carbs.amount * fraction, sodium: nutrients.sodium.amount * fraction,
    carbsUnknown: fraction > 0 && nutrients.carbs.unknown.length > 0,
    carbsEstimated: fraction > 0 && nutrients.carbs.estimated,
    sodiumUnknown: fraction > 0 && nutrients.sodium.unknown.length > 0,
    sodiumEstimated: fraction > 0 && nutrients.sodium.estimated,
  };
}

function sumNutrition(items: Nutrition[]): Nutrition {
  return items.reduce((sum, item) => {
    const extras = { ...sum.extras };
    for (const key of extraNutrients) {
      const added = item.extras[key];
      const previous = extras[key];
      if (!added) continue;
      extras[key] = {
        amount: (previous?.amount ?? 0) + added.amount,
        unknown: Boolean(previous?.unknown || added.unknown),
        estimated: Boolean(previous?.estimated || added.estimated),
      };
    }
    return {
      carbs: sum.carbs + item.carbs, fluid: sum.fluid + item.fluid, sodium: sum.sodium + item.sodium,
      carbsUnknown: sum.carbsUnknown || item.carbsUnknown,
      carbsEstimated: sum.carbsEstimated || item.carbsEstimated,
      sodiumUnknown: sum.sodiumUnknown || item.sodiumUnknown,
      sodiumEstimated: sum.sodiumEstimated || item.sodiumEstimated, extras,
    };
  }, emptyNutrition);
}

function sizeOrDefault(value: string | undefined, fallback: number) {
  return value == null ? fallback : numeric(value);
}

export function containerName(container: DraftContainer, all: DraftContainer[]) {
  const index = all.filter(item => item.kind === container.kind).findIndex(item => item.id === container.id);
  return `${container.kind === "gel" ? "Gel flask" : "Bottle"} ${index + 1}`;
}

export function packedVolume(container: DraftContainer) {
  return sizeOrDefault(container.packedMl, container.volume ?? NaN);
}

export function recipeSettings(container: DraftContainer, existing?: Recipe): RecipeSettings {
  if (container.settings) return container.settings;
  const sodiumIngredient = existing?.sodiumIngredient ?? (existing?.sodium ? "citrate" : "none");
  return {
    concentration: String(existing?.concentration ?? (container.kind === "gel" ? 60 : 6)),
    ratio: existing?.ratio ?? "standard",
    sodiumIngredient,
    sodiumRate: String(sodiumIngredient === "none" ? 500 : existing?.sodiumRate ?? 500),
    citrate: existing?.citrate ?? "unknown",
    citrateMgPerGram: String(existing?.citrateMgPerGram ?? ""),
    dose: String(existing?.dose ?? Math.min(25, packedVolume(container) || 25)),
  };
}

export function containerRecipe(container: DraftContainer, existing?: Recipe, volume = packedVolume(container)): Recipe | null {
  if (!(volume > 0)) return null;
  if (container.ingredientRecipe) {
    const dose = numeric(recipeSettings(container, existing).dose);
    if (!container.ingredientRecipe.rows.length) return null;
    return resolveRecipeEdit(container.ingredientRecipe, container.kind, volume, dose)?.recipe ?? null;
  }
  if (!container.settings && !existing) return standardRecipe({ ...container, volume });
  if (!container.settings && existing?.volume === volume) return existing;

  const settings = recipeSettings(container, existing);
  return recipeFor({
    ...settings, volume, kind: container.kind,
    amount: container.kind === "gel" ? numeric(settings.concentration) * volume / 100 : settings.concentration,
  });
}

export function refillRecipe(refill: RefillDraft, bottle: DraftContainer, existing?: Recipe) {
  if (refill.fill !== "drink") return null;
  const volume = numeric(refill.volume);
  if (!bottle.ingredientRecipe) return containerRecipe(bottle, existing, volume);
  const prepared = containerRecipe(bottle, existing);
  if (!prepared?.details || prepared.concentrate) return null;
  const scale = volume / prepared.volume;
  return recipeFromIngredients({ kind: "drink", volume },
    prepared.details.rows.map(row => ({ ...row, amount: row.amount * scale })));
}

function liquidNutrition(kind: PackItem["kind"], volume: number, recipe?: Recipe): Nutrition {
  const portion = recipe ? volume / recipe.volume : 0;
  const fluid = kind === "gel" || recipe?.concentrate ? 0 : volume;
  if (recipe?.details) return { ...ingredientNutrition(recipe.details, portion), fluid };
  if (!recipe && (kind === "drink" || kind === "gel")) {
    return { ...emptyNutrition, fluid, carbsUnknown: volume > 0, sodiumUnknown: volume > 0 };
  }
  const weighed = recipe && weighedPreset(recipe);
  const sodiumUnknown = Boolean(volume && weighed && (weighed.sodium == null || weighed.maltodextrin > 0));
  return {
    ...emptyNutrition,
    carbs: (weighed?.carbs ?? 0) * portion,
    carbsEstimated: portion > 0 && (weighed?.maltodextrin ?? 0) > 0,
    fluid,
    sodium: (weighed?.sodium ?? 0) * portion,
    sodiumUnknown,
  };
}

function liquidItem(id: string, name: string, kind: PackItem["kind"], amount: number, used: number, recipe?: Recipe): PackItem {
  return {
    id, name, kind, amount, used, recipe,
    packed: liquidNutrition(kind, amount, recipe), planned: liquidNutrition(kind, used, recipe),
  };
}

function consume(item: PackItem, amount: number): Nutrition {
  if (amount === 0 || item.used <= 0) return emptyNutrition;
  const ratio = amount / item.used;
  const nutrition = item.planned;
  const extras = { ...nutrition.extras };
  for (const key of extraNutrients) {
    const data = extras[key];
    if (data) extras[key] = { ...data, amount: data.amount * ratio };
  }
  return { ...nutrition, extras, carbs: nutrition.carbs * ratio, fluid: nutrition.fluid * ratio, sodium: nutrition.sodium * ratio };
}

export function packRide({ containers, overrides, form, refills = [] }: RideDraft, minutes?: number | null, waterRate = 0,
  { carbRate, sodiumRate }: { carbRate?: number; sodiumRate?: number | null } = {}) {
  const departure: PackItem[] = [];
  const confirmedRefills: RefillItem[] = [];
  const issues: Array<{ id: string; message: string }> = [];

  for (const container of containers) {
    const name = containerName(container, containers);
    const { id, volume } = container;
    const packed = packedVolume(container);
    const used = sizeOrDefault(container.plannedMl, packed);
    const kind = container.kind === "gel" ? "gel" : container.fill;
    if (volume == null || !Number.isSafeInteger(volume) || volume <= 0) {
      issues.push({ id, message: `${name} needs a positive size.` });
    } else if (!kind) {
      issues.push({ id, message: `Choose what goes in ${name.toLowerCase()}.` });
    } else if (!Number.isFinite(packed) || !Number.isFinite(used) || packed < 0 || packed > volume || used < 0 || used > packed) {
      issues.push({ id, message: `Check the fill and planned use for ${name.toLowerCase()}.` });
    } else if (packed > 0) {
      const recipe = kind === "water" ? undefined : containerRecipe(container, overrides[id]);
      if (recipe === null) issues.push({ id, message: `Check the recipe for ${name.toLowerCase()}.` });
      departure.push(liquidItem(id, name, kind, packed, used, recipe ?? undefined));
    }
  }

  for (const item of form.packedItems) {
    if (!item.product) {
      issues.push({ id: item.id, message: "Choose a gel or snack, or remove this entry." });
      continue;
    }
    const { id, product } = item;
    const quantity = numeric(item.servings);
    const used = sizeOrDefault(item.plannedServings, quantity);
    const ingredient = packedIngredient(item);
    const details = ingredient && analyseIngredients([{ ingredient, amount: quantity, unit: ingredient.basisUnit }]);
    if (!details || !ingredient || !Number.isSafeInteger(quantity) || quantity <= 0 ||
        !Number.isSafeInteger(labelServings(used, ingredient.servingsPerPackage)) || used < 0 || used > quantity) {
      issues.push({ id, message: `Check the servings and nutrition for ${ingredient?.name ?? "this gel or snack"}.` });
      continue;
    }
    departure.push({
      id, name: ingredient.name, kind: product === "custom" ? "food" : "packaged-gel", amount: quantity, used,
      servingsPerPackage: ingredient.servingsPerPackage,
      packed: ingredientNutrition(details, 1),
      planned: ingredientNutrition(details, used / quantity),
    });
  }

  for (const refill of refills) {
    if (!refill.confirmed) continue;
    const bottle = containers.find(container => container.kind === "drink" && container.id === refill.bottleId);
    const amount = numeric(refill.volume);
    const used = sizeOrDefault(refill.plannedMl, amount);
    const afterMinutes = refill.afterMinutes ? numeric(refill.afterMinutes) : null;
    if (!bottle?.volume || !Number.isFinite(amount) || amount <= 0 || amount > bottle.volume ||
        !Number.isFinite(used) || used < 0 || used > amount ||
        (afterMinutes != null && (!Number.isSafeInteger(afterMinutes) || afterMinutes <= 0))) {
      issues.push({ id: refill.id, message: "Check the refill bottle, amount and time." });
      continue;
    }
    if (afterMinutes != null && minutes != null && afterMinutes >= minutes) {
      issues.push({ id: refill.id, message: "Set the refill time before the end of the ride." });
      continue;
    }
    const recipe = refillRecipe(refill, bottle, overrides[bottle.id]);
    if (refill.fill === "drink" && !recipe) {
      issues.push({ id: refill.id, message: "Check the drink recipe for this refill." });
    }
    confirmedRefills.push({
      ...liquidItem(refill.id, containerName(bottle, containers), refill.fill, amount, used, recipe ?? undefined),
      bottleId: bottle.id, bottleCapacity: bottle.volume, stop: refill.stop.trim(), afterMinutes,
      waterBeforeStop: 0, spaceShort: 0, spaceUncertain: false,
    });
  }

  const packed = sumNutrition(departure.map(item => item.packed));
  const start = sumNutrition(departure.map(item => item.planned));
  const later = sumNutrition(confirmedRefills.map(item => item.planned));
  const pickup = sumNutrition(confirmedRefills.map(item => item.packed));
  const planned = sumNutrition([start, later]);
  const timed = confirmedRefills.filter(item => item.afterMinutes != null)
    .sort((a, b) => (a.afterMinutes ?? 0) - (b.afterMinutes ?? 0));
  const departureById = new Map(departure.map(item => [item.id, item]));
  const legs: RideLeg[] = [];
  const allocated = new Map<string, number>();
  const pickups: RefillItem[] = [];
  let from = 0;
  let previousLegsAssigned = true;
  let allocatedFluid = 0;
  const stops = new Map<number, RefillItem[]>();
  for (const refill of timed) {
    const at = refill.afterMinutes!;
    const group = stops.get(at);
    if (group) group.push(refill);
    else stops.set(at, [refill]);
  }
  function legTargets(to: number): RideLeg["targets"] {
    const hours = (to - from) / 60;
    return { carbs: (carbRate ?? 0) * hours, fluid: waterRate * hours, sodium: sodiumRate == null ? null : sodiumRate * hours };
  }
  for (const [elapsed, group] of stops) {
    const first = group[0];
    const demand = waterRate * elapsed / 60;
    const available: Array<PackItem | RefillItem> = [...departure, ...pickups];
    const sources = available.map<LegSource>(item => ({
      id: item.id, name: "stop" in item ? `${item.name} refill at ${item.stop || `${item.afterMinutes} min`}` : item.name,
      available: labelServings(Math.max(0, item.used - (allocated.get(item.id) ?? 0)), item.servingsPerPackage),
      unit: item.kind === "food" || item.kind === "packaged-gel" ? "servings" : "mL",
      servingsPerPackage: item.servingsPerPackage,
    }));
    const assignment = refills.find(item => item.id === first.id)?.legUse;
    const subtotals: Nutrition[] = [];
    const changes: Array<{ id: string; amount: number }> = [];
    const stale = Object.keys(assignment ?? {}).filter(id => assignment?.[id] &&
      numeric(assignment[id]) !== 0 && !sources.some(source => source.id === id));
    let valid = Boolean(assignment) && stale.length === 0;
    if (stale.length) issues.push({ id: first.id, message: "Clear amounts from items that are unavailable on this leg." });
    if (assignment) for (const [index, source] of sources.entries()) {
      const amount = assignment[source.id] ? numeric(assignment[source.id]) : 0;
      const servings = labelServings(amount, source.servingsPerPackage);
      if (!Number.isFinite(amount) || servings > source.available + 1e-8 ||
          (source.unit === "servings" && !Number.isSafeInteger(servings))) {
        valid = false;
        issues.push({ id: first.id, message: `Check how much you plan to use from ${source.name.toLowerCase()} before this stop.` });
        break;
      }
      changes.push({ id: source.id, amount });
      subtotals.push(consume(available[index], amount));
    }
    const intake = valid ? sumNutrition(subtotals) : null;
    if (intake) {
      for (const change of changes) allocated.set(change.id, (allocated.get(change.id) ?? 0) + change.amount);
      allocatedFluid += intake.fluid;
    }
    previousLegsAssigned &&= valid;
    legs.push({
      id: first.id, stop: group.map(item => item.stop || item.name).join(" / "), from, to: elapsed,
      sources: [...sources.filter(source => source.available > 0 || Boolean(assignment?.[source.id])),
        ...stale.map(id => ({ id, name: "Unavailable item", available: 0, unit: "mL" as const }))],
      assigned: Boolean(assignment), planned: intake, targets: legTargets(elapsed),
    });
    const earlierSupply = pickups.reduce((total, item) => total + item.planned.fluid, 0);
    for (const refill of group) {
      const bottle = departureById.get(refill.bottleId);
      const poured = pickups.filter(item => item.bottleId === refill.bottleId);
      const filled = (bottle?.amount ?? 0) + poured.reduce((total, item) => total + item.amount, 0);
      const bottleSources = poured.filter(item => item.afterMinutes !== elapsed);
      const couldDrink = (bottle?.used ?? 0) + bottleSources.reduce((total, item) => total + item.used, 0);
      const assigned = (allocated.get(refill.bottleId) ?? 0) +
        bottleSources.reduce((total, item) => total + (allocated.get(item.id) ?? 0), 0);
      const freed = previousLegsAssigned ? assigned : Math.max(assigned, Math.min(demand, couldDrink));
      refill.spaceShort = Math.max(0, Math.ceil(filled - freed + refill.amount - refill.bottleCapacity));
      refill.spaceUncertain = !previousLegsAssigned && refill.spaceShort === 0 &&
        filled - assigned + refill.amount > refill.bottleCapacity;
      refill.waterBeforeStop = Math.max(0, Math.ceil(demand - (previousLegsAssigned ? allocatedFluid : start.fluid + earlierSupply)));
      pickups.push(refill);
    }
    from = elapsed;
  }
  if (legs.length && minutes != null && minutes > from) {
    const finalItems = [...departure, ...pickups];
    const assigned = previousLegsAssigned && pickups.length === confirmedRefills.length;
    legs.push({ id: "finish", stop: "Finish", from, to: minutes, sources: [], assigned,
      planned: assigned ? sumNutrition(finalItems.map(item => consume(item, Math.max(0, item.used - (allocated.get(item.id) ?? 0))))) : null,
      targets: legTargets(minutes),
    });
  }
  if (![packed, start, later, planned].every(total => [total.carbs, total.fluid, total.sodium].every(Number.isFinite))) {
    issues.push({ id: "pack-issues", message: "Check the amounts in your pack." });
  }
  return { departure, refills: confirmedRefills, pendingRefills: refills.filter(refill => !refill.confirmed),
    packed, start, later, pickup, planned, issues, legs };
}

export type RidePack = ReturnType<typeof packRide>;

export function recipeRideTargets(container: DraftContainer, pack: RidePack, advice: PlannerAdvice) {
  const volume = packedVolume(container);
  const planned = sizeOrDefault(container.plannedMl, volume);
  const changesWithRecipe = (item: PackItem) => item.id === container.id ||
    (item.kind === "drink" && "bottleId" in item && item.bottleId === container.id);
  const entries = [...pack.departure, ...pack.refills];
  const other = sumNutrition(entries.filter(item => !changesWithRecipe(item)).map(item => item.planned));
  const consumptionMl = planned + pack.refills.filter(changesWithRecipe).reduce((sum, item) => sum + item.used, 0);
  if (!(volume > 0) || !Number.isFinite(consumptionMl) || consumptionMl <= 0 || planned > volume) return null;
  const issuesElsewhere = pack.issues.some(issue => issue.id !== container.id && !entries.some(item => item.id === issue.id && changesWithRecipe(item)));
  return {
    carbs: issuesElsewhere || other.carbsUnknown || other.carbsEstimated ? null : Math.max(0, advice.carbs - other.carbs) * volume / consumptionMl,
    sodiumPerLitre: issuesElsewhere || advice.sodium == null || other.sodiumUnknown || other.sodiumEstimated ? null :
      Math.max(0, advice.sodium - other.sodium) * 1000 / consumptionMl,
    consumptionMl,
  };
}

export function prepItems(ride: RideDraft) {
  const pack = packRide(ride);
  return new Map([...pack.departure, ...pack.refills].map(item => [item.id, JSON.stringify([
    item.kind, item.kind === "food" || item.kind === "packaged-gel" ? item.name : "", item.amount,
    item.recipe, item.packed.carbs, item.packed.sodium, "stop" in item ? item.stop : "",
  ])]));
}
