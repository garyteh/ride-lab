import { LegTotals, RefillWarnings, TargetComparison, targetGaps } from "./PackBuilder";
import { durationText, number } from "./format";
import type { PlannerAdvice } from "./ride-draft";
import { RecipeAnalysis, RecipeDirections, RecipeIngredients } from "./RecipeBench";
import { extraNutrients, nutrientUnit } from "./ingredients.ts";
import { labelServings } from "./packaged-ingredients.ts";
import type { PackItem, RidePack } from "./ride-packing";

function prepTitle(item: PackItem) {
  if (item.servingsPerPackage) return `Pack ${number(item.amount)} ${item.amount === 1 ? "pouch" : "pouches"} · ${item.name}`;
  if (item.kind === "food" || item.kind === "packaged-gel") return `Pack ${number(item.amount)} × ${item.name}`;
  if (item.recipe) return `Mix ${item.name.toLowerCase()} · ${number(item.amount)} mL${item.recipe.concentrate ? " concentrate" : ""}`;
  return `Fill ${item.name.toLowerCase()} · ${number(item.amount)} mL plain water`;
}

function spareText(item: PackItem) {
  const spare = item.amount - item.used;
  if (spare <= 0) return "";
  const servings = labelServings(spare, item.servingsPerPackage);
  return item.kind === "food" || item.kind === "packaged-gel"
    ? `${number(servings)} ${servings === 1 ? "serving" : "servings"} spare`
    : `${number(spare)} mL spare`;
}

function PrepRow({ id, title, checked, onCheck, children }: {
  id: string; title: string; checked: string[]; onCheck: (id: string) => void; children?: React.ReactNode;
}) {
  return <li className="prep-row" data-checked={checked.includes(id)}>
    <label className="checkbox-field">
      <input type="checkbox" checked={checked.includes(id)} onChange={() => onCheck(id)} />
      <span>{title}</span>
    </label>
    {children && <div className="prep-details">{children}</div>}
  </li>;
}

function PackSummary({ pack }: { pack: RidePack }) {
  const gels = pack.departure.filter(item => item.kind === "gel");
  const concentrates = pack.departure.filter(item => item.recipe?.concentrate);
  const volumeLine = (items: PackItem[], label: string) => items.length > 0 && <p className="microcopy">
    {label} · {number(items.reduce((sum, item) => sum + item.amount, 0))} mL packed ·
    {" "}{number(items.reduce((sum, item) => sum + item.used, 0))} mL planned
  </p>;
  const extras = extraNutrients.flatMap(key => {
    const data = pack.planned.extras[key];
    return data && data.amount > 0
      ? [`${number(data.amount, 1)} ${nutrientUnit(key)} ${key}${data.unknown ? " recorded subtotal" : data.estimated ? " estimated" : ""}`]
      : [];
  });
  return <>
    <dl className="pack-breakdown" aria-label="Packed and planned totals">
      <div><dt>Packed at departure</dt><dd>{number(pack.packed.fluid)} mL · {number(pack.packed.carbs)} g carbs</dd></div>
      {pack.refills.length > 0 && <div><dt>Picked up at refills</dt><dd>{number(pack.pickup.fluid)} mL · {number(pack.pickup.carbs)} g carbs</dd></div>}
      <div><dt>Planned intake</dt><dd>{number(pack.planned.fluid)} mL · {number(pack.planned.carbs)} g carbs</dd></div>
    </dl>
    {(pack.packed.carbsUnknown || pack.planned.carbsUnknown) ? <p className="microcopy">Carb figures show recorded amounts. Some labels are incomplete.</p> :
      (pack.packed.carbsEstimated || pack.planned.carbsEstimated) && <p className="microcopy">Carb figures include estimated ingredient contributions.</p>}
    {volumeLine(gels, "Gel volume")}
    {volumeLine(concentrates, "Concentrate volume")}
    <p className="microcopy">Planned elemental sodium · {number(pack.planned.sodium, 1)} mg
      {pack.planned.sodiumUnknown ? " recorded subtotal" : pack.planned.sodiumEstimated ? " estimated" : ""}.</p>
    {extras.length > 0 && <p className="microcopy">Other nutrients in planned intake · {extras.join(" · ")}</p>}
  </>;
}

function RideRhythm({ pack, minutes }: { pack: RidePack; minutes: number }) {
  const interval = Math.min(30, minutes);
  const plannedFood = pack.departure.filter(item => item.used > 0 && (item.kind === "food" || item.kind === "packaged-gel"))
    .map(item => ({ ...item, used: labelServings(item.used, item.servingsPerPackage) }));
  const plannedGels = pack.departure.filter(item => item.used > 0 && item.kind === "gel");
  const alternate = plannedGels.length === 0 && plannedFood.length === 2 && plannedFood[0].used === plannedFood[1].used &&
    plannedFood[0].used + plannedFood[1].used === Math.floor(minutes / interval);
  const drinking = pack.departure.filter(item => item.planned.fluid > 0);
  const concentrates = pack.departure.filter(item => item.used > 0 && item.recipe?.concentrate);
  const fluidPerInterval = pack.start.fluid * interval / minutes;
  const nameForDrink = (item: PackItem) => `${item.name} (${item.kind === "water" ? "plain water" : "carb drink"})`;
  const sipAmounts = drinking.map(item => `${number(item.used * interval / minutes, 0)} mL from ${nameForDrink(item)}`).join(" and ");
  const hasIntake = pack.planned.fluid > 0 || pack.planned.carbs > 0;

  return <section className="form-section" aria-labelledby="rhythm-title">
    <h2 id="rhythm-title" tabIndex={-1}>On the ride</h2>
    {hasIntake ? <>
      <p>{minutes >= 30 ? <><b>About every 30 minutes</b>, check how you’re going with your food and drink.</> :
        "Use your pack as needed on this short ride."}</p>
      {pack.planned.fluid > 0 && <p>{pack.refills.length > 0
        ? `Start with ${number(pack.start.fluid)} mL planned to drink and use the refill notes below.`
        : <>Sip regularly as thirst and conditions guide you. {minutes >= 30 && fluidPerInterval >= 1 &&
          `Your pack averages about ${sipAmounts} per 30 minutes.`}</>}</p>}
      {alternate && <p>Alternate one serving of {plannedFood[0].name} with one serving of {plannedFood[1].name}.</p>}
      {(plannedFood.length > 0 || plannedGels.length > 0) && <ul className="rhythm-food" aria-label="Food to spread across the ride">
        {plannedFood.map(item => {
          const spacing = Math.round(minutes / item.used / 5) * 5;
          const cue = item.used === 1 && minutes >= 60 ? " at a convenient break" :
            item.used > 1 && spacing >= 15 ? `, roughly one every ${durationText(spacing)}` : " across the ride";
          return <li key={item.id}>{item.name} · {number(item.used)} {item.used === 1 ? "serving" : "servings"}{alternate ? " across the ride" : cue}</li>;
        })}
        {plannedGels.map(item => {
          const dose = item.recipe?.dose ?? 0;
          const fullDoses = dose > 0 ? Math.floor(item.used / dose) : 0;
          const rest = dose > 0 ? item.used - fullDoses * dose : item.used;
          return <li key={item.id}>{item.name} · {fullDoses > 0 && `${fullDoses} × ${number(dose)} mL`}
            {rest > 0 && `${fullDoses > 0 ? " + " : ""}${number(rest)} mL`} across the ride</li>;
        })}
      </ul>}
      {(plannedFood.some(item => item.kind === "packaged-gel") || plannedGels.length > 0) && <p className="microcopy">Take gels with plain water.</p>}
      {concentrates.map(item => <p className="microcopy" key={item.id}>
        Use {number(item.used)} mL concentrate from {item.name.toLowerCase()} across the ride with separate water.
      </p>)}
    </> : <p>Add drinks or food to get an on-ride routine.</p>}
    {pack.refills.map(refill => <div className="refill-note" key={refill.id}>
        <h3>{refill.stop ? `Refill at ${refill.stop}` : "Refill"}{refill.afterMinutes != null && ` · after ${durationText(refill.afterMinutes)}`}</h3>
        <p>{refill.recipe ? `Use ${refill.recipe.details ? "the pre-measured ingredients" : "one pre-weighed sachet"} and mix to ${number(refill.amount)} mL in ${refill.name.toLowerCase()}.` :
          `Add ${number(refill.amount)} mL of plain water to ${refill.name.toLowerCase()}.`}</p>
        <p className="microcopy">Use an empty bottle when its previous contents differ. Drink the planned portion first and keep any spares separately if needed.</p>
        {refill.used < refill.amount && <p className="microcopy">Drink {number(refill.used)} mL from this pickup · {number(refill.amount - refill.used)} mL spare.</p>}
        <RefillWarnings refill={refill} />
      </div>)}
    {pack.pendingRefills.map(refill => <p className="message warning" key={refill.id}>
      {refill.stop ? `Refill at ${refill.stop}` : "Refill"} · Pending, excluded from the totals. Edit the pack to confirm water access.
    </p>)}
  </section>;
}

export function PackingResults({ pack, advice, minutes, checked, onCheck }: {
  pack: RidePack; advice: PlannerAdvice; minutes: number; checked: string[]; onCheck: (id: string) => void;
}) {
  const gaps = targetGaps(advice, pack);
  const sachets = pack.refills.filter(item => item.recipe);

  return <div className="guide-form">
    {(gaps.fluid >= 0.5 || gaps.carbs >= 0.5) && <p className="message warning">
      {gaps.fluid >= 0.5 && `Still short about ${number(gaps.fluid)} mL of fluid. Carry extra water if you can.`}
      {gaps.fluid >= 0.5 && gaps.carbs >= 0.5 && " "}
      {gaps.carbs >= 0.5 && `Still short about ${number(gaps.carbs)} g of carbs.`}
    </p>}
    <section className="form-section" aria-labelledby="checklist-title">
      <h2 id="checklist-title">Packing checklist</h2>
      {pack.departure.length === 0 && sachets.length === 0 && <p className="muted">Your pack is empty.</p>}
      <ul className="prep-list">
        {pack.departure.map(item => <PrepRow key={item.id} id={item.id} title={prepTitle(item)} checked={checked} onCheck={onCheck}>
          {item.recipe && <div className="mix-steps">
            <RecipeIngredients recipe={item.recipe} />
            <RecipeDirections recipe={item.recipe} />
            <RecipeAnalysis recipe={item.recipe} />
          </div>}
          <p className="microcopy">
            {item.packed.carbs > 0 && `${number(item.packed.carbs)} g carbs packed · `}
            {item.kind === "food" || item.kind === "packaged-gel"
              ? `Eat ${number(labelServings(item.used, item.servingsPerPackage))} of ${number(labelServings(item.amount, item.servingsPerPackage))} servings`
              : `${number(item.used)} mL planned`}
            {spareText(item) && ` · ${spareText(item)}`}
          </p>
        </PrepRow>)}
        {sachets.map(item => item.recipe && <PrepRow key={item.id} id={item.id}
          title={`${item.recipe.details ? "Pack measured refill ingredients" : "Pack one refill sachet"} · ${number(item.amount)} mL${item.stop ? ` at ${item.stop}` : ""}`}
          checked={checked} onCheck={onCheck}>
          <RecipeIngredients recipe={item.recipe} />
          <p className="microcopy">{item.recipe.details ? "Pack the measured ingredients." : "Pack the dry ingredients."} Pick up the water at the stop.</p>
        </PrepRow>)}
      </ul>
      <PackSummary pack={pack} />
    </section>
    <RideRhythm pack={pack} minutes={minutes} />
    {pack.legs.length > 0 && <section className="form-section" aria-labelledby="ride-legs-title">
      <h2 id="ride-legs-title">Intake between stops</h2>
      {pack.legs.map(leg => <div className="refill-note" key={leg.id}>
        <h3>{leg.stop}</h3>
        <LegTotals leg={leg} />
      </div>)}
    </section>}
    <section className="form-section" aria-labelledby="review-targets-title">
      <h2 id="review-targets-title">Ride targets</h2>
      <TargetComparison advice={advice} pack={pack} />
    </section>
  </div>;
}
