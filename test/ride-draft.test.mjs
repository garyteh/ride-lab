import assert from "node:assert/strict";
import test from "node:test";
import { planRide, readTime } from "../site/ride-draft.ts";

test("ride time accepts whole hours or minutes and rejects invalid durations", () => {
  assert.equal(readTime({ hours: "2", minutes: "" }), 120);
  assert.equal(readTime({ hours: "", minutes: "25" }), 25);
  assert.equal(readTime({ hours: "1", minutes: "59" }), 119);
  for (const [hours, minutes] of [["", ""], ["1.5", ""], ["", "60"], ["1", "-1"], ["1", "0.5"], ["1e16", ""]]) {
    assert.equal(readTime({ hours, minutes }), null, `${hours} h ${minutes} min`);
  }
});

const draft = {
  form: {
    hours: "1", minutes: "30", effort: "easy", temperature: "-4", humidity: "0",
    distance: "", climbing: "", fuelTarget: "40", waterTarget: "500", snack: "20",
  },
  containers: [{ id: "bottle", kind: "drink", volume: 750 }],
  overrides: {},
  showRefill: false,
};

test("a plan accepts cool weather, optional route details and custom intake targets", () => {
  const plan = planRide(draft);
  assert.equal(plan.minutes, 90);
  assert.equal(plan.snack, 20);
  assert.deepEqual([plan.advice.carbs, plan.advice.fluid, plan.advice.hasWeather], [60, 750, true]);
  assert.deepEqual([plan.packing.carry.fluid, plan.packing.waterGap, plan.packing.carbGap], [750, 0, 0]);
});

test("a plan validates container sizes and manual inputs before building packing", () => {
  for (const volume of [null, 0, -1, 2.5, Infinity]) {
    assert.match(planRide({ ...draft, containers: [{ ...draft.containers[0], volume }] }).error, /positive size/);
  }
  for (const change of [
    { humidity: "101" }, { humidity: "-1" }, { temperature: "Infinity" }, { distance: "-1" },
    { climbing: "-1" }, { fuelTarget: "-1" }, { waterTarget: "-1" }, { snack: "-1" },
  ]) {
    assert.match(planRide({ ...draft, form: { ...draft.form, ...change } }).error, /Check that distances/, JSON.stringify(change));
  }
});
