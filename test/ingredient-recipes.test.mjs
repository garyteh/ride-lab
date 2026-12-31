import assert from "node:assert/strict";
import { test } from "node:test";
import * as mix from "../site/mix.ts";
import { ingredientById, ingredientCatalogue } from "../site/ingredient-catalogue.ts";
import { analyseIngredients, ingredientUnits } from "../site/ingredients.ts";
import { packRide } from "../site/ride-packing.ts";
import { blankRide } from "../site/ride-draft.ts";
import { editFromRecipe, resolveRecipeEdit } from "../site/recipe-edit.ts";
import * as labels from "../site/ingredients.ts";

const label = (id, nutrients, extra = {}) => ({
  id, name: id, role: "custom", basisAmount: 1, basisUnit: "g",
  carbBasis: "declared", nutrients, source: "", status: "label", ...extra,
});
const use = (ingredient, amount, unit = ingredient.basisUnit) => ({ ingredient, amount, unit });
const sucrose = label("Sucrose", { carbs: 1, sodium: 0 }, { sucrose: 1, glucose: 0, fructose: 0, glucoseFamily: 0 });
const maltodextrin = label("Maltodextrin", { carbs: 0.9, sodium: 0 }, { digestibleGlucose: true });
const salt = label("Salt", { carbs: 0, sodium: 393.4 });
const approx = (value, expected, tolerance = 0.01) => assert.ok(Math.abs(value - expected) <= tolerance, `${value} ≈ ${expected}`);

test("available carbohydrate comes from ingredient labels and sodium in a gel scales by dose", () => {
  assert.equal(typeof mix.recipeFromIngredients, "function", "the mix calculator must accept ingredients");
  const recipe = mix.recipeFromIngredients({ kind: "gel", volume: 150, dose: 25 }, [
    use(sucrose, 60), use(maltodextrin, 30 / 0.9), use(salt, 0.15),
  ]);
  approx(recipe.carbs, 90);
  approx(recipe.doseCarbs, 15);
  approx(recipe.sodium, 59.01);
  approx(recipe.details.composition.glucose, 60);
  approx(recipe.details.composition.fructose, 30);
  assert.equal(recipe.details.composition.complete, true);
});

test("label basis, density and missing values stay independent", () => {
  assert.equal(typeof mix.recipeFromIngredients, "function");
  const product = label("Drink powder", { carbs: 32 }, { basisAmount: 40 });
  const recipe = mix.recipeFromIngredients({ kind: "drink", volume: 750 }, [use(product, 20)]);
  assert.equal(recipe.carbs, 16);
  assert.deepEqual(recipe.details.nutrients.sodium, { amount: 0, unknown: ["Drink powder"], estimated: false });
  assert.equal(recipe.details.composition.complete, false);
  assert.equal(mix.recipeFromIngredients({ kind: "drink", volume: 750 }, [use(product, 20, "mL")]), null);
  const syrup = label("Syrup", { carbs: 89.1, sodium: 16 }, {
    basisAmount: 100, basisUnit: "mL", density: 1.3, status: "estimate",
    glucose: 2.1, fructose: 0.7, sucrose: 77.6,
  });
  const syrupRecipe = mix.recipeFromIngredients({ kind: "drink", volume: 750 }, [use(syrup, 67.3 * 1.3, "g")]);
  approx(syrupRecipe.carbs, 60, 0.05);
  approx(syrupRecipe.details.composition.unallocated, 5.8551);
  assert.equal(syrupRecipe.details.nutrients.carbs.estimated, true);
});

test("total carbohydrate by difference stays an estimate and blank quantities stay blank", () => {
  const estimate = label("Database estimate", { carbs: 1 }, { carbBasis: "total_by_difference" });
  const recipe = mix.recipeFromIngredients({ kind: "drink", volume: 750 }, [use(estimate, 20)]);
  assert.equal(recipe.details.nutrients.carbs.estimated, true);
  assert.equal(Number.isNaN(mix.numeric(" ")), true);
});

test("non-available carbohydrate measures remain recorded without verifying fuel", () => {
  const batch = { kind: "drink", volume: 750 };
  for (const carbBasis of ["label_required", "unknown", "sugars_only", "monosaccharide_equivalents"]) {
    const ingredient = label("Reported powder", { carbs: 95, sodium: 10 }, { basisAmount: 100, carbBasis, digestibleGlucose: true });
    const recipe = mix.recipeFromIngredients(batch, [use(ingredient, 40)]);
    assert.equal(recipe.carbs, 0, carbBasis);
    assert.equal(recipe.sodium, 4);
    assert.deepEqual(recipe.details.nutrients.carbs.unknown, [ingredient.name]);
    assert.equal(recipe.details.composition.complete, false);
    assert.equal(recipe.details.rows[0].ingredient.nutrients.carbs, 95);
    assert.equal(recipe.details.rows[0].ingredient.carbBasis, carbBasis);
  }
  const verified = label("Labelled powder", { carbs: 95 }, { basisAmount: 100, digestibleGlucose: true });
  const recipe = mix.recipeFromIngredients(batch, [use(verified, 40)]);
  assert.equal(recipe.carbs, 38);
  assert.equal(recipe.details.nutrients.carbs.estimated, false);
  const preset = mix.recipeFor({ kind: "drink", volume: 750, amount: 6, ratio: "standard" });
  const saved = editFromRecipe(preset);
  const oldStarch = saved.rows.find(row => row.ingredient.id === "maltodextrin");
  oldStarch.ingredient = { ...oldStarch.ingredient, carbBasis: "label_required" };
  const restored = resolveRecipeEdit(saved, "drink", 750).recipe;
  assert.equal(restored.carbs, 45);
  assert.equal(restored.details.nutrients.carbs.estimated, true);
});

test("fibre and polyols are subtracted only when included in the label carbs", () => {
  const info = label("Sweetened powder", { carbs: 30, fibre: 3, polyols: 20, sodium: 0 }, {
    basisAmount: 40, carbBasis: "total_by_difference", carbsInclude: ["fibre", "polyols"], digestibleGlucose: true,
  });
  const batch = { kind: "drink", volume: 500 };
  const recipe = mix.recipeFromIngredients(batch, [use(info, 20)]);
  assert.equal(recipe.carbs, 3.5);
  assert.equal(recipe.details.composition.glucose, 3.5);
  assert.equal(recipe.details.nutrients.carbs.estimated, true);
  assert.equal(recipe.details.nutrients.fibre.amount, 1.5);
  assert.equal(recipe.details.nutrients.polyols.amount, 10);
  assert.equal(analyseIngredients([use({ ...info, carbsInclude: [] }, 20)]).nutrients.carbs.amount, 15);
  const excludesPolyols = { ...info, carbBasis: "available_without_polyols", carbsInclude: ["polyols"],
    estimatedNutrients: ["polyols"] };
  const alreadyExcluded = analyseIngredients([use(excludesPolyols, 20)]);
  assert.equal(alreadyExcluded.nutrients.carbs.amount, 15);
  assert.equal(alreadyExcluded.nutrients.carbs.estimated, false);
  assert.equal(alreadyExcluded.nutrients.polyols.amount, 10);
  const unknown = { ...info, nutrients: { ...info.nutrients, polyols: undefined } };
  assert.deepEqual(analyseIngredients([use(unknown, 20)]).nutrients.carbs.unknown, [info.name]);
  assert.equal(analyseIngredients([use({ ...info, nutrients: { ...info.nutrients, polyols: 31 } }, 20)]), null);
  const adjusted = mix.buildIngredientRecipe(batch, { carbs: 3.5, scaleStep: 0.1, maxStrength: 1 }, [],
    [{ ingredient: info, unit: "g" }]);
  assert.equal(adjusted.recipe.details.rows[0].amount, 20);
  assert.equal(adjusted.carbsDifference, 0);
});

test("a replaced nutrient uses the entered label and untouched database values stay estimated", () => {
  assert.equal(typeof labels.enterLabelValue, "function");
  const syrup = ingredientById.get("maple-afcd");
  const entered = labels.enterLabelValue({ ...syrup, carbBasis: "declared" }, "carbs", 85);
  const nutrition = analyseIngredients([use(entered, 100)]);
  assert.equal(nutrition.nutrients.carbs.amount, 85);
  assert.equal(nutrition.nutrients.carbs.estimated, false);
  assert.equal(nutrition.nutrients.sodium.estimated, true);
});

test("replacing a database label clears the inherited split in either edit order", () => {
  const syrup = { ...ingredientById.get("maple-afcd"), carbBasis: "declared" };
  for (const fields of [[["sodium", 20], ["carbs", 75]], [["carbs", 75], ["sodium", 20]]]) {
    const updated = fields.reduce((item, [key, value]) => labels.enterLabelValue(item, key, value), syrup);
    const nutrition = analyseIngredients([use(updated, 100)]);
    assert.ok(nutrition, "the entered label is valid regardless of field order");
    assert.equal(nutrition.nutrients.carbs.amount, 75);
    assert.equal(nutrition.nutrients.sodium.amount, 20);
    assert.deepEqual(nutrition.composition, { glucose: 0, fructose: 0, unallocated: 75, complete: false });
  }
  const entered = labels.enterLabelValue({ ...syrup, glucose: 30, riderCompositionFields: ["glucose"] }, "carbs", 75);
  assert.deepEqual(analyseIngredients([use(entered, 100)]).composition,
    { glucose: 30, fructose: 0, unallocated: 45, complete: false });
});

test("checking a preset keeps citrate with an unresolved weight", () => {
  const preset = mix.recipeFor({
    kind: "drink", volume: 950, mode: "percent", amount: 8, ratio: "sugar",
    sodiumIngredient: "citrate", citrate: "unknown", sodiumRate: 500,
  });
  const edit = editFromRecipe(preset);
  const citrate = edit.rows.at(-1);
  assert.equal(citrate.ingredient.id, "citrate-unknown");
  assert.equal(citrate.amount, "");
  assert.equal(edit.sodiumPerLitre, "500");
  assert.equal(resolveRecipeEdit(edit, "drink", 950), null);
  citrate.amount = "1.78";
  const unknown = resolveRecipeEdit(edit, "drink", 950).recipe;
  assert.equal(unknown.carbs, 76);
  assert.deepEqual(unknown.details.nutrients.sodium.unknown, [citrate.ingredient.name]);
  citrate.ingredient = ingredientById.get("citrate-anhydrous");
  approx(resolveRecipeEdit(edit, "drink", 950).recipe.sodium, 475.794);
});

test("target matching subtracts known sodium and checks weighed amounts", () => {
  assert.equal(typeof mix.buildIngredientRecipe, "function", "the mix calculator must solve from chosen ingredients");
  const powder = label("Powder", { carbs: 36, sodium: 237 }, { basisAmount: 40 });
  const result = mix.buildIngredientRecipe({ kind: "drink", volume: 750 }, {
    carbs: 18, sodiumPerLitre: 500, scaleStep: 0.01,
  }, [use(powder, 20)], [{ ingredient: salt, unit: "g", max: 2 }]);
  approx(result.recipe.details.rows[1].amount, 0.65);
  approx(result.recipe.sodium, 374.21);
  approx(result.sodiumDifference, -0.79);

  const incomplete = mix.buildIngredientRecipe({ kind: "drink", volume: 750 }, {
    carbs: 18, sodiumPerLitre: 500, scaleStep: 0.01,
  }, [use(label("Unverified powder", { carbs: 18 }), 1)], [{ ingredient: salt, unit: "g", max: 2 }]);
  assert.equal(incomplete.recipe.details.rows.length, 1);
  assert.equal(incomplete.sodiumDifference, null);
  assert.match(incomplete.reasons.join(" "), /sodium.*unknown/i);
});

test("a sodium target considers verified fuel before using an unknown-sodium fallback", () => {
  const unknownFuel = label("Cheaper fuel", { carbs: 1 });
  const batch = { kind: "drink", volume: 750 };
  const targets = { carbs: 36, sodiumPerLitre: 500, scaleStep: 0.01 };
  const unknown = { ingredient: unknownFuel, unit: "g", cost: 0.01 };
  const verified = { ingredient: sucrose, unit: "g", cost: 0.02 };
  const addedSalt = { ingredient: salt, unit: "g", cost: 0.01 };
  const solved = mix.buildIngredientRecipe(batch, targets, [], [unknown, verified, addedSalt]);
  assert.deepEqual(solved.recipe.details.rows.map(row => [row.ingredient.id, row.amount]), [["Sucrose", 36], ["Salt", 0.95]]);
  assert.equal(solved.carbsDifference, 0);
  approx(solved.sodiumDifference, -1.27);

  const fallback = mix.buildIngredientRecipe(batch, targets, [], [unknown, { ...verified, max: 10 }, addedSalt]);
  assert.equal(fallback.recipe.carbs, 36);
  assert.equal(fallback.recipe.details.rows.some(row => row.ingredient === salt), false);
  assert.equal(fallback.sodiumDifference, null);
});

test("target matching explains the sodium from a dual-purpose ingredient", () => {
  const powder = ingredientById.get("sis-go-electrolyte-orange");
  const result = mix.buildIngredientRecipe({ kind: "drink", volume: 750 }, {
    carbs: 36, sodiumPerLitre: 500, scaleStep: 0.1,
  }, [use(salt, 375 / salt.nutrients.sodium)], [{ ingredient: powder, unit: "g", max: 40 }]);
  assert.equal(result.carbsDifference, 0);
  assert.equal(result.sodiumDifference, 237);
  assert.ok(result.reasons.some(reason => reason.includes(powder.name) && reason.includes("sodium")));
  const fixed = mix.buildIngredientRecipe({ kind: "drink", volume: 750 }, {
    carbs: 36, sodiumPerLitre: 500, scaleStep: 0.1,
  }, [use(salt, 400 / salt.nutrients.sodium)], [{ ingredient: sucrose, unit: "g" }]);
  approx(fixed.sodiumDifference, 25);
  assert.ok(fixed.reasons.some(reason => /fixed ingredients.*sodium/i.test(reason)));
});

test("target matching honours a drink cap, stock and whole-tablet limits", () => {
  assert.equal(typeof mix.buildIngredientRecipe, "function");
  const tablet = label("Tablet", { carbs: 0, sodium: 300 }, { basisUnit: "tablet", countOnly: true });
  const result = mix.buildIngredientRecipe({ kind: "drink", volume: 500 }, {
    carbs: 75, maxStrength: 8, sodiumPerLitre: 900, scaleStep: 0.1,
  }, [], [{ ingredient: sucrose, unit: "g", max: 100 }, { ingredient: tablet, unit: "tablet", max: 1 }]);
  approx(result.recipe.carbs, 40);
  assert.equal(result.carbsDifference, -35);
  assert.equal(result.recipe.sodium, 300);
  assert.equal(result.sodiumDifference, -150);

  const strict = mix.buildIngredientRecipe({ kind: "drink", volume: 500 }, {
    carbs: 30, ratio: 2, strictRatio: true, scaleStep: 0.01,
  }, [], [{ ingredient: sucrose, unit: "g", max: 100 }]);
  assert.match(strict.reasons.join(" "), /ratio/i);
});

test("a required ratio excludes additions with an unverified carb split", () => {
  const powder = ingredientById.get("sis-go-electrolyte-orange");
  const tablet = ingredientById.get("sis-go-hydro-berry-45g");
  const batch = { kind: "drink", volume: 750 };
  const targets = { carbs: 30, ratio: 2, strictRatio: true, sodiumPerLitre: 500, scaleStep: 0.1 };
  const incomplete = mix.buildIngredientRecipe(batch, targets, [use(powder, 10)],
    [{ ingredient: sucrose, unit: "g" }, { ingredient: salt, unit: "g" }]);
  assert.equal(incomplete.recipe.carbs, 9);
  assert.equal(incomplete.carbsDifference, -21);
  assert.equal(incomplete.recipe.details.composition.complete, false);
  assert.deepEqual(incomplete.recipe.details.rows.map(row => row.ingredient.id), [powder.id, salt.id]);
  assert.match(incomplete.reasons.join(" "), /cannot verify.*required.*ratio/i);

  const strict = mix.buildIngredientRecipe(batch, targets, [], [
    { ingredient: sucrose, unit: "g" }, { ingredient: maltodextrin, unit: "g" },
    { ingredient: tablet, unit: "tablet" }, { ingredient: salt, unit: "g" },
  ]);
  assert.equal(strict.recipe.details.rows.some(row => row.ingredient.id === tablet.id), false);
  assert.equal(strict.recipe.details.composition.complete, true);
  approx(strict.recipe.carbs, 30, 0.3);
  assert.equal(strict.recipe.details.composition.glucose, 2 * strict.recipe.details.composition.fructose);
});

test("a required ratio can add more than the carb target when stock permits it", () => {
  const fructose = ingredientById.get("fructose-pure");
  const glucose = ingredientById.get("glucose-anhydrous");
  const batch = { kind: "drink", volume: 750 };
  const targets = { carbs: 40, ratio: 2, strictRatio: true, scaleStep: 0.1 };
  for (const max of [100, undefined]) {
    const result = mix.buildIngredientRecipe(batch, targets, [use(fructose, 24)], [{ ingredient: glucose, unit: "g", max }]);
    assert.equal(result.recipe.details.rows[1]?.amount, 48);
    assert.equal(result.recipe.carbs, 72);
    assert.equal(result.carbsDifference, 32);
    assert.equal(result.recipe.details.composition.glucose / result.recipe.details.composition.fructose, 2);
  }
  const limited = mix.buildIngredientRecipe(batch, targets, [use(fructose, 24)], [{ ingredient: glucose, unit: "g", max: 47 }]);
  assert.equal(limited.recipe.details.rows.length, 1);
  assert.match(limited.reasons.join(" "), /cannot meet the strict ratio/);
});

test("citrus contributes known nutrients only at a manually entered amount", () => {
  const juice = { ...ingredientById.get("lemon-juice"), role: "custom", status: "partial_label",
    carbBasis: "declared", nutrients: { carbs: 8, sodium: 12 } };
  const batch = { kind: "drink", volume: 750 };
  const targets = { carbs: 32, scaleStep: 1 };
  const suggested = mix.buildIngredientRecipe(batch, targets, [], [{ ingredient: juice, unit: "mL", max: 600 }]);
  assert.equal(suggested.recipe.details.rows.length, 0);
  assert.equal(suggested.carbsDifference, -32);
  const mixed = mix.buildIngredientRecipe(batch, targets, [use(juice, 50)], [
    { ingredient: juice, unit: "mL", max: 600 }, { ingredient: sucrose, unit: "g" },
  ]);
  assert.deepEqual(mixed.recipe.details.rows.map(row => [row.ingredient.id, row.amount]), [["lemon-juice", 50], ["Sucrose", 28]]);
  assert.equal(mixed.recipe.carbs, 32);
  assert.equal(mixed.recipe.sodium, 6);
});

test("the sourced catalogue has stable IDs, supported bases and valid allocations", () => {
  assert.equal(ingredientCatalogue.length, 65);
  assert.equal(ingredientById.size, 65);
  for (const ingredient of ingredientCatalogue) {
    assert.match(ingredient.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.match(ingredient.source, /^https:\/\//, ingredient.id);
    assert.match(ingredient.sourceDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(ingredientUnits.includes(ingredient.basisUnit), ingredient.id);
    assert.ok(ingredient.basisAmount > 0, ingredient.id);
    assert.ok(analyseIngredients([use(ingredient, ingredient.basisAmount)]), ingredient.id);
  }
  assert.equal(ingredientById.get("sis-beta-fuel-80-au").nutrients.sodium, 0);
  assert.equal(ingredientById.get("maurten-gel-100").nutrients.sodium, undefined);
  assert.equal(ingredientById.get("precision-pf30-gel").nutrients.sodium, 0);
  assert.equal(ingredientById.get("precision-pf90-gel").nutrients.sodium, 0);
  assert.equal(ingredientById.get("precision-pf300-flow-gel").nutrients.sodium, 0);
  assert.equal(ingredientById.get("sis-go-isotonic-orange").nutrients.sodium, 10);
  assert.equal(ingredientById.get("sis-go-isotonic-orange-eu").nutrients.sodium, 4);
  const europeanGel = analyseIngredients([use(ingredientById.get("sis-go-isotonic-orange-eu"), 1)]);
  assert.equal(europeanGel.nutrients.sodium.estimated, true);
});

test("a strict drink strength cap needs known carb values before suggesting additions", () => {
  const unknown = label("No carb label", { sodium: 300 }, { basisUnit: "tablet", countOnly: true });
  const fixed = mix.buildIngredientRecipe({ kind: "drink", volume: 500 },
    { carbs: 40, maxStrength: 8, sodiumPerLitre: 600, scaleStep: 0.1 }, [use(unknown, 1)],
    [{ ingredient: sucrose, unit: "g" }]);
  assert.equal(fixed.recipe.details.rows.length, 1);
  assert.equal(fixed.carbsDifference, null);
  assert.match(fixed.reasons.join(" "), /cannot verify.*strength/i);

  const adjustable = mix.buildIngredientRecipe({ kind: "drink", volume: 500 },
    { carbs: 40, maxStrength: 8, sodiumPerLitre: 600, scaleStep: 0.1 }, [],
    [{ ingredient: sucrose, unit: "g" }, { ingredient: unknown, unit: "tablet" }]);
  assert.equal(adjustable.recipe.carbs, 40);
  assert.equal(adjustable.recipe.sodium, 0);
  assert.equal(adjustable.sodiumDifference, -300);
});

test("sourced ingredients reproduce hydrate, syrup and SiS variant reference cases", () => {
  const calculate = (id, amount) => mix.recipeFromIngredients({ kind: "drink", volume: 750 }, [
    use(ingredientById.get(id), amount),
  ]);
  approx(calculate("glucose-monohydrate", 49.5).carbs, 45);
  approx(calculate("maple-afcd", 67.3).details.composition.unallocated, 5.86);
  assert.equal(calculate("maple-afcd", 67.3).details.composition.complete, false);
  const blackcurrant = calculate("sis-go-electrolyte-blackcurrant", 20);
  const lime = calculate("sis-go-electrolyte-lemon-lime", 20);
  assert.deepEqual([blackcurrant.carbs, blackcurrant.sodium, lime.carbs, lime.sodium], [18, 118.5, 18, 119.5]);
});

test("the three-hour handoff reconciles mixed packed and planned totals", () => {
  const drinks = [
    mix.recipeFromIngredients({ kind: "drink", volume: 750 }, [use(sucrose, 45), use(salt, 375 / 393.4)]),
    mix.recipeFromIngredients({ kind: "drink", volume: 950 }, [use(sucrose, 76), use(salt, 475 / 393.4)]),
  ];
  const gel = mix.recipeFromIngredients({ kind: "gel", volume: 150, dose: 25 }, [
    use(sucrose, 60), use(maltodextrin, 30 / 0.9),
  ]);
  const ride = blankRide();
  ride.containers = [...drinks, gel].map((recipe, index) => ({
    id: String(index), kind: recipe.kind, fill: "drink", volume: recipe.volume,
    plannedMl: index === 2 ? "50" : String(recipe.volume / 2), ingredientRecipe: editFromRecipe(recipe),
  }));
  ride.containers.push({ id: "water", kind: "drink", fill: "water", volume: 450 });
  const pack = packRide(ride, 180, 500);
  assert.deepEqual(pack.issues, []);
  assert.deepEqual([pack.packed.carbs, pack.packed.fluid, pack.packed.sodium], [211, 2150, 850]);
  assert.deepEqual([pack.planned.carbs, pack.planned.fluid, pack.planned.sodium], [90.5, 1300, 425]);
});
