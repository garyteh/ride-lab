import { useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { RecipeEdit } from "./App";
import { number } from "./format";
import { numeric, ratioLabels, recipeFor } from "./mix.ts";
import type { Citrate, MixKind, MixMode, Ratio, Recipe, SodiumIngredient } from "./mix.ts";

const fuelLevels = { light: 4, everyday: 6, more: 8 } as const;
const levelLabels = { light: "Light", everyday: "Everyday", more: "Stronger" };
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
  sodiumIngredient: SodiumIngredient;
  sodiumRate: string;
  citrate: Citrate;
  citrateMgPerGram: string;
  dose: string;
}

const initialForm: RecipeForm = {
  preset: "750", kind: "drink", mode: "percent", volume: "750", amount: "6", ratio: "standard",
  sodiumIngredient: "none", sodiumRate: "500", citrate: "unknown", citrateMgPerGram: "", dose: "25",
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
    sodiumIngredient: recipe.sodiumIngredient ?? (recipe.sodium > 0 ? "citrate" : "none"),
    sodiumRate: String(recipe.sodiumRate || 500), citrate: recipe.citrate ?? "unknown",
    citrateMgPerGram: String(recipe.citrateMgPerGram ?? ""), dose: String(recipe.dose ?? 25),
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
  return recipe.sodium > 0 && recipe.sodiumIngredient !== "salt" && (recipe.ingredientGrams ?? recipe.citrateGrams) == null
    ? "Check your packet or supplier specification for the citrate form or sodium per gram before weighing it."
    : "";
}

function ingredientRows(recipe: Recipe) {
  const rows = [
    ["Table sugar", `${number(recipe.sugar, 2)} g`],
    ["Maltodextrin", `${number(recipe.maltodextrin, 2)} g`],
  ];
  if (recipe.sodium > 0) {
    const grams = recipe.ingredientGrams ?? recipe.citrateGrams;
    rows.push([recipe.sodiumIngredient === "salt" ? "Table salt" : "Sodium citrate powder", grams == null ? "—" : `${number(grams, 2)} g`]);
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
  const gel = recipe?.kind === "gel";
  const hint = recipe && citrateInstruction(recipe);
  return (
    <>
      <header className="result-header">
        <h2 id="recipe-title">Your recipe</h2>
        {recipe && <p>{recipeName(recipe)} · {number(recipe.carbs, 2)} g carbs</p>}
      </header>
      {recipe ? <div className="result-body result-stack" id="recipe-output">
        {gel && <p>{number(recipe.doseCarbs ?? 0, 2)} g carbs per {number(recipe.dose ?? 0)} mL dose</p>}
        {!gel && recipe.sodium > 0 && <p>{number(recipe.sodium)} mg sodium target per bottle</p>}
        <dl className="ingredients">{ingredientRows(recipe).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {hint && <p className="microcopy">{hint}</p>}
        <div className="mix-steps">
          <h3>How to mix</h3>
          <ol>{mixingSteps(recipe).map(step => <li key={step}>{step}</li>)}</ol>
        </div>
      </div> : <p id="recipe-output" className="result-body muted">Enter valid mix settings to see your recipe.</p>}
    </>
  );
}

interface BenchProps {
  hidden: boolean;
  edit: RecipeEdit | null;
  onApply: (recipe: Recipe) => void;
  onBack: () => void;
}

export function RecipeBench({ hidden, edit, onApply, onBack }: BenchProps) {
  const [form, setForm] = useState(initialForm);
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const copyInput = useRef<HTMLTextAreaElement>(null);
  const clipboardVersion = useRef(0);
  const linked = Boolean(edit);
  const gel = form.kind === "gel";
  const hasSodium = !gel && form.sodiumIngredient !== "none";
  const volume = numeric(form.volume);
  const recipe = recipeFor(form);
  const carbs = gel || form.mode === "grams" ? form.amount : volume > 0 && form.amount !== ""
    ? String(Number((volume * numeric(form.amount) / 100).toPrecision(14))) : "";
  const concentration = form.mode === "percent" ? form.amount : volume > 0 && form.amount !== ""
    ? String(Number((numeric(form.amount) * 100 / volume).toPrecision(8))) : "";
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
    update({ mode: gel ? "grams" : "percent", amount: String(gel ? presetCarbs(true, volume, level) : fuelLevels[level]) });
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
          <div>
            <h1 id="bench-title" tabIndex={-1}>Make a mix</h1>
            <p>{edit ? `Editing ${recipeName(edit.recipe)} for your packing plan.` : "Pick a fuel level and see what to weigh."}</p>
          </div>
          {linked && <button type="button" className="button outline" onClick={onBack}>Back to packing plan</button>}
        </div>

        <div className="workspace-grid">
          <form id="recipe-form" className="form-section" noValidate onSubmit={event => event.preventDefault()}>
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
              <legend>Mix strength</legend>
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
                : "Stronger adds carbs to the same bottle. Light leaves more of the ride’s fuel for gels or food."}</p>
            </fieldset>
            <label className="field">Carbs in this {gel ? "flask" : "bottle"}
              <span className="input-unit"><input type="number" name="amount" min="0" step="any" value={carbs}
                onChange={event => update({ mode: "grams", amount: event.target.value })} /><span aria-hidden="true">g</span></span>
            </label>
            <div id="sodium-choice" hidden={gel}>
              <label className="field">What will you add for sodium?
                <select value={form.sodiumIngredient} onChange={event => update({ sodiumIngredient: event.target.value as SodiumIngredient })}>
                  <option value="none">None</option>
                  <option value="salt">Table salt</option>
                  <option value="citrate">Sodium citrate powder</option>
                </select>
              </label>
              <p className="microcopy">Table salt and sodium citrate both supply sodium. The weight to add depends on the ingredient and its label.</p>
              {form.sodiumIngredient === "salt" && <p className="microcopy">Uses about 393 mg of sodium per gram of plain table salt. Check your packet if you use a blend or salt substitute.</p>}
              <label className="field" hidden={form.sodiumIngredient !== "citrate"}>What does the packet say?
                <select name="citrate" value={form.citrate} onChange={event => update({ citrate: event.target.value as Citrate })}>
                  <option value="unknown">Form or sodium content unknown</option>
                  <option value="dihydrate">Trisodium citrate dihydrate</option>
                  <option value="anhydrous">Trisodium citrate anhydrous</option>
                  <option value="label">I have sodium per gram</option>
                </select>
              </label>
              {form.sodiumIngredient === "citrate" && form.citrate === "label" && <label className="field">Sodium per gram from the packet
                <span className="input-unit"><input type="number" min="0" max="1000" step="any" value={form.citrateMgPerGram}
                  onChange={event => update({ citrateMgPerGram: event.target.value })} /><span>mg/g</span></span>
              </label>}
              {form.sodiumIngredient === "citrate" && form.citrate === "unknown" && <p className="microcopy">
                Check the label or supplier specification for the citrate form or sodium per gram.
              </p>}
            </div>
            <details className="disclosure" id="recipe-details" ref={details}>
              <summary>Fine-tune recipe</summary>
              <p>Glucose and fructose are two sugars the body can absorb through different pathways. Table sugar supplies both. Maltodextrin supplies glucose. Using both types can help when taking in more fuel per hour. The blend changes the type of fuel, while the grams per bottle stay the same.</p>
              <div className="fields two">
              <label className="field">Finished volume
                <span className="input-unit"><input type="number" name="volume" min="0.01" step="any" value={form.volume} required disabled={linked} onChange={event => update({ volume: event.target.value, preset: "custom" })} /><span>mL</span></span>
              </label>
              <label className="field" hidden={gel}>Carb concentration
                <span className="input-unit">
                  <input type="number" min="0" step="any" value={concentration} onChange={event => update({ mode: "percent", amount: event.target.value })} />
                  <span>%</span>
                </span>
              </label>
            </div>

            <label className="field">Glucose to fructose
              <select name="ratio" value={form.ratio} onChange={event => update({ ratio: event.target.value as Ratio })}>
                <option value="standard">2:1 · Sugar + maltodextrin</option>
                <option value="fructose">1:0.8 · More fructose</option>
                <option value="sugar">1:1 · Table sugar only</option>
              </select>
            </label>

            <div id="drink-fields" className="fields two" hidden={!hasSodium}>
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

          <section className="result-sheet" aria-labelledby="recipe-title">
            <RecipeOutput recipe={recipe} />
            <div className="recipe-result-actions">
              <div className="recipe-actions">
                <button id="apply-recipe" type="button" className="button primary" hidden={!linked} disabled={!recipe} onClick={() => recipe && onApply(recipe)}>Use this recipe in my plan</button>
                <button id="copy-recipe" type="button" className={`button ${linked ? "outline" : "primary"}`} disabled={!recipe} onClick={copy}>Copy recipe</button>
              </div>
              <p id="recipe-feedback" className="feedback" role="status">{feedback}</p>
              <label className="field copy-fallback" id="copy-fallback" hidden={!fallback}>Recipe text
                <textarea id="copy-text" rows={5} readOnly ref={copyInput} value={fallback}></textarea>
              </label>
            </div>
          </section>
        </div>
      </section>
  );
}
