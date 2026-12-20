import { numeric, ratioLabels, recipeFor } from "./mix.mjs";
import { initGuide } from "./guided.mjs";

const byId = id => document.getElementById(id);
const recipeForm = byId("recipe-form");
const recipeField = name => recipeForm.elements.namedItem(name);
let drinkMode = "percent";
let currentRecipe = null;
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
  for (const part of ["guide", "bench"]) byId(part).hidden = part !== view;
  document.querySelectorAll(".nav-button").forEach(button => {
    if (button.dataset.view === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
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
  byId("apply-recipe").hidden = !linked;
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
  byId("apply-recipe").disabled = byId("copy-recipe").disabled = !recipe;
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

byId("apply-recipe").addEventListener("click", () => {
  if (!currentRecipe || !onRecipeApply) return;
  onRecipeApply(currentRecipe);
  showView("guide");
  byId("guide-results").focus();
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

document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
  if (button.dataset.view !== currentView) showView(button.dataset.view);
}));

updateRecipe();
initGuide({ editRecipe, number });
showView("guide", false);
