import assert from "node:assert/strict";
import test from "node:test";
import * as forecast from "../site/forecast.ts";
import * as model from "../site/guide-model.ts";
import { recipeFor } from "../site/mix.ts";
import { estimateFor, planRide } from "../site/ride-draft.ts";
const { conditionsFor } = forecast;
const { buildPacking, estimateMinutes, guidance } = model;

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

test("the same sodium target needs different weights of salt and citrate", () => {
  const input = { kind: "drink", volume: 750, amount: 45, mode: "grams", ratio: "standard", sodiumRate: 500 };
  const salt = recipeFor({ ...input, sodiumIngredient: "salt" });
  assert.ok(salt.ingredientGrams > 0.95 && salt.ingredientGrams < 0.96);
  assert.equal(salt.sodium, 375);
  const verified = recipeFor({ ...input, sodiumIngredient: "citrate", citrate: "dihydrate" });
  assert.ok(verified.ingredientGrams > 1.59 && verified.ingredientGrams < 1.60);
  assert.equal(recipeFor({ ...input, sodiumIngredient: "citrate", citrate: "unknown" }).ingredientGrams, null);
  assert.equal(recipeFor({ ...input, sodiumIngredient: "citrate", citrate: "label", citrateMgPerGram: 250 }).ingredientGrams, 1.5);
  assert.equal(recipeFor({ ...input, sodiumIngredient: "none" }).sodium, 0);
});

test("plain-language adjustments change ride totals while exact targets take precedence", () => {
  const input = { minutes: 120, effort: "steady", temperature: 20, humidity: 50, fuelTarget: null, waterTarget: null };
  const normal = guidance(input);
  const adjusted = guidance({ ...input, fuelAdjustment: "less", waterAdjustment: "more" });
  assert.ok(adjusted.carbs < normal.carbs);
  assert.ok(adjusted.fluid > normal.fluid);
  assert.equal(guidance({ ...input, fuelAdjustment: "less", fuelTarget: 70 }).carbs, 140);
  assert.equal(guidance({ ...input, waterAdjustment: "more", waterTarget: 600 }).fluid, 1200);
});

test("two Maurten Gel 100s add 50 g of carbs and no drinking fluid", () => {
  assert.equal(typeof model.packagedFuel, "function", "the planner needs a packaged-fuel calculation");
  const gel = model.packagedFuel("maurten-100", 2, null);
  assert.equal(gel.carbs, 50);
  assert.equal(gel.fluid, 0);
  assert.equal(model.packagedFuel("", 2, null), null);
  assert.equal(model.packagedFuel("custom", 2, 15).carbs, 30);
  assert.equal(model.packagedFuel("maurten-100", 1.5, null), null);
});

test("a ride can include multiple packaged gels and custom snacks without changing drinking fluid", () => {
  const draft = {
    form: { timeMode: "manual", hours: "2", minutes: "", effort: "steady", distance: "", climbing: "",
      fuelTarget: "", waterTarget: "", snack: "", packedItems: [] },
    containers: [{ id: "bottle", kind: "drink", volume: 750 }], overrides: {}, showRefill: false,
  };
  const baseline = planRide(draft);
  const packedItems = [
    { id: "a", product: "maurten-100", servings: "2", carbs: "", name: "" },
    { id: "b", product: "sis-go", servings: "1", carbs: "", name: "" },
    { id: "c", product: "custom", servings: "2", carbs: "15", name: "Date bar" },
  ];
  const withFood = planRide({ ...draft, form: { ...draft.form, packedItems } });
  assert.equal(withFood.packagedCarbs, 102);
  assert.equal(withFood.packaged[2].name, "Date bar");
  assert.equal(withFood.packing.carry.fluid, baseline.packing.carry.fluid);
  const withoutSnack = planRide({ ...draft, form: { ...draft.form, packedItems: packedItems.slice(0, 2) } });
  assert.equal(withoutSnack.packagedCarbs, 72);
});

test("place lookup ranks matching city names by published cycling routes across countries", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(new URL(url));
    return Response.json({ results: [
      { id: 6354908, name: "Sydney", country: "Canada", latitude: 46.14, longitude: -60.19 },
      { id: 2154855, name: "North Sydney", country: "Australia", latitude: -33.84, longitude: 151.21 },
      { id: 2147714, name: "Sydney", country: "Australia", latitude: -33.87, longitude: 151.21 },
    ] });
  });
  const places = await forecast.findPlaces("Sydney", new AbortController().signal);
  assert.deepEqual(places.map(place => place.label), ["Sydney, Australia", "Sydney, Canada", "North Sydney, Australia"]);
  assert.ok(places[0].cyclingRoutes > places[1].cyclingRoutes);
  assert.equal(calls[0].searchParams.has("countryCode"), false);
});

test("a regional postcode lookup can find Sydney where the global geocoder has no Australian match", async t => {
  t.mock.method(globalThis, "fetch", async url => {
    if (new URL(url).hostname === "api.zippopotam.us") {
      return Response.json({ country: "Australia", places: [
        { "place name": "The Rocks", state: "New South Wales", latitude: "-33.86", longitude: "151.20" },
        { "place name": "Sydney", state: "New South Wales", latitude: "-33.87", longitude: "151.21" },
      ] });
    }
    return Response.json({ results: [{ id: 2803138, name: "Antwerp", country: "Belgium", latitude: 51.22, longitude: 4.4 }] });
  });
  const places = await forecast.findPlaces("2000", new AbortController().signal, null, "AU");
  assert.deepEqual(places.map(place => place.label), ["Sydney, New South Wales, Australia", "The Rocks, New South Wales, Australia"]);
});

const testRide = { distanceKm: 60, ascentM: 600, effort: "steady", ftp: 240, ftpUnit: "watts", riderKg: 75 };

test("FTP estimates agree in watts and W/kg for the same rider", () => {
  const watts = estimateMinutes(testRide);
  assert.ok(watts, "a 60 km ride with a valid FTP should have a moving-time estimate");
  assert.deepEqual(estimateMinutes({ ...testRide, ftp: 3.2, ftpUnit: "wattsPerKg" }), watts);
  assert.deepEqual(estimateMinutes({ ...testRide, riderKg: null }), watts);
  assert.ok(estimateMinutes({ ...testRide, riderKg: 95 }).middle > watts.middle);
});

test("switching to watts can estimate even if the hidden rider weight is invalid", () => {
  const form = { distance: "60", climbing: "600", effort: "steady", ftpWatts: "240", ftpWattsPerKg: "4", riderKg: "0" };
  assert.ok(estimateFor({ ...form, ftpUnit: "watts" }));
  assert.equal(estimateFor({ ...form, ftpUnit: "wattsPerKg" }), null);
  assert.deepEqual(estimateFor({ ...form, ftpUnit: "watts", riderKg: "60" }),
    estimateFor({ ...form, ftpUnit: "wattsPerKg", riderKg: "60" }));
});

test("FTP time estimates increase from flat to rolling to hilly and at easier efforts", () => {
  const flat = estimateMinutes({ ...testRide, ascentM: 0 });
  const rolling = estimateMinutes(testRide);
  const hilly = estimateMinutes({ ...testRide, ascentM: 1200 });
  assert.ok(flat && rolling && hilly, "all three example routes should have an estimate");
  assert.ok(flat.low >= 95 && flat.high <= 135);
  assert.ok(rolling.low >= 115 && rolling.high <= 175);
  assert.ok(hilly.low >= 145 && hilly.high <= 220);
  for (const estimate of [flat, rolling, hilly]) {
    assert.ok(estimate.low < estimate.middle && estimate.middle < estimate.high);
    assert.equal(estimate.low % 5, 0);
    assert.equal(estimate.high % 5, 0);
  }
  assert.ok(flat.middle < rolling.middle && rolling.middle < hilly.middle);
  assert.ok(estimateMinutes({ ...testRide, effort: "easy" }).middle > rolling.middle);
  assert.ok(estimateMinutes({ ...testRide, effort: "hard" }).middle < rolling.middle);
  assert.ok(estimateMinutes({ ...testRide, ftp: 300 }).middle < rolling.middle);
});

test("FTP estimates require usable inputs and handle a short ride", () => {
  for (const invalid of [
    { distanceKm: 0 }, { ascentM: -1 }, { ascentM: 60_001 }, { ftp: 0 }, { ftp: Infinity },
    { riderKg: -1 }, { ftp: 3.2, ftpUnit: "wattsPerKg", riderKg: null },
  ]) {
    assert.equal(estimateMinutes({ ...testRide, ...invalid }), null);
  }
  const short = estimateMinutes({ ...testRide, distanceKm: 1, ascentM: 0 });
  assert.ok(short && short.low >= 1 && short.high <= 4);
  assert.ok(short.low <= short.middle && short.middle <= short.high);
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
  assert.deepEqual([forecast.humidityLow, forecast.humidityHigh], [50, 80]);
  assert.equal(forecast.until, "2026-01-02T00:30");
  assert.throws(() => conditionsFor(data, "2026-01-01T23:30", 120), /cover the whole ride/);
});

test("start suggestions follow the ride time zone and leave daylight for an afternoon ride", () => {
  assert.equal(typeof forecast.suggestStart, "function", "start suggestions need the forecast location's clock");
  const suggest = (iso, minutes = 0, sunset = []) => forecast.suggestStart(new Date(iso), "Australia/Sydney", minutes, sunset);
  assert.equal(suggest("2026-06-01T20:30:00Z"), "2026-06-02T10:00");
  assert.equal(suggest("2026-06-02T02:00:00Z"), "2026-06-02T17:00");
  const dusk = Date.parse("2026-06-02T06:50:00Z") / 1000;
  assert.equal(suggest("2026-06-02T02:00:00Z", 60, [dusk]), "2026-06-02T15:45");
  assert.equal(suggest("2026-06-02T12:00:00Z"), "2026-06-03T05:00");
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
    [44, "hard", [0, 0]], [45, "steady", [0, 15]], [59, "hard", [0, 30]],
    [60, "steady", [40, 55]], [74, "hard", [45, 60]],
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
    humidityLow: 70, humidityHigh: 80,
    timezone: "Australia/Sydney", from: "2026-01-02T00:30", until: "2026-01-02T01:30",
  });
  assert.throws(() => conditionsFor(data, "2026-01-03T00:30", 60), /outside the available forecast/);
  assert.throws(() => conditionsFor({}, "2026-01-02T00:30", 60), /No hourly forecast/);
  data.hourly.relative_humidity_2m[1] = null;
  assert.throws(() => conditionsFor(data, "2026-01-02T00:30", 60), /cover the whole ride/);
});
