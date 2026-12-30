import { useEffect, useRef, useState } from "react";
import { number } from "./format";
import { PackagedFuelFields, PackingAdjustments } from "./PackingOptions";
import { RecipeIngredients } from "./RecipeBench";
import { newContainer, newPackagedItem } from "./ride-draft";
import type { BottleFill, DraftContainer, RecipeSettings, RefillDraft, RideDraft, RideFields } from "./ride-draft";
import type { RideAdvice } from "./guide-model.ts";
import type { Recipe } from "./mix.ts";
import { containerName, containerRecipe, packedVolume, recipeSettings, refillRecipe } from "./ride-packing";
import type { RidePack } from "./ride-packing";

const fluidLitres = (ml: number) => `${number(ml / 1000, 3)} L`;

export function targetGaps(advice: RideAdvice, pack: RidePack) {
  return {
    carbs: Math.max(0, advice.carbs - pack.planned.carbs),
    fluid: Math.max(0, advice.fluid - pack.planned.fluid),
  };
}

function targetStatus(gap: number, planned: number, target: number, format: (value: number) => string) {
  if (gap > 0.001) return `${format(gap)} to add`;
  return planned - target > 0.001 ? `${format(planned - target)} above estimate` : "Covered";
}

function refillNeedsCheck(pack: RidePack) {
  return pack.refills.some(item => item.waterBeforeStop > 0 || item.spaceShort > 0 || item.afterMinutes == null);
}

export function TargetComparison({ advice, pack, compact = false }: { advice: RideAdvice; pack: RidePack; compact?: boolean }) {
  const gaps = targetGaps(advice, pack);
  return <div className={compact ? "target-panel compact-targets" : "target-panel"} aria-label="Targets and planned intake">
    <div className="target-grid">
      <article className="target-card">
        <h3>Carbs for the ride</h3>
        <p className="target-value">{number(advice.carbs)} <small>g</small></p>
        <p className="microcopy">{number(advice.carbRate)} g/h{!compact && ` · ${advice.fuel[0]}–${advice.fuel[1]} g/h starting range`}</p>
        <progress aria-label="Carbs covered" value={Math.min(advice.carbs, pack.planned.carbs)} max={Math.max(1, advice.carbs)} />
        <p><b>{number(pack.planned.carbs)} g planned</b> · {targetStatus(gaps.carbs, pack.planned.carbs, advice.carbs, value => `${number(value)} g`)}</p>
      </article>
      <article className="target-card">
        <h3>Estimated fluid for the ride</h3>
        <p className="target-value">{fluidLitres(advice.fluid)}</p>
        <p className="microcopy">{number(advice.waterRate)} mL/h{!compact && ` · ${advice.water[0]}–${advice.water[1]} mL/h starting range`}</p>
        <progress aria-label="Fluid covered" value={Math.min(advice.fluid, pack.planned.fluid)} max={Math.max(1, advice.fluid)} />
        <p><b>{fluidLitres(pack.planned.fluid)} planned</b> · {targetStatus(gaps.fluid, pack.planned.fluid, advice.fluid, fluidLitres)}
          {refillNeedsCheck(pack) && " for the total · Check refill"}</p>
      </article>
    </div>
    {pack.issues.length > 0 && <p className="microcopy"><b>Provisional totals</b> · Check the incomplete items below.</p>}
    {!compact && <TargetDetails advice={advice} pack={pack} />}
  </div>;
}

function TargetDetails({ advice, pack }: { advice: RideAdvice; pack: RidePack }) {
  const weather = advice.veryHot ? "The conditions are very hot and humid." :
    advice.warm ? "The conditions are warm." : advice.hasWeather ? "This uses the cooler ride conditions." :
      "Weather is unknown. The fluid estimate uses a wider starting range.";
  return <details className="disclosure">
    <summary>About these estimates</summary>
    <p className="microcopy">Carbs are based on riding time and effort. {weather}</p>
    <p className="microcopy"><b>Sodium in planned intake</b> · {number(pack.planned.sodium, 0)} mg known
      {pack.planned.sodiumUnknown && " · Some amounts are unknown."}</p>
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
    {refill.afterMinutes == null && <p className="microcopy">Check when you can stop and how much room will be in the bottle. Water at this stop is included in the ride total.</p>}
  </>;
}

function RecipeEditor({ container, name, existing, update }: {
  container: DraftContainer; name: string; existing?: Recipe; update: (patch: Partial<DraftContainer>) => void;
}) {
  const recipe = containerRecipe(container, existing);
  const settings = recipeSettings(container, existing);
  const gel = container.kind === "gel";
  const strengthOptions = gel ? [[40, "Light"], [60, "Everyday"]] as const :
    [[4, "Light"], [6, "Everyday"], [8, "Stronger"]] as const;

  function change(patch: Partial<RecipeSettings>) {
    update({ settings: { ...settings, ...patch } });
  }

  return <div className="inline-recipe">
    {recipe && <>
      <p className="microcopy"><b>{number(recipe.carbs)} g carbs · {number(recipe.volume)} mL finished</b>
        {gel && ` · ${number(recipe.doseCarbs ?? 0)} g per ${number(recipe.dose ?? 0)} mL dose`}</p>
      <RecipeIngredients recipe={recipe} />
    </>}
    <details className="disclosure">
      <summary>Edit {name.toLowerCase()} recipe</summary>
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
          <small>{recipe && `${number(recipe.sodium)} mg in this bottle at the selected concentration.`}</small>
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
    </details>
  </div>;
}

function ContainerCard({ container, name, override, issue, onChange, onRemove }: {
  container: DraftContainer; name: string; override?: Recipe; issue?: string;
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
    {(gel || container.fill === "drink") && <RecipeEditor container={container} name={name} existing={override} update={onChange} />}
    <details className="disclosure">
      <summary>Fill amount and spares</summary>
      <div className="fields two">
        <label className="field">Fill at start
          <span className="input-unit"><input type="number" min="0" max={container.volume ?? undefined} step="1"
            value={container.packedMl ?? ""} placeholder={String(container.volume ?? "")}
            onChange={event => onChange({ packedMl: event.target.value || undefined })} /><span>mL</span></span>
        </label>
        <label className="field">{gel ? "Planned gel" : "Planned drinking"}
          <span className="input-unit"><input type="number" min="0" max={container.packedMl ?? container.volume ?? undefined} step="1"
            value={container.plannedMl ?? ""} placeholder={container.packedMl ?? String(container.volume ?? "")}
            onChange={event => onChange({ plannedMl: event.target.value || undefined })} /><span>mL</span></span>
        </label>
      </div>
    </details>
    {issue && <p className="message error" id={`issue-${container.id}`}>{issue}</p>}
  </article>;
}

function RefillCard({ refill, bottles, overrides, issue, minutes, assessment, addBottle, onChange, onRemove }: {
  refill: RefillDraft; bottles: DraftContainer[]; overrides: RideDraft["overrides"]; issue?: string; minutes: number | null;
  assessment?: RidePack["refills"][number]; addBottle: () => void;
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
        <span className="input-unit"><input type="number" min="1" max={bottle?.volume ?? undefined} step="1"
          value={refill.volume} onChange={event => onChange({ volume: event.target.value })} /><span>mL</span></span>
      </label>
      <label className="field">Refill with
        <select value={refill.fill} onChange={event => onChange({ fill: event.target.value as BottleFill })}>
          <option value="water">Plain water</option>
          <option value="drink">Carb drink from a sachet</option>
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
    {recipe && <><p className="microcopy">Pre-weigh one sachet for {number(recipe.volume)} mL · {number(recipe.carbs)} g carbs.</p>
      <RecipeIngredients recipe={recipe} /></>}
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
    {issue && <p className="message error" id={`issue-${refill.id}`}>{issue}</p>}
  </article>;
}

export function PackBuilder({ ride, pack, advice, minutes, onChange, updateForm, canReuse, onReuse, onUndo, feedback }: {
  ride: RideDraft; pack: RidePack; advice?: RideAdvice; minutes: number | null;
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
  const needsPlainWater = pack.departure.some(item => item.used > 0 && (item.kind === "gel" || item.kind === "packaged-gel")) &&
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
          <small>{targetStatus(gaps.carbs, pack.planned.carbs, advice.carbs, value => `${number(value)} g`)}</small></span>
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
        issue={issues.get(refill.id)} assessment={pack.refills.find(item => item.id === refill.id)} addBottle={() => addContainer("drink")}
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
