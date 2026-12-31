import assert from "node:assert/strict";
import test from "node:test";
import { estimateFor, planRide, rideMinutes, rideTargets } from "../site/ride-draft.ts";
import { containerRecipe, packRide, recipeSettings } from "../site/ride-packing.ts";
import * as packing from "../site/ride-packing.ts";
import { recipeFor } from "../site/mix.ts";
import { editFromRecipe, resolveRecipeEdit } from "../site/recipe-edit.ts";

test("manual ride time accepts whole hours or minutes and rejects invalid durations", () => {
  const manualTime = (hours, minutes) => rideMinutes({ timeMode: "manual", hours, minutes });
  assert.equal(manualTime("2", ""), 120);
  assert.equal(manualTime("", "25"), 25);
  assert.equal(manualTime("1", "59"), 119);
  for (const [hours, minutes] of [["", ""], ["1.5", ""], ["", "60"], ["1", "-1"], ["1", "0.5"], ["1e16", ""]]) {
    assert.equal(manualTime(hours, minutes), null, `${hours} h ${minutes} min`);
  }
});

const draft = {
  form: {
    timeMode: "manual", hours: "1", minutes: "30", effort: "easy", manualWeather: true, temperature: "-4", humidity: "0",
    distance: "", climbing: "", fuelTarget: "40", waterTarget: "500",
    packedItems: [{ id: "snack", product: "custom", servings: "1", carbs: "20", name: "Snack" }],
  },
  containers: [{ id: "bottle", kind: "drink", volume: 750 }],
  overrides: {},
  showRefill: false,
};

test("a plan accepts cool weather, optional route details and custom intake targets", () => {
  const plan = planRide(draft);
  assert.equal(plan.minutes, 90);
  assert.equal(plan.packagedCarbs, 20);
  assert.deepEqual([plan.advice.carbs, plan.advice.fluid, plan.advice.hasWeather], [60, 750, true]);
  assert.deepEqual([plan.packing.carry.fluid, plan.packing.waterGap, plan.packing.carbGap], [750, 0, 0]);
});

test("a plan validates container sizes and manual inputs before building packing", () => {
  for (const volume of [null, 0, -1, 2.5, Infinity]) {
    assert.match(planRide({ ...draft, containers: [{ ...draft.containers[0], volume }] }).error, /positive size/);
  }
  for (const change of [
    { humidity: "101" }, { humidity: "-1" }, { temperature: "Infinity" }, { distance: "-1" },
    { climbing: "-1" }, { fuelTarget: "-1" }, { waterTarget: "-1" },
  ]) {
    assert.match(planRide({ ...draft, form: { ...draft.form, ...change } }).error, /Check that distances/, JSON.stringify(change));
  }
  const [snack] = draft.form.packedItems;
  assert.match(planRide({ ...draft, form: { ...draft.form, packedItems: [{ ...snack, carbs: "-1" }] } }).error,
    /positive carbs per serving/);
});

test("manual weather ranges use their upper bounds and reject reversed ranges", () => {
  const form = { ...draft.form, temperature: "20", temperatureHigh: "30", humidity: "40", humidityHigh: "70" };
  const plan = planRide({ ...draft, form });
  assert.equal(plan.advice.veryHot, true);
  for (const change of [{ temperatureHigh: "19" }, { humidityHigh: "39" }]) {
    assert.match(planRide({ ...draft, form: { ...form, ...change } }).error, /range low to high/);
  }
  assert.match(planRide({ ...draft, form: { ...form, humidityHigh: "101" } }).error, /humidity is between 0 and 100/);
  const highOnly = planRide({ ...draft, form: { ...form, temperature: "", humidity: "" } });
  assert.equal(highOnly.advice.veryHot, true);
});

test("a three-hour pack can cover both targets with explicit bottle contents and food", () => {
  const ride = {
    ...draft,
    form: { ...draft.form, hours: "3", minutes: "0", effort: "steady", fuelTarget: "", waterTarget: "",
      packedItems: [
        { id: "gels", product: "maurten-100", servings: "3", carbs: "", name: "" },
        { id: "chews", product: "custom", servings: "3", carbs: "20", name: "Chews" },
      ] },
    containers: [
      { id: "water", kind: "drink", volume: 750, fill: "water" },
      { id: "mix", kind: "drink", volume: 750, fill: "drink" },
    ],
  };
  const advice = rideTargets(ride.form).advice;
  const pack = packRide(ride);
  assert.deepEqual(pack.departure.map(item => [item.id, item.planned.carbs, item.planned.fluid]), [
    ["water", 0, 750], ["mix", 45, 750], ["gels", 75, 0], ["chews", 60, 0],
  ]);
  assert.deepEqual([pack.planned.carbs, pack.planned.fluid], [advice.carbs, advice.fluid]);
  assert.deepEqual([pack.planned.sodium, pack.planned.sodiumUnknown], [60, true]);
  assert.deepEqual(pack.issues, []);
});

test("spares stay packed and a refill only counts after confirmation", () => {
  const ride = {
    ...draft,
    containers: [
      { id: "water", kind: "drink", volume: 750, fill: "water", plannedMl: "500" },
      { id: "flask", kind: "gel", volume: 150, plannedMl: "25" },
    ],
    refills: [{ id: "stop", bottleId: "water", volume: "300", fill: "drink", confirmed: false, stop: "Cafe" }],
    form: { ...draft.form, packedItems: [{ ...draft.form.packedItems[0], servings: "2", plannedServings: "1" }] },
  };
  const before = packRide(ride);
  assert.deepEqual([before.packed.fluid, before.planned.fluid, before.planned.carbs, before.refills.length], [750, 500, 35, 0]);
  assert.deepEqual(before.departure.map(item => item.amount - item.used), [250, 125, 1]);
  const after = packRide({ ...ride, refills: [{ ...ride.refills[0], confirmed: true }] });
  assert.deepEqual([after.packed.fluid, after.planned.fluid, after.planned.carbs], [750, 800, 53]);
  assert.equal(after.refills[0].recipe.volume, 300);
});

test("a resealable PF 90 pouch can be partly eaten with the rest kept spare", () => {
  const food = { id: "gel", product: "precision-pf90-gel", name: "", servings: "1", carbs: "", plannedServings: String(2 / 3) };
  const ride = {
    ...draft,
    containers: [{ id: "water", kind: "drink", volume: 750, fill: "water" }],
    form: { ...draft.form, packedItems: [food] },
    refills: [{ id: "stop", bottleId: "water", volume: "250", fill: "water",
      confirmed: true, stop: "Cafe", afterMinutes: "60", legUse: { water: "250", gel: String(1 / 3) } }],
  };
  const pack = packRide(ride, 120);
  const gel = pack.departure.find(item => item.id === food.id);
  assert.ok(gel, "two labelled servings can come from a single packed pouch");
  assert.equal(gel.amount, 1);
  assert.equal(gel.packed.carbs, 90);
  assert.equal(gel.planned.carbs, 60);
  assert.equal(gel.planned.fluid, 0);
  assert.equal(pack.legs[0].sources.find(item => item.id === food.id).available, 2);
  assert.equal(pack.legs[0].planned.carbs, 30);
  assert.equal(pack.legs[1].planned.carbs, 30);

  const whole = { ...ride, form: { ...ride.form, packedItems: [{ ...food, plannedServings: "1" }] },
    refills: [{ ...ride.refills[0], legUse: { gel: "1" } }] };
  assert.equal(packRide(whole, 120).legs[0].planned.carbs, 90);
  const invalid = { ...ride, form: { ...ride.form, packedItems: [{ ...food, plannedServings: "0.5" }] } };
  assert.ok(packRide(invalid, 120).issues.some(issue => issue.id === food.id));
});

test("a quick preset and its checked recipe supply the nutrition of the weighed amounts", () => {
  const bottle = { id: "mix", kind: "drink", volume: 750, fill: "drink", plannedMl: "500" };
  const preset = recipeFor({
    kind: "drink", volume: 750, amount: 45.126, mode: "grams", ratio: "standard",
    sodiumIngredient: "salt", sodiumRate: 500,
  });
  const pack = packRide({ ...draft, containers: [bottle], overrides: { mix: preset }, refills: [] });
  const expectedSodium = 0.95 * 393.4;
  assert.equal(preset.sodium, 375);
  assert.equal(pack.departure[0].packed.sodium, expectedSodium);
  assert.equal(pack.departure[0].packed.carbs, 30.08 + 15.04);
  assert.ok(Math.abs(pack.departure[0].planned.sodium - expectedSodium * (2 / 3)) < 1e-8);
  assert.equal(pack.departure[0].packed.sodiumUnknown, true, "the weighed salt does not verify the maltodextrin");
  assert.equal(pack.departure[0].planned.sodiumUnknown, true);
  const edit = editFromRecipe(preset);
  assert.deepEqual(edit.rows.map(row => row.amount), ["30.08", "15.04", "0.95"]);
  const checked = resolveRecipeEdit(edit, "drink", 750).recipe;
  assert.ok(Math.abs(checked.carbs - pack.departure[0].packed.carbs) < 1e-8);
  assert.equal(checked.sodium, pack.departure[0].packed.sodium);
  assert.deepEqual(checked.details.nutrients.sodium.unknown, ["Maltodextrin"]);
  const withRefill = packRide({
    ...draft, containers: [bottle], overrides: { mix: preset },
    refills: [{ id: "stop", bottleId: "mix", volume: "200", fill: "water", confirmed: true,
      afterMinutes: "60", stop: "Cafe", legUse: { mix: "250" } }],
  }, 120);
  assert.equal(withRefill.legs[0].planned.sodiumUnknown, true);
  assert.ok(Math.abs(withRefill.legs[0].planned.sodium - expectedSodium / 3) < 1e-8);

  const sugarPreset = recipeFor({
    kind: "drink", volume: 750, amount: 45, mode: "grams", ratio: "sugar",
    sodiumIngredient: "salt", sodiumRate: 500,
  });
  const sugar = packRide({ ...draft, containers: [bottle], overrides: { mix: sugarPreset }, refills: [] }).departure[0];
  assert.equal(sugar.packed.sodium, expectedSodium);
  assert.equal(sugar.packed.sodiumUnknown, false);
});

test("changing the strength of a saved recipe keeps an explicit zero sodium rate", () => {
  const bottle = { id: "mix", kind: "drink", volume: 750, fill: "drink" };
  const savedRecipe = recipeFor({ kind: "drink", volume: 750, amount: 6, ratio: "standard", sodiumIngredient: "salt", sodiumRate: 0 });
  const settings = { ...recipeSettings(bottle, savedRecipe), concentration: "8" };
  const updated = containerRecipe({ ...bottle, settings }, savedRecipe);
  assert.deepEqual([updated.carbs, updated.sodium], [60, 0]);
});

test("an incomplete drink recipe retains the known bottle volume", () => {
  const container = { id: "mix", kind: "drink", volume: 750, fill: "drink" };
  const pack = packRide({
    ...draft,
    containers: [{ ...container, settings: { ...recipeSettings(container), concentration: "" } }],
  });
  assert.deepEqual([pack.planned.fluid, pack.planned.carbs, pack.issues[0]?.id], [750, 20, "mix"]);
});

test("a confirmed refill can cover the total while leaving a pre-stop gap or exceeding available space", () => {
  const ride = {
    ...draft,
    containers: ["first", "second"].map(id => ({ id, kind: "drink", volume: 750, fill: "water" })),
    refills: [{ id: "stop", bottleId: "first", volume: "300", fill: "water", confirmed: true, stop: "Cafe", afterMinutes: "160" }],
  };
  const late = packRide(ride, 180, 600);
  assert.equal(late.planned.fluid, 1800);
  assert.equal(late.refills[0].waterBeforeStop, 100);
  const early = packRide({ ...ride, refills: [{ ...ride.refills[0], afterMinutes: "1", volume: "750" }] }, 180, 600);
  assert.equal(early.refills[0].spaceShort, 740);
  const untimed = packRide({ ...ride, refills: [{ ...ride.refills[0], afterMinutes: "" }] }, 180, 600);
  assert.equal(untimed.refills[0].afterMinutes, null);
  const pending = packRide({ ...ride, refills: [{ ...ride.refills[0], confirmed: false }] }, 180, 600);
  assert.equal(pending.planned.fluid, 1500);
  assert.equal(pending.pendingRefills?.[0]?.id, "stop");
});

test("a refill is limited by that bottle's planned use even when the rider has other water", () => {
  const ride = {
    ...draft,
    containers: [
      { id: "first", kind: "drink", volume: 750, fill: "water", plannedMl: "50" },
      { id: "second", kind: "drink", volume: 750, fill: "water" },
    ],
    refills: [{ id: "stop", bottleId: "first", volume: "400", plannedMl: "200", fill: "water",
      confirmed: true, stop: "Cafe", afterMinutes: "60" }],
  };
  const pack = packRide(ride, 180, 500);
  assert.equal(pack.refills[0].spaceShort, 350);
  assert.equal(pack.refills[0].used, 200);
  assert.equal(pack.planned.fluid, 1000);
});

test("an intake window and measurements make separate carb, drinking fluid and sodium comparisons", () => {
  const form = {
    ...draft.form, hours: "2", minutes: "", intakeMinutes: "180", fuelTarget: "60", waterTarget: "600",
    sodiumTarget: "300", sweatSodium: "800", sweatBeforeKg: "80", sweatAfterKg: "79.5",
    sweatFluidMl: "1000", sweatUrineMl: "0", sweatTestMinutes: "120",
  };
  const result = rideTargets(form);
  assert.equal(result.minutes, 120);
  assert.equal(result.advice.hours, 3);
  assert.deepEqual([result.advice.carbs, result.advice.fluid, result.advice.sodium], [180, 1800, 900]);
  assert.deepEqual([result.advice.sweatRate, result.advice.sodiumLoss], [750, 600]);
  assert.equal(rideTargets({ ...form, sodiumTarget: "" }).advice.sodium, null);
});

test("planned power and average moving speed estimate time independently of intake targets", () => {
  const form = { ...draft.form, distance: "90", climbing: "500", ftpUnit: "watts", ftpWatts: "250", riderKg: "75" };
  const pace = estimateFor({ ...form, estimateMethod: "pace", movingSpeed: "30" });
  assert.deepEqual(pace, { low: 180, high: 180, middle: 180 });
  const power = estimateFor({ ...form, estimateMethod: "power", plannedPower: "175", plannedPowerUnit: "watts" });
  const relative = estimateFor({ ...form, estimateMethod: "power", plannedPower: "70", plannedPowerUnit: "percent" });
  assert.deepEqual(power, relative);
  assert.equal(power.low, power.high);
  assert.equal(estimateFor({ ...form, estimateMethod: "power", plannedPower: "" }), null);
  assert.deepEqual(rideTargets({ ...form, plannedPower: "180" }).advice, rideTargets(form).advice);
});

test("an electrolyte-only serving adds sodium and a missing carb value remains provisional", () => {
  const ride = {
    ...draft, containers: [], refills: [],
    form: { ...draft.form, packedItems: [
      { id: "one", product: "custom", servings: "2", plannedServings: "1", name: "Electrolyte serving", carbs: "0", sodium: "350" },
      { id: "two", product: "custom", servings: "1", name: "Unlabelled snack", carbs: "", sodium: "20" },
    ] },
  };
  const pack = packRide(ride);
  assert.deepEqual(pack.issues, []);
  assert.equal(pack.planned.sodium, 370);
  assert.equal(pack.planned.fluid, 0);
  assert.equal(pack.planned.carbsUnknown, true);
});

test("leg allocations check actual use and consume the remainder after the final stop", () => {
  const ride = {
    ...draft,
    containers: [
      { id: "first", kind: "drink", volume: 750, fill: "water", plannedMl: "750" },
      { id: "second", kind: "drink", volume: 750, fill: "drink", plannedMl: "750" },
    ],
    form: { ...draft.form, packedItems: [] },
    refills: [{ id: "stop", bottleId: "first", volume: "500", fill: "water",
      confirmed: true, stop: "Cafe", afterMinutes: "60", legUse: { first: "350", second: "250" } }],
  };
  const pack = packRide(ride, 180, 600, { carbRate: 30, sodiumRate: 100 });
  assert.equal(pack.refills[0].spaceShort, 150);
  assert.equal(pack.refills[0].spaceUncertain, false);
  assert.equal(pack.legs.length, 2);
  assert.deepEqual([pack.legs[0].planned.fluid, pack.legs[0].planned.carbs, pack.legs[0].targets.carbs], [600, 15, 30]);
  assert.equal(pack.legs[1].planned.fluid, 1400);
  assert.equal(pack.legs[1].targets.fluid, 1200);

  const unspecified = packRide({ ...ride, refills: [{ ...ride.refills[0], legUse: undefined }] }, 180, 600);
  assert.equal(unspecified.refills[0].spaceUncertain, true);
  assert.equal(unspecified.legs[0].planned, null);
});

test("an earlier use edit keeps an over-allocated item editable in the later leg", () => {
  const ride = {
    ...draft,
    containers: [{ id: "bottle", kind: "drink", volume: 750, fill: "water" }],
    refills: [
      { id: "first", bottleId: "bottle", volume: "400", fill: "water", confirmed: true, stop: "One",
        afterMinutes: "60", legUse: { bottle: "750" } },
      { id: "second", bottleId: "bottle", volume: "350", fill: "water", confirmed: true, stop: "Two",
        afterMinutes: "120", legUse: { bottle: "200" } },
    ],
  };
  const pack = packRide(ride, 180, 600);
  assert.equal(pack.issues[0]?.id, "second");
  assert.equal(pack.legs[1].sources.find(item => item.id === "bottle")?.available, 0);
});

test("an unresolved confirmed refill recipe keeps known water and marks nutrition provisional", () => {
  const container = { id: "mix", kind: "drink", volume: 750, fill: "water" };
  const ride = {
    ...draft, containers: [{ ...container, settings: { ...recipeSettings(container), concentration: "" } }],
    refills: [{ id: "refill", bottleId: "mix", volume: "400", plannedMl: "200",
      fill: "drink", confirmed: true, stop: "Cafe", afterMinutes: "120" }],
  };
  const pack = packRide(ride, 180, 600);
  assert.equal(pack.pickup.fluid, 400);
  assert.equal(pack.later.fluid, 200);
  assert.equal(pack.later.carbsUnknown, true);
  assert.equal(pack.later.sodiumUnknown, true);
});

test("a ride target is converted to this batch using planned portions and other fuel", () => {
  assert.equal(typeof packing.recipeRideTargets, "function");
  const bottle = { id: "bottle", kind: "drink", volume: 750, fill: "drink", plannedMl: "500" };
  const ride = { ...draft, containers: [bottle], refills: [], form: {
    ...draft.form, sodiumTarget: "300", fuelTarget: "60", hours: "3", minutes: "",
    packedItems: [{ id: "food", product: "custom", servings: "2", name: "Food", carbs: "30", sodium: "50" }],
  } };
  const advice = rideTargets(ride.form).advice;
  const result = packing.recipeRideTargets(bottle, packRide(ride, 180), advice);
  assert.deepEqual(result, { carbs: 180, sodiumPerLitre: 1600, consumptionMl: 500 });
  ride.form.packedItems[0].sodium = "";
  assert.equal(packing.recipeRideTargets(bottle, packRide(ride, 180), advice).sodiumPerLitre, null);
});

test("the quick maltodextrin assumption survives portion scaling as an estimate", () => {
  const container = { id: "preset", kind: "drink", volume: 750, fill: "drink", plannedMl: "500" };
  const estimate = packRide({ ...draft, containers: [container], refills: [] });
  assert.equal(estimate.departure[0].planned.carbs, 30);
  assert.equal(estimate.departure[0].planned.carbsEstimated, true);
  const sugar = { ...container, settings: { ...recipeSettings(container), ratio: "sugar" } };
  assert.equal(packRide({ ...draft, containers: [sugar], refills: [] }).departure[0].planned.carbsEstimated, false);
});
