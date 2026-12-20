import { numeric, portionVolume, ratioLabels, recipeFor, rideSettings, suggest, summarize } from "./mix.mjs";
import { initGuide } from "./guided.mjs";

const byId = id => document.getElementById(id);
const recipeForm = byId("recipe-form");
const rideForm = byId("ride-form");
const packingList = byId("packing-list");
const recipeField = name => recipeForm.elements.namedItem(name);
const rideField = name => rideForm.elements.namedItem(name);
const storageKey = "fuel-lab-v1";
const defaults = {
  hours: "3", minutes: "0", seconds: "0", carbRate: "60", fluidTarget: "", food: "0",
  startWater: "0", refillWater: "0", refill: false,
};
let items = [];
let drinkMode = "percent";
let currentRecipe = null;
let currentOptions = [];
let optionsOpen = false;
let currentView = "guide";
let onRecipeApply = null;
const fuelLevels = { light: 4, everyday: 6, more: 8 };

const formatter = new Map();
function number(value, decimals = 1) {
  if (!formatter.has(decimals)) {
    formatter.set(decimals, new Intl.NumberFormat("en-AU", { maximumFractionDigits: decimals }));
  }
  return formatter.get(decimals).format(value);
}

function readRecipe() {
  return recipeFor({
    kind: recipeField("kind").value, volume: recipeField("volume").value,
    amount: recipeField("amount").value, ratio: recipeField("ratio").value,
    sodiumRate: recipeField("addSodium").checked ? recipeField("sodiumRate").value : 0,
    citrate: recipeField("citrate").value,
    dose: recipeField("dose").value, mode: drinkMode,
  });
}

function recipeName(recipe) {
  return `${number(recipe.volume)} mL ${recipe.kind === "gel" ? "gel flask" : "sports drink"}`;
}

function mixingSteps(recipe) {
  const startingWater = number(recipe.volume * (65 / 150), 0);
  const volume = number(recipe.volume);
  if (recipe.kind === "gel") {
    return [
      `Stir the carbohydrate powders into about ${startingWater} mL of warm water.`,
      `Let it cool, then top up to ${volume} mL. Check it flows through your flask nozzle.`,
      `Take ${number(recipe.dose)} mL per dose with separate water.`,
    ];
  }
  return [
    "Dissolve the ingredients in part of the water.",
    `Top up to ${volume} mL finished volume and shake.`,
  ];
}

function citrateInstruction(recipe) {
  return recipe.sodium && recipe.citrateGrams == null
    ? "Check your food-grade trisodium citrate label before weighing it."
    : "";
}

function ingredientRows(recipe) {
  const rows = [
    ["Table sugar", `${number(recipe.sugar, 2)} g`],
    ["Maltodextrin", `${number(recipe.maltodextrin, 2)} g`],
  ];
  if (recipe.sodium > 0) {
    const grams = recipe.citrateGrams == null
      ? recipe.sodium === 0 ? "0 g" : "—"
      : `${number(recipe.citrateGrams, 2)} g`;
    rows.push(["Trisodium citrate", grams]);
  }
  return rows;
}

function recipeText(recipe) {
  const ingredients = ingredientRows(recipe).map(([label, value]) =>
    value === "—" ? null : `${label}: ${value}`).filter(Boolean);
  const nutrition = recipe.kind === "gel"
    ? `${number(recipe.carbs)} g carbs · ${number(recipe.doseCarbs)} g per ${number(recipe.dose)} mL dose`
    : `${number(recipe.carbs)} g carbs · ${number(recipe.concentration, 2)}% carbs${recipe.sodium ? ` · ${number(recipe.sodium)} mg sodium target` : ""}`;
  return [recipeName(recipe), nutrition, `Glucose to fructose ≈ ${ratioLabels[recipe.ratio]}`,
    ...ingredients, citrateInstruction(recipe), "", ...mixingSteps(recipe)].filter(Boolean).join("\n");
}

function showView(view, focus = true) {
  if (view !== "bench" && currentView === "bench" && onRecipeApply) {
    onRecipeApply = null;
    updateRecipe();
  }
  currentView = view;
  document.body.dataset.view = view;
  for (const part of ["guide", "bench", "ride"]) byId(part).hidden = part !== view;
  document.querySelectorAll(".nav-button").forEach(button => {
    if (button.dataset.view === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (view === "ride") updateRide();
  if (focus) byId(`${view}-title`).focus();
}

function presetCarbs(gel, volume, level) {
  return gel ? volume * (level === "light" ? 0.4 : 0.6) : volume * fuelLevels[level] / 100;
}

function editRecipe(recipe, apply) {
  onRecipeApply = apply;
  recipeField("preset").value = (recipe.kind === "gel" && recipe.volume === 150) ||
    (recipe.kind === "drink" && [750, 950].includes(recipe.volume)) ? String(recipe.volume) : "custom";
  recipeField("kind").value = recipe.kind;
  recipeField("volume").value = recipe.volume;
  recipeField("amount").value = recipe.kind === "gel" ? recipe.carbs : recipe.concentration;
  recipeField("ratio").value = recipe.ratio;
  recipeField("addSodium").checked = recipe.sodium > 0;
  recipeField("sodiumRate").value = recipe.sodiumRate || 500;
  recipeField("citrate").value = recipe.citrate ?? "unknown";
  recipeField("dose").value = recipe.dose ?? 25;
  drinkMode = "percent";
  byId("recipe-details").open = false;
  updateRecipe();
  showView("bench");
}

function updateRecipe() {
  const gel = recipeField("kind").value === "gel";
  const amountInGrams = gel || drinkMode === "grams";
  const useSodium = recipeField("addSodium").checked;
  byId("custom-type").hidden = recipeField("preset").value !== "custom";
  byId("sodium-choice").hidden = gel;
  byId("citrate-field").hidden = gel || !useSodium;
  byId("drink-fields").hidden = gel || !useSodium;
  byId("gel-fields").hidden = !gel;
  byId("switch-mode").hidden = gel;
  byId("switch-mode").textContent = amountInGrams ? "Enter concentration" : "Enter total grams";
  byId("amount-label").textContent = amountInGrams ? "Total carbs" : "Carb concentration";
  byId("amount-unit").textContent = amountInGrams ? "g" : "%";
  currentRecipe = readRecipe();
  const recipe = currentRecipe;
  const linked = Boolean(onRecipeApply);
  for (const control of recipeField("preset")) control.disabled = linked;
  recipeField("kind").disabled = linked;
  recipeField("volume").disabled = linked;
  byId("add-recipe").textContent = linked ? "Use this recipe in my plan" : "Add to detailed planner";
  const volume = numeric(recipeField("volume").value);
  let selected = "";
  for (const control of recipeField("fuelLevel")) {
    const carbs = presetCarbs(gel, volume, control.value);
    control.closest("label").hidden = gel && control.value === "more";
    byId(`${control.value}-text`).textContent = volume > 0 ? `${number(carbs)} g carbs` : "";
    if (!control.closest("label").hidden && recipe && Math.abs(recipe.carbs - carbs) < 0.001) selected = control.value;
  }
  for (const control of recipeField("fuelLevel")) control.checked = control.value === selected;
  byId("fuel-explanation").textContent = gel
    ? "Light carries less fuel per squeeze. Everyday fits more into the same flask. Take either with plain water."
    : "Light leaves more of your fuel for gel or food. More fuel puts more carbs into the same bottle and makes it stronger.";
  byId("recipe-error").hidden = Boolean(recipe);
  byId("recipe-error").textContent = recipe ? "" :
    "Enter a positive volume, non-negative ingredient targets, and a gel dose no larger than the flask.";
  byId("add-recipe").disabled = byId("copy-recipe").disabled = !recipe;
  byId("copy-fallback").hidden = true;
  byId("recipe-feedback").textContent = "";

  const output = byId("recipe-output");
  if (!recipe) {
    output.innerHTML = '<h3 id="recipe-title">Your recipe</h3><p class="empty">Enter valid mix settings to see your recipe.</p>';
    return;
  }
  const subline = gel
    ? `${number(recipe.doseCarbs, 2)} g carbs per ${number(recipe.dose)} mL dose`
    : recipe.sodium ? `${number(recipe.sodium)} mg sodium per bottle` : "Mix to the finished volume below";
  const hint = citrateInstruction(recipe);
  output.innerHTML = `
    <h3 id="recipe-title">Your recipe</h3>
    <div class="recipe-hero-stat">
      <div class="hero-value">${number(recipe.carbs, 2)}<small> g</small></div>
      <div><strong>Carbs per ${gel ? "flask" : "bottle"}</strong><span>${subline}</span></div>
    </div>
    <dl class="ingredients">${ingredientRows(recipe).map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
    ${hint ? `<p class="microcopy">${hint}</p>` : ""}
    <div class="mix-steps"><h4>How to mix</h4>
      <ol>${mixingSteps(recipe).map(step => `<li>${step}</li>`).join("")}</ol>
    </div>`;
}

function newItem(recipe, fill = false) {
  return {
    id: crypto.randomUUID(), recipe, available: 1, packed: fill ? 1 : 0,
    amount: fill ? recipe.volume / (recipe.dose ?? 1) : 0,
  };
}

function readRide() {
  return Object.fromEntries(Object.keys(defaults).map(key => [key,
    key === "refill" ? rideField(key).checked : rideField(key).value,
  ]));
}

function setRide(values) {
  for (const [key, value] of Object.entries(values)) {
    if (key === "refill") rideField(key).checked = value;
    else rideField(key).value = value;
  }
}

function loadSavedRide() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved || !Array.isArray(saved.items) || !saved.ride) return;
    setRide(Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, saved.ride[key] ?? value])));
    items = saved.items.filter(item => item.recipe && /^[\da-f-]{36}$/.test(item.id) && item.recipe.volume > 0)
      .map(item => ({
        ...item,
        available: item.available ?? NaN,
        packed: item.packed ?? NaN,
        amount: item.amount ?? NaN,
      }));
  } catch {
    // A browser that disables storage can still run the calculator.
  }
}

function saveRide() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ride: readRide(), items }));
  } catch {
    // Continue with the in-page state when storage is unavailable.
  }
}

function renderPacking() {
  byId("nav-count").hidden = items.length === 0;
  byId("nav-count").textContent = items.length;
  if (!items.length) {
    packingList.innerHTML = '<p class="empty">Add a mix from the recipe bench to start packing.</p>';
    return;
  }
  packingList.innerHTML = items.map(({ id, recipe, available, packed, amount }) => {
    const gel = recipe.kind === "gel";
    const title = recipeName(recipe);
    const meta = gel
      ? `${number(recipe.doseCarbs, 2)} g per ${number(recipe.dose)} mL dose`
      : `${number(recipe.concentration, 2)}% carbs · ${number(recipe.carbs, 2)} g per bottle`;
    return `<div class="packing-row" data-item="${id}">
      <div class="pack-name"><strong>${title}</strong><span>${meta} · ${ratioLabels[recipe.ratio]}</span></div>
      <div class="pack-fields">
        <label class="field">Available<input aria-label="${title} available" data-field="available" type="number" min="0" step="1" value="${available}"></label>
        <label class="field">Pack<input aria-label="${title} packed" data-field="packed" type="number" min="0" step="1" value="${packed}"></label>
        <label class="field">Use <span class="input-unit">
          <input aria-label="${title} planned ${gel ? "doses" : "millilitres"}" data-field="amount" type="number" min="0" step="any" value="${amount}">
          <span>${gel ? "doses" : "mL"}</span></span></label>
      </div>
      <button type="button" class="remove-button" data-remove="${id}" aria-label="Remove ${title}">×</button>
      <p class="pack-note" data-note="${id}"></p>
    </div>`;
  }).join("");
}

function deltaText(delta, unit, zeroText = "On target") {
  if (Math.abs(delta) < 1e-7) return zeroText;
  return delta > 0 ? `${number(delta, 2)} ${unit} surplus` : `${number(-delta, 2)} ${unit} shortfall`;
}

function summaryCard(totals, settings, startWater, refillWater) {
  const carbDelta = totals.carbs - settings.carbGoal;
  const fluidDelta = settings.fluidGoal == null ? null : totals.beverage - settings.fluidGoal;
  const warnings = totals.warnings.map(warning => `<li>${warning}</li>`).join("");
  const reserve = totals.packedCarbs - totals.carbs;
  return `
    <div class="carb-summary">
      <div class="hero-value">${number(totals.carbs, 2)}<small> g</small></div>
      <div><strong>of ${number(settings.carbGoal, 2)} g carb target</strong><span class="${carbDelta < -1e-7 ? "shortfall" : ""}">${deltaText(carbDelta, "g")}</span></div>
    </div>
    <dl class="summary-list">
      <div><dt>Carbs per hour</dt><dd>${number(totals.carbs / settings.duration, 2)} g/h</dd></div>
      <div><dt>Packed carbs${reserve > 1e-7 ? ` · ${number(reserve, 2)} g spare` : ""}</dt><dd>${number(totals.packedCarbs, 2)} g</dd></div>
      <div><dt>Mixed drink</dt><dd>${number(totals.drink, 2)} mL</dd></div>
      <div><dt>Plain water · start / refill</dt><dd>${number(startWater)} / ${number(refillWater)} mL</dd></div>
      <div><dt>Beverages${fluidDelta == null ? "" : ` · target ${number(settings.fluidGoal)} mL`}</dt><dd>${number(totals.beverage, 2)} mL<br><small>${number(totals.beverage / settings.duration / 1000, 2)} L/h</small></dd></div>
      ${fluidDelta == null ? "" : `<div><dt>Fluid balance</dt><dd class="${fluidDelta < -1e-7 ? "shortfall" : ""}">${deltaText(fluidDelta, "mL")}</dd></div>`}
      <div><dt>Gel volume</dt><dd>${number(totals.gel, 2)} mL</dd></div>
      <div><dt>${totals.sodiumIsTarget ? "Sodium target estimate" : "Sodium from drink"}</dt><dd>${number(totals.sodium, 2)} mg<br><small>${number(totals.sodium / settings.duration, 2)} mg/h</small></dd></div>
    </dl>
    ${warnings ? `<ul class="message error warnings">${warnings}</ul>` : ""}`;
}

function optionTitle(key) {
  return key === "refill" ? "Refill on the ride" : "Carry from the start";
}

function renderSuggestions(settings, refill) {
  const root = byId("suggestions");
  root.hidden = !optionsOpen;
  if (!optionsOpen) return;

  const validInventory = items.every(item => Number.isSafeInteger(item.available) && item.available >= 0);
  const result = settings && validInventory ? suggest(items, settings, refill) : { options: [], limited: false };
  currentOptions = result.options;
  byId("suggestions-caption").textContent = !currentOptions.length
    ? "Enter valid ride targets and available container counts to compare plans."
    : result.limited ? "Showing the closest plans found within the search limit. Review before applying."
    : "Compare the options, then apply one to update your packing list.";

  byId("suggestions-list").innerHTML = currentOptions.map((option, index) => {
    const { totals, startWater, refillWater, portions, feasible, bottles, key, waterContainers } = option;
    const mixList = portions.filter(item => item.packed).map(({ recipe, packed, amount }) => recipe.kind === "gel"
      ? `${packed} × ${number(recipe.volume)} mL flask · ${number(amount, 2)} doses`
      : `${packed} × ${number(recipe.volume)} mL at ${number(recipe.concentration, 2)}%`);
    for (const { count, volume } of waterContainers.filled) mixList.push(`${count} × ${number(volume)} mL bottle for plain water`);
    for (const { count, volume } of waterContainers.empty) mixList.push(`${count} × ${number(volume)} mL empty bottle for the refill`);
    return `<article class="panel suggestion">
      <div class="suggestion-heading"><h4>${optionTitle(key)}</h4><span>${feasible ? "Meets targets" : "Has a shortfall"}</span></div>
      <dl class="summary-list">
        <div><dt>Carbs / target</dt><dd>${number(totals.carbs, 2)} / ${number(settings.carbGoal, 2)} g</dd></div>
        <div><dt>Beverages${settings.fluidGoal == null ? "" : " / target"}</dt><dd>${number(totals.beverage)}${settings.fluidGoal == null ? "" : ` / ${number(settings.fluidGoal)}`} mL</dd></div>
        <div><dt>Bottles with fluid at start</dt><dd>${bottles}</dd></div>
        <div><dt>Plain water · start / refill</dt><dd>${number(startWater)} / ${number(refillWater)} mL</dd></div>
        <div><dt>Gel volume</dt><dd>${number(totals.gel)} mL</dd></div>
      </dl>
      ${mixList.length ? `<ul class="option-mixes">${mixList.map(mix => `<li>${mix}</li>`).join("")}</ul>` : ""}
      <button type="button" class="button outline" data-apply="${index}">Apply ${key === "refill" ? "refill plan" : "carry plan"}</button>
    </article>`;
  }).join("");
}

function updateRide() {
  const ride = readRide();
  const settings = rideSettings(ride);
  const startWater = numeric(ride.startWater);
  const refillWater = ride.refill ? numeric(ride.refillWater) : 0;
  const ready = settings && Number.isFinite(startWater) && Number.isFinite(refillWater);
  const validPacking = items.every(({ available, packed, amount }) =>
    Number.isSafeInteger(available) && Number.isSafeInteger(packed) && Number.isFinite(amount));
  byId("refill-field").hidden = !ride.refill;
  byId("ride-error").hidden = Boolean(ready);
  byId("ride-error").textContent = ready ? "" :
    "Enter a positive duration (minutes and seconds 0–59) and non-negative targets and amounts.";
  const totals = ready && validPacking ? summarize(items, settings, startWater, refillWater, ride.refill) : null;
  byId("ride-output").innerHTML = totals
    ? summaryCard(totals, settings, startWater, refillWater)
    : `<p class="empty">${ready ? "Enter whole container counts and valid portions to calculate totals." : "Correct the ride settings to calculate totals."}</p>`;
  byId("suggest-plan").disabled = !settings || !items.length;
  renderSuggestions(settings, ride.refill);

  for (const item of items) {
    const { recipe, packed, amount } = item;
    const leftover = packed * recipe.volume - portionVolume(recipe, amount);
    const note = packingList.querySelector(`[data-note="${item.id}"]`);
    if (!note) continue;
    note.textContent = !Number.isFinite(leftover) ? "Enter a valid portion." :
      leftover < -1e-7 ? `${number(-leftover, 2)} mL more than packed` :
      leftover > 1e-7 ? `${number(leftover, 2)} mL left after planned use` : "";
  }
}

recipeForm.addEventListener("submit", event => event.preventDefault());
recipeForm.addEventListener("input", event => {
  const { name, value } = event.target;
  if (name === "preset" && value !== "custom") {
    recipeField("kind").value = value === "150" ? "gel" : "drink";
    recipeField("volume").value = value;
    recipeField("amount").value = value === "150" ? "90" : "6";
    drinkMode = "percent";
  }
  if (name === "kind") {
    const volume = numeric(recipeField("volume").value);
    recipeField("amount").value = value === "gel" && volume > 0 ? presetCarbs(true, volume, "everyday") : "6";
    drinkMode = "percent";
  }
  if (name === "fuelLevel") {
    const volume = numeric(recipeField("volume").value);
    const gel = recipeField("kind").value === "gel";
    recipeField("amount").value = gel || drinkMode === "grams" ? presetCarbs(gel, volume, value) : fuelLevels[value];
  }
  if (name === "volume") recipeField("preset").value = "custom";
  updateRecipe();
});

byId("switch-mode").addEventListener("click", () => {
  const nextMode = drinkMode === "percent" ? "grams" : "percent";
  if (currentRecipe) {
    const value = nextMode === "grams" ? currentRecipe.carbs : currentRecipe.concentration;
    recipeField("amount").value = Number(value.toPrecision(14));
  }
  drinkMode = nextMode;
  updateRecipe();
  recipeField("amount").focus();
});

byId("add-recipe").addEventListener("click", () => {
  if (!currentRecipe) return;
  if (onRecipeApply) {
    onRecipeApply(currentRecipe);
    showView("guide");
    byId("guide-results").focus();
    return;
  }
  const match = items.find(item => JSON.stringify(item.recipe) === JSON.stringify(currentRecipe));
  if (match && [match.available, match.packed, match.amount].every(Number.isFinite)) {
    match.available += 1;
    match.packed += 1;
    match.amount += currentRecipe.volume / (currentRecipe.dose ?? 1);
  } else {
    items.push(newItem(currentRecipe, true));
  }
  renderPacking();
  updateRide();
  saveRide();
  byId("recipe-feedback").textContent = `${recipeName(currentRecipe)} added to your ride.`;
  byId("open-detailed").hidden = false;
});

byId("copy-recipe").addEventListener("click", async () => {
  if (!currentRecipe) return;
  const text = recipeText(currentRecipe);
  try {
    await navigator.clipboard.writeText(text);
    byId("recipe-feedback").textContent = "Recipe copied.";
  } catch {
    byId("copy-fallback").hidden = false;
    byId("copy-text").value = text;
    byId("copy-text").focus();
    byId("copy-text").select();
    byId("recipe-feedback").textContent = "Select and copy the recipe below.";
  }
});

rideForm.addEventListener("submit", event => event.preventDefault());
rideForm.addEventListener("input", () => {
  updateRide();
  saveRide();
});

packingList.addEventListener("input", event => {
  const field = event.target.dataset.field;
  if (!field) return;
  const item = items.find(entry => entry.id === event.target.closest("[data-item]").dataset.item);
  item[field] = numeric(event.target.value);
  updateRide();
  saveRide();
});

packingList.addEventListener("click", event => {
  const button = event.target.closest("[data-remove]");
  if (!button) return;
  items = items.filter(item => item.id !== button.dataset.remove);
  renderPacking();
  updateRide();
  saveRide();
  document.querySelector(".packing [data-view]").focus();
});

document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
  if (button.dataset.view !== currentView) showView(button.dataset.view);
}));

byId("load-example").addEventListener("click", () => {
  if (items.length && !window.confirm("Replace your current ride with the example ride?")) return;
  const example = { kind: "drink", amount: 8, mode: "percent", ratio: "standard", sodiumRate: 500, citrate: "dihydrate" };
  items = [
    newItem(recipeFor({ ...example, volume: 750 }), true),
    newItem(recipeFor({ ...example, volume: 950 }), true),
    newItem(recipeFor({ ...example, kind: "gel", volume: 150, amount: 90, dose: 25 }), true),
  ];
  items[2].amount = 2;
  setRide({ ...defaults, carbRate: "55", fluidTarget: "1700", refill: true });
  optionsOpen = false;
  renderPacking();
  updateRide();
  saveRide();
  byId("ride-title").focus();
});

byId("suggest-plan").addEventListener("click", () => {
  optionsOpen = true;
  updateRide();
  byId("suggestions-title").focus();
});

byId("suggestions-list").addEventListener("click", event => {
  const button = event.target.closest("[data-apply]");
  if (!button) return;
  const option = currentOptions[Number(button.dataset.apply)];
  if (!option) return;
  items = option.portions;
  setRide({ startWater: option.startWater, refillWater: option.refillWater });
  optionsOpen = false;
  renderPacking();
  updateRide();
  saveRide();
  byId("packing-title").tabIndex = -1;
  byId("packing-title").focus();
});

loadSavedRide();
renderPacking();
updateRecipe();
updateRide();
initGuide({ editRecipe, number });
showView("guide", false);
