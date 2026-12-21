import assert from "node:assert/strict";
import test from "node:test";
import { planRide, rideMinutes } from "../site/ride-draft.ts";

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
