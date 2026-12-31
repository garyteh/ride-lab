import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { preview } from "vite";

const storageKey = "fuel-lab-guided-v1";
let browser;
let server;

before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  browser = await chromium.launch();
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    await server?.close();
  }
});

async function visit(t, init) {
  const context = await browser.newContext({ timezoneId: "UTC" });
  t.after(() => context.close());
  if (init) await context.addInitScript(init, storageKey);
  // Individual tests can override these routes with deterministic responses.
  await context.route("https://*.open-meteo.com/**", route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(6_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
  await page.getByRole("heading", { name: "Plan your ride" }).waitFor();
  return page;
}

const build = page => page.getByRole("button", { name: "Build my pack" }).click();
const review = page => page.getByRole("button", { name: "Review plan" }).click();
const editRide = page => page.getByRole("button", { name: "Edit ride", exact: true }).click();
const weather = page => page.getByText("Start time and weather Optional", { exact: true }).click();

test("the FTP estimate fills editable riding time fields", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  assert.equal(await page.getByLabel("Ride hours").isVisible(), true);
  assert.equal(await page.getByRole("spinbutton", { name: "FTP", exact: true }).isVisible(), false);
  await page.getByText("Estimate my time", { exact: true }).click();
  await page.getByLabel("Distance").fill("60");
  await page.getByLabel("Total climbing").fill("600");
  await page.getByRole("spinbutton", { name: "FTP", exact: true }).fill("240");
  await page.getByText("2 h 10 min to 2 h 35 min", { exact: true }).waitFor();
  await page.getByLabel("FTP unit").selectOption("wattsPerKg");
  await page.getByRole("spinbutton", { name: "FTP", exact: true }).fill("3.2");
  await page.getByText("Enter your weight to convert W/kg to watts.").waitFor();
  await page.getByLabel("Your weight").fill("75");
  await page.getByRole("button", { name: "Use 2 h 25 min and edit" }).click();
  await page.locator("#ride-hours:focus").waitFor();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "2");
  assert.equal(await page.getByLabel("Ride minutes").inputValue(), "25");
  await page.getByLabel("Ride minutes").fill("45");
  await page.getByLabel("Effort", { exact: true }).selectOption("hard");
  await build(page);
  await page.getByText("For a hard ride of 2 h 45 min.").waitFor();
});

test("the builder validates amounts and separates spares, flask gel and sodium", { timeout: 25_000 }, async t => {
  const page = await visit(t);
  await build(page);
  await page.getByRole("alert").getByText("Enter your moving time above.").waitFor();
  await page.getByLabel("Ride hours").fill("4");
  await weather(page);
  await page.getByRole("button", { name: "Enter weather manually" }).click();
  await page.locator("#ride-temperature:focus").waitFor();
  await page.getByLabel("Low temperature").fill("20");
  await page.getByLabel("Low humidity").fill("101");
  await build(page);
  await page.getByRole("alert").getByText(/humidity is between 0 and 100/).waitFor();
  await page.getByLabel("Low humidity").fill("55");
  await build(page);
  await page.getByRole("button", { name: "Add bottle" }).click();
  const size = page.getByLabel("Bottle 1 size (mL)");
  await size.clear();
  await review(page);
  await page.locator(".kit-card:focus").getByText(/needs a positive size/).waitFor();
  await size.fill("750");
  await page.getByLabel("Bottle 1 contents").selectOption("drink");
  await page.getByText("Edit bottle 1 recipe", { exact: true }).click();
  await page.getByText("About these estimates", { exact: true }).click();
  const bottle = page.getByRole("article", { name: "Bottle 1" });
  await bottle.getByLabel("What will you add for sodium?").selectOption("citrate");
  await page.getByText(/Some amounts are unknown/).waitFor();
  await bottle.getByLabel("What does the packet say?").selectOption("dihydrate");
  await bottle.getByText(/weight assumes zero sodium from maltodextrin/).waitFor();
  await page.getByText(/375 mg known.*Some amounts are unknown/).waitFor();
  await page.getByText("Fill amount and spares", { exact: true }).click();
  await page.getByLabel("Planned drinking").fill("500");
  await page.getByRole("button", { name: "Add gel flask" }).click();
  await page.getByText("Fill amount and spares", { exact: true }).nth(1).click();
  await page.getByLabel("Planned gel").fill("25");
  await page.getByText("Bring plain water to take with your gels.").waitFor();
  await review(page);
  const totals = page.getByLabel("Packed and planned totals");
  const gelPrep = page.locator(".prep-row").filter({ has: page.getByRole("checkbox", { name: /Mix gel flask 1/ }) });
  await gelPrep.getByText("Use clean equipment and potable water.", { exact: true }).waitFor();
  await totals.getByText("750 mL · 135 g carbs").waitFor();
  await totals.getByText("500 mL · 45 g carbs").waitFor();
  await page.getByText(/250 mL spare/).waitFor();
  await page.getByText(/125 mL spare/).waitFor();
  await page.getByText(/Gel flask 1 · 1 × 25 mL across the ride/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});

test("the recipe bench supports custom mixes, sodium forms and clipboard fallback", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("Clipboard unavailable")) },
    });
  });
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByText("Custom", { exact: true }).click();
  await page.getByText("Fine-tune recipe", { exact: true }).click();
  await page.getByLabel("Finished volume").fill("500");
  await page.getByText("Light", { exact: true }).click();
  const carbs = page.getByLabel("Carbs in this bottle");
  const concentration = page.getByLabel("Carb concentration");
  assert.equal(await carbs.inputValue(), "20");
  await carbs.fill("35");
  assert.equal(await concentration.inputValue(), "7");
  await page.getByRole("radio", { name: /Stronger/ }).check();
  assert.equal(await carbs.inputValue(), "40");
  assert.equal(await concentration.inputValue(), "8");
  await concentration.fill("9");
  assert.equal(await carbs.inputValue(), "45");
  await concentration.fill("8");
  const sodium = page.getByLabel("What will you add for sodium?");
  await sodium.selectOption("citrate");
  await page.getByLabel("Sodium target").fill("600");
  await page.getByText("300 mg sodium target per bottle").waitFor();
  await page.getByText("Check the label or supplier specification for the citrate form or sodium per gram.").waitFor();
  await page.getByLabel("Recipe mode").selectOption("check");
  const unresolved = page.getByRole("group", { name: "Ingredient 3" });
  assert.equal(await unresolved.getByLabel("Ingredient", { exact: true }).inputValue(), "citrate-unknown");
  assert.equal(await unresolved.getByLabel("Amount used").inputValue(), "");
  assert.equal(await page.getByRole("button", { name: "Copy recipe" }).isDisabled(), true);
  await page.getByLabel("Recipe mode").selectOption("preset");
  await page.getByText("Fine-tune recipe", { exact: true }).click();
  await page.getByLabel("What does the packet say?").selectOption("anhydrous");
  await page.getByText("1.12 g", { exact: true }).waitFor();
  await page.getByLabel("What does the packet say?").selectOption("dihydrate");
  await page.getByText("1.28 g", { exact: true }).waitFor();
  await page.getByLabel("Glucose to fructose").selectOption("sugar");
  await page.getByRole("button", { name: "Copy recipe" }).click();
  const fallback = page.getByLabel("Recipe text");
  await fallback.waitFor();
  const copied = await fallback.inputValue();
  assert.match(copied, /^500 mL sports drink\n40 g carbs per batch\n8 g carbs per 100 mL\n300 mg sodium target per bottle/m);
  assert.match(copied, /300.16 mg sodium from the weighed sodium ingredient/);
  assert.match(copied, /Table sugar: 40 g\nMaltodextrin: 0 g\nSodium citrate powder: 1.28 g/);
  assert.match(copied, /Top up to 500 mL finished volume and shake/);

  await page.getByLabel("Mix type").selectOption("gel");
  assert.equal(await fallback.isVisible(), false);
  assert.equal(await sodium.isVisible(), false);
  await page.getByLabel("Finished volume").fill("120");
  await page.getByText("Everyday", { exact: true }).click();
  await page.getByLabel("Dose size").fill("30");
  await page.getByText("18 g carbs per 30 mL dose").waitFor();
  await page.getByText("Use clean equipment and potable water.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Copy recipe" }).click();
  assert.match(await fallback.inputValue(), /Use clean equipment and potable water\.\nStir the carbohydrate powders/);
  await page.getByLabel("Dose size").fill("121");
  await page.getByRole("alert").getByText(/gel dose no larger than the flask/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Copy recipe" }).isDisabled(), true);
});

test("the quick recipe card and copy show measured strength and nominal blend", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Unavailable")) } });
  });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("What will you add for sodium?").selectOption("salt");
  const card = page.getByRole("region", { name: "Your recipe" });
  await card.getByText("6 g carbs per 100 mL (estimated)", { exact: true }).waitFor();
  await card.getByText("498.31 mg sodium per L recorded subtotal", { exact: true }).waitFor();
  await card.getByText(/Nominal glucose-to-fructose split · 2:1/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("button", { name: "Copy recipe" }).click();
  const text = await page.getByLabel("Recipe text").inputValue();
  assert.match(text, /6 g carbs per 100 mL \(estimated\)/);
  assert.match(text, /498.31 mg sodium per L recorded subtotal/);
  assert.match(text, /Nominal glucose-to-fructose split · 2:1/);
  await page.setViewportSize({ width: 1280, height: 760 });
  await page.getByRole("radio", { name: /150 mL/ }).check();
  await card.getByText("15 g carbs per 25 mL dose", { exact: true }).waitFor();
  await card.getByText(/Nominal glucose-to-fructose split · 2:1/).waitFor();
  assert.equal(await card.getByText(/carbs per 100 mL/).count(), 0);
});

test("a constrained bench recipe can be checked, packed and reopened at phone and desktop widths", { timeout: 30_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Unavailable")) } });
  });
  const noOverflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByLabel("Ride hours").fill("3");
  await build(page);
  await page.getByRole("button", { name: "Add bottle" }).click();
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("target");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  const row = page.getByRole("group", { name: "Ingredient 1" });
  await row.getByLabel("Ingredient", { exact: true }).selectOption("sucrose-pure");
  await row.getByLabel("Available stock").fill("30");
  await page.getByText("15 g carb short.").waitFor();
  await row.getByLabel("Available stock").fill("60");
  await page.getByText("Carb target covered.").waitFor();
  const output = page.getByRole("region", { name: "Your recipe" });
  await output.getByText("45 g", { exact: true }).waitFor();

  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await noOverflow();
  }
  await page.getByLabel("Recipe mode").selectOption("check");
  assert.equal(await row.getByLabel("Amount used").inputValue(), "45");
  await page.getByRole("button", { name: "Copy recipe" }).click();
  assert.match(await page.getByLabel("Recipe text").inputValue(), /White sugar \(pure sucrose\): 45 g/);
  await page.getByRole("button", { name: "Use in my pack" }).click();
  await page.locator("#recipe-destination:focus").waitFor();
  await page.locator("#recipe-destination").selectOption({ label: "Bottle 1 · 750 mL" });
  await page.getByRole("button", { name: "Apply recipe" }).click();
  await page.getByText("Recipe added to your pack.").waitFor();
  await page.getByText("Fill amount and spares", { exact: true }).click();
  await page.getByLabel("Planned drinking").fill("500");
  await review(page);
  await page.getByRole("checkbox", { name: "Mix bottle 1 · 750 mL" }).check();
  await page.getByLabel("Packed and planned totals").getByText("500 mL · 30 g carbs").waitFor();
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.reload();
  await page.getByRole("heading", { name: "Ride summary", exact: true }).waitFor();
  assert.equal(await page.getByRole("checkbox", { name: "Mix bottle 1 · 750 mL" }).isChecked(), true);
  await page.getByLabel("Packed and planned totals").getByText("500 mL · 30 g carbs").waitFor();
  await page.setViewportSize({ width: 320, height: 780 });
  await noOverflow();
});

test("editing a catalogue label basis does not rescale inherited values", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("check");
  await page.getByRole("button", { name: "Remove ingredient 2" }).click();
  const row = page.getByRole("group", { name: "Ingredient 1" });
  await row.getByLabel("Ingredient", { exact: true }).selectOption("maple-afcd");
  await row.getByLabel("Amount used").fill("100");
  const output = page.getByRole("region", { name: "Your recipe" });
  await output.getByText(/89.1 g carbs estimated.*16 mg sodium estimated/).waitFor();
  await row.getByRole("button", { name: "Use values from my label" }).click();
  await row.getByLabel("Label basis amount").fill("200");
  await output.getByText(/Unknown carbs · Pure maple syrup/).waitFor();
  await output.getByText(/Unknown sodium · Pure maple syrup/).waitFor();
  await row.getByLabel("Reported carbohydrate on this basis").fill("120");
  await row.getByLabel("Elemental sodium on this basis").fill("40");
  await output.getByText(/60 g carbs · 20 mg sodium per batch/).waitFor();
  await row.getByLabel("Label basis amount").fill("250");
  await output.getByText(/48 g carbs · 16 mg sodium per batch/).waitFor();
  await row.getByLabel("Label basis unit").selectOption("g");
  assert.equal(await row.getByLabel("Amount used").inputValue(), "");
});

test("switching ingredient units preserves the amount, stock and cost", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("check");
  await page.getByRole("button", { name: "Remove ingredient 2" }).click();
  const row = page.getByRole("group", { name: "Ingredient 1" });
  await row.getByLabel("Ingredient", { exact: true }).selectOption("custom");
  await row.getByLabel("Ingredient name").fill("Synthetic syrup");
  await row.getByLabel("Reported carbohydrate on this basis").fill("50");
  await row.getByLabel("Amount used").fill("40");
  await row.getByText("Composition and preparation").click();
  await row.getByLabel(/^Density/).fill("2");
  await row.getByLabel("Quantity unit").selectOption("mL");
  assert.equal(await row.getByLabel("Amount used").inputValue(), "20");
  await page.getByRole("region", { name: "Your recipe" }).getByText(/20 g carbs ·/).waitFor();
  await row.getByLabel("Quantity unit").selectOption("g");
  assert.equal(await row.getByLabel("Amount used").inputValue(), "40");

  await page.setViewportSize({ width: 1280, height: 760 });
  await page.getByLabel("Recipe mode").selectOption("target");
  await row.getByLabel("Calculate this amount").check();
  await row.getByLabel("Available stock").fill("80");
  await row.getByLabel("Cost per g").fill("0.1");
  await row.getByLabel("Quantity unit").selectOption("mL");
  assert.equal(await row.getByLabel("Available stock").inputValue(), "40");
  assert.equal(await row.getByLabel("Cost per mL").inputValue(), "0.2");
});

test("recipe and snack labels preserve separately reported fibre and polyols", { timeout: 30_000 }, async t => {
  const page = await visit(t);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByLabel("Ride hours").fill("2");
  await build(page);
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("check");
  await page.getByRole("button", { name: "Remove ingredient 2" }).click();
  await page.getByRole("button", { name: "Remove ingredient 1" }).click();
  await page.getByRole("button", { name: "Add ingredient" }).click();
  const row = page.getByRole("group", { name: "Ingredient 1" });
  await row.getByLabel("Ingredient", { exact: true }).selectOption("custom");
  await row.getByLabel("Ingredient name").fill("Synthetic powder");
  await row.getByLabel("Label basis amount").fill("40");
  await row.getByLabel("Reported carbohydrate on this basis").fill("30");
  await row.getByLabel("Fibre on this basis").fill("3");
  await row.getByLabel("Polyols on this basis").fill("20");
  await row.getByLabel("Amount used").fill("20");
  await row.getByText("Composition and preparation").click();
  await row.getByLabel("Carbohydrate measure").selectOption("total_by_difference");
  await row.getByLabel("Reported carbs include fibre").check();
  await row.getByLabel("Reported carbs include polyols").check();
  const output = page.getByRole("region", { name: "Your recipe" });
  await output.getByText(/3.5 g carbs estimated/).waitFor();
  await output.getByText(/10 g polyols/).waitFor();
  await row.getByLabel("Carbohydrate measure").selectOption("available_without_polyols");
  assert.equal(await row.getByLabel("Reported carbs include polyols").count(), 0);
  await output.getByText(/13.5 g carbs ·/).waitFor();
  await output.getByText(/10 g polyols/).waitFor();
  for (const measure of ["sugars_only", "monosaccharide_equivalents", "unknown"]) {
    await row.getByLabel("Carbohydrate measure").selectOption(measure);
    await output.getByText("Unknown carbs · Synthetic powder", { exact: true }).waitFor();
    assert.equal(await row.getByLabel("Reported carbohydrate on this basis").inputValue(), "30");
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("button", { name: "Plan a ride", exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 760 });
  await page.getByRole("button", { name: "Add gel or snack" }).click();
  const food = page.getByRole("group", { name: "Gel or snack 1" });
  await food.getByLabel("Gel or snack", { exact: true }).selectOption("custom");
  await food.getByLabel("Carbs per serving").fill("30");
  await food.getByText("Other nutrients on the label").click();
  await food.getByLabel("Fibre per serving").fill("3");
  await food.getByLabel("Polyols per serving").fill("20");
  await food.getByLabel("Reported carbs include fibre").check();
  await food.getByLabel("Reported carbs include polyols").check();
  await food.getByText("7 g carbs", { exact: true }).waitFor();
  await food.getByLabel("Carbohydrate measure").selectOption("sugars_only");
  await food.getByText("Available carbs unknown", { exact: true }).waitFor();
  await food.getByLabel("Carbohydrate measure").selectOption("total_by_difference");
  await food.getByText("7 g carbs estimated", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Add gel or snack" }).click();
  const gel = page.getByRole("group", { name: "Gel or snack 2" });
  await gel.getByLabel("Gel or snack", { exact: true }).selectOption("sis-go-isotonic-orange-eu");
  await gel.getByText(/4 mg sodium estimated/).waitFor();
  await review(page);
  await page.getByLabel("Packed and planned totals").getByText(/29 g carbs/).first().waitFor();
  await page.getByText(/3 g fibre.*20 g polyols/).waitFor();
});

test("a resealable gel shows whole pouches and measured servings across the ride", { timeout: 30_000 }, async t => {
  const page = await visit(t);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByLabel("Ride hours").fill("2");
  await build(page);
  await page.getByRole("button", { name: "Add bottle" }).click();
  await page.getByRole("button", { name: "Add gel or snack" }).click();
  const food = page.getByRole("group", { name: "Gel or snack 1" });
  await food.getByLabel("Gel or snack", { exact: true }).selectOption("precision-pf90-gel");
  assert.equal(await food.getByLabel("Pouches").inputValue(), "1");
  await food.getByText(/90 g carbs.*3 labelled servings/).waitFor();
  await food.getByText("Keep some as spare", { exact: true }).click();
  await food.getByLabel("Servings to eat").fill("2");
  await page.getByRole("button", { name: "Add a refill" }).click();
  await page.getByLabel("Refill amount").fill("250");
  await page.getByLabel("Time into the ride").fill("60");
  await page.getByLabel("I know water will be available").check();
  await page.getByText("Plan intake before this stop").click();
  await page.getByLabel("Assign amounts to this leg").check();
  await page.getByLabel(/PF 90 Energy Gel · up to 2 servings/).fill("1");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await review(page);
  await page.getByText("Pack 1 pouch · Precision Fuel & Hydration PF 90 Energy Gel", { exact: true }).waitFor();
  await page.getByText(/Eat 2 of 3 servings · 1 serving spare/).waitFor();
  await page.getByLabel("Packed and planned totals").getByText(/60 g carbs/).waitFor();
  await page.getByRole("button", { name: "On the ride", exact: true }).click();
  await page.getByText(/PF 90 Energy Gel · 2 servings, roughly one every 1 h/).waitFor();
  await page.setViewportSize({ width: 1280, height: 760 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.reload();
  await page.getByText(/Eat 2 of 3 servings · 1 serving spare/).waitFor();
});

test("the recipe bench identifies carbs and sodium supplied by the same powder", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("target");
  await page.getByLabel("Carbs for the batch").fill("36");
  await page.getByLabel("Sodium in the finished mix").fill("500");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  const salt = page.getByRole("group", { name: "Ingredient 1" });
  await salt.getByLabel("Ingredient", { exact: true }).selectOption("nacl-pure");
  await salt.getByLabel("Calculate this amount").uncheck();
  await salt.getByLabel("Amount used").fill("1");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  const powder = page.getByRole("group", { name: "Ingredient 2" });
  await powder.getByLabel("Ingredient", { exact: true }).selectOption("sis-go-electrolyte-orange");
  await powder.getByLabel("Available stock").fill("40");
  await page.getByText("Carb target covered.", { exact: true }).waitFor();
  await page.getByText("255.4 mg sodium above target.", { exact: true }).waitFor();
  await page.getByText("The fixed ingredients already exceed the sodium target.").waitFor();
  await page.getByText(/SiS GO Electrolyte Sports Fuel Orange.*contributes to the sodium excess/).waitFor();
  await powder.getByLabel("Calculate this amount").uncheck();
  await powder.getByLabel("Amount used").fill("10");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  await page.getByRole("group", { name: "Ingredient 3" }).getByLabel("Ingredient", { exact: true }).selectOption("sucrose-pure");
  await page.getByText("Mix limits and preferences").click();
  await page.getByLabel("Glucose per 1 part fructose").fill("2");
  await page.getByLabel("Require this ratio").check();
  await page.getByText(/Cannot verify the required ratio with the fixed ingredients/).waitFor();
  await page.getByText("27 g carb short.", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test("the target editor keeps citrus amounts under rider control", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("target");
  await page.getByLabel("Carbs for the batch").fill("32");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  const juice = page.getByRole("group", { name: "Ingredient 1" });
  await juice.getByLabel("Ingredient", { exact: true }).selectOption("lemon-juice");
  await juice.getByRole("button", { name: "Use values from my label" }).click();
  await juice.getByLabel("Carbohydrate measure").selectOption("declared");
  await juice.getByLabel("Reported carbohydrate on this basis").fill("8");
  await juice.getByLabel("Elemental sodium on this basis").fill("12");
  assert.equal(await juice.getByLabel("Calculate this amount").count(), 0);
  await juice.getByLabel("Amount used").fill("50");
  await page.getByText(/4 g carbs · 6 mg sodium per batch/).waitFor();
  await page.getByText("28 g carb short.", { exact: true }).waitFor();
});

test("sweat estimates, hourly sodium and refill leg intake stay separate", { timeout: 30_000 }, async t => {
  const page = await visit(t);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByLabel("Ride hours").fill("2");
  await build(page);
  await page.getByText("Fine-tune targets", { exact: true }).click();
  await page.getByLabel("Elapsed intake window").fill("180");
  await page.getByLabel("Sodium target per hour").fill("300");
  await page.getByLabel("Exact fluid per hour").fill("600");
  await page.getByText("Sweat measurements", { exact: true }).click();
  await page.getByLabel("Measured sweat rate").fill("750");
  await page.getByLabel("Measured sweat sodium").fill("800");
  await page.getByText(/Estimated sweat loss · 750 mL\/h. Estimated sodium loss · 600 mg\/h/).waitFor();
  await page.getByText("Sodium · 300 mg/h target · 900 mg for the ride").waitFor();
  await page.getByRole("button", { name: "Add bottle" }).click();
  await page.getByRole("button", { name: "Add bottle" }).click();
  await page.getByLabel("Bottle 2 contents").selectOption("drink");
  await page.getByText("Edit bottle 2 recipe", { exact: true }).click();
  const bottle = page.getByRole("article", { name: "Bottle 2" });
  await bottle.getByLabel("Carb blend").selectOption("sugar");
  await bottle.getByLabel("What will you add for sodium?").selectOption("salt");
  await bottle.getByText("Fill amount and spares", { exact: true }).click();
  await bottle.getByLabel("Planned drinking").fill("300");
  await page.getByRole("button", { name: "Add gel or snack" }).click();
  const food = page.getByRole("group", { name: "Gel or snack 1" });
  await food.getByLabel("Gel or snack", { exact: true }).selectOption("custom");
  await food.getByLabel("Name (optional)").fill("Synthetic food");
  await food.getByLabel("Carbs per serving").fill("10");
  await food.getByLabel("Sodium per serving").fill("20");
  await page.getByText("Sodium by source", { exact: true }).click();
  await page.getByText("Bottle 2 · 300 mL planned · 498.3 mg/L · 149.5 mg").waitFor();
  await page.getByText("Synthetic food · 1 serving planned · 20 mg").waitFor();
  await page.getByText("243.5 mg/h to add").waitFor();
  await page.getByRole("button", { name: "Add a refill" }).click();
  await page.getByLabel("Refill amount").fill("400");
  await page.getByLabel("Time into the ride").fill("60");
  await page.getByLabel("Where you’ll refill").fill("Synthetic cafe");
  await page.getByLabel("I know water will be available").check();
  await page.getByText("Planned use of this refill", { exact: true }).click();
  await page.getByLabel("Planned drinking from pickup").fill("200");
  await page.getByText("Plan intake before this stop", { exact: true }).click();
  await page.getByLabel("Assign amounts to this leg").check();
  await page.getByLabel(/Bottle 1 · up to 750 mL/).fill("50");
  await page.getByText(/short of room for 350 mL/).waitFor();
  await review(page);
  await page.getByRole("heading", { name: "Intake between stops" }).waitFor();
  await page.getByText("Drinking fluid · 600 mL target · 50 mL planned · 550 mL to add").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test("the exact powder recipe exposes an unknown blend and copies its prep instructions", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("Unavailable")) } });
  });
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByLabel("Recipe mode").selectOption("target");
  await page.getByRole("button", { name: "Add ingredient" }).click();
  const row = page.getByRole("group", { name: "Ingredient 1" });
  await row.getByLabel("Ingredient", { exact: true }).selectOption("sis-go-electrolyte-lemon-lime");
  await row.getByLabel("Calculate this amount").uncheck();
  await row.getByLabel("Amount used").fill("20");
  await page.getByLabel("Carbs for the batch").fill("18");
  await page.getByText("18 g carbs · 119.5 mg sodium per batch").waitFor();
  await page.getByText("Glucose-to-fructose split unknown · 18 g of recorded carbs unallocated").waitFor();
  await page.getByRole("button", { name: "Copy recipe" }).click();
  assert.match(await page.getByLabel("Recipe text").inputValue(), /The pack uses 40 g powder in 500 mL water/);
});

test("a changed moving time can repair the intake window and transfer a ride target to a bottle", { timeout: 25_000 }, async t => {
  const page = await visit(t);
  await page.getByLabel("Ride hours").fill("2");
  await build(page);
  await page.getByText("Fine-tune targets", { exact: true }).click();
  await page.getByLabel("Elapsed intake window").fill("180");
  await page.getByRole("button", { name: "Edit ride", exact: true }).click();
  await page.getByLabel("Ride hours").fill("4");
  await build(page);
  await page.getByRole("alert").getByText(/intake window must cover the moving time/).waitFor();
  await page.locator("#ride-intake-window:focus").waitFor();
  await page.getByLabel("Elapsed intake window").fill("240");
  await build(page);
  await page.getByRole("button", { name: "Add bottle" }).click();
  await page.getByLabel("Bottle 1 contents").selectOption("drink");
  await page.getByText("Edit bottle 1 recipe", { exact: true }).click();
  const bottle = page.getByRole("article", { name: "Bottle 1" });
  await bottle.getByLabel("Recipe mode").selectOption("target");
  await bottle.getByRole("button", { name: "Use 240 g from ride target" }).click();
  assert.equal(await bottle.getByLabel("Carbs for the batch").inputValue(), "240");
});

test("a syrup-based refill lists measured ingredients separately from pickup water", { timeout: 25_000 }, async t => {
  const page = await visit(t);
  await page.getByLabel("Ride hours").fill("2");
  await build(page);
  await page.getByRole("button", { name: "Add bottle" }).click();
  await page.getByLabel("Bottle 1 contents").selectOption("drink");
  await page.getByText("Edit bottle 1 recipe", { exact: true }).click();
  const bottle = page.getByRole("article", { name: "Bottle 1" });
  await bottle.getByLabel("Recipe mode").selectOption("check");
  await bottle.getByRole("button", { name: "Remove ingredient 2" }).click();
  await bottle.getByRole("button", { name: "Remove ingredient 1" }).click();
  await bottle.getByRole("button", { name: "Add ingredient" }).click();
  await bottle.getByLabel("Ingredient", { exact: true }).selectOption("maple-afcd");
  await bottle.getByLabel("Amount used").fill("75");
  await page.getByRole("button", { name: "Add a refill" }).click();
  await page.getByLabel("Refill amount").fill("500");
  await page.getByLabel("Refill with").selectOption("drink");
  await page.getByLabel("Where you’ll refill").fill("Test stop");
  await page.getByLabel("I know water will be available").check();
  await review(page);
  await page.getByRole("checkbox", { name: "Pack measured refill ingredients · 500 mL at Test stop" }).waitFor();
  await page.getByText("50 mL", { exact: true }).waitFor();
  await page.getByText("Pack the measured ingredients. Pick up the water at the stop.").waitFor();
});

test("approved browser location can retry a forecast and recover with manual weather", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: success => success({ coords: { latitude: -33.1234, longitude: 150.9876 } }) },
    });
  });
  await page.clock.setFixedTime(new Date("2026-01-01T06:00:00Z"));
  await weather(page);
  await page.getByLabel("Ride start time").fill("2026-01-01T08:00");
  const first = Date.UTC(2026, 0, 1, 8) / 1000;
  let requests = 0;
  await page.route("https://api.open-meteo.com/**", route => {
    requests += 1;
    const params = new URL(route.request().url()).searchParams;
    assert.deepEqual([params.get("latitude"), params.get("longitude")], ["-33.12", "150.99"]);
    if (requests === 1) return route.abort();
    return route.fulfill({
      json: {
        timezone: "UTC",
        hourly: {
          time: [first, first + 3600], temperature_2m: [28, 31],
          relative_humidity_2m: [60, 70], apparent_temperature: [30, 35],
        },
      },
    });
  });
  await page.context().grantPermissions(["geolocation"]);
  await page.getByText("Forecast unavailable. Try again or enter weather manually.").waitFor();
  await page.getByLabel("Ride hours").fill("1");
  await build(page);
  await page.getByText("About these estimates", { exact: true }).click();
  await page.getByText(/Weather is unknown/).waitFor();
  await editRide(page);
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "1");
  await page.getByLabel("Ride hours").clear();
  await page.getByRole("button", { name: "Try forecast again" }).click();
  await page.getByText("Set your moving time to see the forecast for the ride.").waitFor();

  await page.getByLabel("Ride hours").fill("1");
  await page.getByText("Today, 8–9 am · 28 °C · 60% humidity").waitFor();
  await page.getByLabel("Ride minutes").fill("30");
  await page.getByText("Today, 8–9:30 am · 28–31 °C · 60–70% humidity").waitFor();
  assert.equal(requests, 2);

  await page.getByLabel("Ride start time").fill("2026-01-03T09:00");
  await page.getByText("That ride time is outside the available forecast. Enter conditions manually.").waitFor();
  await page.getByRole("button", { name: "Enter weather manually" }).click();
  await page.locator("#ride-temperature:focus").waitFor();
  await page.getByLabel("Low temperature").fill("19");
  await page.getByLabel("High temperature").fill("24");
  await page.getByLabel("Low humidity").fill("45");
  await page.getByLabel("High humidity").fill("55");
  await page.getByLabel("Ride start time").fill("2026-01-03T10:00");
  assert.equal(await page.getByLabel("Low temperature").inputValue(), "19");
  assert.equal(await page.getByLabel("Low humidity").inputValue(), "45");
  assert.equal(await page.getByLabel("High temperature").inputValue(), "24");
  assert.equal(await page.getByLabel("High humidity").inputValue(), "55");
  const upperTemperature = page.getByRole("slider", { name: "Upper temperature bound" });
  await upperTemperature.press("ArrowRight");
  assert.equal(await page.getByLabel("High temperature").inputValue(), "25");
  const lowerHumidity = page.getByRole("slider", { name: "Lower humidity bound" });
  await lowerHumidity.press("End");
  assert.equal(await page.getByLabel("Low humidity").inputValue(), "55");
  assert.equal(await page.getByLabel("High humidity").inputValue(), "55");
  await build(page);
  await page.getByText("About these estimates", { exact: true }).click();
  await page.getByText(/uses the cooler ride conditions/).waitFor();

  await editRide(page);
  await page.getByRole("button", { name: "Use a forecast" }).click();
  await page.locator("#ride-town:focus").waitFor();
  const town = page.getByRole("combobox", { name: "Town or postcode" });
  await page.route("https://geocoding-api.open-meteo.com/**", route => route.fulfill({ json: {} }), { times: 1 });
  await town.fill("Example Town");
  await page.getByText(/No matches/).waitFor();
  await town.fill("Another Town");
  await page.getByText(/Place search is unavailable/).waitFor();
});

test("a pre-change draft and saved plan reopen independently under the existing key", { timeout: 20_000 }, async t => {
  const page = await visit(t, key => {
    if (localStorage.getItem(key)) return;
    const shared = {
      form: { hours: "2", minutes: "0", temperature: "20", fuelTarget: "60", waterTarget: "800", gelId: "maurten-100", gelQuantity: "1", snack: "15" },
      containers: [{ id: "mix", kind: "drink", volume: 750 }, { id: "second", kind: "drink", volume: 750 }],
      overrides: {
        mix: { kind: "drink", volume: 750, ratio: "sugar", carbs: 60, concentration: 8, sugar: 60, maltodextrin: 0,
          sodium: 0, sodiumRate: 0, sodiumIngredient: "none", citrate: "unknown", dose: null, doseCarbs: null },
      },
      showRefill: true,
    };
    localStorage.setItem(key, JSON.stringify({
      draft: { ...shared, form: { ...shared.form, hours: "3" } },
      saved: shared,
    }));
  });
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "3");
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText("For a steady ride of 2 h.").waitFor();
  const checklist = page.getByRole("region", { name: "Packing checklist" });
  await checklist.getByRole("checkbox", { name: "Pack 1 × Maurten Gel 100" }).waitFor();
  await checklist.getByRole("checkbox", { name: "Pack 1 × Snack" }).waitFor();
  await checklist.getByText("60 g", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Edit pack", exact: true }).click();
  await page.locator("#pack-title:focus").waitFor();
  assert.equal(await page.getByLabel("Bottle 1 contents").inputValue(), "drink");
  assert.equal(await page.getByLabel("I know water will be available").isChecked(), false);
  await page.getByRole("status", { name: "Live packing progress" }).getByText("100 mL to add").waitFor();
  await editRide(page);
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "2");
  await page.getByLabel("Ride hours").fill("1");
  await page.getByRole("button", { name: "Back to current draft" }).click();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "3");
  await page.reload();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "3");
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "1");
  await page.getByText("Unsaved edits to the opened plan.").waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Discard saved-plan edits" }).click();
  await page.getByText("For a steady ride of 2 h.").waitFor();
});

test("a plan remains usable with browser storage blocked", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage unavailable", "SecurityError"); },
    });
  });
  await page.getByLabel("Ride minutes").fill("30");
  await build(page);
  await review(page);
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.getByText(/Browser storage is unavailable/).waitFor();
  await editRide(page);
  await page.getByLabel("Ride minutes").fill("40");
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText("For a steady ride of 30 min.").waitFor();
});

test("the builder and ride guide show timed, untimed and pending refill limits", { timeout: 25_000 }, async t => {
  const page = await visit(t);
  await page.getByLabel("Ride hours").fill("3");
  await build(page);
  await page.getByRole("button", { name: "Add bottle", exact: true }).click();
  await page.getByRole("button", { name: "Add bottle", exact: true }).click();
  await page.getByLabel("Bottle 2 contents").selectOption("drink");
  const live = page.getByRole("status", { name: "Live packing progress" });
  await page.getByText("Edit bottle 2 recipe", { exact: true }).click();
  const concentration = page.getByRole("article", { name: "Bottle 2" }).getByRole("spinbutton", { name: /Carb concentration/ });
  await concentration.clear();
  await live.getByText("300 mL to add").waitFor();
  await page.getByText("Provisional totals · Check the incomplete items below.").waitFor();
  await review(page);
  await page.locator(".kit-card:focus").getByText("Check the recipe for bottle 2.").waitFor();
  await concentration.fill("6");

  await page.getByRole("button", { name: "Add a refill" }).click();
  await page.getByLabel("Where you’ll refill").fill("Cafe");
  await review(page);
  await page.getByText("Refill at Cafe · Pending, excluded from the totals.", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Edit pack", exact: true }).click();
  await page.getByLabel("I know water will be available").check();
  await page.getByText("Check refill timing or space", { exact: true }).waitFor();
  await page.getByText(/Check when you can stop and how much room/).waitFor();
  await page.getByLabel("Refill amount").fill("750");
  await page.getByLabel("Time into the ride").fill("1");
  await page.getByText(/short of room for 740 mL/).waitFor();
  await page.getByLabel("Refill amount").fill("300");
  await page.getByLabel("Time into the ride").fill("160");
  await page.getByText(/100 mL short before this stop/).waitFor();
  await live.getByText("100 mL short before refill", { exact: true }).waitFor();

  await page.getByRole("button", { name: "Add gel or snack" }).click();
  const gels = page.getByRole("group", { name: "Gel or snack 1" });
  await gels.getByLabel("Gel or snack", { exact: true }).selectOption("maurten-gel-100");
  await gels.getByLabel("Servings", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Add gel or snack" }).click();
  const food = page.getByRole("group", { name: "Gel or snack 2" });
  await food.getByLabel("Gel or snack", { exact: true }).selectOption("custom");
  await food.getByLabel("Name (optional)").fill("Oat bar");
  await food.getByLabel("Carbs per serving").fill("20");
  await review(page);
  await page.getByRole("button", { name: "Save this packing plan" }).waitFor();
  await page.getByRole("button", { name: "On the ride", exact: true }).click();
  await page.locator("#rhythm-title:focus").waitFor();
  await page.getByText(/100 mL short before this stop/).waitFor();
  await page.getByText("Maurten Gel 100 (40 g) · 3 servings, roughly one every 1 h").waitFor();
  await page.getByText("Oat bar · 1 serving at a convenient break").waitFor();
});

test("browser history, saved checkmarks, and an edited kit survive a returning ride", { timeout: 30_000 }, async t => {
  const page = await visit(t);
  await page.getByLabel("Ride hours").fill("3");
  await build(page);
  await page.getByRole("button", { name: "Add bottle", exact: true }).click();
  await page.goBack();
  await page.locator("#ride-details-title:focus").waitFor();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "3");
  await page.goForward();
  await page.locator("#pack-title:focus").waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Build your pack" }).waitFor();
  assert.equal(await page.getByLabel("Bottle 1 size (mL)").inputValue(), "750");
  await review(page);
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.getByText("Packing plan saved in this browser.").waitFor();
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  const bottleCheck = page.getByRole("checkbox", { name: "Fill bottle 1 · 750 mL plain water" });
  await bottleCheck.check();
  await page.getByRole("button", { name: "Edit pack", exact: true }).click();
  await page.getByRole("button", { name: "Add bottle", exact: true }).click();
  await page.getByRole("button", { name: "Back to current draft" }).click();
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  assert.equal(await page.getByLabel("Bottle 2 size (mL)").inputValue(), "750");
  await review(page);
  assert.equal(await bottleCheck.isChecked(), true);
  await page.reload();
  await bottleCheck.waitFor();
  assert.equal(await bottleCheck.isChecked(), true);
  await page.getByRole("button", { name: "Discard saved-plan edits" }).waitFor();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Discard saved-plan edits" }).click();
  assert.equal(await bottleCheck.isChecked(), true);
  assert.equal(await page.getByRole("checkbox", { name: /Fill bottle 2/ }).count(), 0);
  await page.getByRole("button", { name: "Start another ride" }).click();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "");
  await page.getByLabel("Ride hours").fill("2");
  await build(page);
  await page.getByRole("button", { name: "Add bottle", exact: true }).click();
  await page.getByLabel("Bottle 1 size (mL)").fill("950");
  await page.getByRole("button", { name: "Add a refill" }).click();
  await page.getByLabel("Where you’ll refill").fill("Park");
  await page.getByLabel("I know water will be available").check();
  const replace = page.getByRole("button", { name: "Replace with kit from last saved plan" });
  page.once("dialog", dialog => dialog.dismiss());
  await replace.click();
  assert.equal(await page.getByLabel("Bottle 1 size (mL)").inputValue(), "950");
  page.once("dialog", dialog => dialog.accept());
  await replace.click();
  await page.getByText("Kit copied. Relink Park to count it again.").waitFor();
  await page.getByRole("button", { name: "Undo kit replacement" }).click();
  assert.equal(await page.getByLabel("Bottle 1 size (mL)").inputValue(), "950");
  assert.equal(await page.getByLabel("I know water will be available").isChecked(), true);
  page.once("dialog", dialog => dialog.accept());
  await replace.click();
  assert.equal(await page.getByLabel("Where you’ll refill").inputValue(), "Park");
  assert.equal(await page.getByLabel("I know water will be available").isDisabled(), true);
  await page.getByLabel("Refill bottle").selectOption({ label: "Bottle 1 · 750 mL" });
  await page.getByLabel("Refill amount").fill("500");
  await page.getByLabel("I know water will be available").check();
  await review(page);
  await page.getByText("Refill at Park", { exact: true }).waitFor();
});
