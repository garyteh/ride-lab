import { analyseIngredients, availableCarbs } from "./ingredients.ts";
import type { AdjustableIngredient, IngredientAmount, IngredientAnalysis } from "./ingredients.ts";
import { solveBatch } from "./recipe-target.ts";
import type { BatchTargets } from "./recipe-target.ts";

export type MixKind = "drink" | "gel";
export type Ratio = "standard" | "fructose" | "sugar";
export type Citrate = "unknown" | "dihydrate" | "anhydrous" | "label";
export type SodiumIngredient = "none" | "salt" | "citrate";
export type MixMode = "percent" | "grams";

interface MixInput {
  kind: MixKind;
  volume: string | number;
  amount: string | number;
  ratio: Ratio;
  mode?: MixMode;
  sodiumRate?: string | number;
  sodiumIngredient?: SodiumIngredient;
  citrate?: Citrate;
  citrateMgPerGram?: string | number;
  dose?: string | number;
}

export const sodiumContent = { dihydrate: 234.5, anhydrous: 267.3 };
const saltSodiumPerGram = 393.4;
export const ratioLabels = { standard: "2:1", fructose: "1:0.8", sugar: "1:1" };
const sugarShare = { standard: 2 / 3, fructose: 8 / 9, sugar: 1 };

export function numeric(value: string | number | null | undefined) {
  if (value == null || (typeof value === "string" && value.trim() === "")) return NaN;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : NaN;
}

export function recipeFor(input: MixInput) {
  const volume = numeric(input.volume);
  const amount = numeric(input.amount);
  const gel = input.kind === "gel";
  const dose = gel ? numeric(input.dose) : null;
  const requestedSodium = numeric(input.sodiumRate ?? 0);
  const sodiumIngredient = gel ? "none" : input.sodiumIngredient ?? (requestedSodium === 0 ? "none" : "citrate");
  const sodiumRate = sodiumIngredient === "none" ? 0 : requestedSodium;
  const sugarFraction = sugarShare[input.ratio];
  if (!(volume > 0) || !Number.isFinite(amount) || !Number.isFinite(sodiumRate) ||
      sugarFraction == null || (gel && (!(dose != null && dose > 0) || dose > volume))) return null;

  const carbs = gel || input.mode === "grams" ? amount : volume * amount / 100;
  const concentration = carbs * 100 / volume;
  const sodium = sodiumRate * (volume / 1000);
  const doseCarbs = dose != null ? carbs * (dose / volume) : null;
  if (![carbs, concentration, sodium, doseCarbs ?? 0].every(Number.isFinite)) return null;

  const sugar = carbs * sugarFraction;
  const labelValue = numeric(input.citrateMgPerGram);
  const citrateMgPerGram = input.citrate === "label" && labelValue > 0 && labelValue <= 1000 ? labelValue : null;
  const citrateContent = input.citrate === "dihydrate" || input.citrate === "anhydrous" ? sodiumContent[input.citrate] : citrateMgPerGram;
  const citrateWeight = sodiumIngredient === "citrate" && citrateContent ? sodium / citrateContent : null;
  const citrateGrams = citrateWeight != null && Number.isFinite(citrateWeight) ? citrateWeight : null;
  const ingredientGrams = sodiumIngredient === "salt" ? sodium / saltSodiumPerGram : citrateGrams;
  return {
    kind: input.kind, volume, ratio: input.ratio, carbs, concentration, sugar,
    maltodextrin: carbs - sugar, sodiumRate, sodium, dose, doseCarbs,
    sodiumIngredient, ingredientGrams, citrateMgPerGram,
    citrate: gel ? null : input.citrate, citrateGrams,
  };
}

export type Recipe = NonNullable<ReturnType<typeof recipeFor>> & {
  details?: IngredientAnalysis;
  concentrate?: boolean;
  taste?: string;
  texture?: string;
};
export type IngredientRecipe = Recipe & { details: IngredientAnalysis };

export function weighedPreset(recipe: Recipe) {
  const weigh = (grams: number) => Number(grams.toFixed(2));
  const sugar = weigh(recipe.sugar);
  const maltodextrin = weigh(recipe.maltodextrin);
  const carbs = sugar + maltodextrin;
  const calculatedGrams = recipe.ingredientGrams ?? recipe.citrateGrams;
  const sodiumGrams = calculatedGrams == null ? null : weigh(calculatedGrams);
  const sodiumPerGram = recipe.sodiumIngredient === "salt" ? saltSodiumPerGram :
    recipe.citrate === "dihydrate" || recipe.citrate === "anhydrous" ? sodiumContent[recipe.citrate] :
    recipe.citrateMgPerGram ?? (calculatedGrams ? recipe.sodium / calculatedGrams : 0);
  return {
    sugar, maltodextrin, sodiumGrams, carbs,
    sodium: recipe.sodium === 0 ? 0 : sodiumGrams == null ? null : sodiumGrams * sodiumPerGram,
    concentration: carbs * 100 / recipe.volume,
    doseCarbs: recipe.dose == null ? null : carbs * (recipe.dose / recipe.volume),
  };
}

interface BatchInput {
  kind: MixKind;
  volume: number;
  dose?: number;
}

export function recipeFromIngredients(batch: BatchInput, rows: IngredientAmount[]): IngredientRecipe | null {
  const details = analyseIngredients(rows);
  if (!details) return null;
  const recipe = recipeFor({ ...batch, amount: details.nutrients.carbs.amount, mode: "grams", ratio: "standard" });
  if (!recipe) return null;
  const sodium = details.nutrients.sodium.amount;
  const sodiumRate = sodium / recipe.volume * 1000;
  if (!Number.isFinite(sodiumRate)) return null;
  return { ...recipe, sodium, sodiumRate, details };
}

export function buildIngredientRecipe(batch: BatchInput, targets: BatchTargets, fixed: IngredientAmount[], allowed: AdjustableIngredient[]) {
  const base = recipeFromIngredients(batch, fixed);
  if (!base || ![targets.carbs, targets.scaleStep, targets.sodiumPerLitre ?? 0,
    targets.maxStrength ?? 0, targets.ratio ?? 1].every(value => Number.isFinite(value) && value >= 0) ||
    targets.scaleStep <= 0 || targets.ratio === 0) return null;
  const sodiumTarget = targets.sodiumPerLitre == null ? null : targets.sodiumPerLitre * batch.volume / 1000;
  const carbLimit = batch.kind === "drink" && targets.maxStrength != null ? targets.maxStrength * batch.volume / 100 : null;
  if (![sodiumTarget ?? 0, carbLimit ?? 0].every(Number.isFinite)) return null;
  const reasons: string[] = [];
  const unknownStrength = carbLimit != null && base.details.nutrients.carbs.unknown.length > 0;
  const solveLimit = unknownStrength ? base.carbs : carbLimit;
  if (unknownStrength) reasons.push("Cannot verify the drink strength limit while existing carbs are unknown.");
  if (carbLimit != null && allowed.some(row => availableCarbs(row.ingredient) == null)) {
    reasons.push("Ingredients with unknown carbs cannot be added under this drink strength limit.");
  }
  const canTopUp = sodiumTarget != null && !base.details.nutrients.sodium.unknown.length && !base.details.nutrients.sodium.estimated;
  const canSetRatio = targets.ratio == null || base.details.composition.complete;
  const solveTargets = canSetRatio ? targets : { ...targets, ratio: undefined };
  const unknownStrictRatio = !canSetRatio && targets.strictRatio === true;
  const eligible = unknownStrictRatio ? allowed.filter(({ ingredient }) => availableCarbs(ingredient) === 0) : allowed;
  if (unknownStrictRatio) {
    reasons.push("Cannot verify the required ratio with the fixed ingredients. Only ingredients with known zero carbs can be added.");
  } else if (!canSetRatio) {
    reasons.push("The carb split is incomplete. Check the label to solve for a ratio.");
  }
  const additions = solveBatch(base.details, eligible, solveTargets, canTopUp ? sodiumTarget : null, solveLimit);
  if (additions == null) reasons.push("No solution with these limits. Check stock, the scale increment or the chosen ratio.");
  let recipe = recipeFromIngredients(batch, [...fixed, ...(additions ?? [])]) ?? base;
  let unverifiedAddition = false;
  if (canTopUp && (recipe.details.nutrients.sodium.unknown.length || recipe.details.nutrients.sodium.estimated)) {
    const knownSodium = eligible.filter(({ ingredient }) => Number.isFinite(ingredient.nutrients.sodium) &&
      ingredient.status !== "estimate" && !ingredient.estimatedNutrients?.includes("sodium"));
    const verifiedAdditions = solveBatch(base.details, knownSodium, solveTargets, sodiumTarget, solveLimit);
    const verified = verifiedAdditions && recipeFromIngredients(batch, [...fixed, ...verifiedAdditions]);
    const withoutTopUp = solveBatch(base.details, eligible, solveTargets, null, solveLimit);
    const fallback = recipeFromIngredients(batch, [...fixed, ...(withoutTopUp ?? [])]) ?? base;
    if (verified && Math.abs(verified.carbs - targets.carbs) <= Math.abs(fallback.carbs - targets.carbs) + 1e-7 &&
        verified.details.nutrients.carbs.unknown.length <= fallback.details.nutrients.carbs.unknown.length) {
      recipe = verified;
    } else {
      recipe = fallback;
      unverifiedAddition = true;
      reasons.push("Sodium from the selected fuel is unknown or estimated. A sodium top-up needs verified values.");
    }
  }
  const carbTotals = recipe.details.nutrients.carbs;
  const sodiumTotals = recipe.details.nutrients.sodium;
  const carbsDifference = carbTotals.unknown.length ? null : recipe.carbs - targets.carbs;
  const sodiumDifference = sodiumTarget == null || sodiumTotals.unknown.length || sodiumTotals.estimated || !canTopUp ||
    unverifiedAddition ? null : recipe.sodium - sodiumTarget;
  if (sodiumTarget != null && sodiumDifference == null && !unverifiedAddition) {
    reasons.push("Sodium is unknown or estimated. Check the label before adding a top-up.");
  }
  if (carbLimit != null && (recipe.carbs > carbLimit + 1e-7 || targets.carbs > carbLimit + 1e-7)) {
    reasons.push("The chosen drink strength limit restricts the carb target.");
  }
  if (canSetRatio && targets.ratio != null && targets.strictRatio && recipe.carbs > 0 &&
      Math.abs(recipe.details.composition.glucose - targets.ratio * recipe.details.composition.fructose) > 1e-6) {
    reasons.push("The chosen ingredients and quantities cannot meet the strict ratio.");
  }
  if (canSetRatio && targets.ratio != null && targets.strictRatio && targets.carbs > 0 && recipe.carbs === 0) {
    reasons.push("The chosen ingredients or stock cannot supply carbs at that ratio.");
  }
  const dualPurpose = [...new Set(recipe.details.rows.slice(fixed.length)
    .filter(({ amount, ingredient }) => amount > 0 && (availableCarbs(ingredient) ?? 0) > 0 &&
      (ingredient.nutrients.sodium ?? 0) > 0)
    .map(({ ingredient }) => ingredient.name))];
  if (sodiumDifference != null && sodiumDifference > 1e-7 && sodiumTarget != null) {
    if (base.sodium > sodiumTarget + 1e-7) reasons.push("The fixed ingredients already exceed the sodium target.");
    if (dualPurpose.length) reasons.push(`${dualPurpose.join(", ")} adds both carbs and sodium. The chosen amount contributes to the sodium excess.`);
  }
  if (carbsDifference != null && carbsDifference > 1e-7 && canTopUp && dualPurpose.length &&
      sodiumTarget != null && base.sodium < sodiumTarget && recipe.sodium > base.sodium) {
    reasons.push(`${dualPurpose.join(", ")} adds both carbs and sodium. The chosen amount contributes to the carb excess.`);
  }
  if (carbsDifference != null && Math.abs(carbsDifference) > 1e-7 ||
      sodiumDifference != null && Math.abs(sodiumDifference) > 1e-7) {
    reasons.push("Shown quantities account for stock, label units and your measuring increment.");
  }
  return { recipe, reasons, carbsDifference, sodiumDifference, sodiumTarget };
}
