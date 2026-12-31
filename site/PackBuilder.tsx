import { useEffect, useRef, useState } from "react";
import { durationText, number } from "./format";
import { PackagedFuelFields, PackingAdjustments } from "./PackingOptions";
import { RecipeAnalysis, RecipeIngredients, TargetRecipeFeedback } from "./RecipeBench";
import { IngredientEditor, RecipeModePicker } from "./IngredientEditor";
import { editFromRecipe, emptyRecipeEdit, resolveRecipeEdit } from "./recipe-edit";
import type { RecipeMode } from "./recipe-edit";
import { numeric, weighedPreset } from "./mix.ts";
import { newContainer, newPackagedItem } from "./ride-draft";
import type { BottleFill, DraftContainer, PlannerAdvice, RecipeSettings, RefillDraft, RideDraft, RideFields } from "./ride-draft";
import type { Recipe } from "./mix.ts";
import { containerName, containerRecipe, packedVolume, recipeRideTargets, recipeSettings, refillRecipe } from "./ride-packing";
import type { RidePack } from "./ride-packing";
import { labelServings, packageFieldValue, servingFieldValue } from "./packaged-ingredients.ts";

const fluidLitres = (ml: number) => `${number(ml / 1000, 3)} L`;

export function targetGaps(advice: PlannerAdvice, pack: RidePack) {
  return {
    carbs: pack.planned.carbsUnknown ? 0 : Math.max(0, advice.carbs - pack.planned.carbs),
    fluid: Math.max(0, advice.fluid - pack.planned.fluid),
    sodium: advice.sodium == null || pack.planned.sodiumUnknown || pack.planned.sodiumEstimated
      ? null : Math.max(0, advice.sodium - pack.planned.sodium),
  };
}

function targetStatus(gap: number, planned: number, target: number, format: (value: number) => string) {
  if (gap > 0.001) return `${format(gap)} to add`;
  return planned - target > 0.001 ? `${format(planned - target)} above estimate` : "Covered";
}

function refillNeedsCheck(pack: RidePack) {
  return pack.refills.some(item => item.waterBeforeStop > 0 || item.spaceShort > 0 || item.spaceUncertain || item.afterMinutes == null);
}

function carbStatus(advice: PlannerAdvice, pack: RidePack, gap: number) {
  if (pack.planned.carbsUnknown) return "Some carbs are unknown";
  if (pack.planned.carbsEstimated && gap < 0.001 && pack.planned.carbs - advice.carbs <= 0.001) return "Covered by estimate";
  return targetStatus(gap, pack.planned.carbs, advice.carbs, value => `${number(value)} g`);
}

export function TargetComparison({ advice, pack, compact = false }: { advice: PlannerAdvice; pack: RidePack; compact?: boolean }) {
  const gaps = targetGaps(advice, pack);
  return <div className={compact ? "target-panel compact-targets" : "target-panel"} aria-label="Targets and planned intake">
    <div className="target-grid">
      <article className="target-card">
        <h3>Carbs for the ride</h3>
        <p className="target-value">{number(advice.carbs)} <small>g</small></p>
        <p className="microcopy">{number(advice.carbRate)} g/h{!compact && ` · ${advice.fuel[0]}–${advice.fuel[1]} g/h starting range`}</p>
        <progress aria-label="Carbs covered" value={Math.min(advice.carbs, pack.planned.carbs)} max={Math.max(1, advice.carbs)} />
        <p><b>{number(pack.planned.carbs, 1)} g planned</b> · {carbStatus(advice, pack, gaps.carbs)}</p>
        <p className="microcopy">{number(pack.planned.carbs / advice.hours, 1)} g/h {pack.planned.carbsUnknown ? "recorded" : pack.planned.carbsEstimated ? "estimated" : "planned"}</p>
      </article>
      <article className="target-card">
        <h3>Estimated fluid for the ride</h3>
        <p className="target-value">{fluidLitres(advice.fluid)}</p>
        <p className="microcopy">{number(advice.waterRate)} mL/h{!compact && ` · ${advice.water[0]}–${advice.water[1]} mL/h starting range`}</p>
        <progress aria-label="Fluid covered" value={Math.min(advice.fluid, pack.planned.fluid)} max={Math.max(1, advice.fluid)} />
        <p><b>{fluidLitres(pack.planned.fluid)} planned</b> · {targetStatus(gaps.fluid, pack.planned.fluid, advice.fluid, fluidLitres)}
          {refillNeedsCheck(pack) && " for the total · Check refill"}</p>
        <p className="microcopy">{number(pack.planned.fluid / advice.hours)} mL/h planned</p>
      </article>
    </div>
    {advice.sodium != null && <div className="sodium-comparison">
      <b>Sodium · {number(advice.sodiumRate ?? 0, 1)} mg/h target · {number(advice.sodium, 1)} mg for the ride</b>
      <p>{number(pack.planned.sodium, 1)} mg {pack.planned.sodiumUnknown ? "recorded" : pack.planned.sodiumEstimated ? "estimated" : "planned"}
        {" · "}{number(pack.planned.sodium / advice.hours, 1)} mg/h ·
        {gaps.sodium == null ? " label values incomplete or estimated" :
          ` ${targetStatus(gaps.sodium, pack.planned.sodium, advice.sodium, value => `${number(value, 1)} mg`)}`}</p>
      {gaps.sodium != null && Math.abs(pack.planned.sodium - advice.sodium) >= 0.001 &&
        <p className="microcopy">{targetStatus(gaps.sodium / advice.hours, pack.planned.sodium / advice.hours,
          advice.sodium / advice.hours, value => `${number(value, 1)} mg/h`)}</p>}
      <SodiumSources pack={pack} />
    </div>}
    {pack.issues.length > 0 && <p className="microcopy"><b>Provisional totals</b> · Check the incomplete items below.</p>}
    {!compact && <TargetDetails advice={advice} pack={pack} />}
  </div>;
}

function SodiumSources({ pack }: { pack: RidePack }) {
  const entries = [...pack.departure, ...pack.refills].filter(item => item.used > 0 &&
    (item.planned.sodium > 0 || item.planned.sodiumUnknown || item.planned.sodiumEstimated));
  if (!entries.length) return null;
  return <details className="disclosure">
    <summary>Sodium by source</summary>
    <p className="microcopy">Adjust recipe strength, the amount you plan to use, or the hourly target to reconcile the plan.</p>
    <ul className="microcopy">
      {entries.map(item => {
        const used = labelServings(item.used, item.servingsPerPackage);
        const sodiumRate = item.planned.sodiumUnknown && !item.recipe?.details
          ? item.recipe?.sodiumRate || null : item.planned.sodium * 1000 / item.used;
        return <li key={item.id}>
          {item.name}{"stop" in item ? ` refill${item.stop ? ` at ${item.stop}` : ""}` : ""} ·
          {` ${number(used)} ${item.kind === "food" || item.kind === "packaged-gel" ?
            (used === 1 ? "serving" : "servings") : "mL"} planned · `}
          {item.kind === "drink" && sodiumRate != null &&
            `${number(sodiumRate, 1)} mg/L${item.planned.sodiumUnknown ? item.recipe?.details ? " recorded subtotal" : " target" : ""} · `}
          {number(item.planned.sodium, 1)} mg{item.planned.sodiumUnknown ? " recorded subtotal" : item.planned.sodiumEstimated ? " estimated" : ""}
        </li>;
      })}
    </ul>
  </details>;
}

function TargetDetails({ advice, pack }: { advice: PlannerAdvice; pack: RidePack }) {
  const weather = advice.veryHot ? "The conditions are very hot and humid." :
    advice.warm ? "The conditions are warm." : advice.hasWeather ? "This uses the cooler ride conditions." :
      "Weather is unknown. The fluid estimate uses a wider starting range.";
  return <details className="disclosure">
    <summary>About these estimates</summary>
    <p className="microcopy">Carbs are based on riding time and effort. {weather}</p>
    <p className="microcopy">AIS reference for about 1–2.5 hours: 30–60 g/h. For longer efforts, up to 90 g/h can suit trained, tolerant riders.</p>
    <p className="microcopy">Intake window · {durationText(advice.intakeMinutes)}. Elapsed time applies if you entered it in fine-tuning.</p>
    <p className="microcopy"><b>Sodium in planned intake</b> · {number(pack.planned.sodium, 0)} mg {pack.planned.sodiumEstimated ? "estimated" : "known"}
      {pack.planned.sodiumUnknown && " · Some amounts are unknown."}</p>
    <p className="microcopy">{number(pack.planned.sodium / advice.hours, 1)} mg/h uses the sodium in your planned drink, gel and food portions.</p>
    <p>Use the numbers to plan what to bring. Adjust for thirst, conditions and what you tolerate on similar rides.
      You can add table salt or sodium citrate to a drink recipe and see how much it supplies.</p>
    <p className="microcopy"><a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-gels" target="_blank" rel="noreferrer">AIS fuel guidance</a>
      {" · "}<a href="https://www.nata.org/sites/default/files/2025-08/fluid_replacement_for_the_physically_active.pdf" target="_blank" rel="noreferrer">Fluid replacement guidance</a>
      {" · "}<a href="https://link.springer.com/article/10.1186/s44410-025-00011-9" target="_blank" rel="noreferrer">Sodium evidence review</a></p>
  </details>;
}

export function RefillWarnings({ refill }: { refill: RidePack["refills"][number] }) {
  return <>
    {refill.waterBeforeStop > 0 && <p className="message warning">{number(refill.waterBeforeStop)} mL short before this stop. Carry more water or refill earlier.</p>}
    {refill.spaceShort > 0 && <p className="message warning">This bottle may be short of room for {number(refill.spaceShort)} mL of the refill. Use a smaller refill or make room first.</p>}
    {refill.spaceUncertain && <p className="microcopy">Check how much is left in this bottle before refilling. Assign amounts to the leg to check room here.</p>}
    {refill.afterMinutes == null && <p className="microcopy">Check when you can stop and how much room will be in the bottle. Water at this stop is included in the ride total.</p>}
  </>;
}

function RecipeEditor({ container, name, existing, rideTargets, update }: {
  container: DraftContainer; name: string; existing?: Recipe; rideTargets?: ReturnType<typeof recipeRideTargets>;
  update: (patch: Partial<DraftContainer>) => void;
}) {
  const recipe = containerRecipe(container, existing);
  const edit = container.ingredientRecipe;
  const settings = recipeSettings(container, existing);
  const gel = container.kind === "gel";
  const strengthOptions = gel ? [[40, "Light"], [60, "Everyday"]] as const :
    [[4, "Light"], [6, "Everyday"], [8, "Stronger"]] as const;

  function change(patch: Partial<RecipeSettings>) {
    update({ settings: { ...settings, ...patch } });
  }

  function chooseMode(mode: RecipeMode) {
    if (mode === "preset") {
      update({ ingredientRecipe: undefined });
      return;
    }
    update({ ingredientRecipe: edit && mode === "check" && recipe ? editFromRecipe(recipe) : edit ? { ...edit, mode } :
      recipe ? editFromRecipe(recipe, mode) : emptyRecipeEdit(mode) });
  }

  const measured = recipe?.details ? recipe : recipe && weighedPreset(recipe);
  return <div className="inline-recipe">
    {recipe && <>
      <p className="microcopy"><b>{number(measured?.carbs ?? 0, 2)} g carbs · {number(recipe.volume)} mL finished</b></p>
      <RecipeIngredients recipe={recipe} />
      <RecipeAnalysis recipe={recipe} />
    </>}
    <details className="disclosure">
      <summary>Edit {name.toLowerCase()} recipe</summary>
      <RecipeModePicker mode={edit?.mode ?? "preset"} choose={chooseMode} />
      {edit ? <>
        {edit.mode === "target" && rideTargets && <div className="disclosure">
          <p className="microcopy">From the ride targets, using {number(rideTargets.consumptionMl)} mL of this recipe.</p>
          {rideTargets.carbs == null && <p className="microcopy">Check the carbs in other items before calculating the remaining carb target.</p>}
          <div className="guide-actions">
            {rideTargets.carbs != null && <button className="button outline" type="button" onClick={() => update({
              ingredientRecipe: { ...edit, carbs: String(Number(rideTargets.carbs!.toPrecision(12))) },
            })}>Use {number(rideTargets.carbs, 1)} g from ride target</button>}
            {rideTargets.sodiumPerLitre != null && <button className="button outline" type="button" onClick={() => update({
              ingredientRecipe: { ...edit, sodiumPerLitre: String(Number(rideTargets.sodiumPerLitre!.toPrecision(12))) },
            })}>Use {number(rideTargets.sodiumPerLitre, 1)} mg/L from ride target</button>}
          </div>
        </div>}
        {gel && <label className="field">Dose size
          <span className="input-unit"><input type="number" min="0.01" step="any" value={settings.dose}
            onChange={event => change({ dose: event.target.value })} /><span>mL</span></span>
        </label>}
        <IngredientEditor edit={edit} kind={container.kind} volume={packedVolume(container)} update={ingredientRecipe => update({ ingredientRecipe })} />
        <TargetRecipeFeedback result={resolveRecipeEdit(edit, container.kind, packedVolume(container), numeric(settings.dose))?.target ?? null} />
      </> : <>
      <fieldset>
        <legend>Mix strength</legend>
        <div className="preset-grid">
          {strengthOptions.map(([strength, label]) => <label key={strength}>
            <input type="radio" name={`strength-${container.id}`} checked={Number(settings.concentration) === strength}
              onChange={() => change({ concentration: String(strength) })} />
            <span><b>{label}</b><small>{Number.isFinite(packedVolume(container)) ? number(packedVolume(container) * strength / 100) : 0} g carbs</small></span>
          </label>)}
        </div>
      </fieldset>
      <div className="fields two recipe-controls">
        <label className="field">Carb concentration
          <span className="input-unit"><input type="number" min="0" step="any" value={settings.concentration}
            onChange={event => change({ concentration: event.target.value })} /><span>%</span></span>
        </label>
        <label className="field">Carb blend
          <select value={settings.ratio} onChange={event => change({ ratio: event.target.value as RecipeSettings["ratio"] })}>
            <option value="standard">Sugar + maltodextrin (2:1)</option>
            <option value="fructose">More fructose (1:0.8)</option>
            <option value="sugar">Table sugar only</option>
          </select>
        </label>
      </div>
      {gel ? <label className="field">Dose size
        <span className="input-unit"><input type="number" min="0.01" step="any" value={settings.dose}
          onChange={event => change({ dose: event.target.value })} /><span>mL</span></span>
      </label> : <div className="fields">
        <label className="field">What will you add for sodium?
          <select value={settings.sodiumIngredient} onChange={event => change({ sodiumIngredient: event.target.value as RecipeSettings["sodiumIngredient"] })}>
            <option value="none">None</option>
            <option value="salt">Table salt</option>
            <option value="citrate">Sodium citrate powder</option>
          </select>
        </label>
        {settings.sodiumIngredient !== "none" && <label className="field">Sodium in the mix
          <span className="input-unit"><input type="number" min="0" step="any" value={settings.sodiumRate}
            onChange={event => change({ sodiumRate: event.target.value })} /><span>mg/L</span></span>
          <small>{recipe && `${number(recipe.sodium)} mg target for this bottle.`}</small>
        </label>}
        {settings.sodiumIngredient === "citrate" && <>
          <label className="field">What does the packet say?
            <select value={settings.citrate} onChange={event => change({ citrate: event.target.value as RecipeSettings["citrate"] })}>
              <option value="unknown">Form or sodium content unknown</option>
              <option value="dihydrate">Trisodium citrate dihydrate</option>
              <option value="anhydrous">Trisodium citrate anhydrous</option>
              <option value="label">I have sodium per gram</option>
            </select>
          </label>
          {settings.citrate === "label" && <label className="field">Sodium per gram from the packet
            <span className="input-unit"><input type="number" min="0" max="1000" step="any" value={settings.citrateMgPerGram}
              onChange={event => change({ citrateMgPerGram: event.target.value })} /><span>mg/g</span></span>
          </label>}
        </>}
      </div>}
      </>}
    </details>
  </div>;
}

function ContainerCard({ container, name, override, issue, rideTargets, onChange, onRemove }: {
  container: DraftContainer; name: string; override?: Recipe; issue?: string;
  rideTargets?: ReturnType<typeof recipeRideTargets>;
  onChange: (patch: Partial<DraftContainer>) => void; onRemove: () => void;
}) {
  const gel = container.kind === "gel";
  return <article className="kit-card" id={`pack-${container.id}`} tabIndex={-1} aria-labelledby={`name-${container.id}`} aria-describedby={issue ? `issue-${container.id}` : undefined}>
    <h4 id={`name-${container.id}`}>{name}</h4>
    <div className={`fields ${gel ? "" : "two"}`}>
      <div className="field">
        <label htmlFor={`size-${container.id}`}>Size</label>
        <div className="kit-input">
          <div className="kit-amount">
            <input id={`size-${container.id}`} type="number" min="1" step="1" required aria-label={`${name} size (mL)`}
              value={container.volume ?? ""} onChange={event => onChange({ volume: event.target.value === "" ? null : Number(event.target.value) })} />
            <span className="kit-unit" aria-hidden="true">mL</span>
          </div>
          <button type="button" className="kit-remove" aria-label={`Remove ${name.toLowerCase()}`} onClick={onRemove} />
        </div>
      </div>
      {!gel && <label className="field">Contents
        <select aria-label={`${name} contents`} value={container.fill ?? ""}
          onChange={event => onChange({ fill: event.target.value as BottleFill })}>
          <option value="" disabled>Choose contents</option>
          <option value="water">Plain water</option>
          <option value="drink">Carb drink</option>
        </select>
      </label>}
    </div>
    {(gel || container.fill === "drink") && <RecipeEditor container={container} name={name} existing={override} rideTargets={rideTargets} update={onChange} />}
    <details className="disclosure">
      <summary>Fill amount and spares</summary>
      <div className="fields two">
        <label className="field">Fill at start
          <span className="input-unit"><input type="number" min="0" max={container.volume ?? undefined} step="any"
            value={container.packedMl ?? ""} placeholder={String(container.volume ?? "")}
            onChange={event => onChange({ packedMl: event.target.value || undefined })} /><span>mL</span></span>
        </label>
        <label className="field">{gel ? "Planned gel" : "Planned drinking"}
          <span className="input-unit"><input type="number" min="0" max={container.packedMl ?? container.volume ?? undefined} step="any"
            value={container.plannedMl ?? ""} placeholder={container.packedMl ?? String(container.volume ?? "")}
            onChange={event => onChange({ plannedMl: event.target.value || undefined })} /><span>mL</span></span>
        </label>
      </div>
    </details>
    {issue && <p className="message error" id={`issue-${container.id}`}>{issue}</p>}
  </article>;
}

function RefillCard({ refill, bottles, overrides, issue, minutes, assessment, leg, addBottle, onChange, onRemove }: {
  refill: RefillDraft; bottles: DraftContainer[]; overrides: RideDraft["overrides"]; issue?: string; minutes: number | null;
  assessment?: RidePack["refills"][number]; addBottle: () => void;
  leg?: RidePack["legs"][number];
  onChange: (patch: Partial<RefillDraft>) => void; onRemove: () => void;
}) {
  const bottle = bottles.find(candidate => candidate.id === refill.bottleId);
  const recipe = bottle && refillRecipe(refill, bottle, overrides[bottle.id]);
  return <article className="kit-card" id={`pack-${refill.id}`} tabIndex={-1} aria-label={refill.stop || "Refill"}
    aria-describedby={issue ? `issue-${refill.id}` : undefined}>
    <div className="kit-heading">
      <h4>Refill</h4>
      <button className="inline-button" type="button" onClick={onRemove}>Remove refill</button>
    </div>
    <div className="fields two">
      <label className="field refill-bottle-field">Bottle
        <select aria-label="Refill bottle" value={refill.bottleId}
          onChange={event => onChange({ bottleId: event.target.value })}>
          <option value="" disabled>Choose a bottle</option>
          {bottles.map(item => <option key={item.id} value={item.id}>{containerName(item, bottles)} · {item.volume ?? "?"} mL</option>)}
        </select>
      </label>
      <label className="field">Refill amount
        <span className="input-unit"><input type="number" min="1" max={bottle?.volume ?? undefined} step="any"
          value={refill.volume} onChange={event => onChange({ volume: event.target.value })} /><span>mL</span></span>
      </label>
      <label className="field">Refill with
        <select value={refill.fill} onChange={event => onChange({ fill: event.target.value as BottleFill })}>
          <option value="water">Plain water</option>
          <option value="drink">Carb drink from pre-measured ingredients</option>
        </select>
      </label>
      <label className="field">Time into the ride
        <span className="input-unit"><input id={`refill-time-${refill.id}`} type="number" min="1" max={minutes ? minutes - 1 : undefined} step="1" placeholder="Optional"
          value={refill.afterMinutes ?? ""} onChange={event => onChange({ afterMinutes: event.target.value })} /><span>min</span></span>
      </label>
    </div>
    <label className="field">Where you’ll refill
      <input value={refill.stop} placeholder="Optional" onChange={event => onChange({ stop: event.target.value })} />
    </label>
    {recipe && <><p className="microcopy">{recipe.details ? "Pre-measure the refill ingredients" : "Pre-weigh one sachet"} for {number(recipe.volume)} mL · {number(recipe.details ? recipe.carbs : weighedPreset(recipe).carbs, 2)} g carbs.</p>
      <RecipeIngredients recipe={recipe} /></>}
    {refill.confirmed && <details className="disclosure">
      <summary>Planned use of this refill</summary>
      <label className="field">Planned drinking from pickup
        <span className="input-unit"><input type="number" min="0" max={refill.volume} step="any"
          placeholder={refill.volume} value={refill.plannedMl ?? ""}
          onChange={event => onChange({ plannedMl: event.target.value || undefined })} /><span>mL</span></span>
      </label>
    </details>}
    <label className="checkbox-field"><input type="checkbox" disabled={!bottle} checked={refill.confirmed}
      onChange={event => onChange({ confirmed: event.target.checked })} />I know water will be available</label>
    {!bottle && <p className="message warning">Choose a bottle and confirm water access to relink this refill.</p>}
    {!refill.confirmed && <p className="microcopy">Pending · excluded until you confirm water access.</p>}
    {assessment && <>
      <RefillWarnings refill={assessment} />
      {assessment.waterBeforeStop > 0 && <div className="guide-actions">
        <button type="button" className="inline-button" onClick={addBottle}>Add a bottle</button>
        <button type="button" className="inline-button" onClick={() => document.getElementById(`refill-time-${refill.id}`)?.focus()}>Change refill time</button>
      </div>}
    </>}
    {leg && <details className="disclosure">
      <summary>Plan intake before this stop</summary>
      <LegTotals leg={leg} />
      <label className="checkbox-field"><input type="checkbox" checked={leg.assigned}
        onChange={event => onChange({ legUse: event.target.checked ? {} : undefined })} />Assign amounts to this leg</label>
      {leg.assigned && <div className="fields two">
        {leg.sources.map(item => <label key={item.id} className="field">{item.name} · up to {number(item.available)} {item.unit}
          <span className="input-unit"><input type="number" min="0" max={item.available} step={item.unit === "servings" ? 1 : "any"}
            value={servingFieldValue(refill.legUse?.[item.id], item.servingsPerPackage)} placeholder="0"
            onChange={event => onChange({ legUse: {
              ...refill.legUse, [item.id]: packageFieldValue(event.target.value, item.servingsPerPackage),
            } })} /><span>{item.unit}</span></span>
        </label>)}
      </div>}
    </details>}
    {issue && <p className="message error" id={`issue-${refill.id}`}>{issue}</p>}
  </article>;
}

export function LegTotals({ leg }: { leg: RidePack["legs"][number] }) {
  const { planned, targets } = leg;
  const line = (key: "carbs" | "fluid" | "sodium", unit: string, label: string, incomplete = false) => {
    const target = targets[key];
    if (target == null) return null;
    const intake = planned?.[key];
    return <p className="microcopy">{label} · {number(target, 1)} {unit} target
      {intake != null && ` · ${number(intake, 1)} ${unit} planned · ${incomplete ? "check label values" :
        targetStatus(Math.max(0, target - intake), intake, target, value => `${number(value, 1)} ${unit}`)}`}</p>;
  };
  return <div className="microcopy">
    <p>{durationText(leg.from)} to {durationText(leg.to)}{!planned && " · Intake unassigned"}</p>
    {line("carbs", "g", "Carbs", planned?.carbsUnknown || planned?.carbsEstimated)}
    {line("fluid", "mL", "Drinking fluid")}
    {line("sodium", "mg", "Sodium", planned?.sodiumUnknown || planned?.sodiumEstimated)}
  </div>;
}

export function PackBuilder({ ride, pack, advice, minutes, onChange, updateForm, canReuse, onReuse, onUndo, feedback }: {
  ride: RideDraft; pack: RidePack; advice?: PlannerAdvice; minutes: number | null;
  onChange: (change: (previous: RideDraft) => RideDraft) => void; updateForm: (patch: Partial<RideFields>) => void;
  canReuse: boolean; onReuse: () => void; onUndo?: () => void; feedback: string;
}) {
  const targetRef = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const section = targetRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => {
      setPinned(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const issues = new Map(pack.issues.map(issue => [issue.id, issue.message]));
  const bottles = ride.containers.filter(container => container.kind === "drink");
  const refills = ride.refills ?? [];
  const gaps = advice && targetGaps(advice, pack);
  const shortStop = pack.refills.find(refill => refill.waterBeforeStop > 0);
  const refillStatus = shortStop ? `${number(shortStop.waterBeforeStop)} mL short before refill` :
    refillNeedsCheck(pack) ? "Check refill timing or space" : null;
  const validBottle = bottles.find(bottle => typeof bottle.volume === "number" && bottle.volume > 0);
  const needsPlainWater = pack.departure.some(item => item.used > 0 && (item.kind === "gel" || item.kind === "packaged-gel" || item.recipe?.concentrate)) &&
    !pack.departure.some(item => item.used > 0 && item.kind === "water");
  const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

  function addContainer(kind: DraftContainer["kind"]) {
    const container = newContainer(kind, kind === "gel" ? 150 : 750);
    onChange(previous => ({ ...previous, containers: [...previous.containers, container] }));
    focus(`size-${container.id}`);
  }

  function removeContainer(id: string, kind: DraftContainer["kind"]) {
    onChange(previous => {
      const { [id]: removed, ...overrides } = previous.overrides;
      return {
        ...previous, overrides,
        containers: previous.containers.filter(item => item.id !== id),
        refills: previous.refills?.map(refill => refill.bottleId === id ? { ...refill, bottleId: "", confirmed: false } : refill),
      };
    });
    focus(kind === "gel" ? "add-flask" : "add-bottle");
  }

  function addSnack() {
    const item = newPackagedItem();
    onChange(previous => ({ ...previous, form: { ...previous.form, packedItems: [...previous.form.packedItems, item] } }));
    focus(`food-product-${item.id}`);
  }

  function addRefill() {
    if (!validBottle?.volume) return;
    const volume = gaps?.fluid ? Math.min(validBottle.volume, Math.ceil(gaps.fluid)) : validBottle.volume;
    const refill: RefillDraft = {
      id: crypto.randomUUID(), bottleId: validBottle.id, volume: String(volume), fill: "water", confirmed: false, stop: "",
    };
    onChange(previous => ({ ...previous, refills: [...(previous.refills ?? []), refill] }));
    requestAnimationFrame(() => document.getElementById(`pack-${refill.id}`)?.querySelector("select")?.focus());
  }

  return <>
    <section ref={targetRef} className="pack-targets" aria-labelledby="targets-title">
      <h2 id="targets-title" className="sr-only">Your targets</h2>
      {advice && <TargetComparison advice={advice} pack={pack} compact />}
      <div className="guide-actions pack-add-actions" aria-label="Add items to your pack">
        <button type="button" className="button outline" id="add-bottle" onClick={() => addContainer("drink")}>Add bottle</button>
        <button type="button" className="button outline" id="add-packaged-fuel" onClick={addSnack}>Add gel or snack</button>
        <button type="button" className="button outline" id="add-flask" onClick={() => addContainer("gel")}>Add gel flask</button>
      </div>
      <div className="guide-actions">
        {canReuse && <button type="button" className="inline-button" onClick={onReuse}>
          {ride.containers.length || ride.form.packedItems.length ? "Replace with kit from last saved plan" : "Reuse kit from last saved plan"}
        </button>}
        {onUndo && <button type="button" className="inline-button" onClick={onUndo}>Undo kit replacement</button>}
      </div>
      <p className="feedback" role="status">{feedback}</p>
    </section>
    <aside className={pinned && advice ? "pack-progress is-pinned" : "pack-progress"} aria-label="Packing controls">
      {gaps && advice && <div className={pinned ? "pack-progress-values" : "sr-only"} aria-label="Live packing progress" role="status">
        <span><b>Carbs</b> {number(pack.planned.carbs)} / {number(advice.carbs)} g
          <small>{carbStatus(advice, pack, gaps.carbs)}</small></span>
        <span><b>Fluid</b> {number(pack.planned.fluid / 1000, 3)} / {fluidLitres(advice.fluid)}
          <small>{refillStatus ?? targetStatus(gaps.fluid, pack.planned.fluid, advice.fluid, value => `${number(value)} mL`)}</small></span>
        {pack.issues.length > 0 && <small>Provisional totals</small>}
      </div>}
      <button type="submit" className="button primary">Review plan</button>
    </aside>
    <div className="pack-estimate-options">
      {advice && <TargetDetails advice={advice} pack={pack} />}
      <PackingAdjustments form={ride.form} advice={advice} bottle={validBottle?.volume ?? undefined} update={updateForm} />
    </div>
    <section className="form-section" aria-labelledby="kit-title">
      <h2 id="kit-title" tabIndex={-1}>What you’ll carry</h2>
      {gaps && gaps.carbs >= 0.5 && <div className="pack-suggestion">
        <p>Choose a gel or snack to help cover your carb gap, or adjust your drink mix.</p>
        <button type="button" className="inline-button" onClick={addSnack}>Find food to cover {number(Math.ceil(gaps.carbs))} g</button>
      </div>}
      <div className="ride-kit-grid">
        <section className="kit-controls" aria-labelledby="bottles-title">
          <h3 id="bottles-title">Bottles and flasks</h3>
          {ride.containers.map(container =>
            <ContainerCard key={container.id} container={container} name={containerName(container, ride.containers)}
              override={ride.overrides[container.id]} issue={issues.get(container.id)}
              rideTargets={advice && recipeRideTargets(container, pack, advice)}
              onChange={changes => onChange(previous => ({
                ...previous, containers: previous.containers.map(item => item.id === container.id ? { ...item, ...changes } : item),
              }))}
              onRemove={() => removeContainer(container.id, container.kind)} />)}
        </section>
        <PackagedFuelFields items={ride.form.packedItems} issues={issues} onChange={packedItems => updateForm({ packedItems })} />
      </div>
      {needsPlainWater && <p className="message warning">Bring plain water to take with your gels.</p>}
    </section>
    <section className="form-section" aria-labelledby="refill-title">
      <h2 id="refill-title">Refill on the ride</h2>
      {gaps && gaps.fluid >= 0.5 && <p className="message warning">
        Carry about {number(Math.ceil(gaps.fluid))} mL more to reach this fluid estimate. Try a larger or extra bottle first.</p>}
      {refills.map(refill => <RefillCard key={refill.id} refill={refill} bottles={bottles} overrides={ride.overrides} minutes={minutes}
        issue={issues.get(refill.id)} assessment={pack.refills.find(item => item.id === refill.id)}
        leg={pack.legs.find(item => item.id === refill.id)} addBottle={() => addContainer("drink")}
        onChange={changes => onChange(previous => ({
          ...previous, refills: previous.refills?.map(item => item.id === refill.id ? { ...item, ...changes } : item),
        }))}
        onRemove={() => {
          onChange(previous => ({ ...previous, refills: previous.refills?.filter(item => item.id !== refill.id) }));
          requestAnimationFrame(() => (document.getElementById("add-refill") ?? document.getElementById("add-bottle"))?.focus());
        }} />)}
      {validBottle && <button type="button" id="add-refill" className="button outline" onClick={addRefill}>Add a refill</button>}
      {!validBottle && <p className="microcopy">Add a bottle to plan a refill.</p>}
    </section>
  </>;
}
