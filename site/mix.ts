export type MixKind = "drink" | "gel";
export type Ratio = "standard" | "fructose" | "sugar";
export type Citrate = "unknown" | "dihydrate" | "anhydrous";
export type MixMode = "percent" | "grams";

interface MixInput {
  kind: MixKind;
  volume: string | number;
  amount: string | number;
  ratio: Ratio;
  mode?: MixMode;
  sodiumRate?: string | number;
  citrate?: Citrate;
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
  const sodiumRate = gel ? 0 : numeric(input.sodiumRate);
  const sugarFraction = sugarShare[input.ratio];
  if (!(volume > 0) || !Number.isFinite(amount) || !Number.isFinite(sodiumRate) ||
      sugarFraction == null || (gel && (!(dose != null && dose > 0) || dose > volume))) return null;

  const carbs = gel || input.mode === "grams" ? amount : volume * amount / 100;
  const concentration = carbs * 100 / volume;
  const sodium = sodiumRate * (volume / 1000);
  const doseCarbs = dose != null ? carbs * (dose / volume) : null;
  if (![carbs, concentration, sodium, doseCarbs ?? 0].every(Number.isFinite)) return null;

  const sugar = carbs * sugarFraction;
  const mgPerGram = input.citrate && input.citrate !== "unknown" ? sodiumContent[input.citrate] : null;
  return {
    kind: input.kind, volume, ratio: input.ratio, carbs, concentration, sugar,
    maltodextrin: carbs - sugar, sodiumRate, sodium, dose, doseCarbs,
    citrate: gel ? null : input.citrate,
    citrateGrams: gel ? null : mgPerGram ? sodium / mgPerGram : null,
  };
}

export type Recipe = NonNullable<ReturnType<typeof recipeFor>>;
