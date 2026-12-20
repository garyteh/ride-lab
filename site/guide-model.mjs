import { numeric, recipeFor } from "./mix.mjs";

const hoursAt = (distance, speed) => Math.round(distance / speed * 60);

export function estimateMinutes(distance, slowerPace, fasterPace) {
  if (![distance, slowerPace, fasterPace].every(value => Number.isFinite(value) && value > 0) ||
      slowerPace > fasterPace) return null;
  const low = hoursAt(distance, fasterPace);
  const high = hoursAt(distance, slowerPace);
  return low > 0 && Number.isSafeInteger(high) ? { low, high, middle: Math.round((low + high) / 2) } : null;
}

const enduranceRanges = { easy: [30, 40], steady: [40, 55], hard: [45, 60] };
const longRanges = { easy: [45, 55], steady: [55, 65], hard: [70, 80] };

export function guidance({ minutes, effort, temperature, humidity, fuelTarget, waterTarget }) {
  const hours = minutes / 60;
  const hasWeather = Number.isFinite(temperature);
  // These bands pick a starting point inside the published fluid range.
  const veryHot = temperature >= 30 && humidity >= 65;
  const warm = temperature >= 26 || (temperature >= 23 && humidity >= 70);
  const fuel = minutes < 45 ? [0, 0] : minutes < 75 ? [0, effort === "hard" ? 30 : 15] :
    minutes < 150 ? enduranceRanges[effort] : longRanges[effort];
  const water = veryHot ? [600, 800] : warm ? [500, 700] : hasWeather ? [400, 600] : [400, 800];
  const carbRate = fuelTarget ?? (fuel[0] + fuel[1]) / 2;
  const waterRate = waterTarget ?? (water[0] + water[1]) / 2;
  return { hours, fuel, water, carbRate, waterRate, veryHot, warm, hasWeather,
    carbs: Math.round(carbRate * hours), fluid: Math.round(waterRate * hours) };
}

export function standardRecipe(container) {
  const gel = container.kind === "gel";
  return recipeFor({
    kind: container.kind, volume: container.volume, mode: "percent", amount: gel ? container.volume * 0.6 : 6,
    ratio: "standard", sodiumRate: 0, citrate: "unknown", dose: Math.min(container.volume, 25),
  });
}

function planStart(bottles, gels, target, recipes, waterOnly) {
  const drinks = bottles.filter(bottle => !waterOnly.has(bottle.id));
  const fillOrder = [...drinks, ...bottles.filter(bottle => waterOnly.has(bottle.id))];
  let fluidLeft = target.fluid;
  let carbLeft = target.carbs;
  const portions = [];
  let hasPlainWater = false;
  for (const bottle of fillOrder) {
    const recipe = waterOnly.has(bottle.id) ? null : recipes[bottle.id] ?? standardRecipe(bottle);
    const carbUse = recipe?.carbs ? Math.max(0, carbLeft) * recipe.volume / recipe.carbs : 0;
    const amount = Math.min(bottle.volume, Math.max(fluidLeft, carbUse));
    const used = Math.ceil(amount);
    if (!used) {
      portions.push({ bottle, kind: "empty", used: 0, carbs: 0 });
      continue;
    }
    // A mixed bottle is made at its stated finished volume; the usage can be partial.
    const carbs = recipe ? recipe.carbs * (used / recipe.volume) : 0;
    portions.push({ bottle, used, carbs, recipe, kind: recipe ? "drink" : "water" });
    hasPlainWater ||= !recipe;
    fluidLeft -= used;
    carbLeft -= carbs;
  }

  const gelPortions = [];
  for (const bottle of gels) {
    const recipe = recipes[bottle.id] ?? standardRecipe(bottle);
    const doses = hasPlainWater && recipe.doseCarbs > 0 ? Math.max(0, Math.ceil(carbLeft / recipe.doseCarbs)) : 0;
    const used = Math.min(bottle.volume, doses * recipe.dose);
    if (!used) continue;
    const carbs = recipe.carbs * (used / recipe.volume);
    gelPortions.push({ bottle, kind: "gel", recipe, used, carbs, doses: used / recipe.dose });
    carbLeft -= carbs;
  }
  return [...portions, ...gelPortions];
}

function totals(portions) {
  return portions.reduce((sum, portion) => ({
    carbs: sum.carbs + portion.carbs,
    fluid: sum.fluid + (portion.kind === "gel" ? 0 : portion.used),
  }), { carbs: 0, fluid: 0 });
}

export function buildPacking(containers, advice, overrides, snackCarbs = 0, forceRefill = false) {
  const bottles = containers.filter(bottle => bottle.kind === "drink");
  const gels = containers.filter(bottle => bottle.kind === "gel");
  const target = { ...advice, carbs: Math.max(0, advice.carbs - snackCarbs) };
  const assignWater = [new Set(), ...bottles.map(bottle => new Set([bottle.id])), new Set(bottles.map(bottle => bottle.id))];
  const options = assignWater.map(water => {
    const portions = planStart(bottles, gels, target, overrides, water);
    const result = totals(portions);
    return { portions, ...result,
      rank: [Math.max(0, target.fluid - result.fluid), Math.max(0, target.carbs - result.carbs),
        -Number(portions.some(portion => portion.kind === "water")), Math.max(0, result.carbs - target.carbs)] };
  });
  options.sort((a, b) => {
    for (let i = 0; i < a.rank.length; i += 1) {
      if (Math.abs(a.rank[i] - b.rank[i]) > 0.001) return a.rank[i] - b.rank[i];
    }
    return 0;
  });

  const carry = options[0];
  const carbGap = Math.max(0, advice.carbs - carry.carbs - snackCarbs);
  const waterGap = Math.max(0, advice.fluid - carry.fluid);
  const refills = [];
  if ((advice.veryHot || forceRefill) && waterGap > 0) {
    let fluidLeft = waterGap;
    let carbLeft = carbGap;
    const possible = [...bottles].sort((a, b) => b.volume - a.volume);
    for (const bottle of possible) {
      if (fluidLeft <= 0) break;
      const recipe = overrides[bottle.id] ?? standardRecipe(bottle);
      const amount = Math.min(bottle.volume, fluidLeft);
      const mixed = carbLeft > 0.5 && recipe.carbs > 0 && amount === bottle.volume;
      const carbs = mixed ? recipe.carbs * amount / recipe.volume : 0;
      refills.push({ bottle, kind: mixed ? "drink" : "water", recipe: mixed ? recipe : null, used: amount, carbs });
      fluidLeft -= amount;
      carbLeft -= carbs;
    }
  }
  return { carry, carbGap, waterGap, refills, afterRefill: totals(refills) };
}

export function optionalNumber(value) {
  return value === "" ? null : numeric(value);
}
