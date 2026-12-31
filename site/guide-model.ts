import { numeric, recipeFor } from "./mix.ts";
import type { MixKind, Recipe } from "./mix.ts";

export type Effort = "easy" | "steady" | "hard";
export interface Container { id: string; kind: MixKind; volume: number }
export type RecipeOverrides = Record<string, Recipe>;
export interface Portion {
  bottle: Container;
  used: number;
  carbs: number;
  kind: "empty" | "drink" | "water" | "gel";
  recipe?: Recipe | null;
  doses?: number;
}

export type FtpUnit = "watts" | "wattsPerKg";
export const defaultRiderKg = 75;
export const effortPercent = { easy: [50, 60], steady: [60, 75], hard: [75, 85] } as const;

// Steady-state drag, rolling resistance and climbing from Martin et al. (1998).
// https://pubmed.ncbi.nlm.nih.gov/28121252/
// Presets describe a solo rider on paved roads in calm air.
const airDrag = 0.5 * 1.225 * 0.32; // Air density (kg/m³) and drag area (m²).
const rollingResistance = 0.005;
const drivetrainEfficiency = 0.97;
const bikeAndGearKg = 10;

function speedAtPower(watts: number, resistanceNewtons: number) {
  const wheelWatts = watts * drivetrainEfficiency;
  let low = 0;
  let high = Math.cbrt(wheelWatts / airDrag);
  for (let step = 0; step < 48; step += 1) {
    const speed = (low + high) / 2;
    const requiredWatts = (airDrag * speed ** 2 + resistanceNewtons) * speed;
    if (requiredWatts > wheelWatts) high = speed;
    else low = speed;
  }
  return (low + high) / 2;
}

export function estimateMinutes({ distanceKm, ascentM, effort, ftp, ftpUnit, riderKg, plannedWatts }: {
  distanceKm: number; ascentM: number; effort: Effort; ftp: number; ftpUnit: FtpUnit; riderKg?: number | null;
  plannedWatts?: number;
}) {
  const distanceM = distanceKm * 1000;
  if (![distanceM, ascentM, plannedWatts ?? ftp].every(Number.isFinite) || distanceM <= 0 ||
      ascentM < 0 || ascentM >= distanceM || (plannedWatts ?? ftp) <= 0 ||
      (riderKg != null && (!Number.isFinite(riderKg) || riderKg <= 0)) ||
      (plannedWatts == null && ftpUnit === "wattsPerKg" && riderKg == null)) return null;

  const weight = riderKg ?? defaultRiderKg;
  const ftpWatts = plannedWatts ?? (ftpUnit === "wattsPerKg" ? ftp * weight : ftp);
  if (!Number.isFinite(ftpWatts) || ftpWatts <= 0) return null;

  // Spread the work of climbing over the route because the elevation profile is unknown.
  const resistance = (weight + bikeAndGearKg) * 9.81 * (rollingResistance + ascentM / distanceM);
  if (plannedWatts != null) {
    const minute = Math.max(1, Math.round(distanceM / speedAtPower(plannedWatts, resistance) / 60));
    return Number.isSafeInteger(minute) ? { low: minute, high: minute, middle: minute } : null;
  }
  const [easier, harder] = effortPercent[effort];
  const faster = distanceM / speedAtPower(ftpWatts * (harder / 100), resistance) / 60;
  const slower = distanceM / speedAtPower(ftpWatts * (easier / 100), resistance) / 60;
  const rounding = faster < 20 ? 1 : 5;
  const low = Math.max(1, Math.floor(faster / rounding) * rounding);
  const high = Math.ceil(slower / rounding) * rounding;
  if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || high < low) return null;

  const middle = Math.max(low, Math.round((faster + slower) / (2 * rounding)) * rounding);
  return { low, high, middle };
}

export function estimateAtSpeed(distanceKm: number, speedKmh: number) {
  if (!(distanceKm > 0) || !(speedKmh > 0)) return null;
  const minutes = Math.max(1, Math.round(distanceKm * 60 / speedKmh));
  return Number.isSafeInteger(minutes) ? { low: minutes, high: minutes, middle: minutes } : null;
}

const enduranceRanges = { easy: [30, 40], steady: [40, 55], hard: [45, 60] };
const longRanges = { easy: [45, 55], steady: [55, 65], hard: [70, 80] };
export const adjustmentFactors = { less: 0.85, estimate: 1, more: 1.15 };
export type Adjustment = keyof typeof adjustmentFactors;

export function adjustedRate(base: number, choice: Adjustment, precision: number) {
  const scale = 10 ** precision;
  return Math.round(base * adjustmentFactors[choice] * scale) / scale;
}

export function guidance({ minutes, intakeMinutes = minutes, effort, temperature, humidity, fuelTarget, waterTarget, tolerance, legacy = false,
  fuelAdjustment = "estimate", waterAdjustment = "estimate" }: {
  minutes: number; effort: Effort; temperature: number | null; humidity: number | null;
  fuelTarget: number | null; waterTarget: number | null;
  fuelAdjustment?: Adjustment; waterAdjustment?: Adjustment;
  intakeMinutes?: number; tolerance?: number; legacy?: boolean;
}) {
  const hours = intakeMinutes / 60;
  const hasWeather = Number.isFinite(temperature);
  // These bands pick a starting point inside the published fluid range.
  const veryHot = temperature != null && temperature >= 30 && (humidity ?? 0) >= 65;
  const warm = temperature != null && temperature >= 26 || (temperature != null && temperature >= 23 && (humidity ?? 0) >= 70);
  const fuel = minutes < 45 ? [0, 0] : minutes < (legacy ? 75 : 60) ? [0, effort === "hard" ? 30 : 15] :
    minutes < 150 ? enduranceRanges[effort] : longRanges[effort];
  const water = veryHot ? [600, 800] : warm ? [500, 700] : hasWeather ? [400, 600] : [400, 800];
  const initialCarbRate = (fuel[0] + fuel[1]) / 2;
  const initialWaterRate = (water[0] + water[1]) / 2;
  const carbRate = fuelTarget ?? Math.min(tolerance ?? 90, adjustedRate(initialCarbRate, fuelAdjustment, 1));
  const waterRate = waterTarget ?? adjustedRate(initialWaterRate, waterAdjustment, 0);
  return { hours, fuel, water, carbRate, waterRate, initialCarbRate, initialWaterRate, veryHot, warm, hasWeather,
    carbs: Math.round(carbRate * hours), fluid: Math.round(waterRate * hours) };
}

export function sweatEstimate({ beforeKg, afterKg, drunkMl, urineMl, minutes }: {
  beforeKg: number; afterKg: number; drunkMl: number; urineMl: number; minutes: number;
}) {
  if (![beforeKg, afterKg, drunkMl, urineMl, minutes].every(Number.isFinite) ||
      beforeKg <= 0 || afterKg <= 0 || drunkMl < 0 || urineMl < 0 || minutes <= 0) return null;
  const loss = (beforeKg - afterKg) * 1000 + drunkMl - urineMl;
  if (loss < 0) return null;
  const rate = loss * 60 / minutes;
  return Number.isFinite(rate) ? { rate, massChangePercent: (beforeKg - afterKg) * 100 / beforeKg } : null;
}

interface GelProduct {
  name: string;
  carbs: number;
  sodium?: number;
  caffeine?: number;
  source: string;
}

export const gelProducts: Record<string, GelProduct> = {
  // When a label lists salt, sodium is approximately salt weight divided by 2.5.
  "sis-go": { name: "SiS GO Isotonic · Orange", carbs: 22, sodium: 4, caffeine: 0,
    source: "https://www.scienceinsport.com/shop-sis/all-products/race-packs/10km-bundle" },
  "sis-beta": { name: "SiS BETA Fuel · Orange", carbs: 40, sodium: 12,
    source: "https://www.scienceinsport.com/shop-sis/go-range/go-gels/beta-fuel-gel-pack" },
  "maurten-100": { name: "Maurten Gel 100", carbs: 25, sodium: 20, caffeine: 0,
    source: "https://www.maurten.com/products/us/gel-100-box" },
  "maurten-160": { name: "Maurten Gel 160", carbs: 40, sodium: 32, source: "https://www.maurten.com/products/gel-160" },
  "pf-30": { name: "Precision PF 30", carbs: 30, sodium: 0, caffeine: 0,
    // https://www.precisionhydration.com/performance-advice/nutrition/how-to-choose-energy-format-gels-chews-bars-drinks/
    source: "https://www.precisionhydration.com/products/pf-30-gel/" },
};

export function packagedFuel(id: string, quantity: number, customCarbs: number | null) {
  const product = Object.hasOwn(gelProducts, id) ? gelProducts[id] : undefined;
  const servingCarbs = id === "custom" ? customCarbs : product?.carbs;
  if (servingCarbs == null || !Number.isFinite(servingCarbs) || servingCarbs <= 0 ||
      !Number.isSafeInteger(quantity) || quantity <= 0) return null;
  const carbs = servingCarbs * quantity;
  if (!Number.isFinite(carbs)) return null;
  return { name: product?.name ?? "Custom gel or snack", quantity, carbs, fluid: 0 };
}

export function standardRecipe(container: Container) {
  const gel = container.kind === "gel";
  return recipeFor({
    kind: container.kind, volume: container.volume, mode: "percent", amount: gel ? container.volume * 0.6 : 6,
    ratio: "standard", sodiumRate: 0, citrate: "unknown", dose: Math.min(container.volume, 25),
  })!;
}

function planStart(bottles: Container[], gels: Container[], target: RideAdvice, recipes: RecipeOverrides, waterOnly: Set<string>) {
  const drinks = bottles.filter(bottle => !waterOnly.has(bottle.id));
  const fillOrder = [...drinks, ...bottles.filter(bottle => waterOnly.has(bottle.id))];
  let fluidLeft = target.fluid;
  let carbLeft = target.carbs;
  const portions: Portion[] = [];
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

  const gelPortions: Portion[] = [];
  for (const bottle of gels) {
    const recipe = recipes[bottle.id] ?? standardRecipe(bottle);
    if (recipe.dose == null || recipe.doseCarbs == null) continue;
    const doses = hasPlainWater && recipe.doseCarbs > 0 ? Math.max(0, Math.ceil(carbLeft / recipe.doseCarbs)) : 0;
    const used = Math.min(bottle.volume, doses * recipe.dose);
    if (!used) continue;
    const carbs = recipe.carbs * (used / recipe.volume);
    gelPortions.push({ bottle, kind: "gel", recipe, used, carbs, doses: used / recipe.dose });
    carbLeft -= carbs;
  }
  return [...portions, ...gelPortions];
}

function totals(portions: Portion[]) {
  return portions.reduce((sum, portion) => ({
    carbs: sum.carbs + portion.carbs,
    fluid: sum.fluid + (portion.kind === "gel" ? 0 : portion.used),
  }), { carbs: 0, fluid: 0 });
}

export function buildPacking(containers: Container[], advice: RideAdvice, overrides: RecipeOverrides, extraCarbs = 0, forceRefill = false) {
  const bottles = containers.filter(bottle => bottle.kind === "drink");
  const gels = containers.filter(bottle => bottle.kind === "gel");
  const target = { ...advice, carbs: Math.max(0, advice.carbs - extraCarbs) };
  const assignWater = [new Set<string>(), ...bottles.map(bottle => new Set([bottle.id])), new Set(bottles.map(bottle => bottle.id))];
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
  const carbGap = Math.max(0, advice.carbs - carry.carbs - extraCarbs);
  const waterGap = Math.max(0, advice.fluid - carry.fluid);
  const refills: Portion[] = [];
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

export function optionalNumber(value: string) {
  return value === "" ? null : numeric(value);
}

export type RideAdvice = ReturnType<typeof guidance>;
export type Packing = ReturnType<typeof buildPacking>;
