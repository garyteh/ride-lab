import assert from "node:assert/strict";
import test from "node:test";
import { chromium, devices } from "playwright";
import { preview } from "vite";

const storageKey = "fuel-lab-guided-v1";
const savedRide = {
  form: { distance: "60", hours: "2", minutes: "30", effort: "steady", start: "2026-01-01T08:00", temperature: "20" },
  containers: [
    { id: "synthetic-bottle", kind: "drink", volume: 750 },
    { id: "synthetic-large-bottle", kind: "drink", volume: 950 },
    { id: "synthetic-flask", kind: "gel", volume: 150 },
  ],
  overrides: {},
  showRefill: false,
};

test("a phone visitor can reopen a plan, get weather, adjust a recipe, and save", { timeout: 60_000 }, async t => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const address = server.httpServer.address();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ ...devices["iPhone 13"], permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(6_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await context.addInitScript(({ key, ride }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ draft: ride, saved: ride }));
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (_success, fail) => fail({ code: 1 }) },
    });
  }, { key: storageKey, ride: savedRide });

  await page.route("https://geocoding-api.open-meteo.com/**", route => route.fulfill({
    json: { results: [{ name: "Example Town", latitude: -33.1234, longitude: 150.9876, timezone: "UTC" }] },
  }));
  await page.route("https://api.open-meteo.com/**", route => {
    const url = new URL(route.request().url());
    assert.equal(url.searchParams.get("latitude"), "-33.12");
    assert.equal(url.searchParams.get("longitude"), "150.99");
    const start = Date.UTC(2026, 0, 1, 8) / 1000;
    return route.fulfill({
      json: {
        timezone: "UTC",
        hourly: {
          time: [start, start + 3600, start + 7200],
          temperature_2m: [28, 29, 31],
          relative_humidity_2m: [70, 70, 71],
          apparent_temperature: [30, 31, 36],
        },
      },
    });
  });

  assert.equal((await page.goto(`http://127.0.0.1:${address.port}/`)).status(), 200);
  await page.getByRole("heading", { name: "Plan your ride" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText("For a steady ride of 2 h 30 min.").waitFor();
  await page.getByRole("button", { name: "Use my location for the forecast" }).click();
  await page.getByText("Current location is unavailable.", { exact: false }).waitFor();
  await page.getByRole("searchbox", { name: "Or choose where you’ll ride" }).fill("Example Town");
  await page.getByRole("button", { name: "Find place" }).click();
  await page.getByLabel("Choose a matching place").selectOption({ label: "Example Town" });
  await page.getByText(/31°C and 71% humidity/).waitFor();
  await page.getByRole("heading", { name: "Refill alternative" }).waitFor();
  assert.equal(await page.getByLabel("Temperature").inputValue(), "31");
  assert.equal(await page.getByLabel("Humidity").inputValue(), "71");

  await page.getByRole("button", { name: "Mix this bottle · 950 mL" }).click();
  await page.getByRole("heading", { name: "Recipe bench" }).waitFor();
  await page.getByText("Fine-tune recipe", { exact: true }).click();
  assert.equal(await page.getByLabel("Finished volume").isDisabled(), true);
  await page.getByRole("button", { name: "Enter total grams" }).click();
  await page.getByLabel("Total carbs").fill("60");
  await page.getByRole("button", { name: "Copy recipe" }).click();
  await page.getByText("Recipe copied.", { exact: true }).waitFor();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clipboard, /^950 mL sports drink\n60 g carbs/);
  await page.getByRole("button", { name: "Use this recipe in my plan" }).click();
  await page.getByText(/950 mL to drink · 60 g of carbs/).waitFor();
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.getByText("Packing plan saved in this browser.").waitFor();

  await page.reload();
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText(/950 mL to drink · 60 g of carbs/).waitFor();
  assert.equal(await page.getByLabel("Temperature").inputValue(), "31");
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByText("Gel flask", { exact: true }).click();
  await page.getByText("15 g carbs per 25 mL dose").waitFor();

  await page.setViewportSize({ width: 320, height: 640 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
});
