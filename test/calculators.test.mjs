import assert from "node:assert/strict";
import test from "node:test";
import { conditionsFor } from "../site/forecast.ts";
import { buildPacking, estimateMinutes, guidance } from "../site/guide-model.ts";
import { recipeFor } from "../site/mix.ts";

test("a 150 mL flask yields six 15 g doses", () => {
  const gel = recipeFor({ kind: "gel", volume: 150, amount: 90, ratio: "standard", dose: 25 });
  assert.deepEqual([gel.sugar, gel.maltodextrin, gel.doseCarbs], [60, 30, 15]);
  assert.equal(recipeFor({ kind: "gel", volume: 150, amount: 90, ratio: "standard", dose: 151 }), null);
});

test("an 8% drink keeps sodium and citrate powder separate", () => {
  const input = { kind: "drink", volume: 750, amount: 8, mode: "percent", ratio: "standard", sodiumRate: 500 };
  const drink = recipeFor({ ...input, citrate: "dihydrate" });
  assert.equal(drink.carbs, 60);
  assert.equal(drink.sodium, 375);
  assert.ok(Math.abs(drink.citrateGrams - 1.599) < 0.001);
  assert.equal(recipeFor({ ...input, citrate: "unknown" }).citrateGrams, null);
});

test("ride time stays editable and is estimated from a valid pace range", () => {
  assert.deepEqual(estimateMinutes(60, 20, 30), { low: 120, high: 180, middle: 150 });
  assert.equal(estimateMinutes(60, 30, 20), null);
});

test("hot weather suggests extra water and never counts gel as fluid", () => {
  const advice = guidance({ minutes: 120, effort: "steady", temperature: 32, humidity: 70, fuelTarget: 50, waterTarget: 700 });
  const packing = buildPacking([
    { id: "bottle", kind: "drink", volume: 750 },
    { id: "flask", kind: "gel", volume: 150 },
  ], advice, {});
  assert.equal(packing.carry.fluid, 750);
  assert.equal(packing.waterGap, 650);
  assert.equal(packing.afterRefill.fluid, 650);

  const withGel = buildPacking([
    { id: "bottle", kind: "drink", volume: 750 },
    { id: "flask", kind: "gel", volume: 150 },
  ], { ...advice, fluid: 750, carbs: 80 }, {});
  assert.equal(withGel.carry.portions.some(portion => portion.kind === "gel"), true);
  assert.equal(withGel.carry.fluid, 750);
});

test("a forecast uses the hour with the highest apparent temperature across midnight", () => {
  const first = Date.UTC(2026, 0, 1, 23) / 1000;
  const data = {
    timezone: "UTC",
    hourly: {
      time: [first, first + 3600],
      temperature_2m: [28, 27],
      relative_humidity_2m: [50, 80],
      apparent_temperature: [29, 32],
    },
  };
  const forecast = conditionsFor(data, "2026-01-01T23:30", 60);
  assert.equal(forecast.temperature, 27);
  assert.equal(forecast.humidity, 80);
  assert.equal(forecast.until, "2026-01-02T00:30");
  assert.throws(() => conditionsFor(data, "2026-01-01T23:30", 120), /cover the whole ride/);
});

test("drink recipes convert total grams and keep carb totals across blends", () => {
  const input = { kind: "drink", volume: "500", amount: "45", mode: "grams", sodiumRate: "600", citrate: "anhydrous" };
  const fructose = recipeFor({ ...input, ratio: "fructose" });
  assert.equal(fructose.concentration, 9);
  assert.deepEqual([fructose.sugar, fructose.maltodextrin], [40, 5]);
  assert.equal(fructose.sodium, 300);
  assert.ok(Math.abs(fructose.citrateGrams - 1.1223) < 0.0001);
  const sugar = recipeFor({ ...input, ratio: "sugar" });
  assert.deepEqual([sugar.carbs, sugar.sugar, sugar.maltodextrin], [45, 45, 0]);
});

test("recipes accept zero targets and reject missing, negative and overflowing inputs", () => {
  const drink = { kind: "drink", volume: 500, amount: 0, mode: "percent", ratio: "standard", sodiumRate: 0 };
  assert.deepEqual([recipeFor(drink).carbs, recipeFor(drink).sodium], [0, 0]);
  for (const patch of [
    { volume: 0 }, { volume: "" }, { amount: -1 }, { amount: "" },
    { sodiumRate: -1 }, { sodiumRate: "" }, { amount: Number.MAX_VALUE },
  ]) {
    assert.equal(recipeFor({ ...drink, ...patch }), null, JSON.stringify(patch));
  }
  const gel = { ...drink, kind: "gel", volume: 30, dose: 30, amount: 18, sodiumRate: 600, citrate: "dihydrate" };
  const recipe = recipeFor(gel);
  assert.deepEqual([recipe.doseCarbs, recipe.sodium, recipe.citrateGrams], [18, 0, null]);
  assert.equal(recipeFor({ ...gel, dose: 0 }), null);
});

test("fuel guidance changes at the duration thresholds and with effort", () => {
  const input = { temperature: null, humidity: null, fuelTarget: null, waterTarget: null };
  const cases = [
    [44, "hard", [0, 0]], [45, "steady", [0, 15]], [74, "hard", [0, 30]],
    [75, "easy", [30, 40]], [75, "steady", [40, 55]], [149, "hard", [45, 60]],
    [150, "easy", [45, 55]], [150, "steady", [55, 65]], [150, "hard", [70, 80]],
  ];
  for (const [minutes, effort, fuel] of cases) {
    assert.deepEqual(guidance({ ...input, minutes, effort }).fuel, fuel, `${minutes} min, ${effort}`);
  }
});

test("fluid guidance distinguishes unknown, cool, warm and very hot conditions", () => {
  const input = { minutes: 90, effort: "easy", fuelTarget: null, waterTarget: null };
  for (const [temperature, humidity, water, veryHot] of [
    [null, null, [400, 800], false], [22, 95, [400, 600], false],
    [23, 70, [500, 700], false], [26, null, [500, 700], false],
    [30, 64, [500, 700], false], [30, 65, [600, 800], true],
  ]) {
    const advice = guidance({ ...input, temperature, humidity });
    assert.deepEqual(advice.water, water);
    assert.equal(advice.veryHot, veryHot);
    assert.equal(advice.hasWeather, temperature !== null);
  }
  const custom = guidance({ ...input, temperature: 32, humidity: 80, fuelTarget: 0, waterTarget: 450 });
  assert.deepEqual([custom.carbs, custom.fluid], [0, 675]);
});

const coolRide = {
  minutes: 60, effort: "steady", temperature: 20, humidity: 50, fuelTarget: null, waterTarget: null,
};

test("packing distinguishes the full recipe from the portion consumed", () => {
  const bottle = { kind: "drink", id: "bottle", volume: 750 };
  const recipe = recipeFor({ ...bottle, amount: 90, mode: "grams", ratio: "standard", sodiumRate: 0 });
  const advice = guidance({ ...coolRide, waterTarget: 500, fuelTarget: 60 });
  const result = buildPacking([bottle], advice, { bottle: recipe });
  const [portion] = result.carry.portions;
  assert.deepEqual([portion.kind, portion.recipe.volume, portion.recipe.carbs], ["drink", 750, 90]);
  assert.deepEqual([portion.used, portion.carbs, result.waterGap, result.carbGap], [500, 60, 0, 0]);
});

test("snacks reduce planned mix carbs and gel requires a water bottle", () => {
  const flask = { kind: "gel", id: "gel", volume: 150 };
  const bottle = { kind: "drink", id: "drink", volume: 500 };
  const advice = guidance({ ...coolRide, waterTarget: 500, fuelTarget: 55 });
  const gelOnly = buildPacking([flask], advice, {});
  assert.deepEqual([gelOnly.carry.fluid, gelOnly.carry.carbs, gelOnly.carbGap], [0, 0, 55]);
  const result = buildPacking([bottle, flask], advice, {}, 25);
  assert.deepEqual(result.carry.portions.map(({ kind, used, carbs }) => [kind, used, carbs]), [
    ["water", 500, 0], ["gel", 50, 30],
  ]);
  assert.deepEqual([result.carry.fluid, result.carbGap], [500, 0]);
  const allFood = buildPacking([bottle, flask], advice, {}, 60);
  assert.deepEqual(allFood.carry.portions.map(({ kind }) => kind), ["water"]);
});

test("refills are optional in cool weather and use sachets only for a full bottle", () => {
  const containers = [{ id: "small", kind: "drink", volume: 500 }, { id: "large", kind: "drink", volume: 750 }];
  const advice = guidance({ ...coolRide, minutes: 240, waterTarget: 550, fuelTarget: 50 });
  const carryFirst = buildPacking(containers, advice, {});
  assert.deepEqual([carryFirst.waterGap, carryFirst.carbGap, carryFirst.refills.length], [950, 125, 0]);
  const refill = buildPacking(containers, advice, {}, 0, true);
  assert.deepEqual(refill.carry, carryFirst.carry);
  assert.deepEqual(refill.refills.map(({ bottle, kind, used, carbs }) => [bottle.id, kind, used, carbs]), [
    ["large", "drink", 750, 45], ["small", "water", 200, 0],
  ]);
  assert.deepEqual(refill.afterRefill, { fluid: 950, carbs: 45 });
  const longerAdvice = guidance({ ...coolRide, minutes: 300, waterTarget: 600, fuelTarget: 50 });
  const tooFar = buildPacking(containers, longerAdvice, {}, 0, true);
  assert.equal(tooFar.waterGap - tooFar.afterRefill.fluid, 500);
});

test("forecast hours use the ride's local timezone and fall back to air temperature", () => {
  const first = Date.UTC(2026, 0, 1, 13) / 1000;
  const data = {
    timezone: "Australia/Sydney",
    hourly: { time: [first, first + 3600], temperature_2m: [24, 26], relative_humidity_2m: [80, 70] },
  };
  assert.deepEqual(conditionsFor(data, "2026-01-02T00:30", 60), {
    temperature: 26, humidity: 70, feels: 26, low: 24, high: 26,
    timezone: "Australia/Sydney", from: "2026-01-02T00:30", until: "2026-01-02T01:30",
  });
  assert.throws(() => conditionsFor(data, "2026-01-03T00:30", 60), /outside the available forecast/);
  assert.throws(() => conditionsFor({}, "2026-01-02T00:30", 60), /No hourly forecast/);
  data.hourly.relative_humidity_2m[1] = null;
  assert.throws(() => conditionsFor(data, "2026-01-02T00:30", 60), /cover the whole ride/);
});
