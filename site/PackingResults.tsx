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
  const intake = kind === "gel" && recipe
    ? `Take ${number(doses ?? 0)} × ${number(recipe.dose ?? 0)} mL doses · ${number(carbs)} g of carbs. Sip with plain water.`
    : `Drink ${number(used)} mL${carbs ? ` · ${number(carbs)} g of carbs` : ""}`;
  const fill = kind === "drink" ? (refill ? "Dry mix sachet" : "Drink mix") : kind === "gel" ? "Gel flask" : "Plain water";
  const packed = number(recipe ? bottle.volume : used);
  const preparation = refill
    ? recipe ? `Pre-weigh one portion. Refill and mix to ${packed} mL.` : `Add ${packed} mL at the stop.`
    : `Pack ${packed} mL ·`;
  const label = refill ? "Mix the refill" : kind === "gel" ? "Mix this gel" : "Mix this bottle";

  return (
    <div className="portion">
      <div>
        <h4>{number(bottle.volume)} mL · {fill}</h4>
        <p>{preparation} {intake}</p>
      </div>
      {recipe && <button type="button" className="inline-button" aria-label={`${label} · ${number(bottle.volume)} mL`}
        onClick={() => onEdit(bottle.id, recipe)}>{label}</button>}
    </div>
  );
}

interface ResultsProps {
  plan: RidePlan | null;
  draft: RideDraft;
  feedback: string;
  forecastDescription?: string;
  onEditRide: () => void;
  onRestore?: () => void;
  onEditRecipe: EditPortion;
  onSave: () => void;
  onRefill: () => void;
  onSnack: (grams: number) => void;
}

export function PackingResults({
  plan, draft, feedback, forecastDescription, onEditRide, onRestore, onEditRecipe, onSave, onRefill, onSnack,
}: ResultsProps) {
  return (
    <section id="guide-results" className="packing-review" tabIndex={-1} aria-labelledby="packing-title">
      <header className="section-heading packing-heading">
        <div>
          <h1 id="packing-title">Your packing plan</h1>
          {plan && <p>For {effortLabels[draft.form.effort]} ride of {durationText(plan.minutes)}.</p>}
          {forecastDescription && <p className="microcopy">{forecastDescription}</p>}
        </div>
        <button type="button" className="button outline" onClick={onEditRide}>Edit ride</button>
      </header>
      {plan
        ? <PackingList plan={plan} draft={draft} feedback={feedback} onEditRecipe={onEditRecipe}
            onSave={onSave} onRestore={onRestore} onRefill={onRefill} onSnack={onSnack} />
        : <p className="muted">Check your ride details to see what to pack.</p>}
    </section>
  );
}

function PackingList({ plan, draft, feedback, onEditRecipe, onSave, onRestore, onRefill, onSnack }: Omit<ResultsProps, "plan" | "onEditRide" | "forecastDescription"> & { plan: RidePlan }) {
  const { packaged, packagedCarbs, advice, packing } = plan;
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
    <div className="result-stack">
      {waterGap > 0 && <p className="message warning">Carry about {number(waterGap)} mL more to reach this fluid estimate. A larger or extra bottle could cover the gap.</p>}
      {gelNotice && <p className="message warning">Add a water bottle to include gel in the plan.</p>}
      <div className="packing-overview">
        <section aria-labelledby="carry-title">
          <h3 id="carry-title">Pack for a ride without stops</h3>
          {packaged.map(food => <div className="portion" key={food.id}>
            <h4>{food.quantity} × {food.name}</h4>
            <p>{number(food.carbs)} g of carbs · 0 mL of drinking fluid</p>
          </div>)}
          {used.length ? used.map(portion => <PortionRow key={portion.bottle.id} portion={portion} onEdit={onEditRecipe} />)
            : <p className="muted">Add a container to see what to carry.</p>}
        </section>
        <dl className="guide-metrics planned-intake" aria-label="Planned intake">
          <div><dt>Planned fluids</dt><dd>{number(carry.fluid)} <small>mL</small></dd></div>
          <div><dt>Planned carbs</dt><dd>{number(carry.carbs + packagedCarbs)} <small>g</small></dd></div>
        </dl>
      </div>

      {waterGap > 0 && !refills.length && hasBottle && <button type="button" className="button outline" onClick={onRefill}>Show a refill alternative</button>}
      {refills.length > 0 && <section className="result-section" aria-labelledby="refill-title">
        <h3 id="refill-title" tabIndex={-1}>Refill alternative</h3>
        <p className="muted">Use this if you know you can find water. Check that what you start with covers the first stretch.</p>
        {refills.map(portion => <PortionRow key={portion.bottle.id} portion={portion} refill onEdit={onEditRecipe} />)}
        {refills.some(portion => portion.kind === "drink") && <p>For a water-only stop, use the same refill volume in plain water. The plan then has {number(afterRefill.carbs)} g less fuel than the sachet option.</p>}
        {afterRefill.fluid < waterGap && <p className="message warning">One refill still leaves {number(waterGap - afterRefill.fluid)} mL of the estimated water gap.</p>}
      </section>}

      {carbGap > 0.5 && <section className="result-section" aria-labelledby="food-title">
        <h3 id="food-title">Optional snack or extra DIY fuel</h3>
        <p>About {number(suggestedSnack)} g of carbs would cover the gap. If your muesli bar lists 25 g of carbs per bar, that’s about {number(suggestedSnack / 25, 1)} bars. Check your packet and adjust the amount above.</p>
        <button type="button" className="button outline" onClick={() => onSnack(suggestedSnack)}>Add {number(suggestedSnack)} g from food</button>
      </section>}

      <details className="disclosure">
        <summary>Starting targets and assumptions</summary>
        <dl className="guide-metrics">
          <div><dt>Carbs</dt><dd>{advice.fuel[0]}–{advice.fuel[1]} <small>g/h</small></dd><p>Plan uses {advice.carbRate} g/h · about {number(advice.carbs)} g for the ride.</p></div>
          <div><dt>Fluids</dt><dd>{advice.water[0]}–{advice.water[1]} <small>mL/h</small></dd><p>Plan uses {advice.waterRate} mL/h · about {number(advice.fluid / 1000, 2)} L for the ride.</p></div>
        </dl>
        <p className="muted">Fuel is based on riding time and effort. {weatherReason} Adjust for what works on similar rides and drink to thirst.</p>
        <p className="microcopy"><a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-gels" target="_blank" rel="noreferrer">AIS fuel guidance</a> · <a href="https://pubmed.ncbi.nlm.nih.gov/26920240/" target="_blank" rel="noreferrer">Sports nutrition guidance</a></p>
      </details>

      <div className="guide-actions">
        <button type="button" className="button primary" onClick={onSave}>Save this packing plan</button>
        {onRestore && <button type="button" className="button outline" onClick={onRestore}>Open saved packing plan</button>}
      </div>
      <p className="feedback" id="save-preview-message" role="status">{feedback}</p>
    </div>
  );
}
