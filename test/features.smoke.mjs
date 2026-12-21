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

const packing = page => page.getByRole("button", { name: "Review packing plan" });
const editRide = page => page.getByRole("button", { name: "Edit ride", exact: true }).click();
const manualTime = page => page.getByRole("button", { name: "I know my time", exact: true }).click();

test("the FTP estimate fills an editable riding time", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  await page.getByRole("button", { name: "Estimate from FTP", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: /Use .* and edit/ }).count(), 0);
  await page.getByLabel("Distance").fill("60");
  await page.getByLabel("Total climbing").fill("600");
  await page.getByRole("spinbutton", { name: "FTP", exact: true }).fill("240");
  await page.getByText("2 h 10 min to 2 h 35 min", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Use 2 h 25 min and edit" }).click();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "2");
  assert.equal(await page.getByLabel("Ride minutes").inputValue(), "25");
  await page.getByLabel("Ride minutes").fill("45");
  await page.getByLabel("Effort", { exact: true }).selectOption("hard");
  await packing(page).click();
  await page.getByText("For a hard ride of 2 h 45 min.").waitFor();
});

test("a manual ride validates its kit and updates carry, refill and snack advice", { timeout: 25_000 }, async t => {
  const page = await visit(t);
  await manualTime(page);
  await packing(page).click();
  await page.getByText("Enter your moving time above.", { exact: true }).waitFor();
  await page.getByLabel("Ride hours").fill("4");
  await page.getByRole("button", { name: "Remove bottle 2" }).click();
  await page.getByRole("button", { name: "Remove bottle 1" }).click();
  await packing(page).click();
  await page.getByText("Add a water bottle to include gel in the plan.").waitFor();
  await editRide(page);
  await page.getByRole("button", { name: "Remove gel flask 1" }).click();
  await packing(page).click();
  await page.getByText("Add a container to see what to carry.").waitFor();
  await editRide(page);
  await page.getByRole("button", { name: "Add gel flask" }).click();
  await page.getByLabel("Gel flask 1 size (mL)").waitFor();
  await page.getByRole("button", { name: "Remove gel flask 1" }).click();
  await page.getByRole("button", { name: "Add bottle" }).click();
  const size = page.getByLabel("Bottle 1 size (mL)");
  await size.clear();
  await page.getByRole("alert").getByText(/Enter a positive size/).waitFor();
  await size.fill("750");
  await page.getByRole("button", { name: "Enter weather manually" }).click();
  await page.getByLabel("Low temperature").fill("20");
  await page.getByLabel("Low humidity").fill("101");
  await page.getByRole("alert").getByText(/humidity is between 0 and 100/).waitFor();
  await page.getByLabel("Low humidity").fill("55");
  await packing(page).click();
  await page.getByText(/Carry about 1,250 mL more/).waitFor();
  assert.equal(await page.getByRole("heading", { name: "Refill alternative" }).count(), 0);
  await page.getByRole("button", { name: "Show a refill alternative" }).click();
  await page.getByText(/Pre-weigh one portion/).waitFor();
  await page.getByText(/One refill still leaves 500 mL/).waitFor();
  await page.getByRole("button", { name: "Mix the refill · 750 mL" }).click();
  await page.getByRole("heading", { name: "Make a mix" }).waitFor();
  await page.getByRole("radio", { name: /Stronger/ }).check();
  await page.getByRole("button", { name: "Use this recipe in my plan" }).click();
  await page.getByText("For a water-only stop, use the same refill volume in plain water. The plan then has 60 g less fuel than the sachet option.").waitFor();
  await page.getByRole("button", { name: "Add 180 g from food" }).click();
  assert.equal(await page.getByLabel("Carbs per serving").inputValue(), "180");
  await packing(page).click();
  await page.getByText("180 g of carbs · 0 mL of drinking fluid").waitFor();
  assert.equal(await page.getByText("Dry mix sachet", { exact: false }).count(), 0);
  await editRide(page);
  await size.fill("700");
  await packing(page).click();
  await page.getByText("Pack 700 mL · Drink 700 mL · 42 g of carbs", { exact: true }).waitFor();
});

test("a linked gel recipe updates planned doses only when applied", { timeout: 20_000 }, async t => {
  const page = await visit(t);
  await manualTime(page);
  await page.getByLabel("Ride hours").fill("1");
  await page.getByLabel("Effort", { exact: true }).selectOption("hard");
  await page.getByRole("button", { name: "Enter weather manually" }).click();
  await page.getByLabel("Low temperature").fill("32");
  await page.getByLabel("Low humidity").fill("70");
  await packing(page).click();
  const edit = page.getByRole("button", { name: "Mix this gel · 150 mL" });
  await page.getByText(/1 × 25 mL doses · 15 g of carbs/).waitFor();
  await edit.click();
  await page.getByText("Fine-tune recipe", { exact: true }).click();
  await page.getByLabel("Dose size").fill("30");
  await page.getByRole("button", { name: "Plan a ride", exact: true }).click();
  await page.getByText(/1 × 25 mL doses · 15 g of carbs/).waitFor();
  await edit.click();
  await page.getByText("Fine-tune recipe", { exact: true }).click();
  assert.equal(await page.getByLabel("Dose size").inputValue(), "25");
  await page.getByLabel("Dose size").fill("30");
  await page.getByRole("button", { name: "Use this recipe in my plan" }).click();
  await page.getByText(/1 × 30 mL doses · 18 g of carbs/).waitFor();
  const intake = page.getByLabel("Planned intake");
  assert.match(await intake.innerText(), /Planned fluids\s+700 mL\s+Planned carbs\s+18 g/);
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
  await page.getByLabel("What does the packet say?").selectOption("anhydrous");
  await page.getByText("1.12 g", { exact: true }).waitFor();
  await page.getByLabel("What does the packet say?").selectOption("dihydrate");
  await page.getByText("1.28 g", { exact: true }).waitFor();
  await page.getByLabel("Glucose to fructose").selectOption("sugar");
  await page.getByRole("button", { name: "Copy recipe" }).click();
  const fallback = page.getByLabel("Recipe text");
  await fallback.waitFor();
  const copied = await fallback.inputValue();
  assert.match(copied, /^500 mL sports drink\n40 g carbs · 8% carbs · 300 mg sodium target/m);
  assert.match(copied, /Table sugar: 40 g\nMaltodextrin: 0 g\nSodium citrate powder: 1.28 g/);
  assert.match(copied, /Top up to 500 mL finished volume and shake/);

  await page.getByLabel("Mix type").selectOption("gel");
  assert.equal(await fallback.isVisible(), false);
  assert.equal(await sodium.isVisible(), false);
  await page.getByLabel("Finished volume").fill("120");
  await page.getByText("Everyday", { exact: true }).click();
  await page.getByLabel("Dose size").fill("30");
  await page.getByText("18 g carbs per 30 mL dose").waitFor();
  await page.getByLabel("Dose size").fill("121");
  await page.getByRole("alert").getByText(/gel dose no larger than the flask/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Copy recipe" }).isDisabled(), true);
});

test("approved browser location can retry a forecast and recover with manual weather", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: success => success({ coords: { latitude: -33.1234, longitude: 150.9876 } }) },
    });
  });
  await page.clock.setFixedTime(new Date("2026-01-01T06:00:00Z"));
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
  await page.getByRole("button", { name: "Try forecast again" }).click();
  await page.getByText("Set your moving time to see the forecast for the ride.").waitFor();

  await manualTime(page);
  await page.getByLabel("Ride hours").fill("1");
  await page.getByText("Today, 8–9 am · 28 °C · 60% humidity").waitFor();
  await page.getByLabel("Ride minutes").fill("30");
  await page.getByText("Today, 8–9:30 am · 28–31 °C · 60–70% humidity").waitFor();
  assert.equal(requests, 2);

  await page.getByLabel("Ride start time").fill("2026-01-03T09:00");
  await page.getByText("That ride time is outside the available forecast. Enter conditions manually.").waitFor();
  await page.getByRole("button", { name: "Enter weather manually" }).click();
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
  await packing(page).click();
  await page.getByText("Starting targets and assumptions", { exact: true }).click();
  await page.getByText(/uses the cooler ride conditions/).waitFor();

  await editRide(page);
  await page.getByRole("button", { name: "Use a forecast" }).click();
  const town = page.getByRole("combobox", { name: "Town or postcode" });
  await page.route("https://geocoding-api.open-meteo.com/**", route => route.fulfill({ json: {} }), { times: 1 });
  await town.fill("Example Town");
  await page.getByText(/No matches/).waitFor();
  await town.fill("Another Town");
  await page.getByText(/Place search is unavailable/).waitFor();
});

test("the current draft and explicitly saved plan reopen independently", { timeout: 20_000 }, async t => {
  const page = await visit(t, key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, "{broken json");
  });
  await manualTime(page);
  await page.getByLabel("Ride hours").fill("2");
  await packing(page).click();
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.getByText("Packing plan saved in this browser.").waitFor();
  await editRide(page);
  await page.getByLabel("Ride hours").fill("3");
  await page.reload();
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "3");
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText("For a steady ride of 2 h.").waitFor();
  await editRide(page);
  assert.equal(await page.getByLabel("Ride hours").inputValue(), "2");
});

test("a plan remains usable with browser storage blocked", { timeout: 20_000 }, async t => {
  const page = await visit(t, () => {
    Object.defineProperty(window, "localStorage", {
      get() { throw new DOMException("Storage unavailable", "SecurityError"); },
    });
  });
  await manualTime(page);
  await page.getByLabel("Ride minutes").fill("30");
  await packing(page).click();
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.getByText(/Browser storage is unavailable/).waitFor();
  await editRide(page);
  await page.getByLabel("Ride minutes").fill("40");
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText("For a steady ride of 30 min.").waitFor();
});
