export const carbComponents = ["fibre", "polyols"] as const;
export const extraNutrients = ["caffeine", "potassium", "magnesium", "calcium", ...carbComponents] as const;
export const nutrients = ["carbs", "sodium", ...extraNutrients] as const;
export const ingredientUnits = ["g", "mL", "serving", "tablet", "pouch"] as const;
export type Nutrient = typeof nutrients[number];
export type IngredientUnit = typeof ingredientUnits[number];
export type Nutrients = Partial<Record<Nutrient, number>>;
export type CarbComponent = typeof carbComponents[number];
const compositionFields = ["glucose", "fructose", "sucrose", "glucoseFamily"] as const;
export type CompositionField = typeof compositionFields[number];

export interface Ingredient {
  id: string;
  name: string;
  role: "carb" | "electrolyte" | "flavour" | "texture" | "commercial" | "custom";
  basisAmount: number;
  basisUnit: IngredientUnit;
  carbBasis: "anhydrous_available" | "label_required" | "unknown" | "total_by_difference" |
    "available_without_polyols" | "declared" | "assumed_available" | "sugars_only" | "monosaccharide_equivalents";
  carbsInclude?: CarbComponent[];
  nutrients: Nutrients;
  status: "reference_pure" | "needs_label" | "estimate" | "manual_only" | "partial_label" | "label";
  source: string;
  sourceDate?: string;
  nutrientSources?: Partial<Record<Nutrient, string>>;
  estimatedNutrients?: Nutrient[];
  riderLabelNutrients?: Nutrient[];
  riderCompositionFields?: CompositionField[];
  market?: string;
  notes?: string;
  directions?: string;
  retailers?: string[];
  density?: number;
  countOnly?: boolean;
  servingsPerPackage?: number;
  glucose?: number;
  fructose?: number;
  sucrose?: number;
  glucoseFamily?: number;
  digestibleGlucose?: boolean;
  osmolality?: number;
  tonicityClaim?: string;
}

export interface IngredientAmount {
  ingredient: Ingredient;
  amount: number;
  unit: IngredientUnit;
}

export interface AdjustableIngredient {
  ingredient: Ingredient;
  unit: IngredientUnit;
  max?: number;
  cost?: number;
}

interface NutrientSubtotal {
  amount: number;
  unknown: string[];
  estimated: boolean;
}

export function basisMultiplier(ingredient: Ingredient, amount: number, unit: IngredientUnit) {
  if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(ingredient.basisAmount) ||
      ingredient.basisAmount <= 0 || !ingredientUnits.includes(unit) ||
      !ingredientUnits.includes(ingredient.basisUnit)) return null;
  if ((ingredient.countOnly || unit === "tablet") &&
      !Number.isSafeInteger(amount)) return null;
  if (unit === ingredient.basisUnit) return amount / ingredient.basisAmount;
  const density = ingredient.density;
  if (density == null || !Number.isFinite(density) || density <= 0) return null;
  if (unit === "g" && ingredient.basisUnit === "mL") return amount / density / ingredient.basisAmount;
  if (unit === "mL" && ingredient.basisUnit === "g") return amount * density / ingredient.basisAmount;
  return null;
}

export function nutrientUnit(key: Nutrient) {
  return key === "carbs" || key === "fibre" || key === "polyols" ? "g" : "mg";
}

export function canIncludeCarbComponent(basis: Ingredient["carbBasis"], component: CarbComponent) {
  return basis !== "available_without_polyols" || component !== "polyols";
}

export function availableCarbs(ingredient: Ingredient) {
  const { carbs } = ingredient.nutrients;
  if (carbs == null || ingredient.carbBasis === "label_required" || ingredient.carbBasis === "unknown" ||
      ingredient.carbBasis === "sugars_only" || ingredient.carbBasis === "monosaccharide_equivalents") return undefined;
  let excluded = 0;
  for (const key of carbComponents) {
    if (!ingredient.carbsInclude?.includes(key) || !canIncludeCarbComponent(ingredient.carbBasis, key)) continue;
    const amount = ingredient.nutrients[key];
    if (amount == null) return undefined;
    excluded += amount;
  }
  return carbs - excluded;
}

export function ingredientAllocation(ingredient: Ingredient) {
  const carbs = availableCarbs(ingredient);
  if (ingredient.digestibleGlucose) return { glucose: carbs ?? 0, fructose: 0 };
  return {
    glucose: (ingredient.glucose ?? 0) + (ingredient.glucoseFamily ?? 0) + (ingredient.sucrose ?? 0) / 2,
    fructose: (ingredient.fructose ?? 0) + (ingredient.sucrose ?? 0) / 2,
  };
}

export function enterLabelValue(ingredient: Ingredient, key: Nutrient, value: number | undefined): Ingredient {
  const estimates = ingredient.status === "estimate"
    ? nutrients.filter(nutrient => ingredient.nutrients[nutrient] != null)
    : ingredient.estimatedNutrients ?? [];
  const breakdown = key === "carbs" && estimates.includes("carbs")
    ? Object.fromEntries(compositionFields.filter(field => !ingredient.riderCompositionFields?.includes(field)).map(field => [field, undefined]))
    : {};
  const nutrientSources = { ...ingredient.nutrientSources };
  delete nutrientSources[key];
  return {
    ...ingredient, ...breakdown, nutrients: { ...ingredient.nutrients, [key]: value },
    nutrientSources,
    status: ingredient.status === "manual_only" ? "manual_only" : "partial_label",
    estimatedNutrients: estimates.filter(nutrient => nutrient !== key),
    riderLabelNutrients: [...(ingredient.riderLabelNutrients ?? []).filter(nutrient => nutrient !== key), ...(value == null ? [] : [key])],
  };
}

export function clearInheritedLabelValues(ingredient: Ingredient): Ingredient {
  const entered = new Set(ingredient.riderLabelNutrients);
  const breakdown = Object.fromEntries(compositionFields.filter(field => !ingredient.riderCompositionFields?.includes(field))
    .map(field => [field, undefined]));
  return {
    ...ingredient, ...breakdown,
    nutrients: Object.fromEntries(nutrients.filter(key => entered.has(key)).map(key => [key, ingredient.nutrients[key]])),
    nutrientSources: undefined, estimatedNutrients: undefined,
    status: ingredient.status === "manual_only" ? "manual_only" : "partial_label",
  };
}

export function analyseIngredients(rows: IngredientAmount[]) {
  const totals = Object.fromEntries(
    nutrients.map<[Nutrient, NutrientSubtotal]>(key => [key, { amount: 0, unknown: [], estimated: false }]),
  ) as Record<Nutrient, NutrientSubtotal>;
  let glucose = 0;
  let fructose = 0;
  for (const { ingredient, amount, unit } of rows) {
    const multiplier = basisMultiplier(ingredient, amount, unit);
    if (multiplier == null || !Number.isFinite(multiplier)) return null;
    if (amount === 0) continue;
    const carbs = availableCarbs(ingredient);
    for (const key of nutrients) {
      const entered = ingredient.nutrients[key];
      if (entered != null && (!Number.isFinite(entered) || entered < 0)) return null;
      const value = key === "carbs" ? carbs : entered;
      if (value == null) {
        if (!totals[key].unknown.includes(ingredient.name)) totals[key].unknown.push(ingredient.name);
        continue;
      }
      if (!Number.isFinite(value) || value < 0) return null;
      totals[key].amount += value * multiplier;
      totals[key].estimated ||= ingredient.status === "estimate" || ingredient.estimatedNutrients?.includes(key) === true ||
        (key === "carbs" && (ingredient.carbBasis === "total_by_difference" || ingredient.carbBasis === "assumed_available" ||
          ingredient.carbsInclude?.some(component => canIncludeCarbComponent(ingredient.carbBasis, component) &&
            ingredient.estimatedNutrients?.includes(component)) === true));
    }
    const allocation = ingredientAllocation(ingredient);
    if (![allocation.glucose, allocation.fructose].every(value => Number.isFinite(value) && value >= 0) ||
        (carbs != null && allocation.glucose + allocation.fructose > carbs + 0.001)) return null;
    glucose += allocation.glucose * multiplier;
    fructose += allocation.fructose * multiplier;
  }
  if (![glucose, fructose, ...nutrients.map(key => totals[key].amount)].every(Number.isFinite)) return null;
  const unallocated = Math.max(0, totals.carbs.amount - glucose - fructose);
  return {
    rows,
    nutrients: totals,
    composition: { glucose, fructose, unallocated, complete: unallocated < 0.001 && totals.carbs.unknown.length === 0 },
  };
}

export type IngredientAnalysis = NonNullable<ReturnType<typeof analyseIngredients>>;
