import assert from "node:assert/strict";
import test from "node:test";
import { chromium, devices } from "playwright";
import { preview } from "vite";

const storageKey = "fuel-lab-guided-v1";
const savedRide = {
  form: { distance: "60", hours: "2", minutes: "30", paceLow: "20", paceHigh: "30", effort: "steady", start: "2026-01-01T08:00", temperature: "20", fuelTarget: "60",
    gelId: "maurten-100", gelQuantity: "1", snack: "15" },
  containers: [
    { id: "synthetic-bottle", kind: "drink", volume: 750 },
    { id: "synthetic-large-bottle", kind: "drink", volume: 950 },
    { id: "synthetic-flask", kind: "gel", volume: 150 },
  ],
  overrides: {},
  showRefill: false,
};

test("a phone visitor can reopen a plan, estimate moving time, get weather, adjust a recipe, and save", { timeout: 60_000 }, async t => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const address = server.httpServer.address();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "UTC", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date("2026-01-01T13:00:00Z"));
  page.setDefaultTimeout(6_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await context.addInitScript(({ key, ride }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ saved: ride }));
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (_success, fail) => fail({ code: 1 }) },
    });
  }, { key: storageKey, ride: savedRide });

  await page.route("https://geocoding-api.open-meteo.com/**", route => {
    const query = new URL(route.request().url()).searchParams;
    assert.equal(query.has("countryCode"), false);
    assert.equal(query.get("name"), "Sydney");
    return route.fulfill({ json: { results: [
      { id: 6354908, name: "Sydney", country: "Canada", latitude: 10, longitude: 10, timezone: "UTC" },
      { id: 2147714, name: "Sydney", country: "Australia", latitude: -33.1234, longitude: 150.9876, timezone: "UTC" },
    ] } });
  });
  let forecastAvailable = true;
  await page.route("https://api.open-meteo.com/**", route => {
    if (!forecastAvailable) return route.fulfill({ status: 503 });
    const url = new URL(route.request().url());
    assert.equal(url.searchParams.get("latitude"), "-33.12");
    assert.equal(url.searchParams.get("longitude"), "150.99");
    assert.equal(url.searchParams.get("daily"), "sunset");
    const start = Date.UTC(2026, 0, 1, 8) / 1000;
    return route.fulfill({
      json: {
        timezone: "UTC",
        daily: { sunset: [Date.UTC(2026, 0, 1, 17, 15) / 1000] },
        hourly: {
          time: Array.from({ length: 12 }, (_, hour) => start + hour * 3600),
          temperature_2m: [28, 29, 31, 25, 25, 25, 21, 24, 23, 22, 20, 20],
          relative_humidity_2m: [70, 70, 71, 60, 60, 60, 50, 70, 55, 50, 45, 45],
          apparent_temperature: [30, 31, 36, 26, 26, 26, 20, 26, 23, 22, 19, 19],
        },
      },
    });
  });

  assert.equal((await page.goto(`http://127.0.0.1:${address.port}/`)).status(), 200);
  await page.getByRole("heading", { name: "Plan your ride" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  const ftpMode = page.getByRole("button", { name: "Estimate from FTP", exact: true });
  const ftp = page.getByRole("spinbutton", { name: "FTP", exact: true });
  const riderWeight = page.getByLabel("Rider weight");
  const review = page.getByRole("button", { name: "Review packing plan", exact: true });
  const editRide = page.getByRole("button", { name: "Edit ride", exact: true });
  const ftpBox = await ftp.boundingBox();
  assert.equal(await ftpMode.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#ride-distance").getAttribute("required"), "");
  assert.equal(await page.locator("#ride-distance").getAttribute("placeholder"), null);
  const panorama = await page.locator(".ride-photo").boundingBox();
  const heading = await page.getByRole("heading", { name: "Plan your ride" }).boundingBox();
  assert.ok(ftpBox.y + ftpBox.height <= page.viewportSize().height, "FTP is visible without scrolling");
  assert.equal(panorama.x, 0);
  assert.equal(panorama.width, page.viewportSize().width);
  assert.ok(heading.y >= panorama.y && heading.y + heading.height <= panorama.y + panorama.height);
  assert.equal(await page.getByRole("combobox", { name: "Town or postcode" }).count(), 1);
  assert.equal(await page.getByLabel("Low temperature").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Detailed planner" }).count(), 0);
  await ftpMode.click();
  await ftp.waitFor();
  assert.equal(await riderWeight.count(), 0);
  assert.equal(await page.getByLabel("Ride hours").count(), 0);
  await page.getByRole("button", { name: "I know my time", exact: true }).click();
  assert.equal(await ftp.count(), 0);

  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.getByText("For a steady ride of 2 h 30 min.").waitFor();
  assert.equal(await page.locator("#guide-form").isVisible(), false);
  await page.getByText("1 × Maurten Gel 100", { exact: true }).waitFor();
  await page.getByText("15 g of carbs · 0 mL of drinking fluid", { exact: true }).waitFor();
  await editRide.click();
  assert.equal(await page.getByLabel("Ride start time").inputValue(), "2026-01-01T08:00");
  assert.equal(await page.getByLabel("Low temperature").inputValue(), "20");
  await page.getByRole("button", { name: "Remove gel or snack 2" }).click();
  await page.getByRole("button", { name: "Remove gel or snack 1" }).click();
  await ftpMode.click();
  await page.getByLabel("Total climbing").fill("600");
  await ftp.fill("240");
  await page.getByText("2 h 10 min to 2 h 35 min", { exact: true }).waitFor();
  await page.getByLabel("FTP unit").selectOption("wattsPerKg");
  await ftp.fill("3.2");
  await riderWeight.fill("75");
  await page.getByText("2 h 10 min to 2 h 35 min", { exact: true }).waitFor();
  await page.getByLabel("FTP unit").selectOption("watts");
  assert.equal(await riderWeight.count(), 0);
  assert.equal(await ftp.inputValue(), "240");
  await page.getByLabel("FTP unit").selectOption("wattsPerKg");
  assert.equal(await riderWeight.inputValue(), "75");
  assert.equal(await ftp.inputValue(), "3.2");
  await page.getByRole("button", { name: "Use 2 h 25 min and edit" }).click();
  assert.equal(await ftp.count(), 0);
  await review.click();
  await page.getByText("For a steady ride of 2 h 25 min.").waitFor();
  await editRide.click();
  await page.getByLabel("Ride minutes").fill("30");

  await page.getByRole("button", { name: "Use a forecast" }).click();
  const currentLocation = page.getByRole("button", { name: "Use my location", exact: true });
  assert.equal(await currentLocation.count(), 1);
  await currentLocation.click();
  await page.getByText("Current location is unavailable.", { exact: false }).waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Country", exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Find place" }).count(), 0);
  const town = page.getByRole("combobox", { name: "Town or postcode" });
  const matches = page.getByRole("listbox", { name: "Matching places" });
  const kitPosition = () => page.locator("#containers-title").evaluate(el => el.getBoundingClientRect().top + scrollY);
  await town.fill("Sydney");
  await matches.waitFor();
  assert.equal(await matches.getByRole("option").count(), 2);
  const kitTop = await kitPosition();
  await town.press("Escape");
  assert.equal(await town.getAttribute("aria-expanded"), "false");
  assert.equal(await kitPosition(), kitTop);
  await town.press("ArrowDown");
  assert.equal(await matches.getByRole("option", { name: /Sydney Australia/ }).getAttribute("aria-selected"), "true");
  assert.equal(await town.evaluate(el => el === document.activeElement), true);
  await town.press("Enter");
  await page.getByText("Today, 8–10:30 am · 28–31 °C · 70–71% humidity").waitFor();
  await page.getByRole("button", { name: "Use suggested start" }).click();
  assert.equal(await page.getByLabel("Ride start time").inputValue(), "2026-01-01T14:45");
  await page.getByText("Today, 2:45–5:15 pm · 21–24 °C · 50–70% humidity").waitFor();
  await page.getByLabel("Ride start time").fill("2026-01-01T08:00");
  await page.getByText("Today, 8–10:30 am · 28–31 °C · 70–71% humidity").waitFor();

  await review.click();
  await page.getByRole("heading", { name: "Refill alternative" }).waitFor();
  const drinkingFluid = page.getByLabel("Planned intake").locator("dd").filter({ hasText: /mL$/ });
  const beforeGel = await drinkingFluid.innerText();
  await editRide.click();
  const addFood = page.getByRole("button", { name: "Add gel or snack", exact: true });
  const food = index => page.getByRole("group", { name: `Gel or snack ${index}`, exact: true });
  await addFood.click();
  await food(1).getByRole("combobox").selectOption("maurten-100");
  await food(1).getByText("25 g carbs", { exact: true }).waitFor();
  await food(1).getByLabel("Servings").fill("2");
  await food(1).getByText("50 g carbs", { exact: true }).waitFor();
  await food(1).getByText(/about 40 mg sodium/).waitFor();
  assert.equal(await food(1).getByText(/mg caffeine/).count(), 0);
  const productBox = await food(1).getByRole("combobox").boundingBox();
  const servingsBox = await food(1).locator(".kit-input").boundingBox();
  assert.equal(productBox.y, servingsBox.y);
  await addFood.click();
  await food(2).getByRole("combobox").selectOption("sis-go");
  await addFood.click();
  await food(3).getByRole("combobox").selectOption("custom");
  await food(3).getByLabel("Name (optional)").fill("Oat bar");
  await food(3).getByLabel("Carbs per serving").fill("10");
  await review.click();
  await page.getByText("2 × Maurten Gel 100", { exact: true }).waitFor();
  await page.getByText("1 × SiS GO Isotonic · Orange", { exact: true }).waitFor();
  await page.getByText("1 × Oat bar", { exact: true }).waitFor();
  assert.equal(await drinkingFluid.innerText(), beforeGel);

  await editRide.click();
  await page.getByText(/^Adjust what I’ll eat and drink/).click();
  await page.getByText(/lower or raise the estimate by 15%/).waitFor();
  assert.equal(await page.getByLabel("Hourly fuel").count(), 0);
  assert.equal(await page.getByLabel("Hourly water").count(), 0);
  await page.getByText(/Using a saved custom target of 60 g\/h/).waitFor();
  const fuel = page.getByRole("group", { name: "Fuel", exact: true });
  await fuel.getByRole("radio", { name: /Use estimate/ }).check();
  assert.equal(await page.getByText(/Using a saved custom target/).count(), 0);
  const water = page.getByRole("group", { name: "Water", exact: true });
  await water.getByRole("radio", { name: /A little more/ }).check();
  await review.click();
  const assumptions = page.getByText("Starting targets and assumptions", { exact: true });
  await assumptions.click();
  await page.getByText(/Plan uses 60 g\/h/).waitFor();
  await page.getByText(/Plan uses 805 mL\/h/).waitFor();
  await editRide.click();
  await water.getByRole("radio", { name: /Use estimate/ }).check();
  await review.click();
  await assumptions.click();
  await page.getByText(/Plan uses 700 mL\/h/).waitFor();

  await page.getByRole("button", { name: "Mix this bottle · 950 mL" }).click();
  await page.getByRole("heading", { name: "Make a mix" }).waitFor();
  await page.getByRole("radio", { name: /Stronger/ }).check();
  assert.equal(await page.getByLabel("Carbs in this bottle").inputValue(), "76");
  await page.getByLabel("Carbs in this bottle").fill("60");
  const sodium = page.getByLabel("What will you add for sodium?");
  await sodium.selectOption("salt");
  await page.locator(".ingredients").getByText("1.21 g", { exact: true }).waitFor();
  await sodium.selectOption("citrate");
  await page.getByText("Check the label or supplier specification for the citrate form or sodium per gram.").waitFor();
  assert.equal(await page.getByText(/BeerCo/).count(), 0);
  await page.locator(".ingredients").getByText("—", { exact: true }).waitFor();
  await page.getByLabel("What does the packet say?").selectOption("dihydrate");
  await page.locator(".ingredients").getByText("2.03 g", { exact: true }).waitFor();
  await page.getByText("Fine-tune recipe", { exact: true }).click();
  assert.equal(await page.getByLabel("Finished volume").isDisabled(), true);
  await page.getByRole("button", { name: "Copy recipe" }).click();
  await page.getByText("Recipe copied.", { exact: true }).waitFor();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clipboard, /^950 mL sports drink\n60 g carbs/);
  await page.getByRole("button", { name: "Use this recipe in my plan" }).click();
  await page.waitForFunction(() => document.activeElement?.id === "guide-results");
  await page.getByText(/Drink 950 mL · 60 g of carbs/).waitFor();
  await page.getByRole("button", { name: "Save this packing plan" }).click();
  await page.getByText("Packing plan saved in this browser.").waitFor();

  forecastAvailable = false;
  await page.reload();
  await page.getByRole("button", { name: "Open saved packing plan" }).click();
  await page.locator("#guide-results").getByText("Saved forecast · Today, 8–10:30 am · 28–31 °C · 70–71% humidity").waitFor();
  await page.getByText(/Drink 950 mL · 60 g of carbs/).waitFor();
  await page.getByText("2 × Maurten Gel 100", { exact: true }).waitFor();
  await page.getByText("1 × SiS GO Isotonic · Orange", { exact: true }).waitFor();
  await page.getByText("1 × Oat bar", { exact: true }).waitFor();
  await editRide.click();
  assert.equal(await page.getByLabel("Ride minutes").inputValue(), "30");
  assert.equal(await page.getByLabel("Ride start time").inputValue(), "2026-01-01T08:00");
  await page.getByRole("button", { name: "Make a mix" }).click();
  await page.getByText("Gel flask", { exact: true }).click();
  await page.getByText("15 g carbs per 25 mL dose").waitFor();

  await page.setViewportSize({ width: 320, height: 640 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
});
