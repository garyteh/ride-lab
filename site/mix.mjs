export const sodiumContent = { dihydrate: 234.5, anhydrous: 267.3 };
export const ratioLabels = { standard: "2:1", fructose: "1:0.8", sugar: "1:1" };
const sugarShare = { standard: 2 / 3, fructose: 8 / 9, sugar: 1 };
const epsilon = 1e-8;

export function numeric(value) {
  if (value === "" || value == null) return NaN;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : NaN;
}

export function recipeFor(input) {
  const volume = numeric(input.volume);
  const amount = numeric(input.amount);
  const gel = input.kind === "gel";
  const dose = gel ? numeric(input.dose) : null;
  const sodiumRate = gel ? 0 : numeric(input.sodiumRate);
  const sugarFraction = sugarShare[input.ratio];
  if (!(volume > 0) || !Number.isFinite(amount) || !Number.isFinite(sodiumRate) ||
      sugarFraction == null || (gel && (!(dose > 0) || dose > volume))) return null;

  const carbs = gel || input.mode === "grams" ? amount : volume * amount / 100;
  const concentration = carbs * 100 / volume;
  const sodium = sodiumRate * (volume / 1000);
  const doseCarbs = gel ? carbs * (dose / volume) : null;
  if (![carbs, concentration, sodium, doseCarbs ?? 0].every(Number.isFinite)) return null;

  const sugar = carbs * sugarFraction;
  const mgPerGram = sodiumContent[input.citrate];
  return {
    kind: input.kind, volume, ratio: input.ratio, carbs, concentration, sugar,
    maltodextrin: carbs - sugar, sodiumRate, sodium, dose, doseCarbs,
    citrate: gel ? null : input.citrate,
    citrateGrams: gel ? null : mgPerGram ? sodium / mgPerGram : null,
  };
}

export function portionVolume(recipe, amount) {
  return recipe.kind === "gel" ? amount * recipe.dose : amount;
}

export function rideSettings(ride) {
  const hours = numeric(ride.hours);
  const minutes = numeric(ride.minutes);
  const seconds = numeric(ride.seconds);
  const duration = hours + minutes / 60 + seconds / 3600;
  const carbRate = numeric(ride.carbRate);
  const fluidGoal = ride.fluidTarget === "" ? null : numeric(ride.fluidTarget);
  const food = numeric(ride.food);
  const carbGoal = duration * carbRate;
  if (![hours, minutes, seconds].every(Number.isInteger) || !(duration > 0) ||
      minutes >= 60 || seconds >= 60 || !Number.isFinite(carbGoal) ||
      !Number.isFinite(fluidGoal ?? 0) || !Number.isFinite(food)) return null;
  return { duration, carbGoal, fluidGoal, food };
}

export function summarize(items, settings, startWater, refillWater, refillAvailable) {
  const totals = {
    packedCarbs: settings.food, carbs: settings.food, sodium: 0, sodiumIsTarget: false,
    drink: 0, gel: 0, beverage: startWater + refillWater, warnings: [],
  };
  let freeWaterCapacity = 0;
  let refillCapacity = 0;

  for (const item of items) {
    const { recipe, available, packed, amount } = item;
    const used = portionVolume(recipe, amount);
    if (!Number.isSafeInteger(available) || !Number.isSafeInteger(packed) ||
        !Number.isFinite(used) || Math.min(available, packed, used) < 0) {
      totals.warnings.push("Enter valid container counts and portions.");
      continue;
    }
    const supply = packed * recipe.volume;
    if (packed > available) totals.warnings.push(`Packing ${packed} exceeds the ${available} available for the ${recipe.volume} mL ${recipe.kind}.`);
    if (used > supply + epsilon) totals.warnings.push(`Planned use exceeds packed supply for the ${recipe.volume} mL ${recipe.kind}.`);
    totals.packedCarbs += recipe.carbs * packed;
    totals.carbs += recipe.carbs * (used / recipe.volume);

    if (recipe.kind === "gel") {
      totals.gel += used;
    } else {
      totals.drink += used;
      totals.beverage += used;
      totals.sodium += recipe.sodium * (used / recipe.volume);
      totals.sodiumIsTarget ||= used > 0 && recipe.sodium > 0 && recipe.citrateGrams == null;
      freeWaterCapacity += Math.max(0, available - packed) * recipe.volume;
      refillCapacity += available * recipe.volume;
    }
  }

  if (startWater > freeWaterCapacity + epsilon) totals.warnings.push("Plain water at the start exceeds the room in your spare drink bottles.");
  if (refillWater > 0 && !refillAvailable) totals.warnings.push("A water refill is planned. Turn on refill availability or remove the refill.");
  if (refillWater > refillCapacity + epsilon) totals.warnings.push("Water at the refill exceeds your total drink bottle capacity.");
  return totals;
}

function allocateGel(items, target) {
  const gels = items.filter(item => item.recipe.kind === "gel" && item.recipe.carbs > 0)
    .sort((a, b) => b.recipe.doseCarbs - a.recipe.doseCarbs);
  const portions = new Map();
  let remaining = target;
  for (const item of gels) {
    if (remaining <= epsilon) break;
    const { recipe, available, id } = item;
    const use = Math.min(available * recipe.volume,
      Math.ceil((remaining - epsilon) / recipe.doseCarbs) * recipe.dose);
    portions.set(id, { packed: Math.ceil((use - epsilon) / recipe.volume), amount: use / recipe.dose });
    remaining -= recipe.carbs * use / recipe.volume;
  }
  return portions;
}

function waterBottles(items, startWater, refillWater) {
  const unused = items.filter(item => item.recipe.kind === "drink")
    .sort((a, b) => b.recipe.volume - a.recipe.volume);
  const filled = [];
  const empty = [];
  let remainingWater = startWater;
  let refillCapacity = unused.reduce((sum, item) => sum + item.packed * item.recipe.volume, 0);
  for (const { id, recipe, available, packed } of unused) {
    const count = Math.max(0, Math.min(available - packed, Math.ceil((remainingWater - epsilon) / recipe.volume)));
    if (count > 0) filled.push({ id, count, volume: recipe.volume });
    remainingWater -= count * recipe.volume;
    refillCapacity += count * recipe.volume;
  }
  for (const { id, recipe, available, packed } of unused) {
    if (refillCapacity + epsilon >= refillWater) break;
    const used = filled.find(bottle => bottle.id === id)?.count ?? 0;
    const count = Math.min(available - packed - used, Math.ceil((refillWater - refillCapacity) / recipe.volume));
    if (count > 0) empty.push({ count, volume: recipe.volume });
    refillCapacity += count * recipe.volume;
  }
  return { filled, empty };
}

function rankBefore(a, b) {
  if (!b) return true;
  for (const [i, value] of a.rank.entries()) {
    if (Math.abs(value - b.rank[i]) > epsilon) return value < b.rank[i];
  }
  return false;
}

export function suggest(items, settings, refillAvailable) {
  const drinks = items.filter(item => item.recipe.kind === "drink");
  const capacity = drinks.reduce((sum, { available, recipe }) => sum + available * recipe.volume, 0);
  const best = new Map();
  const counts = new Map();
  const maxLayouts = 25000;
  let layouts = 0;

  function consider(drinkCarbs, drinkVolume) {
    layouts += 1;
    const gels = allocateGel(items, settings.carbGoal - settings.food - drinkCarbs);
    const portions = items.map(item => {
      const packed = counts.get(item.id) ?? 0;
      return { ...item, packed, amount: packed * item.recipe.volume, ...gels.get(item.id) };
    });
    const extraFluid = Math.max(0, (settings.fluidGoal ?? 0) - drinkVolume);
    const spare = capacity - drinkVolume;
    const carryWater = Math.min(extraFluid, spare);
    const waterPlans = [{ startWater: carryWater, refillWater: 0 }];
    if (refillAvailable && extraFluid > epsilon && capacity > 0) {
      const refillWater = Math.min(extraFluid, capacity);
      waterPlans.push({ startWater: Math.min(extraFluid - refillWater, spare), refillWater });
    }

    for (const { startWater, refillWater } of waterPlans) {
      const totals = summarize(portions, settings, startWater, refillWater, refillAvailable);
      const waterContainers = waterBottles(portions, startWater, refillWater);
      const bottles = portions.filter(item => item.recipe.kind === "drink")
        .reduce((sum, item) => sum + item.packed, waterContainers.filled.reduce((sum, bottle) => sum + bottle.count, 0));
      const carbGap = Math.max(0, settings.carbGoal - totals.carbs);
      const fluidGap = Math.max(0, (settings.fluidGoal ?? 0) - totals.beverage);
      const excess = Math.max(0, totals.carbs - settings.carbGoal);
      const key = refillWater > epsilon ? "refill" : "carry";
      const gelsUsed = totals.gel;
      const rank = [carbGap, fluidGap, excess, bottles, gelsUsed, totals.beverage];
      const candidate = { key, portions, startWater, refillWater, totals, bottles, waterContainers, rank,
        feasible: carbGap <= epsilon && fluidGap <= epsilon };
      if (rankBefore(candidate, best.get(key))) best.set(key, candidate);
    }
  }

  function visit(index, carbs, volume) {
    if (layouts >= maxLayouts) return;
    const item = drinks[index];
    if (!item) {
      consider(carbs, volume);
      return;
    }
    const { recipe, available, id } = item;
    const toFuel = recipe.carbs > 0 ? Math.ceil((settings.carbGoal - settings.food - carbs) / recipe.carbs) : 0;
    const toDrink = Math.ceil(((settings.fluidGoal ?? 0) - volume) / recipe.volume);
    const limit = Math.min(available, Math.max(0, toFuel, toDrink));
    for (let count = 0; count <= limit && layouts < maxLayouts; count += 1) {
      counts.set(id, count);
      visit(index + 1, carbs + count * recipe.carbs, volume + count * recipe.volume);
    }
    counts.delete(id);
  }

  visit(0, 0, 0);
  const options = [...best.values()];
  const feasible = options.filter(option => option.feasible);
  return { options: feasible.length ? feasible : options, limited: layouts >= maxLayouts };
}
