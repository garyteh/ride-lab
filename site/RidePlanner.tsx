import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { durationText, number } from "./format";
import { defaultRiderKg, effortPercent } from "./guide-model.ts";
import { numeric } from "./mix.ts";
import type { Recipe } from "./mix.ts";
import type { RecipeEdit } from "./recipe-edit";
import { PackBuilder } from "./PackBuilder";
import { PackingResults } from "./PackingResults";
import { blankRide, estimateFor, initialRide, isRideStage, newContainer, rideMinutes, rideTargets, storeRide } from "./ride-draft";
import type { RideDraft, RideFields, RideStage } from "./ride-draft";
import { containerName, packRide, prepItems, recipeSettings } from "./ride-packing";
import { useWeather } from "./useWeather";
import { WeatherFields } from "./WeatherFields";

const ridePhoto = new URL("./assets/coastal-ride.webp", import.meta.url).href;
const smallRidePhoto = new URL("./assets/coastal-ride-small.webp", import.meta.url).href;

const stageNames = { ride: "Ride details", pack: "Build your pack", review: "Ride summary" };
const stageHeadings = { ride: "ride-details-title", pack: "pack-title", review: "guide-results" };
function focus(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

function rideSetup(form: RideFields, minutes = rideMinutes(form), conditions?: Parameters<typeof rideTargets>[2]) {
  return rideTargets({
    ...form, fuelTarget: "", waterTarget: "", sodiumTarget: "", toleratedCarbs: "",
  }, minutes, conditions);
}

function validStage(ride: RideDraft, stage: RideStage): RideStage {
  if (stage === "ride" || rideSetup(ride.form).error) return "ride";
  const targets = rideTargets(ride.form);
  return stage === "review" && (targets.error || packRide(ride, targets.advice?.intakeMinutes).issues.length) ? "pack" : stage;
}

function samePlan(first: RideDraft, second: RideDraft | null) {
  const content = (ride: RideDraft) => JSON.stringify({ ...ride, planId: undefined, checked: undefined });
  return second != null && content(first) === content(second);
}

function toggleCheck(ride: RideDraft, id: string, checked: boolean) {
  const items = (ride.checked ?? []).filter(item => item !== id);
  return { ...ride, checked: checked ? [...items, id] : items };
}

export function RidePlanner({ hidden, onJourneyPop, recipeToPack, onRecipeHandled }: {
  hidden: boolean; onJourneyPop: () => void; recipeToPack: { recipe: Recipe; edit?: RecipeEdit } | null; onRecipeHandled: () => void;
}) {
  const [initial] = useState(initialRide);
  const [draft, setDraft] = useState(initial.draft);
  const [saved, setSaved] = useState(initial.saved);
  const [opened, setOpened] = useState(initial.opened);
  const [viewingSaved, setViewingSaved] = useState(initial.viewingSaved && Boolean(initial.opened));
  const [draftStage, setDraftStage] = useState(() => validStage(initial.draft, initial.draftStage));
  const [openedStage, setOpenedStage] = useState(() => initial.opened ? validStage(initial.opened, initial.openedStage) : "review");
  const [estimating, setEstimating] = useState(initial.draft.form.timeMode === "ftp");
  const [showRideError, setShowRideError] = useState(false);
  const [showPackError, setShowPackError] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [kitUndo, setKitUndo] = useState<RideDraft | null>(null);
  const [recipeDestination, setRecipeDestination] = useState("");
  const ride = (viewingSaved && opened) || draft;
  const stage = viewingSaved ? openedStage : draftStage;
  const { form } = ride;
  const relativeFtp = form.ftpUnit === "wattsPerKg";
  const estimateMethod = form.estimateMethod ?? "ftp";
  const needsFtp = estimateMethod === "ftp" || (estimateMethod === "power" && form.plannedPowerUnit === "percent");
  const ftpField = relativeFtp ? "ftpWattsPerKg" : "ftpWatts";
  const distanceKm = numeric(form.distance);
  const ftp = numeric(form[ftpField]);
  const riderKg = numeric(form.riderKg);
  const estimate = estimateFor(form);
  const minutes = rideMinutes(form, estimate);
  const weather = useWeather(form, minutes, update, ride.forecast);
  const [easier, harder] = effortPercent[form.effort];
  const forecast = ride.forecast?.start === form.start && ride.forecast?.minutes === minutes &&
    ride.forecast?.mode === form.locationMode ? ride.forecast : undefined;
  const conditions = stage === "review" ? forecast?.conditions ?? null : weather.conditions;
  const targets = rideTargets(form, minutes, conditions);
  const setup = rideSetup(form, minutes, conditions);
  const intakeMinutes = targets.advice?.intakeMinutes ?? minutes;
  const pack = packRide(ride, intakeMinutes, targets.advice?.waterRate, targets.advice);
  const rideError = showRideError ? setup.error : undefined;
  const packError = targets.error || (showPackError ? pack.issues[0]?.message : undefined);
  const estimatePrompt = !(distanceKm > 0) ? "Enter your distance to see an estimate." :
    estimateMethod === "pace" ? "Enter a positive average moving speed." :
    needsFtp && !(ftp > 0) ? "Enter a positive FTP to see an estimate." :
    needsFtp && relativeFtp && !(riderKg > 0) ? "Enter your weight to convert W/kg to watts." :
    estimateMethod === "power" && !(numeric(form.plannedPower) > 0) ? "Enter your expected average power." :
      "Check the distance, climbing, power and your weight.";
  const initialRoute = useRef({ saved: viewingSaved, stage });
  const openedChanged = opened != null && !samePlan(opened, saved);

  useEffect(() => {
    storeRide(draft, saved, { draftStage, openedStage, viewingSaved, opened });
  }, [draft, saved, draftStage, openedStage, viewingSaved, opened]);

  useEffect(() => {
    history.replaceState({ ...history.state, fuelLab: initialRoute.current }, "");
  }, []);

  useEffect(() => {
    function handleHistory(event: PopStateEvent) {
      const route = event.state?.fuelLab;
      if (!isRideStage(route?.stage)) return;
      const useSaved = route.saved === true && opened != null;
      const nextRide = useSaved ? opened : draft;
      const next = validStage(nextRide, route.stage);
      setViewingSaved(useSaved);
      if (useSaved) setOpenedStage(next);
      else setDraftStage(next);
      setEstimating(nextRide.form.timeMode === "ftp");
      setFeedback("");
      setShowRideError(false);
      setShowPackError(false);
      onJourneyPop();
      focus(stageHeadings[next]);
    }
    window.addEventListener("popstate", handleHistory);
    return () => window.removeEventListener("popstate", handleHistory);
  }, [draft, opened, onJourneyPop]);

  function changeRide(change: (previous: RideDraft) => RideDraft) {
    if (viewingSaved) setOpened(previous => previous && change(previous));
    else setDraft(change);
    setFeedback("");
  }

  function update(patch: Partial<RideFields>) {
    const change = (previous: RideDraft) => ({ ...previous, form: { ...previous.form, ...patch } });
    if (patch.packedItems) updatePack(change);
    else changeRide(change);
  }

  function updatePack(change: (previous: RideDraft) => RideDraft) {
    setKitUndo(null);
    changeRide(previous => {
      const next = change(previous);
      if (!previous.checked?.length) return next;
      const oldItems = prepItems(previous);
      const newItems = prepItems(next);
      return { ...next, checked: previous.checked.filter(id => newItems.has(id) && oldItems.get(id) === newItems.get(id)) };
    });
  }

  function bind<K extends keyof RideFields>(name: K) {
    return {
      value: form[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        update({ [name]: event.target.value });
      },
    };
  }

  function goTo(next: RideStage, useSaved = viewingSaved, nextRide = ride) {
    if (next !== stage || useSaved !== viewingSaved) {
      history.pushState({ ...history.state, fuelLab: { saved: useSaved, stage: next } }, "");
    }
    setViewingSaved(useSaved);
    if (useSaved) setOpenedStage(next);
    else setDraftStage(next);
    if (next === "ride") setEstimating(nextRide.form.timeMode === "ftp");
    setFeedback("");
    setShowRideError(false);
    setShowPackError(false);
    focus(stageHeadings[next]);
  }

  function useEstimate() {
    if (!estimate) return;
    update({ timeMode: "manual", hours: String(Math.floor(estimate.middle / 60)), minutes: String(estimate.middle % 60) });
    focus("ride-hours");
  }

  function addBenchRecipe() {
    if (!recipeToPack || !recipeDestination) return;
    const { recipe, edit } = recipeToPack;
    const selected = ride.containers.find(container => container.id === recipeDestination &&
      container.kind === recipe.kind && (container.volume ?? 0) >= recipe.volume);
    if (!selected && recipeDestination !== "new") return;
    const container = selected ?? newContainer(recipe.kind, Math.ceil(recipe.volume));
    const replacement = {
      ...container, fill: recipe.kind === "drink" ? "drink" as const : undefined,
      packedMl: String(recipe.volume), settings: recipeSettings({ ...container, settings: undefined }, recipe),
      plannedMl: selected?.plannedMl && numeric(selected.plannedMl) <= recipe.volume ? selected.plannedMl : undefined,
      ingredientRecipe: edit,
    };
    updatePack(previous => ({
      ...previous,
      containers: selected ? previous.containers.map(item => item.id === selected.id ? replacement : item) :
        [...previous.containers, replacement],
      overrides: { ...previous.overrides, [container.id]: recipe },
    }));
    onRecipeHandled();
    setRecipeDestination("");
    if (stage === "review") goTo("pack");
    setFeedback("Recipe added to your pack.");
  }

  function build(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setup.error) {
      setShowRideError(true);
      focus(minutes && form.intakeMinutes && numeric(form.intakeMinutes) < minutes ? "ride-intake-window" : minutes ? "ride-error" : "ride-hours");
    } else goTo("pack");
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (targets.error || pack.issues.length) {
      setShowPackError(true);
      const firstItem = !targets.error && document.getElementById(`pack-${pack.issues[0]?.id}`);
      focus(firstItem ? firstItem.id : "pack-issues");
    } else {
      const forecast = weather.snapshot;
      changeRide(previous => ({ ...previous, forecast, form: { ...previous.form, start: previous.form.start || forecast?.start || "" } }));
      goTo("review");
    }
  }

  function save() {
    if (targets.error || pack.issues.length) return;
    const forecast = ride.forecast;
    const planId = (viewingSaved ? ride.planId : null) ?? crypto.randomUUID();
    const snapshot = { ...ride, planId, forecast, form: { ...form, start: form.start || forecast?.start || "" } };
    const nextOpened = viewingSaved ? snapshot : openedChanged ? opened : null;
    setOpened(nextOpened);
    setSaved(snapshot);
    setFeedback(storeRide(draft, snapshot, { draftStage, openedStage, viewingSaved, opened: nextOpened })
      ? "Packing plan saved in this browser."
      : "Browser storage is unavailable. This plan is available until you close or reload the page.");
  }

  function openSaved() {
    const nextRide = opened ?? saved;
    if (!nextRide) return;
    const next = validStage(nextRide, opened ? openedStage : "review");
    setOpened(nextRide);
    goTo(next, true, nextRide);
  }

  function discardSavedEdits() {
    if (!saved || !window.confirm("Discard your edits to the opened plan?")) return;
    setOpened(saved);
    goTo(validStage(saved, "review"), true, saved);
  }

  function reuseKit() {
    if (!saved) return;
    const changedKit = ride.containers.length > 0 || ride.form.packedItems.length > 0;
    if (changedKit && !window.confirm("Replace this ride’s bottles and food with the last saved kit?")) return;
    const bottleIds = new Set(saved.containers.filter(item => item.kind === "drink").map(item => item.id));
    const affected = ride.refills?.filter(refill => !bottleIds.has(refill.bottleId)) ?? [];
    updatePack(previous => ({
      ...previous,
      containers: saved.containers,
      overrides: saved.overrides,
      form: { ...previous.form, packedItems: saved.form.packedItems },
      refills: previous.refills?.map(refill => bottleIds.has(refill.bottleId) ? refill : { ...refill, bottleId: "", confirmed: false }),
    }));
    setKitUndo(ride);
    setFeedback(affected.length
      ? `Kit copied. Relink ${affected.map(refill => refill.stop || "the unnamed refill").join(", ")} to count it again.`
      : "Kit copied from your last saved plan.");
    focus(affected.length ? `pack-${affected[0].id}` : "kit-title");
  }

  function undoKit() {
    if (!kitUndo) return;
    changeRide(previous => ({
      ...previous, containers: kitUndo.containers, overrides: kitUndo.overrides,
      form: { ...previous.form, packedItems: kitUndo.form.packedItems }, refills: kitUndo.refills, checked: kitUndo.checked,
    }));
    setKitUndo(null);
    setFeedback("Previous kit restored.");
    focus("kit-title");
  }

  function startAnotherRide() {
    const next = blankRide();
    if (!samePlan(draft, next) && !samePlan(draft, saved) && !window.confirm("Replace your current draft with a new ride?")) return;
    setDraft(next);
    setKitUndo(null);
    goTo("ride", false, next);
  }

  function checkItem(id: string) {
    const checked = !(ride.checked ?? []).includes(id);
    if (viewingSaved) setOpened(previous => previous && toggleCheck(previous, id, checked));
    else setDraft(previous => toggleCheck(previous, id, checked));
    if (saved && ((viewingSaved && ride.planId === saved.planId) || (!viewingSaved && samePlan(ride, saved)))) {
      const current = prepItems(ride).get(id);
      if (current != null && current === prepItems(saved).get(id)) {
        setSaved(toggleCheck(saved, id, checked));
        if (viewingSaved && samePlan(draft, saved)) setDraft(toggleCheck(draft, id, checked));
        if (!viewingSaved && opened?.planId === saved.planId && opened && current === prepItems(opened).get(id)) {
          setOpened(toggleCheck(opened, id, checked));
        }
      }
    }
  }

  const rideDescription = minutes && `For ${form.effort === "easy" ? "an" : "a"} ${form.effort} ride of ${durationText(minutes)}.`;
  const weatherDescription = form.manualWeather
    ? [form.temperature || form.temperatureHigh ? `Temperature ${[form.temperature, form.temperatureHigh].filter(Boolean).join("–")} °C` : "",
      form.humidity || form.humidityHigh ? `Humidity ${[form.humidity, form.humidityHigh].filter(Boolean).join("–")}%` : ""].filter(Boolean).join(" · ")
    : forecast && conditions ? `${forecast.place.label} · ${number(conditions.low)}–${number(conditions.high)} °C · ${number(conditions.humidityLow)}–${number(conditions.humidityHigh)}% humidity` : "";

  return (
    <section id="guide" tabIndex={-1} aria-labelledby={stage === "ride" ? "guide-title" : stageHeadings[stage]} hidden={hidden}>
      {stage === "ride" && <div className="ride-welcome">
        <picture className="ride-photo">
          <source media="(max-width: 40rem)" srcSet={smallRidePhoto} />
          <img src={ridePhoto} alt="" fetchPriority="high" />
        </picture>
        <div className="shell welcome-copy">
          <div className="welcome-title">
            <h1 id="guide-title">Plan your ride.</h1>
            <p>Work out what to drink, eat and carry.</p>
          </div>
        </div>
      </div>}
      <div id="guide-workspace" className="shell workspace" tabIndex={-1}>
        <div className="journey-bar">
          <ol className="journey-steps" aria-label="Ride preparation">
            {(Object.keys(stageNames) as RideStage[]).map(key => <li key={key} aria-current={key === stage ? "step" : undefined}>{stageNames[key]}</li>)}
          </ol>
          <div className="guide-actions">
            {viewingSaved ? <button type="button" className="inline-button" onClick={() => goTo(validStage(draft, draftStage), false, draft)}>Back to current draft</button> :
              (saved || opened) && <button type="button" className="button outline" onClick={openSaved}>Open saved packing plan</button>}
            {saved && <button type="button" className="inline-button" onClick={startAnotherRide}>Start another ride</button>}
          </div>
        </div>
        {recipeToPack && <section className="form-section" aria-label="Use the bench recipe">
          <label className="field" htmlFor="recipe-destination">Put the {number(recipeToPack.recipe.volume)} mL recipe in
            <select id="recipe-destination" value={recipeDestination} onChange={event => setRecipeDestination(event.target.value)}>
              <option value="">Choose a container</option>
              {ride.containers.filter(item => item.kind === recipeToPack.recipe.kind && (item.volume ?? 0) >= recipeToPack.recipe.volume)
                .map(item => <option key={item.id} value={item.id}>{containerName(item, ride.containers)} · {item.volume} mL</option>)}
              <option value="new">New {recipeToPack.recipe.kind === "gel" ? "flask" : "bottle"}</option>
            </select>
          </label>
          <div className="guide-actions">
            <button type="button" className="button primary" disabled={!recipeDestination} onClick={addBenchRecipe}>Apply recipe</button>
            <button type="button" className="button outline" onClick={() => { onRecipeHandled(); setRecipeDestination(""); }}>Cancel</button>
          </div>
        </section>}
        {viewingSaved && openedChanged && <div className="kit-heading saved-edit-status">
          <p className="microcopy">Unsaved edits to the opened plan.</p>
          <button type="button" className="inline-button" onClick={discardSavedEdits}>Discard saved-plan edits</button>
        </div>}
        {stage === "ride" && <form className="guide-form" noValidate onSubmit={build}>
          <div className="ride-setup-grid">
            <section className="form-section" aria-labelledby="ride-details-title">
              <h2 id="ride-details-title" tabIndex={-1}>Ride details</h2>
              <fieldset className="moving-time">
                <legend>Expected riding time</legend>
                <div className="fields two">
                  <label className="field">Hours
                    <input id="ride-hours" aria-label="Ride hours" type="number" min="0" step="1" placeholder="0"
                      value={form.hours} onChange={event => update({ timeMode: "manual", hours: event.target.value })} />
                  </label>
                  <label className="field">Minutes
                    <input id="ride-minutes" aria-label="Ride minutes" type="number" min="0" max="59" step="1" placeholder="0"
                      value={form.minutes} onChange={event => update({ timeMode: "manual", minutes: event.target.value })} />
                  </label>
                </div>
              </fieldset>
              <details className="disclosure" open={Boolean(form.intakeMinutes)}>
                <summary>Intake window</summary>
                <label className="field" htmlFor="ride-intake-window">Elapsed intake window
                  <span className="input-unit"><input id="ride-intake-window" type="number" min="1" step="1" value={form.intakeMinutes ?? ""}
                    placeholder="Uses moving time" onChange={event => update({ intakeMinutes: event.target.value })} /><span>min</span></span>
                </label>
                <p className="microcopy">Leave blank to use moving time. If you include stops, enter the full length of the intake window.</p>
              </details>
              <div className="field">
                <label htmlFor="ride-effort">Effort</label>
                <select id="ride-effort" {...bind("effort")}>
                  <option value="easy">Easy · comfortable conversation</option>
                  <option value="steady">Steady · working but can talk</option>
                  <option value="hard">Hard · little room for conversation</option>
                </select>
              </div>
              <details className="disclosure" open={estimating} onToggle={event => setEstimating(event.currentTarget.open)}>
                <summary>Estimate my time</summary>
                <label className="field">Estimate from
                  <select value={estimateMethod} onChange={event => update({ estimateMethod: event.target.value as RideFields["estimateMethod"] })}>
                    <option value="ftp">FTP and effort</option><option value="power">Planned power</option><option value="pace">Average moving speed</option>
                  </select>
                </label>
                <div className="fields two">
                  <label className="field">Distance
                    <span className="input-unit"><input id="ride-distance" type="number" min="0" step="any" {...bind("distance")} /><span>km</span></span>
                  </label>
                  {estimateMethod !== "pace" && <label className="field">Total climbing
                    <span className="input-unit"><input id="ride-climbing" type="number" min="0" step="any" placeholder="Optional"
                      {...bind("climbing")} /><span>m</span></span>
                  </label>}
                </div>
                {estimateMethod === "pace" && <label className="field">Average moving speed
                  <span className="input-unit"><input type="number" min="0" step="any" value={form.movingSpeed ?? ""}
                    onChange={event => update({ movingSpeed: event.target.value })} /><span>km/h</span></span>
                </label>}
                {estimateMethod === "power" && <div className="field">
                  <label htmlFor="planned-power">Planned average power</label>
                  <div className="ftp-input">
                    <input id="planned-power" type="number" min="0" step="any" value={form.plannedPower ?? ""}
                      onChange={event => update({ plannedPower: event.target.value })} />
                    <select aria-label="Planned power unit" value={form.plannedPowerUnit ?? "watts"}
                      onChange={event => update({ plannedPowerUnit: event.target.value as RideFields["plannedPowerUnit"] })}>
                      <option value="watts">Watts</option><option value="percent">% FTP</option>
                    </select>
                  </div>
                </div>}
                {needsFtp && <div className="field">
                  <div className="ftp-label">
                    <label htmlFor="ftp-value">FTP</label>
                    <details className="estimate-help" onBlur={event => {
                      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                    }} onKeyDown={event => {
                      if (event.key === "Escape") event.currentTarget.open = false;
                    }}>
                      <summary aria-label="Estimate assumptions"><span aria-hidden="true">?</span></summary>
                      <p>{estimateMethod === "ftp" ? `Uses ${easier}–${harder}% of your FTP (functional threshold power)` : "Uses your chosen percentage of FTP"} on paved roads in calm wind, with 10 kg for bike and gear.
                        {!relativeFtp && ` Uses ${riderKg > 0 ? riderKg : defaultRiderKg} kg for the rider.`}
                        {" "}Climbing is averaged across the route. Leave climbing blank for a flat estimate.</p>
                    </details>
                  </div>
                  <div className="ftp-input">
                    <input id="ftp-value" type="number" min="0" step="any" inputMode="decimal" {...bind(ftpField)} />
                    <select aria-label="FTP unit" {...bind("ftpUnit")}>
                      <option value="watts">Watts</option><option value="wattsPerKg">W/kg</option>
                    </select>
                  </div>
                </div>}
                {estimateMethod !== "pace" && <label className="field">Your weight
                  <span className="input-unit"><input id="rider-weight" type="number" min="0" step="any" inputMode="decimal"
                    placeholder={needsFtp && relativeFtp ? "Required for W/kg" : "Optional"} {...bind("riderKg")} /><span>kg</span></span>
                </label>}
                <div className="time-estimate">
                  <p role="status">{estimate ? <>Estimated moving time <strong>{durationText(estimate.low)}
                    {estimate.low !== estimate.high && ` to ${durationText(estimate.high)}`}</strong></> : estimatePrompt}</p>
                  {estimate && <button className="button outline" type="button" onClick={useEstimate}>Use {durationText(estimate.middle)} and edit</button>}
                </div>
              </details>
            </section>
            <details className="disclosure ride-weather" key={viewingSaved ? "saved-weather" : "draft-weather"}
              open={Boolean(form.manualWeather || form.start || form.townPlace)}>
              <summary>Start time and weather <small>Optional</small></summary>
              <WeatherFields form={form} weather={weather} update={update} />
            </details>
          </div>
          <p id="ride-error" className="message error" role="alert" tabIndex={-1} hidden={!rideError}>{rideError}</p>
          <button className="button primary submit-plan" type="submit">Build my pack <span aria-hidden="true">→</span></button>
        </form>}
        {stage === "pack" && <form className="guide-form" noValidate onSubmit={review}>
          <header className="section-heading">
            <div>
              <h1 id="pack-title" tabIndex={-1}>Build your pack</h1>
              {rideDescription && <p>{rideDescription}</p>}
            </div>
            <button type="button" className="button outline" onClick={() => goTo("ride")}>Edit ride</button>
          </header>
          {targets.error && <p className="message error" role="alert">{targets.error}</p>}
          <PackBuilder ride={ride} pack={pack} advice={targets.advice} minutes={intakeMinutes}
            onChange={updatePack} updateForm={update} canReuse={Boolean(saved && !viewingSaved)} onReuse={reuseKit} onUndo={kitUndo && !viewingSaved ? undoKit : undefined} feedback={feedback} />
          <p id="pack-issues" className="message error" role="alert" tabIndex={-1} hidden={!showPackError || !packError}>{packError}</p>
          <div className="guide-actions">
            <button type="button" className="button outline" onClick={() => goTo("ride")}>Back to ride details</button>
          </div>
        </form>}
        {stage === "review" && <section className="guide-form" aria-labelledby="guide-results">
          <header className="section-heading">
            <div>
              <h1 id="guide-results" tabIndex={-1}>Ride summary</h1>
              {rideDescription && <p>{rideDescription}</p>}
              {form.start && <p className="microcopy">Start {form.start.replace("T", " · ")}</p>}
              {weatherDescription && <p className="microcopy">{weatherDescription}</p>}
            </div>
            <div className="guide-actions">
              <button type="button" className="button primary" onClick={save} disabled={Boolean(targets.error) || pack.issues.length > 0}>Save this packing plan</button>
              <button type="button" className="button outline" onClick={() => focus("rhythm-title")}>On the ride</button>
              <button type="button" className="button outline" onClick={() => goTo("pack")}>Edit pack</button>
              <button type="button" className="button outline" onClick={() => goTo("ride")}>Edit ride</button>
            </div>
          </header>
          <p className="feedback" role="status">{feedback || (samePlan(ride, saved) ? "Saved packing plan." : "")}</p>
          {targets.advice && intakeMinutes ? <PackingResults pack={pack} advice={targets.advice} minutes={intakeMinutes}
            checked={ride.checked ?? []} onCheck={checkItem} /> : <p className="message error">{targets.error}</p>}

        </section>}
        {stage === "ride" && <p className="feedback" role="status">{feedback}</p>}
      </div>
    </section>
  );
}
