import solver from "javascript-lp-solver";
import type { Model, SolveResult } from "javascript-lp-solver";
import { isManualIngredient } from "./ingredient-catalogue.ts";
import { availableCarbs, basisMultiplier, ingredientAllocation } from "./ingredients.ts";
import type { AdjustableIngredient, IngredientAmount, IngredientAnalysis } from "./ingredients.ts";

export interface BatchTargets {
  carbs: number;
  sodiumPerLitre?: number;
  maxStrength?: number;
  ratio?: number;
  strictRatio?: boolean;
  scaleStep: number;
}

export function solveBatch(
  base: IngredientAnalysis,
  allowed: AdjustableIngredient[],
  targets: BatchTargets,
  sodium: number | null,
  carbLimit: number | null,
): IngredientAmount[] | null {
  const model: Model = {
    optimize: "gap", opType: "min", constraints: {}, variables: {}, ints: {},
    options: { timeout: 100 },
  };
  const variables: Array<{ key: string; item: AdjustableIngredient; step: number; stock: number | null }> = [];

  function gap(name: string, amount: number, target: number, denominator: number, strict = false) {
    model.constraints[name] = { equal: target - amount };
    if (strict) return;
    model.variables[`${name}-short`] = { [name]: 1, gap: 1 / denominator };
    model.variables[`${name}-over`] = { [name]: -1, gap: 1 / denominator };
  }

  gap("carbs", base.nutrients.carbs.amount, targets.carbs, Math.max(1, targets.carbs));
  if (sodium != null) gap("sodium", base.nutrients.sodium.amount, sodium, Math.max(1, sodium));
  if (carbLimit != null) model.constraints.strength = { max: Math.max(0, carbLimit - base.nutrients.carbs.amount) };
  const ratio = targets.ratio;
  if (ratio != null) gap("blend", base.composition.glucose - ratio * base.composition.fructose,
    0, Math.max(1, targets.carbs), targets.strictRatio);

  for (const item of allowed) {
    const { ingredient, unit, max, cost } = item;
    if (!ingredient || isManualIngredient(ingredient)) continue;
    const perUnit = basisMultiplier(ingredient, 1, unit);
    if (perUnit == null || perUnit <= 0 || !Number.isFinite(perUnit)) return null;
    const step = ingredient.countOnly || unit === "tablet" ? 1 : targets.scaleStep;
    const multiplier = perUnit * step;
    const carbs = availableCarbs(ingredient);
    const sodiumContent = ingredient.nutrients.sodium;
    if (carbs != null && (!Number.isFinite(carbs) || carbs < 0)) return null;
    if (carbLimit != null && carbs == null) continue;
    if (!(carbs && carbs > 0) && !(sodium != null && sodiumContent && sodiumContent > 0)) continue;
    const { glucose, fructose } = ingredientAllocation(ingredient);
    if (ratio != null && targets.strictRatio &&
        (carbs == null || Math.abs(carbs - glucose - fructose) > 0.001)) continue;
    const stock = max == null ? null : Math.floor(max / step + 1e-8);
    if ((stock != null && (!Number.isSafeInteger(stock) || stock < 0)) ||
        (cost != null && (!Number.isFinite(cost) || cost < 0))) return null;
    const key = `ingredient-${variables.length}`;
    if (stock != null) model.constraints[key] = { max: stock };
    model.variables[key] = { [key]: 1, carbs: (carbs ?? 0) * multiplier, cost: (cost ?? 0) * step };
    if (sodium != null) model.variables[key].sodium = (sodiumContent ?? 0) * multiplier;
    if (carbLimit != null) model.variables[key].strength = model.variables[key].carbs;
    if (ratio != null) model.variables[key].blend = (glucose - ratio * fructose) * multiplier;
    model.ints![key] = 1;
    variables.push({ key, item, step, stock });
  }
  if (!variables.length) return [];

  const solution = solver.Solve(model) as SolveResult;
  if (!solution.feasible || solution.isIntegral === false || !Number.isFinite(solution.result)) return null;
  let chosen = solution;
  if (variables.every(({ item }) => item.cost != null) && variables.some(({ item }) => item.cost! > 0)) {
    const lowerCost = solver.Solve({
      ...model, optimize: "cost", constraints: { ...model.constraints, gap: { max: solution.result + 1e-8 } },
    }) as SolveResult;
    if (lowerCost.feasible && lowerCost.isIntegral !== false) chosen = lowerCost;
  }
  const result: IngredientAmount[] = [];
  for (const { key, item, step, stock } of variables) {
    const count = Number(chosen[key] ?? 0);
    if (!Number.isFinite(count) || Math.abs(count - Math.round(count)) > 1e-5 ||
        !Number.isSafeInteger(Math.round(count)) || Math.round(count) < 0 ||
        (stock != null && Math.round(count) > stock)) return null;
    if (Math.round(count) > 0) {
      result.push({ ingredient: item.ingredient, unit: item.unit, amount: Number((Math.round(count) * step).toPrecision(12)) });
    }
  }
  return result;
}
