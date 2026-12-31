import { number } from "./format";
import { adjustedRate } from "./guide-model.ts";
import type { Adjustment } from "./guide-model.ts";
import { numeric } from "./mix.ts";
import type { PackagedItem, PlannerAdvice, RideFields } from "./ride-draft";
import { labelServings, packageFieldValue, packedIngredient, packagedById, packagedCatalogue, servingFieldValue } from "./packaged-ingredients.ts";
import { CarbInclusions, CarbMeasure, sourceLink } from "./IngredientEditor";
import { analyseIngredients, availableCarbs, extraNutrients, nutrientUnit } from "./ingredients.ts";

const adjustments = [
  ["less", "A little less"],
  ["estimate", "Use estimate"],
  ["more", "A little more"],
] as const;

type Update = (patch: Partial<RideFields>) => void;

export function PackagedFuelFields({ items, issues, onChange }: {
  items: PackagedItem[]; issues: Map<string, string>; onChange: (items: PackagedItem[]) => void;
}) {
  function update(id: string, patch: Partial<PackagedItem>) {
    onChange(items.map(item => item.id === id ? { ...item, ...patch } : item));
  }

  function removeItem(id: string) {
    onChange(items.filter(item => item.id !== id));
    requestAnimationFrame(() => document.getElementById("add-packaged-fuel")?.focus());
  }

  return (
    <section className="packaged-fuel" aria-labelledby="packaged-fuel-title">
      <h3 id="packaged-fuel-title">Gels and snacks</h3>
      {items.map((item, index) => {
        const product = packedIngredient(item);
        const source = product && sourceLink(product.source);
        const quantity = numeric(item.servings);
        const servingsPerPackage = product?.servingsPerPackage;
        const servings = servingFieldValue(item.servings, servingsPerPackage);
        const totals = product && Number.isSafeInteger(quantity) && quantity > 0
          ? analyseIngredients([{ ingredient: product, amount: quantity, unit: product.basisUnit }])?.nutrients
          : undefined;
        return <fieldset className="packaged-item kit-card" id={`pack-${item.id}`} key={item.id} tabIndex={-1} aria-label={`Gel or snack ${index + 1}`}
          aria-describedby={issues.has(item.id) ? `issue-${item.id}` : undefined}>
          <div className="packaged-row">
            <div className="field">
              <label htmlFor={`food-product-${item.id}`}>Gel or snack</label>
              <select id={`food-product-${item.id}`} value={item.product}
                onChange={event => {
                  const ingredient = packagedById.get(event.target.value);
                  const plannedServings = servingsPerPackage === ingredient?.servingsPerPackage
                    ? item.plannedServings : undefined;
                  update(item.id, { product: event.target.value, ingredient, plannedServings });
                }}>
                <option value="" disabled>Choose an item</option>
                {product && item.product !== "custom" && !packagedById.has(item.product) &&
                  <option value={item.product}>{product.name} · saved label</option>}
                {packagedCatalogue.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                <option value="custom">Other gel or snack</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={`food-servings-${item.id}`}>{servingsPerPackage ? "Pouches" : "Servings"}</label>
              <div className="kit-input">
                <input id={`food-servings-${item.id}`} type="number" min="1" step="1" value={item.servings}
                  onChange={event => update(item.id, { servings: event.target.value })} disabled={!item.product} />
                <button type="button" className="kit-remove" aria-label={`Remove gel or snack ${index + 1}`}
                  onClick={() => removeItem(item.id)} />
              </div>
            </div>
          </div>
          {item.product === "custom" && <div className="fields">
            <label className="field">Name (optional)
              <input value={item.name} placeholder="e.g. Oat bar" onChange={event => update(item.id, { name: event.target.value })} />
            </label>
            <div className="fields two">
              <label className="field">Carbs per serving
                <span className="input-unit"><input id={`food-carbs-${item.id}`} type="number" min="0" step="any" value={item.carbs}
                  onChange={event => update(item.id, { carbs: event.target.value })} /><span>g</span></span>
              </label>
              <label className="field">Sodium per serving
                <span className="input-unit"><input type="number" min="0" step="any" value={item.sodium ?? ""} placeholder="Optional"
                  onChange={event => update(item.id, { sodium: event.target.value })} /><span>mg</span></span>
              </label>
            </div>
            <details className="disclosure">
              <summary>Other nutrients on the label</summary>
              <CarbMeasure value={item.carbBasis ?? "declared"} change={carbBasis => update(item.id, { carbBasis })} />
              <div className="fields two">
                {extraNutrients.map(key =>
                  <label className="field" key={key}>{key[0].toUpperCase() + key.slice(1)} per serving
                    <span className="input-unit"><input type="number" min="0" step="any" value={item[key] ?? ""}
                      placeholder="Unknown" onChange={event => update(item.id, { [key]: event.target.value })} /><span>{nutrientUnit(key)}</span></span>
                  </label>)}
              </div>
              <CarbInclusions basis={item.carbBasis ?? "declared"} includes={item.carbsInclude}
                change={carbsInclude => update(item.id, { carbsInclude })} />
            </details>
          </div>}
          {item.product && <p className="microcopy product-meta">
            <output>
              {totals && <><strong>{totals.carbs.unknown.length ? "Available carbs unknown" :
                `${number(totals.carbs.amount)} g carbs${totals.carbs.estimated ? " estimated" : ""}`}</strong>
                {totals.sodium.unknown.length ? " · Sodium unknown" :
                  ` · ${number(totals.sodium.amount)} mg sodium${totals.sodium.estimated ? " estimated" : ""}`}
                {totals.caffeine.amount > 0 && ` · ${number(totals.caffeine.amount)} mg caffeine${totals.caffeine.estimated ? " estimated" : ""}`}
                {servingsPerPackage && ` · ${number(labelServings(quantity, servingsPerPackage))} labelled servings`}
                {source && " · "}</>}
            </output>
            {source && <a href={source} target="_blank" rel="noreferrer">Label source</a>}
            {product?.nutrientSources?.sodium && sourceLink(product.nutrientSources.sodium) && <>
              {" · "}<a href={sourceLink(product.nutrientSources.sodium)!} target="_blank" rel="noreferrer">Sodium source</a>
            </>}
          </p>}
          {item.product && <details className="disclosure">
            <summary>Keep some as spare</summary>
            <label className="field">Servings to eat
              <input type="number" min="0" max={servings} step="1" value={servingFieldValue(item.plannedServings, servingsPerPackage)}
                placeholder={servings} onChange={event => update(item.id, {
                  plannedServings: packageFieldValue(event.target.value, servingsPerPackage) || undefined,
                })} />
            </label>
          </details>}
          {issues.has(item.id) && <p className="message error" id={`issue-${item.id}`}>{issues.get(item.id)}</p>}
        </fieldset>;
      })}
    </section>
  );
}

export function PackingAdjustments({ form, advice, bottle, update }: {
  form: RideFields; advice?: PlannerAdvice; bottle?: number; update: Update;
}) {
  const selected = form.packedItems.filter(item => item.product);
  const item = selected.length === 1 ? selected[0] : undefined;
  const ingredient = item && packedIngredient(item);
  const servingCarbs = ingredient ? (availableCarbs(ingredient) ?? 0) / (ingredient.servingsPerPackage ?? 1) : selected.length ? 0 : 25;

  function optionText(kind: "fuel" | "water", option: Adjustment) {
    if (!advice) return "";
    if (kind === "fuel") {
      const grams = Math.round(adjustedRate(advice.initialCarbRate, option, 1) * advice.hours);
      return `${number(grams)} g${grams && servingCarbs > 0 ? ` · ≈ ${number(grams / servingCarbs)} ${item?.product === "custom" || ingredient?.servingsPerPackage ? "servings" : "gels"}` : ""}`;
    }
    const fluid = Math.round(adjustedRate(advice.initialWaterRate, option, 0) * advice.hours);
    return `${number(fluid / 1000, 2)} L${bottle ? ` · ≈ ${number(fluid / bottle)} bottles` : ""}`;
  }

  return (
    <details className="disclosure">
      <summary>Fine-tune targets
        {(form.fuelTarget || form.waterTarget || form.sodiumTarget || form.intakeMinutes || form.toleratedCarbs ||
          form.fuelAdjustment !== "estimate" || form.waterAdjustment !== "estimate") &&
          <small>Custom targets</small>}
      </summary>
      {!advice && <p>Set your moving time to see ride totals.</p>}
      {(["fuel", "water"] as const).map(kind => {
        const field = kind === "fuel" ? "fuelAdjustment" : "waterAdjustment";
        const target = kind === "fuel" ? "fuelTarget" : "waterTarget";
        return <fieldset key={kind}>
          <legend>{kind === "fuel" ? "Fuel" : "Water"}</legend>
          <div className="preset-grid adjustment-options">
            {adjustments.map(([option, label]) => <label key={option}>
              <input type="radio" name={field} checked={!form[target] && form[field] === option}
                onChange={() => update({ [field]: option, [target]: "" })} />
              <span><b>{label}</b>{advice && <small>{optionText(kind, option)}</small>}</span>
            </label>)}
          </div>
          <label className="field exact-target">{kind === "fuel" ? "Exact carbs per hour" : "Exact fluid per hour"}
            <span className="input-unit"><input type="number" min="0" step="any" value={form[target]} placeholder="Optional"
              onChange={event => update({ [target]: event.target.value })} />
              <span>{kind === "fuel" ? "g/h" : "mL/h"}</span></span>
          </label>
        </fieldset>;
      })}
      <div className="fields two">
        <label className="field">Sodium target per hour
          <span className="input-unit"><input type="number" min="0" step="any" value={form.sodiumTarget ?? ""} placeholder="Optional"
            onChange={event => update({ sodiumTarget: event.target.value })} /><span>mg/h</span></span>
        </label>
        <label className="field">Elapsed intake window
          <span className="input-unit"><input type="number" min="1" step="1" value={form.intakeMinutes ?? ""} placeholder="Uses moving time"
            onChange={event => update({ intakeMinutes: event.target.value })} /><span>min</span></span>
        </label>
        <label className="field">Carbs you’ve tolerated per hour
          <span className="input-unit"><input type="number" min="0" step="any" value={form.toleratedCarbs ?? ""} placeholder="Optional"
            onChange={event => update({ toleratedCarbs: event.target.value })} /><span>g/h</span></span>
          <small>Caps the starter estimate. An exact carb target takes priority.</small>
        </label>
      </div>
      <details className="disclosure">
        <summary>Sweat measurements</summary>
        <p>Use a comparable training ride. Heat, humidity, airflow, effort and acclimatisation can affect sweat loss.</p>
        <div className="fields two">
          <label className="field">Measured sweat rate
            <span className="input-unit"><input type="number" min="0" step="any" value={form.measuredSweatRate ?? ""} placeholder="Optional"
              onChange={event => update({ measuredSweatRate: event.target.value })} /><span>mL/h</span></span>
          </label>
          <label className="field">Measured sweat sodium
            <span className="input-unit"><input type="number" min="0" step="any" value={form.sweatSodium ?? ""} placeholder="Optional"
              onChange={event => update({ sweatSodium: event.target.value })} /><span>mg/L</span></span>
          </label>
        </div>
        <label className="field">Conditions during the sweat test
          <input value={form.sweatContext ?? ""} placeholder="Optional"
            onChange={event => update({ sweatContext: event.target.value })} />
        </label>
        <details className="disclosure">
          <summary>Estimate rate from a weigh-in</summary>
          <div className="fields two">
            {([
              ["sweatBeforeKg", "Weight before", "kg"], ["sweatAfterKg", "Weight after", "kg"],
              ["sweatFluidMl", "Fluid drunk", "mL"], ["sweatUrineMl", "Urine during test", "mL"],
              ["sweatTestMinutes", "Test duration", "min"],
            ] as const).map(([key, label, unit]) => <label className="field" key={key}>{label}
              <span className="input-unit"><input type="number" min="0" step="any" value={form[key] ?? ""} placeholder={key === "sweatUrineMl" ? "0" : undefined}
                onChange={event => update({ [key]: event.target.value })} /><span>{unit}</span></span>
            </label>)}
          </div>
        </details>
        {advice?.sweatInputIssue && <p className="message warning">Check the sweat measurements or fill in the weigh-in fields.</p>}
        {advice?.sweatRate != null && <p>Estimated sweat loss · {number(advice.sweatRate)} mL/h.
          {advice.sodiumLoss != null && ` Estimated sodium loss · ${number(advice.sodiumLoss)} mg/h.`}
          {advice.sweatMassChange != null && ` Test mass change · ${number(Math.abs(advice.sweatMassChange), 2)}% ${advice.sweatMassChange < 0 ? "gain" : "loss"}.`}
        </p>}
        <p>Use the measurements to inform your choices. Avoid drinking enough to gain weight on the ride.</p>
      </details>
      <p>These choices change how much fuel and fluid your packing plan aims to cover for the whole ride.
        A little less and A little more lower or raise the estimate by 15%.</p>
      {advice && (bottle || !selected.length) && <p>{bottle ? `Bottle equivalents use ${number(bottle)} mL. ` : ""}
        {!selected.length && "Gel equivalents use 25 g per gel."}</p>}
    </details>
  );
}
