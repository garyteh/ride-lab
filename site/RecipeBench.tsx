import { useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { number } from "./format";
import { numeric, recipeFor, weighedPreset } from "./mix.ts";
import type { Citrate, MixKind, MixMode, Ratio, Recipe, SodiumIngredient } from "./mix.ts";
import { IngredientEditor, RecipeModePicker, sourceLink } from "./IngredientEditor";
import { editFromRecipe, emptyRecipeEdit, resolveRecipeEdit } from "./recipe-edit";
import type { RecipeEdit, RecipeMode } from "./recipe-edit";
import { extraNutrients, nutrientUnit } from "./ingredients.ts";
import type { Nutrient } from "./ingredients.ts";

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

function recipeName(recipe: Recipe) {
  return `${number(recipe.volume)} mL ${recipe.kind === "gel" ? "gel flask" : recipe.concentrate ? "concentrate" : "sports drink"}`;
}

function mixingSteps(recipe: Recipe) {
  const startingWater = number(recipe.volume * (65 / 150), 0);
  const volume = number(recipe.volume);
  if (recipe.details) {
    const directions = recipe.details.rows.filter(row => row.ingredient.directions && row.amount > 0)
      .map(row => `${row.ingredient.name}: ${row.ingredient.directions}`);
    return [
      "Use clean equipment and potable water. Follow the pack’s preparation directions for any commercial ingredients.",
      ...directions,
      `Mix and top up to ${volume} mL finished volume.`,
      ...(recipe.kind === "gel" ? [`Check it flows through your flask. Take ${number(recipe.dose ?? 0)} mL per dose with separate water.`] :
        recipe.concentrate ? ["Pack drinking water separately. If you dilute the concentrate, count the finished drink once."] : []),
    ];
  }
  if (recipe.kind === "gel") {
    return [
      "Use clean equipment and potable water.",
      `Stir the carbohydrate powders into about ${startingWater} mL of warm water.`,
      `Let it cool, then top up to ${volume} mL. Check it flows through your flask nozzle.`,
      `Take ${number(recipe.dose ?? 0)} mL per dose with separate water.`,
    ];
  }
  return [
    "Use clean equipment and potable water. Dissolve the ingredients in part of the water.",
    `Top up to ${volume} mL finished volume and shake.`,
  ];
}

function citrateInstruction(recipe: Recipe) {
  if (recipe.details) return "";
  return recipe.sodium > 0 && recipe.sodiumIngredient !== "salt" && (recipe.ingredientGrams ?? recipe.citrateGrams) == null
    ? "Check your packet or supplier specification for the citrate form or sodium per gram before weighing it."
    : "";
}

function presetSodiumNote(recipe: Recipe) {
  if (recipe.details || weighedPreset(recipe).maltodextrin === 0) return "";
  return recipe.sodium > 0
    ? "The sodium ingredient weight assumes zero sodium from maltodextrin. Check the maltodextrin label for the full total."
    : "Check the maltodextrin label for its sodium contribution.";
}

function ingredientRows(recipe: Recipe) {
  if (recipe.details) return recipe.details.rows.filter(row => row.amount > 0)
    .map(row => [row.ingredient.name, `${number(row.amount, 6)} ${row.unit}`]);
  const weighed = weighedPreset(recipe);
  const rows = [
    ["Table sugar", `${number(weighed.sugar, 2)} g`],
    ["Maltodextrin", `${number(weighed.maltodextrin, 2)} g`],
  ];
  if (recipe.sodium > 0) {
    const grams = weighed.sodiumGrams;
    rows.push([recipe.sodiumIngredient === "salt" ? "Table salt" : "Sodium citrate powder", grams == null ? "—" : `${number(grams, 2)} g`]);
  }
  return rows;
}

function presetAnalysisLines(recipe: Recipe) {
  const weighed = weighedPreset(recipe);
  const estimated = weighed.maltodextrin > 0;
  const lines: string[] = [];
  if (recipe.kind === "gel") {
    const dose = number(recipe.dose ?? 0, 2);
    lines.push(`${number(weighed.doseCarbs ?? 0, 2)} g carbs per ${dose} mL dose`);
    lines.push(estimated ? `Sodium unknown per ${dose} mL dose` : `0 mg sodium per ${dose} mL dose`);
  } else {
    lines.push(`${number(weighed.concentration, 2)} g carbs per 100 mL${estimated ? " (estimated)" : ""}`);
    if (recipe.sodium > 0) lines.push(`${number(recipe.sodium, 2)} mg sodium target per bottle`);
    if (weighed.sodium == null) {
      lines.push(`${number(recipe.sodiumRate, 2)} mg sodium per L target · measured strength unknown`);
    } else if (recipe.sodium > 0 || !estimated) {
      lines.push(`${number(weighed.sodium * 1000 / recipe.volume, 2)} mg sodium per L${estimated ? " recorded subtotal" : ""}`);
      if (recipe.sodium > 0) lines.push(`${number(weighed.sodium, 2)} mg sodium from the weighed sodium ingredient`);
    } else {
      lines.push("Sodium strength unknown");
    }
  }
  if (weighed.carbs > 0) {
    const fructose = weighed.sugar / 2;
    const glucose = fructose + weighed.maltodextrin;
    const ratio = fructose === 0 ? "glucose-family only" : recipe.ratio === "fructose"
      ? `1:${number(fructose / glucose, 2)}` : `${number(glucose / fructose, 2)}:1`;
    lines.push(`Nominal glucose-to-fructose split · ${ratio}${estimated ? " (estimated)" : ""}`);
  }
  return lines;
}

function recipeText(recipe: Recipe) {
  const ingredients = ingredientRows(recipe).map(([label, value]) =>
    value === "—" ? null : `${label}: ${value}`).filter(Boolean);
  const results = recipe.details ? analysisLines(recipe) : [
    `${number(weighedPreset(recipe).carbs, 2)} g carbs per batch`, ...presetAnalysisLines(recipe),
  ];
  return [recipeName(recipe), ...results,
    ...ingredients, citrateInstruction(recipe), presetSodiumNote(recipe), "", ...mixingSteps(recipe)].filter(Boolean).join("\n");
}

export function RecipeIngredients({ recipe }: { recipe: Recipe }) {
  const hint = citrateInstruction(recipe);
  const sodiumNote = presetSodiumNote(recipe);
  return <>
    <dl className="ingredients">{ingredientRows(recipe).map(([label, value], index) =>
      <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {hint && <p className="microcopy">{hint}</p>}
    {!recipe.details && recipe.maltodextrin > 0 && <p className="microcopy">
      The preset assumes each gram of maltodextrin supplies a gram of available carbs. Use Check my recipe to enter your label.
    </p>}
    {sodiumNote && <p className="microcopy">{sodiumNote}</p>}
  </>;
}

function analysisLines(recipe: Recipe) {
  const details = recipe.details;
  if (!details) return [];
  const { nutrients, composition } = details;
  const status = (key: Nutrient) => nutrients[key].unknown.length ? " recorded subtotal" : nutrients[key].estimated ? " estimated" : "";
  const sodium = `${number(recipe.sodium, 2)} mg sodium${status("sodium")}`;
  const lines = [
    `${number(recipe.carbs, 2)} g carbs${status("carbs")} · ${sodium} per batch`,
    recipe.kind === "gel" && recipe.dose
      ? `${number(recipe.doseCarbs ?? 0, 2)} g carbs · ${number(recipe.sodium * recipe.dose / recipe.volume, 2)} mg sodium per ${number(recipe.dose)} mL dose${nutrients.carbs.unknown.length || nutrients.sodium.unknown.length ? " (recorded amounts)" : ""}`
      : `${number(recipe.concentration, 2)} g carbs per 100 mL · ${number(recipe.sodiumRate, 2)} mg sodium per L${nutrients.carbs.unknown.length || nutrients.sodium.unknown.length ? " (recorded amounts)" : ""}`,
  ];
  if (recipe.carbs > 0 || nutrients.carbs.unknown.length) {
    const allocated = composition.glucose + composition.fructose;
    const knownPart = `${number(composition.glucose, 2)} g glucose-family · ${number(composition.fructose, 2)} g fructose-family`;
    const ratio = composition.fructose > 0 ? `${number(composition.glucose / composition.fructose, 2)}:1` : "glucose-family only";
    if (composition.complete && allocated > 0) lines.push(`Nominal split · ${ratio} · ${knownPart}`);
    else lines.push(`Glucose-to-fructose split unknown${allocated > 0 ? ` · recorded ${knownPart}` : ""}` +
      ` · ${number(composition.unallocated, 2)} g of recorded carbs unallocated`);
  }
  for (const key of ["carbs", "sodium"] as const) {
    if (nutrients[key].unknown.length) lines.push(`Unknown ${key} · ${nutrients[key].unknown.join(", ")}`);
  }
  for (const key of extraNutrients) {
    const data = nutrients[key];
    if (data.amount > 0 || details.rows.some(row => row.amount > 0 && row.ingredient.nutrients[key] != null)) {
      lines.push(`${number(data.amount, 2)} ${nutrientUnit(key)} ${key}${status(key)}`);
    }
  }
  return lines;
}

export function RecipeAnalysis({ recipe }: { recipe: Recipe }) {
  if (!recipe.details) return <div className="recipe-analysis">
    {presetAnalysisLines(recipe).map(line => <p className="microcopy" key={line}>{line}</p>)}
  </div>;
  const claims = recipe.details.rows.filter(row =>
    row.amount > 0 && sourceLink(row.ingredient.source) && (row.ingredient.osmolality != null || row.ingredient.tonicityClaim));
  return <div className="recipe-analysis">
    {analysisLines(recipe).map(line => <p className="microcopy" key={line}>{line}</p>)}
    {recipe.kind === "drink" && !recipe.concentrate && <p className="microcopy">AIS sports drink comparison: 4–8 g carbs per 100 mL and 230–690 mg sodium per L. Use measured osmolality or an exact product label to describe tonicity.</p>}
    {claims.map(({ ingredient }, index) => <p className="microcopy" key={index}>{ingredient.name} ·
      {ingredient.osmolality != null && ` ${number(ingredient.osmolality)} mOsm/kg`}
      {ingredient.tonicityClaim && ` ${ingredient.tonicityClaim}`} · <a href={sourceLink(ingredient.source)!} target="_blank" rel="noreferrer">Product source</a>
    </p>)}
    {recipe.taste && <p className="microcopy">Taste preference · {recipe.taste}</p>}
    {recipe.texture && <p className="microcopy">Texture preference · {recipe.texture}</p>}
  </div>;
}

export function TargetRecipeFeedback({ result }: { result: NonNullable<ReturnType<typeof resolveRecipeEdit>>["target"] }) {
  if (!result) return null;
  const difference = (value: number | null, label: string, unit: string, estimated = false) => value == null
    ? `${label} target needs complete label values.`
    : Math.abs(value) < 0.0001 ? `${label} target ${estimated ? "matches the estimate" : "covered"}.`
    : `${number(Math.abs(value), 3)} ${unit} ${label.toLowerCase()} ${value < 0 ? "short" : "above target"}${estimated ? " (estimated)" : ""}.`;
  return <div className="microcopy" aria-live="polite">
    <p>{difference(result.carbsDifference, "Carb", "g", result.recipe.details.nutrients.carbs.estimated)}</p>
    {result.sodiumTarget != null && <p>{difference(result.sodiumDifference, "Sodium", "mg")}</p>}
    {result.reasons.map(reason => <p key={reason}>{reason}</p>)}
  </div>;
}

export function RecipeDirections({ recipe }: { recipe: Recipe }) {
  return <ol>{mixingSteps(recipe).map(step => <li key={step}>{step}</li>)}</ol>;
}

function RecipeOutput({ recipe }: { recipe: Recipe | null }) {
  const weighed = recipe && !recipe.details ? weighedPreset(recipe) : null;
  return (
    <>
      <header className="result-header">
        <h2 id="recipe-title">Your recipe</h2>
        {recipe && <p>{recipeName(recipe)}{weighed && ` · ${number(weighed.carbs, 2)} g carbs`}</p>}
      </header>
      {recipe ? <div className="result-body result-stack" id="recipe-output">
        <RecipeAnalysis recipe={recipe} />
        <RecipeIngredients recipe={recipe} />
        <div className="mix-steps">
          <h3>How to mix</h3>
          <RecipeDirections recipe={recipe} />
        </div>
      </div> : <p id="recipe-output" className="result-body muted">Enter valid mix settings to see your recipe.</p>}
    </>
  );
}

export function RecipeBench({ onUseRecipe }: { onUseRecipe: (recipe: Recipe, edit?: RecipeEdit) => void }) {
  const [form, setForm] = useState(initialForm);
  const [mode, setMode] = useState<RecipeMode>("preset");
  const [edit, setEdit] = useState<RecipeEdit | null>(null);
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState("");
  const copyInput = useRef<HTMLTextAreaElement>(null);
  const clipboardVersion = useRef(0);
  const gel = form.kind === "gel";
  const hasSodium = !gel && form.sodiumIngredient !== "none";
  const volume = numeric(form.volume);
  const presetRecipe = recipeFor(form);
  const custom = mode !== "preset" && edit?.rows.length ? resolveRecipeEdit(edit, form.kind, volume, numeric(form.dose)) : null;
  const recipe: Recipe | null = mode === "preset" ? presetRecipe : custom?.recipe ?? null;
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

  function chooseMode(next: RecipeMode) {
    if (next !== "preset") {
      if (next === "check" && custom?.recipe) setEdit(editFromRecipe(custom.recipe));
      else setEdit(previous => previous ? { ...previous, mode: next } :
        next === "check" && presetRecipe ? editFromRecipe(presetRecipe) : emptyRecipeEdit(next, String(presetRecipe?.carbs ?? "")));
    }
    setMode(next);
    clearCopy();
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
      <section id="bench" aria-labelledby="bench-title">
        <div className="section-heading">
          <div>
            <h1 id="bench-title" tabIndex={-1}>Make a mix</h1>
            <p>Pick a fuel level and see what to weigh.</p>
          </div>
        </div>

        <div className="workspace-grid">
          <form id="recipe-form" className="form-section" noValidate onSubmit={event => event.preventDefault()}>
            <fieldset className="preset-field">
              <legend>Container</legend>
              <div className="preset-grid">
                <label><input type="radio" name="preset" value="150" checked={form.preset === "150"} onChange={() => choosePreset("150")} /><span><b>150 mL</b><small>Gel flask</small></span></label>
                <label><input type="radio" name="preset" value="750" checked={form.preset === "750"} onChange={() => choosePreset("750")} /><span><b>750 mL</b><small>Drink</small></span></label>
                <label><input type="radio" name="preset" value="950" checked={form.preset === "950"} onChange={() => choosePreset("950")} /><span><b>950 mL</b><small>Drink</small></span></label>
                <label><input type="radio" name="preset" value="custom" checked={form.preset === "custom"} onChange={() => choosePreset("custom")} /><span><b>Custom</b><small>Any size</small></span></label>
              </div>
            </fieldset>

            <label className="field" id="custom-type" hidden={form.preset !== "custom"}>Mix type
              <select name="kind" value={form.kind} onChange={changeKind}><option value="drink">Sports drink</option><option value="gel">Energy gel</option></select>
            </label>

            <RecipeModePicker mode={mode} choose={chooseMode} />
            {mode !== "preset" && edit ? <>
              <div className="fields two">
                <label className="field">Finished volume
                  <span className="input-unit"><input type="number" min="0.01" step="any" value={form.volume}
                    onChange={event => update({ volume: event.target.value, preset: "custom" })} /><span>mL</span></span>
                </label>
                {gel && <label className="field">Dose size
                  <span className="input-unit"><input type="number" min="0.01" step="any" value={form.dose}
                    onChange={event => update({ dose: event.target.value })} /><span>mL</span></span>
                </label>}
              </div>
              <IngredientEditor kind={form.kind} volume={volume} edit={edit} update={value => { setEdit(value); clearCopy(); }} />
              {edit.rows.length > 0 && !custom && <p className="message error" role="alert">Check ingredient amounts, label basis, and finished volume.</p>}
            </> : <>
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
            <details className="disclosure" id="recipe-details">
              <summary>Fine-tune recipe</summary>
              <p>Glucose and fructose are two sugars the body can absorb through different pathways. Table sugar supplies both. Maltodextrin supplies glucose. Using both types can help when taking in more fuel per hour. The blend changes the type of fuel, while the grams per bottle stay the same.</p>
              <div className="fields two">
              <label className="field">Finished volume
                <span className="input-unit"><input type="number" name="volume" min="0.01" step="any" value={form.volume} required onChange={event => update({ volume: event.target.value, preset: "custom" })} /><span>mL</span></span>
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
            </>}
          </form>

          <section className="result-sheet" aria-labelledby="recipe-title">
            <RecipeOutput recipe={recipe} />
            {custom && <TargetRecipeFeedback result={custom.target} />}
            <div className="recipe-result-actions">
              <div className="recipe-actions">
                <button id="copy-recipe" type="button" className="button primary" disabled={!recipe} onClick={copy}>Copy recipe</button>
                <button type="button" className="button outline" disabled={!recipe} onClick={() => recipe &&
                  onUseRecipe(recipe, recipe.details ? editFromRecipe(recipe) : undefined)}>Use in my pack</button>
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
