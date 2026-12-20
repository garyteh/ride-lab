import { numeric } from "./mix.mjs";
import { buildPacking, estimateMinutes, guidance, optionalNumber } from "./guide-model.mjs";
import { currentLocation, findPlaces, getForecast, localDateTime } from "./forecast.mjs";

const byId = id => document.getElementById(id);
const form = byId("guide-form");
const output = byId("guide-results");
const field = name => form.elements.namedItem(name);
const storageKey = "fuel-lab-guided-v1";

const fields = ["distance", "climbing", "hours", "minutes", "effort", "paceLow", "paceHigh", "start",
  "town", "temperature", "humidity", "snack", "fuelTarget", "waterTarget"];
const round = n => Math.round(n);
const effortLabels = { easy: "an easy", steady: "a steady", hard: "a hard" };

function durationText(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}

function newContainer(kind, volume) {
  return { kind, volume, id: crypto.randomUUID() };
}

export function initGuide({ editRecipe, number }) {
  let containers = [newContainer("drink", 750), newContainer("drink", 950), newContainer("gel", 150)];
  let overrides = {};
  let saved = null;
  let estimate = null;
  let preview = false;
  let showRefill = false;
  let activePacking = null;
  let weatherPlace = null;
  let selectedForecast = null;
  let forecastRequest = null;
  let placesRequest = null;
  let places = [];

  function readFields() {
    return Object.fromEntries(fields.map(name => [name, field(name).value]));
  }

  function restore(snapshot) {
    for (const name of fields) field(name).value = snapshot.form[name] ?? "";
    containers = snapshot.containers;
    overrides = snapshot.overrides ?? {};
    if (snapshot.form.snack) byId("guide-snacks").open = true;
    showRefill = Boolean(snapshot.showRefill);
  }

  function loadStorage() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey));
      if (data?.draft?.form && Array.isArray(data.draft.containers)) restore(data.draft);
      saved = data?.saved ?? null;
    } catch {
      // Local storage is optional.
    }
    if (!field("effort").value) field("effort").value = "steady";
    if (!field("start").value) field("start").value = localDateTime();
  }

  function snapshot() {
    return { form: readFields(), containers: structuredClone(containers),
      overrides: structuredClone(overrides), showRefill };
  }

  function storeDraft() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ draft: snapshot(), saved }));
    } catch {
      // Keep the draft usable when local storage is unavailable.
    }
  }

  function readTime() {
    const hours = numeric(field("hours").value || 0);
    const minutes = numeric(field("minutes").value || 0);
    const total = hours * 60 + minutes;
    return Number.isInteger(hours) && Number.isInteger(minutes) && minutes < 60 &&
      Number.isSafeInteger(total) && total > 0 ? total : null;
  }

  function updateEstimate() {
    estimate = estimateMinutes(numeric(field("distance").value),
      numeric(field("paceLow").value), numeric(field("paceHigh").value));
    byId("use-estimate").disabled = !estimate;
    const p = byId("pace-result");
    if (!estimate) {
      p.textContent = "Enter your distance and a slower and faster pace to see a range.";
      return;
    }
    const range = estimate.low === estimate.high ? durationText(estimate.low) :
      `${durationText(estimate.low)} to ${durationText(estimate.high)}`;
    p.textContent = `Roughly ${range}. Use ${durationText(estimate.middle)} as a starting time and adjust it after.`;
  }

  function renderContainers() {
    const list = byId("guide-containers");
    list.replaceChildren();
    containers.forEach((container, index) => {
      const row = document.createElement("div");
      row.className = "guide-container";
      const name = container.kind === "gel" ? "Gel flask" : "Bottle";
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = `${name} ${index + 1} size (mL)`;
      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.step = "1";
      input.required = true;
      input.value = container.volume ?? "";
      input.dataset.container = container.id;
      label.append(input);
      const remove = document.createElement("button");
      remove.className = "remove-button";
      remove.type = "button";
      remove.dataset.remove = container.id;
      remove.setAttribute("aria-label", `Remove ${name.toLowerCase()} ${index + 1}`);
      remove.textContent = "×";
      row.append(label, remove);
      list.append(row);
    });
  }

  function setWeatherMessage(message) {
    byId("weather-message").textContent = message;
  }

  function invalidateForecast(message) {
    forecastRequest?.abort();
    forecastRequest = null;
    if (!selectedForecast) return;
    field("temperature").value = "";
    field("humidity").value = "";
    selectedForecast = null;
    setWeatherMessage(message);
  }

  async function fetchForPlace(place) {
    const minutes = readTime();
    const start = field("start").value;
    weatherPlace = place;
    byId("refresh-forecast").hidden = false;
    if (!minutes || !start) {
      setWeatherMessage("Enter your ride duration and start time, then get the forecast for this place.");
      return;
    }
    invalidateForecast("Refreshing the forecast…");
    const request = new AbortController();
    forecastRequest = request;
    setWeatherMessage(`Looking up ${place.label}…`);
    try {
      const forecast = await getForecast(place, start, minutes,
        AbortSignal.any([request.signal, AbortSignal.timeout(12000)]));
      if (request !== forecastRequest) return;
      selectedForecast = forecast;
      field("temperature").value = forecast.temperature;
      field("humidity").value = forecast.humidity;
      const from = forecast.from.replace("T", " ");
      const until = forecast.from.slice(0, 10) === forecast.until.slice(0, 10)
        ? forecast.until.slice(11) : forecast.until.replace("T", " ");
      setWeatherMessage(`${place.label} · ${from} to ${until} (${forecast.timezone.replaceAll("_", " ")}). ${number(forecast.low)}–${number(forecast.high)}°C at this location. ${number(forecast.temperature)}°C and ${number(forecast.humidity)}% humidity are from the hour that feels hottest.`);
      updateDraft();
    } catch (error) {
      if (request !== forecastRequest) return;
      setWeatherMessage(`${error.name === "TimeoutError" ? "The weather lookup timed out." : error instanceof TypeError ? "Couldn’t reach the weather service." : error.message} You can enter conditions below.`);
      updateDraft();
    }
  }

  byId("current-forecast").addEventListener("click", async event => {
    const button = event.currentTarget;
    if (!readTime() || !field("start").value) {
      setWeatherMessage("Enter your ride duration and start time first.");
      return;
    }
    button.disabled = true;
    setWeatherMessage("Waiting for your browser location…");
    try {
      const place = await currentLocation();
      if (!weatherPlace && !field("town").value) {
        field("start").value ||= localDateTime();
      }
      await fetchForPlace(place);
    } catch {
      setWeatherMessage("Current location is unavailable. Find a place or enter the weather yourself.");
    } finally {
      button.disabled = false;
    }
  });

  byId("find-town").addEventListener("click", async () => {
    const name = field("town").value.trim();
    if (name.length < 2) {
      setWeatherMessage("Enter a town or postcode.");
      return;
    }
    placesRequest?.abort();
    const request = new AbortController();
    placesRequest = request;
    const panel = byId("weather-places");
    panel.hidden = true;
    setWeatherMessage("Searching for places…");
    try {
      places = await findPlaces(name, AbortSignal.any([request.signal, AbortSignal.timeout(12000)]));
      if (request !== placesRequest) return;
      if (!places.length) {
        setWeatherMessage("No matching place. Try a nearby town or enter the weather yourself.");
        return;
      }
      panel.replaceChildren();
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = "Choose a matching place";
      const select = document.createElement("select");
      select.append(new Option("Select a place…", ""));
      places.forEach((place, index) => select.append(new Option(place.label, index)));
      select.addEventListener("change", () => {
        if (select.value !== "") fetchForPlace(places[Number(select.value)]);
      });
      label.append(select);
      panel.append(label);
      panel.hidden = false;
      setWeatherMessage("Choose the place closest to your ride.");
    } catch {
      if (request !== placesRequest) return;
      setWeatherMessage("Couldn’t search for places. You can enter the weather yourself.");
    }
  });

  byId("refresh-forecast").addEventListener("click", () => {
    if (weatherPlace) fetchForPlace(weatherPlace);
  });

  function recipeButton(portion, refill) {
    const label = refill ? "Mix the refill" : portion.kind === "gel" ? "Mix this gel" : "Mix this bottle";
    return `<button type="button" class="inline-button" aria-label="${label} · ${number(portion.bottle.volume)} mL" data-mix="${portion.bottle.id}" data-refill="${Number(refill)}">${label}</button>`;
  }

  function portionRow(portion, refill = false) {
    const { bottle, used, kind, recipe, carbs, doses } = portion;
    const info = kind === "gel"
      ? `${number(doses)} × ${number(recipe.dose)} mL doses · ${number(carbs)} g of carbs. Sip with plain water.`
      : `${number(used)} mL to drink${carbs ? ` · ${number(carbs)} g of carbs` : ""}.`;
    const fill = kind === "drink" ? (refill ? "Dry mix sachet" : "Drink mix") : kind === "gel" ? "Gel flask" : "Plain water";
    const preparation = recipe
      ? refill ? `Pre-weigh one portion. Refill and mix to ${number(bottle.volume)} mL. `
        : `Mix and pack ${number(bottle.volume)} mL. `
      : refill ? `Add ${number(used)} mL at the stop. ` : `Pack ${number(used)} mL. `;
    return `<div class="guide-portion">
      <div><strong>${number(bottle.volume)} mL · ${fill}</strong>
        <p>${preparation}Plan to use ${info}</p></div>
      ${recipe ? recipeButton(portion, refill) : ""}
    </div>`;
  }

  function renderPreview() {
    if (!preview) return;
    const input = readFields();
    const minutes = readTime();
    const temperature = input.temperature === "" ? null : Number(input.temperature);
    const humidity = optionalNumber(input.humidity);
    const fuelTarget = optionalNumber(input.fuelTarget);
    const waterTarget = optionalNumber(input.waterTarget);
    const snack = optionalNumber(input.snack) ?? 0;
    const validContainers = containers.every(({ volume }) => Number.isSafeInteger(volume) && volume > 0);
    const validNumbers = [humidity, fuelTarget, waterTarget, snack, optionalNumber(input.distance), optionalNumber(input.climbing)]
      .every(value => value == null || Number.isFinite(value));
    const warning = byId("guide-error");
    const invalid = !minutes ? "Enter a riding time or use the time estimate above." :
      !validContainers ? "Enter a positive size for each container." :
      (!validNumbers || humidity > 100 || (temperature != null && !Number.isFinite(temperature)))
        ? "Check that distances, targets, and snack amounts are positive and humidity is between 0 and 100." : "";
    warning.hidden = !invalid;
    warning.textContent = invalid;
    if (invalid) {
      activePacking = null;
      output.innerHTML = '<section class="panel guide-intro"><h3>Your packing plan</h3><p>Check your ride details to see what to pack.</p></section>';
      return;
    }

    const advice = guidance({ minutes, effort: input.effort, temperature, humidity, fuelTarget, waterTarget });
    const packing = buildPacking(containers, advice, overrides, snack, showRefill);
    activePacking = packing;
    const { carry, carbGap, waterGap, refills, afterRefill } = packing;
    const weatherReason = advice.veryHot ? "The weather is very hot and humid, so the estimate makes room for more water." :
      advice.warm ? "The forecast or manual conditions are warm, so the estimate makes room for more water." :
      advice.hasWeather ? "The current estimate uses the cooler conditions you entered." :
      "Weather is unknown, so this uses a wider starting range.";
    const suggestedSnack = Math.ceil(carbGap);
    const used = carry.portions.filter(portion => portion.used > 0);
    const gelNotice = !used.some(portion => portion.kind === "gel") && containers.some(bottle => bottle.kind === "gel") &&
      !containers.some(bottle => bottle.kind === "drink")
      ? '<p class="message">Add a water bottle to include gel in the plan.</p>' : "";
    const leaflet = refills.length ? `
      <section class="panel guide-card">
        <h3>Refill alternative</h3>
        <p class="muted">Use this if you know you can find water. Check that what you start with covers the first stretch.</p>
        ${refills.map(portion => portionRow(portion, true)).join("")}
        ${refills.some(portion => portion.kind === "drink") ? `<p>For a water-only stop, use the same refill volume in plain water. The plan then has ${number(afterRefill.carbs)} g less fuel than the sachet option.</p>` : ""}
        ${afterRefill.fluid < waterGap ? `<p class="message">One refill still leaves ${number(waterGap - afterRefill.fluid)} mL of the estimated water gap.</p>` : ""}
      </section>` : "";

    output.innerHTML = `
      <section class="panel guide-card guide-targets">
        <h3>Your starting targets</h3>
        <p class="muted">For ${effortLabels[input.effort]} ride of ${durationText(minutes)}.</p>
        <dl class="guide-metrics">
          <div><dt>Carbs</dt><dd>${advice.fuel[0]}–${advice.fuel[1]} <small>g/h</small></dd><p>Plan uses ${advice.carbRate} g/h · about ${number(advice.carbs)} g for the ride.</p></div>
          <div><dt>Fluids</dt><dd>${advice.water[0]}–${advice.water[1]} <small>mL/h</small></dd><p>Plan uses ${advice.waterRate} mL/h · about ${number(advice.fluid / 1000, 2)} L for the ride.</p></div>
        </dl>
        <p class="muted">Fuel is based on riding time and effort. ${weatherReason} Adjust for what works on similar rides and drink to thirst.</p>
        <p class="microcopy"><a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-gels" target="_blank" rel="noreferrer">AIS fuel guidance</a> · <a href="https://pubmed.ncbi.nlm.nih.gov/26920240/" target="_blank" rel="noreferrer">Sports nutrition guidance</a></p>
      </section>
      <section class="panel guide-card">
        <h3>Pack for a ride without stops</h3>
        <p>Planned intake · <strong>${number(carry.carbs + snack)} g</strong> of carbs ${snack ? `(including ${number(snack)} g from your snack)` : ""} · <strong>${number(carry.fluid)} mL</strong> of drink and water</p>
        ${used.length ? used.map(portion => portionRow(portion)).join("") : '<p class="muted">Add a container to see what to carry.</p>'}
        ${gelNotice}
        ${waterGap > 0 ? `<p class="message">Carry about ${number(waterGap)} mL more to reach this fluid estimate. A larger or extra bottle could cover the gap.</p>` : ""}
        ${waterGap > 0 && !refills.length && containers.some(b => b.kind === "drink") ? '<button type="button" class="button outline" data-action="refill">Show a refill alternative</button>' : ""}
        ${carbGap > .5 ? `<div class="snack-option">
          <h4>Optional snack or extra DIY fuel</h4>
          <p>About ${number(suggestedSnack)} g of carbs would cover the gap. If your muesli bar lists 25 g of carbs per bar, that’s about ${number(suggestedSnack / 25, 1)} bars. Check your packet and adjust the amount above.</p>
          <button type="button" class="button outline" data-action="snack">Add ${number(suggestedSnack)} g from food</button>
        </div>` : ""}
      </section>
      ${leaflet}
      <div class="panel guide-card"><button type="button" class="button primary" data-action="save">Save this packing plan</button>
        ${saved ? '<button type="button" class="button outline" data-action="restore">Open saved packing plan</button>' : ""}
        <p class="feedback" id="save-preview-message" role="status"></p>
      </div>`;
  }

  function updateDraft() {
    updateEstimate();
    renderPreview();
    storeDraft();
  }

  byId("use-estimate").addEventListener("click", () => {
    if (!estimate) return;
    field("hours").value = Math.floor(estimate.middle / 60);
    field("minutes").value = estimate.middle % 60;
    invalidateForecast("The ride duration changed. Refresh your forecast or enter the weather.");
    updateDraft();
    field("hours").focus();
  });

  form.addEventListener("input", event => {
    const { name, value, dataset } = event.target;
    if (dataset.container) {
      const item = containers.find(bottle => bottle.id === dataset.container);
      item.volume = value === "" ? null : Number(value);
      delete overrides[item.id];
    }
    if (["hours", "minutes", "start"].includes(name)) {
      invalidateForecast("The ride time changed. Refresh the forecast or enter the weather yourself.");
    }
    if (["temperature", "humidity"].includes(name)) {
      forecastRequest?.abort();
      forecastRequest = null;
      selectedForecast = null;
      setWeatherMessage("Using the temperature and humidity shown below, including your edits.");
    }
    updateDraft();
  });

  for (const [id, kind, size] of [["add-bottle", "drink", 750], ["add-flask", "gel", 150]]) {
    byId(id).addEventListener("click", () => {
      const container = newContainer(kind, size);
      containers.push(container);
      renderContainers();
      updateDraft();
      byId("guide-containers").querySelector(`[data-container="${container.id}"]`).focus();
    });
  }

  byId("guide-containers").addEventListener("click", event => {
    const id = event.target.closest("[data-remove]")?.dataset.remove;
    if (!id) return;
    containers = containers.filter(item => item.id !== id);
    delete overrides[id];
    renderContainers();
    updateDraft();
    byId("add-bottle").focus();
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    preview = true;
    updateDraft();
    if (activePacking) output.focus();
    else byId("guide-error").scrollIntoView({ block: "nearest" });
  });

  output.addEventListener("click", event => {
    const mix = event.target.closest("[data-mix]");
    if (mix && activePacking) {
      const candidates = mix.dataset.refill === "1" ? activePacking.refills : activePacking.carry.portions;
      const portion = candidates.find(item => item.bottle.id === mix.dataset.mix);
      if (!portion?.recipe) return;
      editRecipe(portion.recipe, recipe => {
        overrides[portion.bottle.id] = recipe;
        updateDraft();
      });
      return;
    }
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "restore" && saved) {
      invalidateForecast("");
      restore(saved);
      renderContainers();
      preview = true;
      updateDraft();
      output.focus();
    } else if (action === "refill") {
      showRefill = true;
      updateDraft();
      output.querySelector('[data-refill="1"]')?.focus();
    } else if (action === "snack") {
      field("snack").value = Number(field("snack").value || 0) + Math.ceil(activePacking.carbGap);
      byId("guide-snacks").open = true;
      updateDraft();
      field("snack").focus();
    } else if (action === "save") {
      saved = snapshot();
      renderPreview();
      storeDraft();
      byId("save-preview-message").textContent = "Packing plan saved in this browser.";
    }
  });

  loadStorage();
  renderContainers();
  updateEstimate();
  if (saved) {
    const restoreButton = document.createElement("button");
    restoreButton.type = "button";
    restoreButton.className = "button outline";
    restoreButton.dataset.action = "restore";
    restoreButton.textContent = "Open saved packing plan";
    output.firstElementChild.append(restoreButton);
  }
}
