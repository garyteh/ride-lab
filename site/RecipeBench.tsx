import { useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { RecipeEdit } from "./App";
import { number } from "./format";
import { numeric, ratioLabels, recipeFor } from "./mix.ts";
import type { Citrate, MixKind, MixMode, Ratio, Recipe } from "./mix.ts";

const fuelLevels = { light: 4, everyday: 6, more: 8 } as const;
const levelLabels = { light: "Light", everyday: "Everyday", more: "More fuel" };
const levels = ["light", "everyday", "more"] as const;
type FuelLevel = typeof levels[number];
type Preset = "150" | "750" | "950" | "custom";

interface RecipeForm {
  preset: Preset;
  kind: MixKind;
  mode: MixMode;
  volume: string;
  amount: string;
  ratio: Ratio;
  addSodium: boolean;
  sodiumRate: string;
  citrate: Citrate;
  dose: string;
}

const initialForm: RecipeForm = {
  preset: "750", kind: "drink", mode: "percent", volume: "750", amount: "6", ratio: "standard",
  addSodium: false, sodiumRate: "500", citrate: "unknown", dose: "25",
};

function presetCarbs(gel: boolean, volume: number, level: FuelLevel) {
  return gel ? volume * (level === "light" ? 0.4 : 0.6) : volume * fuelLevels[level] / 100;
}

function formFromRecipe(recipe: Recipe): RecipeForm {
  const gel = recipe.kind === "gel";
  const preset = gel && recipe.volume === 150 ? "150" :
    !gel && recipe.volume === 750 ? "750" :
    !gel && recipe.volume === 950 ? "950" : "custom";
  return {
    preset, kind: recipe.kind, mode: "percent", volume: String(recipe.volume),
    amount: String(gel ? recipe.carbs : recipe.concentration), ratio: recipe.ratio,
    addSodium: recipe.sodium > 0, sodiumRate: String(recipe.sodiumRate || 500),
    citrate: recipe.citrate ?? "unknown", dose: String(recipe.dose ?? 25),
  };
}

function recipeName(recipe: Recipe) {
  return `${number(recipe.volume)} mL ${recipe.kind === "gel" ? "gel flask" : "sports drink"}`;
}

function mixingSteps(recipe: Recipe) {
  const startingWater = number(recipe.volume * (65 / 150), 0);
  const volume = number(recipe.volume);
  if (recipe.kind === "gel") {
    return [
      `Stir the carbohydrate powders into about ${startingWater} mL of warm water.`,
      `Let it cool, then top up to ${volume} mL. Check it flows through your flask nozzle.`,
      `Take ${number(recipe.dose ?? 0)} mL per dose with separate water.`,
    ];
  }
  return [
    "Dissolve the ingredients in part of the water.",
    `Top up to ${volume} mL finished volume and shake.`,
  ];
}

function citrateInstruction(recipe: Recipe) {
  return recipe.sodium && recipe.citrateGrams == null
    ? "Check your food-grade trisodium citrate label before weighing it."
    : "";
}

function ingredientRows(recipe: Recipe) {
  const rows = [
    ["Table sugar", `${number(recipe.sugar, 2)} g`],
    ["Maltodextrin", `${number(recipe.maltodextrin, 2)} g`],
  ];
  if (recipe.sodium > 0) {
    const grams = recipe.citrateGrams == null
      ? "—"
      : `${number(recipe.citrateGrams, 2)} g`;
    rows.push(["Trisodium citrate", grams]);
  }
  return rows;
}

function recipeText(recipe: Recipe) {
  const ingredients = ingredientRows(recipe).map(([label, value]) =>
    value === "—" ? null : `${label}: ${value}`).filter(Boolean);
  const nutrition = recipe.kind === "gel"
    ? `${number(recipe.carbs)} g carbs · ${number(recipe.doseCarbs ?? 0)} g per ${number(recipe.dose ?? 0)} mL dose`
    : `${number(recipe.carbs)} g carbs · ${number(recipe.concentration, 2)}% carbs${recipe.sodium ? ` · ${number(recipe.sodium)} mg sodium target` : ""}`;
  return [recipeName(recipe), nutrition, `Glucose to fructose ≈ ${ratioLabels[recipe.ratio]}`,
    ...ingredients, citrateInstruction(recipe), "", ...mixingSteps(recipe)].filter(Boolean).join("\n");
}

function RecipeOutput({ recipe }: { recipe: Recipe | null }) {
  if (!recipe) return <div id="recipe-output">
    <h3 id="recipe-title">Your recipe</h3>
    <p className="empty">Enter valid mix settings to see your recipe.</p>
  </div>;

  const gel = recipe.kind === "gel";
  const subline = gel
    ? `${number(recipe.doseCarbs ?? 0, 2)} g carbs per ${number(recipe.dose ?? 0)} mL dose`
    : recipe.sodium ? `${number(recipe.sodium)} mg sodium per bottle` : "Mix to the finished volume below";
  const hint = citrateInstruction(recipe);
  return (
    <div id="recipe-output">
      <h3 id="recipe-title">Your recipe</h3>
      <div className="recipe-hero-stat">
        <div className="hero-value">{number(recipe.carbs, 2)}<small> g</small></div>
        <div><strong>Carbs per {gel ? "flask" : "bottle"}</strong><span>{subline}</span></div>
      </div>
      <dl className="ingredients">{ingredientRows(recipe).map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {hint && <p className="microcopy">{hint}</p>}
      <div className="mix-steps">
        <h4>How to mix</h4>
        <ol>{mixingSteps(recipe).map(step => <li key={step}>{step}</li>)}</ol>
      </div>
    </div>
  );
}

interface BenchProps {
  hidden: boolean;
  edit: RecipeEdit | null;
  onApply: (recipe: Recipe) => void;
}

export function RecipeBench({ hidden, edit, onApply }: BenchProps) {
  const [form, setForm] = useState(initialForm);
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const copyInput = useRef<HTMLTextAreaElement>(null);
  const clipboardVersion = useRef(0);
  const linked = Boolean(edit);
  const gel = form.kind === "gel";
  const grams = gel || form.mode === "grams";
  const volume = numeric(form.volume);
  const recipe = recipeFor({ ...form, sodiumRate: form.addSodium ? form.sodiumRate : 0 });
  const selectedLevel = levels.find(level => (!gel || level !== "more") && recipe &&
    Math.abs(recipe.carbs - presetCarbs(gel, volume, level)) < 0.001);

  function clearCopy() {
    clipboardVersion.current += 1;
    setFeedback("");
    setFallback("");
  }

  useLayoutEffect(() => {
    if (!edit) return;
    setForm(formFromRecipe(edit.recipe));
    clearCopy();
    if (details.current) details.current.open = false;
  }, [edit]);

  useLayoutEffect(() => {
    if (!fallback) return;
    copyInput.current?.focus();
    copyInput.current?.select();
  }, [fallback]);

  function update(changes: Partial<RecipeForm>) {
    setForm(previous => ({ ...previous, ...changes }));
    clearCopy();
  }

  function choosePreset(preset: Preset) {
    if (preset === "custom") {
      update({ preset });
      return;
    }
    const kind = preset === "150" ? "gel" : "drink";
    update({ preset, kind, mode: "percent", volume: preset, amount: kind === "gel" ? "90" : "6" });
  }

  function changeKind(event: ChangeEvent<HTMLSelectElement>) {
    const kind = event.target.value as MixKind;
    update({ kind, mode: "percent", amount: kind === "gel" && volume > 0
      ? String(presetCarbs(true, volume, "everyday")) : "6" });
  }

  function chooseLevel(level: FuelLevel) {
    update({ amount: String(grams ? presetCarbs(gel, volume, level) : fuelLevels[level]) });
  }

  function switchMode() {
    const mode = form.mode === "percent" ? "grams" : "percent";
    const amount = recipe ? String(Number((mode === "grams" ? recipe.carbs : recipe.concentration).toPrecision(14))) : form.amount;
    update({ mode, amount });
    amountInput.current?.focus();
  }

  async function copy() {
    if (!recipe) return;
    const text = recipeText(recipe);
    const version = ++clipboardVersion.current;
    try {
      await navigator.clipboard.writeText(text);
      if (version === clipboardVersion.current) setFeedback("Recipe copied.");
    } catch {
      if (version !== clipboardVersion.current) return;
      setFallback(text);
      setFeedback("Select and copy the recipe below.");
    }
  }

  return (
      <section id="bench" aria-labelledby="bench-title" hidden={hidden}>
        <div className="section-heading">
          <div><h2 id="bench-title" tabIndex={-1}>Recipe bench</h2><p>Pick a fuel level and see what to weigh.</p></div>
        </div>

        <div className="bench-grid">
          <form id="recipe-form" className="panel form-panel" noValidate onSubmit={event => event.preventDefault()}>
            <fieldset className="preset-field">
              <legend>Container</legend>
              <div className="preset-grid">
                <label><input type="radio" name="preset" value="150" checked={form.preset === "150"} disabled={linked} onChange={() => choosePreset("150")} /><span><b>150 mL</b><small>Gel flask</small></span></label>
                <label><input type="radio" name="preset" value="750" checked={form.preset === "750"} disabled={linked} onChange={() => choosePreset("750")} /><span><b>750 mL</b><small>Drink</small></span></label>
                <label><input type="radio" name="preset" value="950" checked={form.preset === "950"} disabled={linked} onChange={() => choosePreset("950")} /><span><b>950 mL</b><small>Drink</small></span></label>
                <label><input type="radio" name="preset" value="custom" checked={form.preset === "custom"} disabled={linked} onChange={() => choosePreset("custom")} /><span><b>Custom</b><small>Any size</small></span></label>
              </div>
            </fieldset>

            <label className="field" id="custom-type" hidden={form.preset !== "custom"}>Mix type
              <select name="kind" value={form.kind} disabled={linked} onChange={changeKind}><option value="drink">Sports drink</option><option value="gel">Energy gel</option></select>
            </label>

            <fieldset>
              <legend>How much fuel should it carry?</legend>
              <div className="preset-grid fuel-options" id="fuel-options">
                {levels.map(level => (
                  <label key={level} hidden={gel && level === "more"}>
                    <input type="radio" name="fuelLevel" value={level} checked={selectedLevel === level}
                      onChange={() => chooseLevel(level)} />
                    <span><b>{levelLabels[level]}</b><small>{volume > 0 ? `${number(presetCarbs(gel, volume, level))} g carbs` : ""}</small></span>
                  </label>
                ))}
              </div>
              <p className="microcopy" id="fuel-explanation">{gel
                ? "Light carries less fuel per squeeze. Everyday fits more into the same flask. Take either with plain water."
                : "Light leaves more of your fuel for gel or food. More fuel puts more carbs into the same bottle and makes it stronger."}</p>
            </fieldset>
            <div id="sodium-choice" hidden={gel}>
              <label className="checkbox-field"><input type="checkbox" name="addSodium" checked={form.addSodium} onChange={event => update({ addSodium: event.target.checked })} /> Add sodium to this drink</label>
              <p className="microcopy">Sodium is one of the salts you lose in sweat. Food-grade trisodium citrate is a powder that adds it to a drink. Check the packet for “trisodium citrate” and its form so Fuel Lab can calculate the powder weight.</p>
              <label className="field" id="citrate-field" hidden={gel || !form.addSodium}>What does the packet say?
                <select name="citrate" value={form.citrate} onChange={event => update({ citrate: event.target.value as Citrate })}>
                  <option value="unknown">I’m not sure</option>
                  <option value="dihydrate">Trisodium citrate dihydrate</option>
                  <option value="anhydrous">Trisodium citrate anhydrous</option>
                </select>
              </label>
            </div>
            <details className="disclosure" id="recipe-details" ref={details}>
              <summary>Fine-tune recipe</summary>
              <p>Glucose and fructose are two sugars the body can absorb through different pathways. Table sugar supplies both. Maltodextrin supplies glucose. Using both types can help when taking in more fuel per hour. The blend changes the type of fuel, while the grams per bottle stay the same.</p>
              <div className="fields two">
              <label className="field">Finished volume
                <span className="input-unit"><input type="number" name="volume" min="0.01" step="any" value={form.volume} required disabled={linked} onChange={event => update({ volume: event.target.value, preset: "custom" })} /><span>mL</span></span>
              </label>
              <div className="field">
                <label htmlFor="recipe-amount" id="amount-label">{grams ? "Total carbs" : "Carb concentration"}</label>
                <span className="input-unit">
                  <input type="number" name="amount" id="recipe-amount" min="0" step="any" value={form.amount} required onChange={event => update({ amount: event.target.value })} ref={amountInput} />
                  <span id="amount-unit">{grams ? "g" : "%"}</span>
                </span>
                <button type="button" className="inline-button" id="switch-mode" hidden={gel} onClick={switchMode}>{grams ? "Enter concentration" : "Enter total grams"}</button>
              </div>
            </div>

            <label className="field">Glucose to fructose
              <select name="ratio" value={form.ratio} onChange={event => update({ ratio: event.target.value as Ratio })}>
                <option value="standard">2:1 · Sugar + maltodextrin</option>
                <option value="fructose">1:0.8 · More fructose</option>
                <option value="sugar">1:1 · Table sugar only</option>
              </select>
            </label>

            <div id="drink-fields" className="fields two" hidden={gel || !form.addSodium}>
              <label className="field">Sodium target
                <span className="input-unit"><input type="number" name="sodiumRate" min="0" step="any" value={form.sodiumRate} required onChange={event => update({ sodiumRate: event.target.value })} /><span>mg/L</span></span>
              </label>
              <small className="muted">500 mg/L is a recipe starting point. Your needs vary with the ride and how much you sweat.</small>
            </div>
            <label className="field" id="gel-fields" hidden={!gel}>Dose size
              <span className="input-unit"><input type="number" name="dose" min="0.01" step="any" value={form.dose} required onChange={event => update({ dose: event.target.value })} /><span>mL</span></span>
            </label>
            </details>
            <p id="recipe-error" className="message error" role="alert" hidden={Boolean(recipe)}>Enter a positive volume, non-negative ingredient targets, and a gel dose no larger than the flask.</p>
          </form>

          <aside className="panel results" aria-labelledby="recipe-title">
            <RecipeOutput recipe={recipe} />
            <div className="recipe-actions">
              <button id="apply-recipe" type="button" className="button primary" hidden={!linked} disabled={!recipe} onClick={() => recipe && onApply(recipe)}>Use this recipe in my plan</button>
              <button id="copy-recipe" type="button" className="button quiet" disabled={!recipe} onClick={copy}>Copy recipe</button>
            </div>
            <p id="recipe-feedback" className="feedback" role="status">{feedback}</p>
            <label className="field copy-fallback" id="copy-fallback" hidden={!fallback}>Recipe text
              <textarea id="copy-text" rows={5} readOnly ref={copyInput} value={fallback}></textarea>
            </label>
          </aside>
        </div>
      </section>
  );
}
