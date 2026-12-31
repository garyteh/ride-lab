import { ingredientById, isManualIngredient } from "./ingredient-catalogue.ts";
import { buildIngredientRecipe, numeric, recipeFromIngredients, sodiumContent, weighedPreset } from "./mix.ts";
import type { MixKind, Recipe } from "./mix.ts";
import { basisMultiplier } from "./ingredients.ts";
import type { AdjustableIngredient, Ingredient, IngredientAmount, IngredientUnit } from "./ingredients.ts";

export type RecipeMode = "preset" | "check" | "target";
export interface RecipeRowDraft {
  id: string;
  ingredient?: Ingredient;
  amount: string;
  unit: IngredientUnit;
  adjustable?: boolean;
  stock?: string;
  cost?: string;
}

export interface RecipeEdit {
  mode: Exclude<RecipeMode, "preset">;
  rows: RecipeRowDraft[];
  carbs: string;
  sodiumPerLitre: string;
  maxStrength: string;
  ratio: string;
  strictRatio: boolean;
  scaleStep: string;
  taste: string;
  texture: string;
  concentrate?: boolean;
}

export function emptyRecipeEdit(mode: RecipeEdit["mode"], carbs = ""): RecipeEdit {
  return {
    mode, rows: [], carbs, sodiumPerLitre: "", maxStrength: "", ratio: "",
    strictRatio: false, scaleStep: "0.1", taste: "", texture: "",
  };
}

export function optionalAmount(value?: string) {
  return value?.trim() ? numeric(value) : undefined;
}

export function changeQuantityUnit(row: RecipeRowDraft, unit: IngredientUnit): Partial<RecipeRowDraft> {
  if (!row.ingredient || row.unit === unit) return {};
  const from = basisMultiplier(row.ingredient, 1, row.unit);
  const to = basisMultiplier(row.ingredient, 1, unit);
  if (from == null || to == null || !Number.isFinite(from / to) || !(from / to > 0)) return {};
  const factor = from / to;
  function convert(value: string, multiplier: number) {
    const input = numeric(value);
    if (!Number.isFinite(input)) return value;
    const converted = input * multiplier;
    return Number.isFinite(converted) ? String(Number(converted.toPrecision(15))) : "";
  }
  return {
    unit,
    amount: convert(row.amount, factor),
    stock: row.stock == null ? undefined : convert(row.stock, factor),
    cost: row.cost == null ? undefined : convert(row.cost, 1 / factor),
  };
}

const presetStarchNote = "Preset assumes 100 g available carbohydrate per 100 g. Replace with the values on your packet.";

function restoreCarbMeasure(ingredient: Ingredient): Ingredient {
  if (ingredient.carbBasis === "label_required" && ingredient.id === "maltodextrin" &&
      ingredient.notes === presetStarchNote && ingredient.nutrients.carbs === 100 &&
      !ingredient.riderLabelNutrients?.includes("carbs")) {
    return { ...ingredient, carbBasis: "assumed_available" };
  }
  return ingredient;
}

export function resolveRecipeEdit(edit: RecipeEdit, kind: MixKind, volume: number, dose?: number) {
  const fixed: IngredientAmount[] = [];
  const allowed: AdjustableIngredient[] = [];
  for (const row of edit.rows) {
    if (!row.ingredient) return null;
    const ingredient = restoreCarbMeasure(row.ingredient);
    if (edit.mode === "target" && row.adjustable && !isManualIngredient(ingredient)) {
      allowed.push({ ingredient, unit: row.unit, max: optionalAmount(row.stock), cost: optionalAmount(row.cost) });
    } else {
      fixed.push({ ingredient, unit: row.unit, amount: numeric(row.amount) });
    }
  }
  const batch = { kind, volume, dose };
  const result = edit.mode === "target" ? buildIngredientRecipe(batch, {
    carbs: numeric(edit.carbs), sodiumPerLitre: optionalAmount(edit.sodiumPerLitre),
    maxStrength: optionalAmount(edit.maxStrength), ratio: optionalAmount(edit.ratio),
    strictRatio: edit.strictRatio, scaleStep: numeric(edit.scaleStep),
  }, fixed, allowed) : null;
  const recipe = edit.mode === "target" ? result?.recipe : recipeFromIngredients(batch, fixed);
  if (!recipe) return null;
  return {
    recipe: { ...recipe, concentrate: kind === "drink" && edit.concentrate === true, taste: edit.taste, texture: edit.texture },
    target: result,
  };
}

function presetRows(recipe: Recipe): IngredientAmount[] {
  const sugar = ingredientById.get("sucrose-pure")!;
  const starch = ingredientById.get("maltodextrin")!;
  const weighed = weighedPreset(recipe);
  const rows: IngredientAmount[] = [
    { ingredient: sugar, amount: weighed.sugar, unit: "g" },
    {
      ingredient: {
        ...starch, name: "Maltodextrin", nutrients: { carbs: 100 }, status: "estimate",
        carbBasis: "assumed_available", notes: presetStarchNote,
      },
      amount: weighed.maltodextrin, unit: "g",
    },
  ];
  const grams = recipe.ingredientGrams ?? recipe.citrateGrams;
  if (recipe.sodium > 0 && weighed.sodiumGrams != null) {
    const citrate = recipe.citrate === "dihydrate" || recipe.citrate === "anhydrous" ? recipe.citrate : null;
    const ingredient = recipe.sodiumIngredient === "salt" ? ingredientById.get("nacl-pure")! :
      citrate ? ingredientById.get(`citrate-${citrate}`)! : {
        ...ingredientById.get("citrate-unknown")!, basisAmount: 1, nutrients: {
          carbs: 0, sodium: recipe.citrateMgPerGram ?? (grams ? recipe.sodium / grams : sodiumContent.dihydrate),
        }, status: "label" as const,
      };
    rows.push({ ingredient, amount: weighed.sodiumGrams, unit: "g" });
  }
  return rows.filter(row => row.amount > 0);
}

export function editFromRecipe(recipe: Recipe, mode: RecipeEdit["mode"] = "check"): RecipeEdit {
  const edit = emptyRecipeEdit(mode, String(recipe.carbs));
  const rows = (recipe.details?.rows ?? presetRows(recipe)).map<RecipeRowDraft>((row, index) => ({
    ...row, id: `row-${index}`, amount: String(row.amount),
    adjustable: mode === "target" && !isManualIngredient(row.ingredient),
  }));
  if (!recipe.details && recipe.sodium > 0 && weighedPreset(recipe).sodiumGrams == null) {
    rows.push({ id: `row-${rows.length}`, ingredient: ingredientById.get("citrate-unknown"), amount: "", unit: "g" });
  }
  return {
    ...edit,
    rows,
    sodiumPerLitre: recipe.sodium > 0 ? String(recipe.sodiumRate) : "",
    taste: recipe.taste ?? "", texture: recipe.texture ?? "", concentrate: recipe.concentrate,
  };
}
