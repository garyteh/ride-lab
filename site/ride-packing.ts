import { gelProducts, packagedFuel, standardRecipe } from "./guide-model.ts";
import { numeric, recipeFor } from "./mix.ts";
import type { Recipe } from "./mix.ts";
import type { DraftContainer, RecipeSettings, RefillDraft, RideDraft } from "./ride-draft.ts";

interface Nutrition {
  carbs: number;
  fluid: number;
  sodium: number;
  sodiumUnknown: boolean;
}

export interface PackItem {
  id: string;
  name: string;
  kind: "water" | "drink" | "gel" | "food" | "packaged-gel";
  amount: number;
  used: number;
  packed: Nutrition;
  planned: Nutrition;
  recipe?: Recipe;
}

interface RefillItem extends PackItem {
  bottleId: string;
  bottleCapacity: number;
  stop: string;
  afterMinutes: number | null;
  waterBeforeStop: number;
  spaceShort: number;
}

const emptyNutrition: Nutrition = { carbs: 0, fluid: 0, sodium: 0, sodiumUnknown: false };

function sumNutrition(items: Nutrition[]): Nutrition {
  return items.reduce((sum, item) => ({
    carbs: sum.carbs + item.carbs,
    fluid: sum.fluid + item.fluid,
    sodium: sum.sodium + item.sodium,
    sodiumUnknown: sum.sodiumUnknown || item.sodiumUnknown,
  }), emptyNutrition);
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

export function containerRecipe(container: DraftContainer, existing?: Recipe, volume = packedVolume(container)) {
  if (!(volume > 0)) return null;
  if (!container.settings && !existing) return standardRecipe({ ...container, volume });
  if (!container.settings && existing?.volume === volume) return existing;

  const settings = recipeSettings(container, existing);
  return recipeFor({
    ...settings, volume, kind: container.kind,
    amount: container.kind === "gel" ? numeric(settings.concentration) * volume / 100 : settings.concentration,
  });
}

export function refillRecipe(refill: RefillDraft, bottle: DraftContainer, existing?: Recipe) {
  return refill.fill === "drink" ? containerRecipe(bottle, existing, numeric(refill.volume)) : null;
}

function liquidNutrition(kind: PackItem["kind"], volume: number, recipe?: Recipe): Nutrition {
  const portion = recipe ? volume / recipe.volume : 0;
  const sodiumUnknown = Boolean(volume && recipe && recipe.sodium > 0 && (recipe.ingredientGrams ?? recipe.citrateGrams) == null);
  return {
    carbs: recipe ? recipe.carbs * portion : 0,
    fluid: kind === "gel" ? 0 : volume,
    sodium: recipe && !sodiumUnknown ? recipe.sodium * portion : 0,
    sodiumUnknown,
  };
}

function liquidItem(id: string, name: string, kind: PackItem["kind"], amount: number, used: number, recipe?: Recipe): PackItem {
  return {
    id, name, kind, amount, used, recipe,
    packed: liquidNutrition(kind, amount, recipe), planned: liquidNutrition(kind, used, recipe),
  };
}

export function packRide({ containers, overrides, form, refills = [] }: RideDraft, minutes?: number | null, waterRate = 0) {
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
    } else if (!Number.isSafeInteger(packed) || !Number.isSafeInteger(used) || packed < 0 || packed > volume || used < 0 || used > packed) {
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
    const food = packagedFuel(product, quantity, numeric(item.carbs));
    const sodiumPerServing = product === "custom" ? numeric(item.sodium) : gelProducts[product]?.sodium;
    const name = product === "custom" ? item.name.trim() || "Custom gel or snack" : food?.name;
    if (!food || !name || !Number.isSafeInteger(used) || used < 0 || used > quantity ||
        (product === "custom" && item.sodium && !Number.isFinite(sodiumPerServing))) {
      issues.push({ id, message: `Check the servings and nutrition for ${name ?? "this gel or snack"}.` });
      continue;
    }
    const knownSodium = sodiumPerServing != null && Number.isFinite(sodiumPerServing);
    departure.push({
      id, name, kind: product === "custom" ? "food" : "packaged-gel", amount: quantity, used,
      packed: { ...emptyNutrition, carbs: food.carbs, sodium: knownSodium ? sodiumPerServing * quantity : 0, sodiumUnknown: !knownSodium },
      planned: {
        ...emptyNutrition, carbs: food.carbs * (used / quantity),
        sodium: knownSodium ? sodiumPerServing * used : 0, sodiumUnknown: used > 0 && !knownSodium,
      },
    });
  }

  for (const refill of refills) {
    if (!refill.confirmed) continue;
    const bottle = containers.find(container => container.kind === "drink" && container.id === refill.bottleId);
    const amount = numeric(refill.volume);
    const afterMinutes = refill.afterMinutes ? numeric(refill.afterMinutes) : null;
    if (!bottle?.volume || !Number.isSafeInteger(amount) || amount <= 0 || amount > bottle.volume ||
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
      ...liquidItem(refill.id, containerName(bottle, containers), refill.fill, amount, amount, recipe ?? undefined),
      bottleId: bottle.id, bottleCapacity: bottle.volume, stop: refill.stop.trim(), afterMinutes,
      waterBeforeStop: 0, spaceShort: 0,
    });
  }

  const packed = sumNutrition(departure.map(item => item.packed));
  const start = sumNutrition(departure.map(item => item.planned));
  const later = sumNutrition(confirmedRefills.map(item => item.planned));
  const planned = sumNutrition([start, later]);
  const timed = confirmedRefills.filter(item => item.afterMinutes != null)
    .sort((a, b) => (a.afterMinutes ?? 0) - (b.afterMinutes ?? 0));
  const departureById = new Map(departure.map(item => [item.id, item]));
  for (const [index, refill] of timed.entries()) {
    const elapsed = refill.afterMinutes ?? 0;
    const demand = waterRate * elapsed / 60;
    const earlier = timed.slice(0, index);
    const earlierSupply = earlier.filter(item => item.afterMinutes !== elapsed)
      .reduce((total, item) => total + item.amount, 0);
    const bottle = departureById.get(refill.bottleId);
    const poured = earlier.filter(item => item.bottleId === refill.bottleId)
      .reduce((total, item) => total + item.amount, 0);
    // Even if all drinking so far came from this bottle, it may still lack room.
    const minimumRemaining = Math.max(0, (bottle?.amount ?? 0) + poured - demand);
    refill.spaceShort = Math.max(0, Math.ceil(minimumRemaining + refill.amount - refill.bottleCapacity));
    refill.waterBeforeStop = Math.max(0, Math.ceil(demand - start.fluid - earlierSupply));
  }
  if (![packed, start, later, planned].every(total => [total.carbs, total.fluid, total.sodium].every(Number.isFinite))) {
    issues.push({ id: "pack-issues", message: "Check the amounts in your pack." });
  }
  return { departure, refills: confirmedRefills, pendingRefills: refills.filter(refill => !refill.confirmed), packed, start, later, planned, issues };
}

export type RidePack = ReturnType<typeof packRide>;

export function prepItems(ride: RideDraft) {
  const pack = packRide(ride);
  return new Map([...pack.departure, ...pack.refills].map(item => [item.id, JSON.stringify([
    item.kind, item.kind === "food" || item.kind === "packaged-gel" ? item.name : "", item.amount,
    item.recipe, item.packed.carbs, item.packed.sodium, "stop" in item ? item.stop : "",
  ])]));
}
