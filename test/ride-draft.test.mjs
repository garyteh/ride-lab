import assert from "node:assert/strict";
import test from "node:test";
import { planRide, rideMinutes, rideTargets } from "../site/ride-draft.ts";
import { containerRecipe, packRide, recipeSettings } from "../site/ride-packing.ts";
import { recipeFor } from "../site/mix.ts";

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
