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
export const ratioLabels = { standard: "2:1", fructose: "1:0.8", sugar: "1:1" };
const sugarShare = { standard: 2 / 3, fructose: 8 / 9, sugar: 1 };

export function numeric(value: string | number | null | undefined) {
  if (value === "" || value == null) return NaN;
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
  const ingredientGrams = sodiumIngredient === "salt" ? sodium / 393.4 : citrateGrams;
  return {
    kind: input.kind, volume, ratio: input.ratio, carbs, concentration, sugar,
    maltodextrin: carbs - sugar, sodiumRate, sodium, dose, doseCarbs,
    sodiumIngredient, ingredientGrams, citrateMgPerGram,
    citrate: gel ? null : input.citrate, citrateGrams,
  };
}

export type Recipe = NonNullable<ReturnType<typeof recipeFor>>;
