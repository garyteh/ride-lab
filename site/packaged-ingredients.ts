import { gelProducts } from "./guide-model.ts";
import { ingredientCatalogue } from "./ingredient-catalogue.ts";
import type { Ingredient } from "./ingredients.ts";
import { optionalAmount } from "./recipe-edit.ts";
import type { PackagedItem } from "./ride-draft.ts";

export const packagedCatalogue = ingredientCatalogue.filter(ingredient => ingredient.role === "commercial" &&
  (ingredient.basisUnit === "serving" || ingredient.basisUnit === "pouch") && ingredient.basisAmount === 1);
export const packagedById = new Map(packagedCatalogue.map(ingredient => [ingredient.id, ingredient]));

export function labelServings(packages: number, servingsPerPackage = 1) {
  return servingsPerPackage === 1 ? packages : Number((packages * servingsPerPackage).toPrecision(15));
}

export function servingFieldValue(packages: string | undefined, servingsPerPackage = 1) {
  if (!packages || servingsPerPackage === 1) return packages ?? "";
  return String(labelServings(Number(packages), servingsPerPackage));
}

export function packageFieldValue(servings: string, servingsPerPackage = 1) {
  return servings && servingsPerPackage !== 1 ? String(Number(servings) / servingsPerPackage) : servings;
}

export function packedIngredient(item: PackagedItem): Ingredient | undefined {
  if (item.product === "custom") {
    return {
      id: item.id, name: item.name.trim() || "Custom gel or snack", role: "custom", basisAmount: 1,
      basisUnit: "serving", carbBasis: item.carbBasis ?? "declared", source: "", status: "label", carbsInclude: item.carbsInclude,
      nutrients: {
        carbs: optionalAmount(item.carbs), sodium: optionalAmount(item.sodium), caffeine: optionalAmount(item.caffeine),
        potassium: optionalAmount(item.potassium), magnesium: optionalAmount(item.magnesium), calcium: optionalAmount(item.calcium),
        fibre: optionalAmount(item.fibre), polyols: optionalAmount(item.polyols),
      },
    };
  }
  if (item.ingredient?.id === item.product) {
    const servingsPerPackage = item.ingredient.servingsPerPackage ?? packagedById.get(item.product)?.servingsPerPackage;
    return { ...item.ingredient, servingsPerPackage };
  }
  const legacy = Object.hasOwn(gelProducts, item.product) ? gelProducts[item.product] : undefined;
  if (legacy) {
    return {
      id: item.product, name: legacy.name, role: "commercial", basisAmount: 1, basisUnit: "serving",
      carbBasis: "declared", status: "partial_label", source: legacy.source,
      nutrients: { carbs: legacy.carbs, sodium: legacy.sodium, caffeine: legacy.caffeine },
    };
  }
  return packagedById.get(item.product);
}
