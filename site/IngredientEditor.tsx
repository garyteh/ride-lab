import { useId } from "react";
import { ingredientById, ingredientCatalogue, isManualIngredient } from "./ingredient-catalogue.ts";
import { canIncludeCarbComponent, carbComponents, clearInheritedLabelValues, enterLabelValue, ingredientUnits, nutrients, nutrientUnit } from "./ingredients.ts";
import type { CarbComponent, Ingredient, IngredientUnit, Nutrient } from "./ingredients.ts";
import { number } from "./format";
import { changeQuantityUnit, optionalAmount } from "./recipe-edit";
import type { RecipeEdit, RecipeMode, RecipeRowDraft } from "./recipe-edit";
import type { MixKind } from "./mix.ts";

const nutrientLabels: Record<Nutrient, string> = {
  carbs: "Reported carbohydrate", sodium: "Elemental sodium", caffeine: "Caffeine",
  potassium: "Potassium", magnesium: "Magnesium", calcium: "Calcium", fibre: "Fibre", polyols: "Polyols",
};

export function RecipeModePicker({ mode, choose }: { mode: RecipeMode; choose: (mode: RecipeMode) => void }) {
  return <label className="field">Recipe mode
    <select value={mode} onChange={event => choose(event.target.value as RecipeMode)}>
      <option value="preset">Quick preset</option>
      <option value="check">Check my recipe</option>
      <option value="target">Build to a target</option>
    </select>
  </label>;
}

function inputValue(value?: number) {
  return value != null && Number.isFinite(value) ? value : "";
}

export function sourceLink(source: string) {
  try {
    const url = new URL(source);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function CarbInclusions({ basis, includes = [], change }: {
  basis: Ingredient["carbBasis"]; includes?: CarbComponent[]; change: (includes: CarbComponent[]) => void;
}) {
  return <div className="fields">
    {carbComponents.filter(key => canIncludeCarbComponent(basis, key)).map(key => <label key={key} className="checkbox-field">
      <input type="checkbox" checked={includes.includes(key)}
        onChange={event => change(event.target.checked ? [...includes, key] : includes.filter(part => part !== key))} />
      Reported carbs include {key}
    </label>)}
  </div>;
}

export function CarbMeasure({ value, change }: {
  value: Ingredient["carbBasis"]; change: (value: Ingredient["carbBasis"]) => void;
}) {
  return <label className="field">Carbohydrate measure
    <select value={value === "label_required" ? "unknown" : value}
      onChange={event => change(event.target.value as Ingredient["carbBasis"])}>
      <option value="declared">Declared available carbohydrate</option>
      <option value="anhydrous_available">Anhydrous available carbohydrate</option>
      <option value="available_without_polyols">Available carbohydrate excluding polyols</option>
      <option value="assumed_available">Estimated available carbohydrate</option>
      <option value="total_by_difference">Total carbohydrate by difference</option>
      <option value="sugars_only">Sugars only</option>
      <option value="monosaccharide_equivalents">Monosaccharide equivalents</option>
      <option value="unknown">Label basis unknown</option>
    </select>
  </label>;
}

function CustomLabel({ ingredient, change }: { ingredient: Ingredient; change: (changes: Partial<Ingredient>) => void }) {
  return <div className="fields">
    <label className="field">Ingredient name
      <input value={ingredient.name} onChange={event => change({ name: event.target.value })} />
    </label>
    <div className="fields two">
      <label className="field">Label basis amount
        <input type="number" min="0.0001" step="any" value={inputValue(ingredient.basisAmount)}
          onChange={event => change({ basisAmount: optionalAmount(event.target.value) ?? NaN })} />
      </label>
      <label className="field">Label basis unit
        <select value={ingredient.basisUnit} onChange={event => change({ basisUnit: event.target.value as IngredientUnit })}>
          {ingredientUnits.map(unit => <option key={unit}>{unit}</option>)}
        </select>
      </label>
    </div>
    <CarbMeasure value={ingredient.carbBasis} change={carbBasis => change({ carbBasis })} />
    <div className="fields two">
      {nutrients.map(key => <label className="field" key={key}>{nutrientLabels[key]} on this basis
        <span className="input-unit"><input type="number" min="0" step="any" placeholder="Unknown"
          value={inputValue(ingredient.nutrients[key])}
          onChange={event => change(enterLabelValue(ingredient, key, optionalAmount(event.target.value)))} />
          <span>{nutrientUnit(key)}</span></span>
      </label>)}
    </div>
    <details className="disclosure">
      <summary>Composition and preparation</summary>
      <CarbInclusions basis={ingredient.carbBasis} includes={ingredient.carbsInclude} change={carbsInclude => change({ carbsInclude })} />
      <div className="fields two">
        {([["glucose", "Free glucose"], ["fructose", "Free fructose"], ["sucrose", "Sucrose"],
          ["glucoseFamily", "Other digestible glucose-family carbs"]] as const).map(([key, label]) =>
          <label className="field" key={key}>{label} on this basis
            <span className="input-unit"><input type="number" min="0" step="any" placeholder="Unknown" value={inputValue(ingredient[key])}
              onChange={event => change({
                [key]: optionalAmount(event.target.value),
                riderCompositionFields: [...new Set([...(ingredient.riderCompositionFields ?? []), key])],
              })} /><span>g</span></span>
          </label>)}
        <label className="field">Density
          <span className="input-unit"><input type="number" min="0.0001" step="any" placeholder="Unknown" value={inputValue(ingredient.density)}
            onChange={event => change({ density: optionalAmount(event.target.value) })} /><span>g/mL</span></span>
        </label>
        <label className="field">Measured osmolality
          <span className="input-unit"><input type="number" min="0" step="any" placeholder="Unknown" value={inputValue(ingredient.osmolality)}
            onChange={event => change({ osmolality: optionalAmount(event.target.value) })} /><span>mOsm/kg</span></span>
        </label>
      </div>
      <label className="field">Exact product tonicity claim
        <input value={ingredient.tonicityClaim ?? ""} onChange={event => change({ tonicityClaim: event.target.value })} />
      </label>
      <label className="field">Label or measurement source link
        <input type="url" value={ingredient.source} onChange={event => change({ source: event.target.value })} />
      </label>
      <label className="field">Preparation directions from the label
        <textarea rows={2} value={ingredient.directions ?? ""} onChange={event => change({ directions: event.target.value })} />
      </label>
      <label className="checkbox-field"><input type="checkbox" checked={ingredient.countOnly ?? false}
        onChange={event => change({ countOnly: event.target.checked })} />Use whole units only</label>
    </details>
  </div>;
}

function IngredientCard({ row, index, target, change, remove }: {
  row: RecipeRowDraft; index: number; target: boolean; change: (changes: Partial<RecipeRowDraft>) => void; remove: () => void;
}) {
  const ingredient = row.ingredient;
  const source = ingredient && sourceLink(ingredient.source);
  const custom = ingredient?.role === "custom";
  const basis = ingredient?.basisUnit ?? "g";
  const alternateUnit = basis === "g" ? "mL" : "g";
  const manual = ingredient != null && isManualIngredient(ingredient);
  const adjustable = target && row.adjustable && !manual;

  function choose(id: string) {
    const selected: Ingredient | undefined = id === "custom" ? {
      id: `custom-${row.id}`, name: "", role: "custom", basisAmount: 100, basisUnit: "g",
      carbBasis: "declared", nutrients: {}, source: "", status: "label",
    } : ingredientById.get(id);
    change({ ingredient: selected, unit: selected?.basisUnit ?? "g", adjustable: target && selected != null && !isManualIngredient(selected) });
  }

  function changeLabel(changes: Partial<Ingredient>) {
    if (!ingredient) return;
    const basisChanged = (changes.basisAmount !== undefined && changes.basisAmount !== ingredient.basisAmount) ||
      (changes.basisUnit !== undefined && changes.basisUnit !== ingredient.basisUnit);
    const source = basisChanged && ingredientById.has(ingredient.id) ? clearInheritedLabelValues(ingredient) : ingredient;
    const newUnit = changes.basisUnit;
    change({
      ingredient: { ...source, ...changes },
      ...(newUnit && newUnit !== row.unit && { unit: newUnit, amount: "", stock: undefined, cost: undefined }),
    });
  }

  return <fieldset className="kit-card ingredient-card" aria-label={`Ingredient ${index + 1}`}>
    <div className="kit-heading">
      <label className="field">Ingredient
        <select aria-label="Ingredient" value={custom ? "custom" : ingredient?.id ?? ""} onChange={event => choose(event.target.value)}>
          <option value="">Choose an ingredient</option>
          <option value="custom">Enter my own label</option>
          <optgroup label="Pantry and minerals">
            {ingredientCatalogue.filter(item => item.role !== "commercial").map(item =>
              <option key={item.id} value={item.id}>{item.name}</option>)}
          </optgroup>
          <optgroup label="Commercial products">
            {ingredientCatalogue.filter(item => item.role === "commercial").map(item =>
              <option key={item.id} value={item.id}>{item.name}</option>)}
          </optgroup>
        </select>
      </label>
      <button type="button" className="kit-remove" aria-label={`Remove ingredient ${index + 1}`} onClick={remove} />
    </div>
    {ingredient && <>
      {custom && <CustomLabel ingredient={ingredient} change={changeLabel} />}
      {!custom && <p className="microcopy">
        {ingredient.notes} {source && <a href={source} target="_blank" rel="noreferrer">Source</a>}
        {ingredient.nutrientSources?.sodium && sourceLink(ingredient.nutrientSources.sodium) && <>
          {" · "}<a href={sourceLink(ingredient.nutrientSources.sodium)!} target="_blank" rel="noreferrer">Sodium source</a>
        </>}
      </p>}
      {!custom && (ingredient.status === "needs_label" || ingredient.status === "partial_label" ||
        ingredient.status === "estimate" || ingredient.status === "manual_only") &&
        <button type="button" className="inline-button" onClick={() => changeLabel({
          role: "custom",
          digestibleGlucose: ingredient.digestibleGlucose,
        })}>Use values from my label</button>}
      {target && !manual && <label className="checkbox-field">
        <input type="checkbox" checked={Boolean(row.adjustable)} onChange={event => change({ adjustable: event.target.checked })} />
        Calculate this amount
      </label>}
      <div className="fields two">
        <label className="field">{adjustable ? "Available stock" : "Amount used"}
          <span className="input-unit"><input type="number" min="0" step={ingredient.countOnly ? "1" : "any"}
            value={adjustable ? row.stock ?? "" : row.amount} placeholder={adjustable ? "Optional" : undefined}
            onChange={event => change(adjustable ? { stock: event.target.value } : { amount: event.target.value })} /><span>{row.unit}</span></span>
        </label>
        {ingredient.density && (basis === "g" || basis === "mL") ? <label className="field">Quantity unit
          <select value={row.unit} onChange={event => change(changeQuantityUnit(row, event.target.value as IngredientUnit))}>
            <option>{basis}</option><option>{alternateUnit}</option>
          </select>
        </label> : null}
        {adjustable && <label className="field">Cost per {row.unit}
          <input type="number" min="0" step="any" value={row.cost ?? ""} placeholder="Optional"
            onChange={event => change({ cost: event.target.value })} />
        </label>}
      </div>
    </>}
  </fieldset>;
}

export function IngredientEditor({ edit, kind, volume, update }: {
  edit: RecipeEdit; kind: MixKind; volume: number; update: (edit: RecipeEdit) => void;
}) {
  const addId = useId();
  const target = edit.mode === "target";
  const gel = kind === "gel";
  const carbs = optionalAmount(edit.carbs);
  const change = (patch: Partial<RecipeEdit>) => update({ ...edit, ...patch });
  const updateRow = (id: string, patch: Partial<RecipeRowDraft>) =>
    change({ rows: edit.rows.map(row => row.id === id ? { ...row, ...patch } : row) });

  return <div className="fields ingredient-editor">
    {target && <div className="fields two">
      <label className="field">Carbs for the batch
        <span className="input-unit"><input type="number" min="0" step="any" value={edit.carbs}
          onChange={event => change({ carbs: event.target.value })} /><span>g</span></span>
      </label>
      <label className="field">Sodium in the finished mix
        <span className="input-unit"><input type="number" min="0" step="any" value={edit.sodiumPerLitre} placeholder="Optional"
          onChange={event => change({ sodiumPerLitre: event.target.value })} /><span>mg/L</span></span>
      </label>
      {!gel && volume > 0 && carbs != null && <p className="microcopy">The carb target is {number(carbs * 100 / volume, 2)} g per 100 mL.</p>}
    </div>}
    <div className="fields">
      {edit.rows.map((row, index) => <IngredientCard key={row.id} row={row} index={index} target={target}
        change={patch => updateRow(row.id, patch)}
        remove={() => {
          change({ rows: edit.rows.filter(item => item.id !== row.id) });
          requestAnimationFrame(() => document.getElementById(addId)?.focus());
        }} />)}
      <button type="button" id={addId} className="button outline" onClick={() => change({
        rows: [...edit.rows, { id: crypto.randomUUID(), amount: "", unit: "g", adjustable: target }],
      })}>Add ingredient</button>
    </div>
    <details className="disclosure">
      <summary>Mix limits and preferences</summary>
      {target && <div className="fields two">
        {!gel && <label className="field">Maximum drink strength
          <span className="input-unit"><input type="number" min="0" step="any" placeholder="Optional" value={edit.maxStrength}
            onChange={event => change({ maxStrength: event.target.value })} /><span>g/100 mL</span></span>
        </label>}
        <label className="field">Glucose per 1 part fructose
          <input type="number" min="0.01" step="any" value={edit.ratio} placeholder="Optional"
            onChange={event => change({ ratio: event.target.value })} />
        </label>
        <label className="checkbox-field"><input type="checkbox" checked={edit.strictRatio} disabled={!edit.ratio}
          onChange={event => change({ strictRatio: event.target.checked })} />Require this ratio</label>
        <label className="field">Measuring increment
          <select value={edit.scaleStep} onChange={event => change({ scaleStep: event.target.value })}>
            <option value="0.01">0.01 g or mL</option><option value="0.1">0.1 g or mL</option>
            <option value="1">1 g or mL</option>
          </select>
        </label>
      </div>}
      {!gel && <label className="checkbox-field"><input type="checkbox" checked={Boolean(edit.concentrate)}
        onChange={event => change({ concentrate: event.target.checked })} />Carry as concentrate with separate drinking water</label>}
      <div className="fields two">
        <label className="field">Taste preference<input value={edit.taste} onChange={event => change({ taste: event.target.value })} /></label>
        <label className="field">Texture preference<input value={edit.texture} onChange={event => change({ texture: event.target.value })} /></label>
      </div>
    </details>
  </div>;
}
