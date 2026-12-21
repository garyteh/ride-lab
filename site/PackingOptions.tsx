import { number } from "./format";
import { adjustedRate, gelProducts, optionalNumber, packagedFuel } from "./guide-model.ts";
import type { Adjustment, RideAdvice } from "./guide-model.ts";
import { numeric } from "./mix.ts";
import { newPackagedItem } from "./ride-draft";
import type { PackagedItem, RideFields } from "./ride-draft";

const adjustments = [
  ["less", "A little less"],
  ["estimate", "Use estimate"],
  ["more", "A little more"],
] as const;

type Update = (patch: Partial<RideFields>) => void;

export function PackagedFuelFields({ items, onChange }: {
  items: PackagedItem[]; onChange: (items: PackagedItem[]) => void;
}) {
  function update(id: string, patch: Partial<PackagedItem>) {
    onChange(items.map(item => item.id === id ? { ...item, ...patch } : item));
  }

  function addItem() {
    const item = newPackagedItem();
    onChange([...items, item]);
    requestAnimationFrame(() => document.getElementById(`food-product-${item.id}`)?.focus());
  }

  function removeItem(id: string) {
    onChange(items.filter(item => item.id !== id));
    requestAnimationFrame(() => document.getElementById("add-packaged-fuel")?.focus());
  }

  return (
    <section className="packaged-fuel" aria-labelledby="packaged-fuel-title">
      <h3 id="packaged-fuel-title">Gels and snacks</h3>
      {items.map((item, index) => {
        const product = Object.hasOwn(gelProducts, item.product) ? gelProducts[item.product] : undefined;
        const caffeine = product?.caffeine ?? 0;
        const total = packagedFuel(item.product, numeric(item.servings), optionalNumber(item.carbs));
        return <fieldset className="packaged-item" key={item.id} aria-label={`Gel or snack ${index + 1}`}>
          <div className="packaged-row">
            <div className="field">
              <label htmlFor={`food-product-${item.id}`}>Gel or snack</label>
              <select id={`food-product-${item.id}`} value={item.product}
                onChange={event => update(item.id, { product: event.target.value })}>
                <option value="" disabled>Choose an item</option>
                {Object.entries(gelProducts).map(([id, entry]) =>
                  <option key={id} value={id}>{entry.name}</option>)}
                <option value="custom">Other gel or snack</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={`food-servings-${item.id}`}>Servings</label>
              <div className="kit-input">
                <input id={`food-servings-${item.id}`} type="number" min="1" step="1" value={item.servings}
                  onChange={event => update(item.id, { servings: event.target.value })} disabled={!item.product} />
                <button type="button" className="kit-remove" aria-label={`Remove gel or snack ${index + 1}`}
                  onClick={() => removeItem(item.id)} />
              </div>
            </div>
          </div>
          {item.product === "custom" && <div className="fields two">
            <label className="field">Name (optional)
              <input value={item.name} placeholder="e.g. Oat bar" onChange={event => update(item.id, { name: event.target.value })} />
            </label>
            <label className="field">Carbs per serving
              <span className="input-unit"><input id={`food-carbs-${item.id}`} type="number" min="0" step="any" value={item.carbs}
                onChange={event => update(item.id, { carbs: event.target.value })} /><span>g</span></span>
            </label>
          </div>}
          {item.product && <p className="microcopy product-meta">
            <output>
              {total && <><strong>{number(total.carbs)} g carbs</strong>
                {product?.sodium != null && ` · ${product.sodium ? "about " : ""}${number(product.sodium * total.quantity)} mg sodium`}
                {caffeine > 0 && ` · ${number(caffeine * total.quantity)} mg caffeine`}
                {product && " · "}</>}
            </output>
            {product && <a href={product.source} target="_blank" rel="noreferrer">Manufacturer label</a>}
          </p>}
        </fieldset>;
      })}
      <button id="add-packaged-fuel" type="button" className="button outline" onClick={addItem}>Add gel or snack</button>
    </section>
  );
}

export function PackingAdjustments({ form, advice, bottle, update }: {
  form: RideFields; advice?: RideAdvice; bottle?: number; update: Update;
}) {
  const selected = form.packedItems.filter(item => item.product);
  const item = selected.length === 1 ? selected[0] : undefined;
  const servingCarbs = item?.product === "custom" ? numeric(item.carbs) :
    item ? gelProducts[item.product]?.carbs ?? 0 : selected.length ? 0 : 25;

  function optionText(kind: "fuel" | "water", option: Adjustment) {
    if (!advice) return "";
    if (kind === "fuel") {
      const grams = Math.round(adjustedRate(advice.initialCarbRate, option, 1) * advice.hours);
      return `${number(grams)} g${grams && servingCarbs > 0 ? ` · ≈ ${number(grams / servingCarbs)} ${item?.product === "custom" ? "servings" : "gels"}` : ""}`;
    }
    const fluid = Math.round(adjustedRate(advice.initialWaterRate, option, 0) * advice.hours);
    return `${number(fluid / 1000, 2)} L${bottle ? ` · ≈ ${number(fluid / bottle)} bottles` : ""}`;
  }

  return (
    <details className="disclosure">
      <summary>Adjust what I’ll eat and drink
        {(form.fuelTarget || form.waterTarget || form.fuelAdjustment !== "estimate" || form.waterAdjustment !== "estimate") &&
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
          {form[target] && <p>Using a saved custom target of {number(numeric(form[target]))} {kind === "fuel" ? "g/h" : "mL/h"}.
            Choose any option above to replace it.</p>}
        </fieldset>;
      })}
      <p>These choices change how much fuel and fluid your packing plan aims to cover for the whole ride.
        A little less and A little more lower or raise the estimate by 15%.</p>
      {advice && (bottle || !selected.length) && <p>{bottle ? `Bottle equivalents use ${number(bottle)} mL. ` : ""}
        {!selected.length && "Gel equivalents use 25 g per gel."}</p>}
    </details>
  );
}
