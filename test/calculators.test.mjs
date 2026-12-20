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
