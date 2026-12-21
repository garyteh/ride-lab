import { durationText, number } from "./format";
import type { Portion } from "./guide-model.ts";
import type { Recipe } from "./mix.ts";
import type { RideDraft, RidePlan } from "./ride-draft";

const effortLabels = { easy: "an easy", steady: "a steady", hard: "a hard" };

type EditPortion = (id: string, recipe: Recipe) => void;

function PortionRow({ portion, refill = false, onEdit }: {
  portion: Portion; refill?: boolean; onEdit: EditPortion;
}) {
  const { bottle, used, kind, recipe, carbs, doses } = portion;
  const info = kind === "gel" && recipe
    ? `${number(doses ?? 0)} × ${number(recipe.dose ?? 0)} mL doses · ${number(carbs)} g of carbs. Sip with plain water.`
    : `${number(used)} mL to drink${carbs ? ` · ${number(carbs)} g of carbs` : ""}.`;
  const fill = kind === "drink" ? (refill ? "Dry mix sachet" : "Drink mix") : kind === "gel" ? "Gel flask" : "Plain water";
  const preparation = recipe
    ? refill ? `Pre-weigh one portion. Refill and mix to ${number(bottle.volume)} mL. `
      : `Mix and pack ${number(bottle.volume)} mL. `
    : refill ? `Add ${number(used)} mL at the stop. ` : `Pack ${number(used)} mL. `;
  const label = refill ? "Mix the refill" : kind === "gel" ? "Mix this gel" : "Mix this bottle";

  return (
    <div className="guide-portion">
      <div><strong>{number(bottle.volume)} mL · {fill}</strong>
        <p>{preparation}Plan to use {info}</p>
      </div>
      {recipe && <button type="button" className="inline-button" aria-label={`${label} · ${number(bottle.volume)} mL`}
        data-refill={Number(refill)} onClick={() => onEdit(bottle.id, recipe)}>{label}</button>}
    </div>
  );
}

interface ResultsProps {
  plan: RidePlan | null;
  hasError: boolean;
  draft: RideDraft;
  saved: boolean;
  feedback: string;
  onEditRecipe: EditPortion;
  onSave: () => void;
  onRestore: () => void;
  onRefill: () => void;
  onSnack: (grams: number) => void;
}

export function PackingResults({
  plan, hasError, draft, saved, feedback, onEditRecipe, onSave, onRestore, onRefill, onSnack,
}: ResultsProps) {
  const openSaved = saved && <button type="button" className="button outline" onClick={onRestore}>Open saved packing plan</button>;
  if (!plan) return (
    <section className="panel guide-intro">
      <h3>Your packing plan</h3>
      <p>{hasError ? "Check your ride details to see what to pack." :
        "Add a riding time and check which containers you’ll bring. Fuel Lab will suggest what to mix, what to carry, and whether you need more water or fuel."}</p>
      {!hasError && openSaved}
    </section>
  );

  const { minutes, packaged, packagedCarbs, advice, packing } = plan;
  const { carry, carbGap, waterGap, refills, afterRefill } = packing;
  const weatherReason = advice.veryHot ? "The weather is very hot and humid, so the estimate makes room for more water." :
    advice.warm ? "The forecast or manual conditions are warm, so the estimate makes room for more water." :
    advice.hasWeather ? "The current estimate uses the cooler ride conditions." :
    "Weather is unknown, so this uses a wider starting range.";
  const suggestedSnack = Math.ceil(carbGap);
  const used = carry.portions.filter(portion => portion.used > 0);
  const hasBottle = draft.containers.some(container => container.kind === "drink");
  const gelNotice = !hasBottle && draft.containers.some(container => container.kind === "gel");

  return (
    <>
      <section className="panel guide-card guide-targets">
        <h3>Your starting targets</h3>
        <p className="muted">For {effortLabels[draft.form.effort]} ride of {durationText(minutes)}.</p>
        <dl className="guide-metrics">
          <div><dt>Carbs</dt><dd>{advice.fuel[0]}–{advice.fuel[1]} <small>g/h</small></dd><p>Plan uses {advice.carbRate} g/h · about {number(advice.carbs)} g for the ride.</p></div>
          <div><dt>Fluids</dt><dd>{advice.water[0]}–{advice.water[1]} <small>mL/h</small></dd><p>Plan uses {advice.waterRate} mL/h · about {number(advice.fluid / 1000, 2)} L for the ride.</p></div>
        </dl>
        <p className="muted">Fuel is based on riding time and effort. {weatherReason} Adjust for what works on similar rides and drink to thirst.</p>
        <p className="microcopy"><a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-gels" target="_blank" rel="noreferrer">AIS fuel guidance</a> · <a href="https://pubmed.ncbi.nlm.nih.gov/26920240/" target="_blank" rel="noreferrer">Sports nutrition guidance</a></p>
      </section>

      <section className="panel guide-card">
        <h3>Pack for a ride without stops</h3>
        <p>Planned intake · <strong>{number(carry.carbs + packagedCarbs)} g</strong> of carbs · <strong>{number(carry.fluid)} mL</strong> of drink and water</p>
        {packaged.map(food => <div className="guide-portion" key={food.id}><div>
          <strong>{food.quantity} × {food.name}</strong>
          <p>{number(food.carbs)} g of carbs · 0 mL of drinking fluid</p>
        </div></div>)}
        {used.length ? used.map(portion => <PortionRow key={portion.bottle.id} portion={portion} onEdit={onEditRecipe} />)
          : <p className="muted">Add a container to see what to carry.</p>}
        {gelNotice && <p className="message">Add a water bottle to include gel in the plan.</p>}
        {waterGap > 0 && <p className="message">Carry about {number(waterGap)} mL more to reach this fluid estimate. A larger or extra bottle could cover the gap.</p>}
        {waterGap > 0 && !refills.length && hasBottle && <button type="button" className="button outline" onClick={onRefill}>Show a refill alternative</button>}
        {carbGap > 0.5 && <div className="snack-option">
          <h4>Optional snack or extra DIY fuel</h4>
          <p>About {number(suggestedSnack)} g of carbs would cover the gap. If your muesli bar lists 25 g of carbs per bar, that’s about {number(suggestedSnack / 25, 1)} bars. Check your packet and adjust the amount above.</p>
          <button type="button" className="button outline" onClick={() => onSnack(suggestedSnack)}>Add {number(suggestedSnack)} g from food</button>
        </div>}
      </section>

      {refills.length > 0 && <section className="panel guide-card">
        <h3>Refill alternative</h3>
        <p className="muted">Use this if you know you can find water. Check that what you start with covers the first stretch.</p>
        {refills.map(portion => <PortionRow key={portion.bottle.id} portion={portion} refill onEdit={onEditRecipe} />)}
        {refills.some(portion => portion.kind === "drink") && <p>For a water-only stop, use the same refill volume in plain water. The plan then has {number(afterRefill.carbs)} g less fuel than the sachet option.</p>}
        {afterRefill.fluid < waterGap && <p className="message">One refill still leaves {number(waterGap - afterRefill.fluid)} mL of the estimated water gap.</p>}
      </section>}

      <div className="panel guide-card">
        <button type="button" className="button primary" onClick={onSave}>Save this packing plan</button>
        {openSaved}
        <p className="feedback" id="save-preview-message" role="status">{feedback}</p>
      </div>
    </>
  );
}
