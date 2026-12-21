import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { RecipeEdit } from "./App";
import { durationText } from "./format";
import { defaultRiderKg, effortPercent } from "./guide-model.ts";
import { numeric } from "./mix.ts";
import type { MixKind, Recipe } from "./mix.ts";
import { PackingResults } from "./PackingResults";
import { PackagedFuelFields, PackingAdjustments } from "./PackingOptions";
import { estimateFor, initialRide, newContainer, newPackagedItem, planRide, rideMinutes, storeRide } from "./ride-draft";
import type { RideDraft, RideFields } from "./ride-draft";
import { useWeather } from "./useWeather";
import { WeatherFields } from "./WeatherFields";

const ridePhoto = new URL("./assets/coastal-ride.webp", import.meta.url).href;
const smallRidePhoto = new URL("./assets/coastal-ride-small.webp", import.meta.url).href;

interface PlannerProps {
  hidden: boolean;
  onEditRecipe: (recipe: Recipe, apply: RecipeEdit["apply"]) => void;
}

export function RidePlanner({ hidden, onEditRecipe }: PlannerProps) {
  const [initial] = useState(initialRide);
  const [draft, setDraft] = useState(initial.draft);
  const [saved, setSaved] = useState(initial.saved);
  const [preview, setPreview] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const { form } = draft;
  const relativeFtp = form.ftpUnit === "wattsPerKg";
  const ftpField = relativeFtp ? "ftpWattsPerKg" : "ftpWatts";
  const distanceKm = numeric(form.distance);
  const ftp = numeric(form[ftpField]);
  const riderKg = numeric(form.riderKg);
  const estimate = estimateFor(form);
  const minutes = rideMinutes(form, estimate);
  const weather = useWeather(form, minutes, update, draft.forecast);
  const [easier, harder] = effortPercent[form.effort];
  const calculated = planRide(draft, minutes, weather.conditions);
  const error = preview ? calculated.error ?? "" : "";
  const ready = calculated.error ? null : calculated;
  const bottle = draft.containers.find(container => container.kind === "drink" && (container.volume ?? 0) > 0);
  let estimatePrompt = "Check the climbing, FTP and rider weight.";
  if (!(distanceKm > 0)) estimatePrompt = "Enter your distance above to see an estimate.";
  else if (!(ftp > 0)) estimatePrompt = "Enter a positive FTP to see an estimate.";
  else if (relativeFtp && !(riderKg > 0)) estimatePrompt = "Enter your weight to convert W/kg to watts.";

  useEffect(() => {
    storeRide(draft, saved);
  }, [draft, saved]);

  function update(patch: Partial<RideFields>) {
    setDraft(previous => ({ ...previous, form: { ...previous.form, ...patch } }));
    setFeedback("");
  }

  function bind<K extends keyof RideFields>(name: K) {
    return {
      value: form[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        update({ [name]: event.target.value });
      },
    };
  }

  function focus(id: string) {
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }

  function useEstimate() {
    if (!estimate) return;
    update({ timeMode: "manual", hours: String(Math.floor(estimate.middle / 60)), minutes: String(estimate.middle % 60) });
    focus("ride-hours");
  }

  function changeContainers(change: (current: RideDraft["containers"]) => RideDraft["containers"], id?: string) {
    setDraft(previous => {
      const overrides = { ...previous.overrides };
      if (id) delete overrides[id];
      return { ...previous, containers: change(previous.containers), overrides };
    });
    setFeedback("");
  }

  function add(kind: MixKind, volume: number) {
    const container = newContainer(kind, volume);
    changeContainers(current => [...current, container]);
    focus(`size-${container.id}`);
  }

  function resize(id: string, value: string) {
    changeContainers(current => current.map(container =>
      container.id === id ? { ...container, volume: value === "" ? null : Number(value) } : container), id);
  }

  function remove(id: string) {
    changeContainers(current => current.filter(container => container.id !== id), id);
    focus("add-bottle");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreview(true);
    setFeedback("");
    if (!ready) {
      const invalid = event.currentTarget.querySelector("input[type=number]:invalid");
      const target = invalid?.id || (!minutes ? (form.timeMode === "ftp" ? (distanceKm > 0 ? "ftp-value" : "ride-distance") : "ride-hours") : "guide-error");
      const disclosure = invalid?.closest("details");
      if (disclosure) disclosure.open = true;
      focus(target);
    } else {
      setReviewing(true);
      focus("guide-results");
    }
  }

  function editRide() {
    setReviewing(false);
    focus("ride-details-title");
  }

  function editRecipe(id: string, recipe: Recipe) {
    onEditRecipe(recipe, edited => {
      setDraft(previous => ({ ...previous, overrides: { ...previous.overrides, [id]: edited } }));
      setFeedback("");
    });
  }

  function save() {
    const snapshot = { ...draft, forecast: weather.snapshot, form: { ...form, start: form.start || weather.suggestedStart } };
    setSaved(snapshot);
    setFeedback(storeRide(draft, snapshot) ? "Packing plan saved in this browser." :
      "Browser storage is unavailable. This plan is available until you close or reload the page.");
  }

  function restore() {
    if (!saved) return;
    setDraft(saved);
    setPreview(true);
    setReviewing(true);
    setFeedback("");
    focus("guide-results");
  }

  function enableRefill() {
    setDraft(previous => ({ ...previous, showRefill: true }));
    setFeedback("");
    focus("refill-title");
  }

  function addSnack(grams: number) {
    const item = newPackagedItem({ product: "custom", name: "Snack", carbs: String(grams) });
    update({ packedItems: [...form.packedItems, item] });
    setReviewing(false);
    focus(`food-carbs-${item.id}`);
  }

  const routeFields = (
    <div className="fields two">
      <label className="field">Distance <span className="input-unit"><input id="ride-distance" type="number" name="distance" min="0" step="any"
        required={form.timeMode === "ftp"} placeholder={form.timeMode === "manual" ? "Optional" : undefined} {...bind("distance")} /><span>km</span></span></label>
      <label className="field">Total climbing <span className="input-unit"><input id="ride-climbing" type="number" name="climbing" min="0" step="any" placeholder="Optional" {...bind("climbing")} /><span>m</span></span></label>
    </div>
  );

  return (
    <section id="guide" tabIndex={-1} aria-labelledby={reviewing ? "packing-title" : "guide-title"} hidden={hidden}>
      <div className="ride-welcome" hidden={reviewing}>
        <picture className="ride-photo">
          <source media="(max-width: 40rem)" srcSet={smallRidePhoto} />
          <img src={ridePhoto} alt="" fetchPriority="high" />
        </picture>
        <div className="shell welcome-copy">
          <div className="welcome-title">
            <h1 id="guide-title">Plan your ride.</h1>
            <p>Work out what to drink, eat and carry.</p>
          </div>
          {saved && <button type="button" className="button outline" onClick={restore}>Open saved packing plan</button>}
        </div>
      </div>
      <div id="guide-workspace" className="shell workspace" tabIndex={-1}>
        <form id="guide-form" className="guide-form" data-validated={Boolean(error)} noValidate onSubmit={submit} hidden={reviewing}>
          <div className="ride-setup-grid">
            <section className="form-section" aria-labelledby="ride-details-title">
              <h2 id="ride-details-title" tabIndex={-1}>Ride details</h2>
              <fieldset className="moving-time">
                <legend className="sr-only">Moving time</legend>
                <div className="time-method">
                  <button type="button" className="button" aria-pressed={form.timeMode === "ftp"}
                    onClick={() => update({ timeMode: "ftp" })}>Estimate from FTP</button>
                  <button type="button" className="button" aria-pressed={form.timeMode === "manual"}
                    onClick={() => update({ timeMode: "manual" })}>I know my time</button>
                </div>
                {form.timeMode === "manual" ? (
                  <div className="fields two">
                    <label className="field">Hours<input id="ride-hours" aria-label="Ride hours" name="hours" type="number" min="0" step="1" placeholder="0" {...bind("hours")} /></label>
                    <label className="field">Minutes<input id="ride-minutes" aria-label="Ride minutes" name="minutes" type="number" min="0" max="59" step="1" placeholder="0" {...bind("minutes")} /></label>
                  </div>
                ) : <div className="ftp-fields" id="time-estimator">
                  {routeFields}
                  <div className="field">
                    <div className="ftp-label">
                      <label htmlFor="ftp-value">FTP</label>
                      <details className="estimate-help"
                        onBlur={event => {
                          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                        }}
                        onKeyDown={event => {
                          if (event.key === "Escape" && event.currentTarget.open) event.currentTarget.open = false;
                        }}>
                        <summary aria-label="Estimate assumptions"><span aria-hidden="true">?</span></summary>
                        <p>Uses {easier}–{harder}% of FTP on paved roads in calm wind, with 10 kg for bike and gear.
                          {!relativeFtp && ` Rider weight is ${riderKg > 0 ? riderKg : defaultRiderKg} kg in this estimate.`}
                          {" "}Climbing is averaged across the route. Leave climbing blank for a flat estimate.</p>
                      </details>
                    </div>
                    <div className="ftp-input">
                      <input id="ftp-value" name={ftpField} min="0" step="any" type="number" inputMode="decimal" {...bind(ftpField)} />
                      <select aria-label="FTP unit" name="ftpUnit" {...bind("ftpUnit")}>
                        <option value="watts">Watts</option>
                        <option value="wattsPerKg">W/kg</option>
                      </select>
                    </div>
                  </div>
                  {relativeFtp && <label className="field">Rider weight
                    <span className="input-unit">
                      <input id="rider-weight" name="riderKg" min="0" step="any" type="number" inputMode="decimal" {...bind("riderKg")} />
                      <span>kg</span>
                    </span>
                  </label>}
                  <div className="time-estimate">
                    <p role="status">{estimate ? <>
                      Estimated moving time <strong>{durationText(estimate.low)}{estimate.low !== estimate.high && ` to ${durationText(estimate.high)}`}</strong>
                    </> : estimatePrompt}</p>
                    {estimate && <button className="button outline" type="button" onClick={useEstimate}>Use {durationText(estimate.middle)} and edit</button>}
                  </div>
                </div>}
              </fieldset>
              {form.timeMode === "manual" && <details className="disclosure">
                <summary>Distance and climbing{form.distance && <small>{form.distance} km</small>}</summary>
                {routeFields}
              </details>}
              <div className="field">
                <label htmlFor="ride-effort">Effort</label>
                <select id="ride-effort" name="effort" {...bind("effort")}>
                  <option value="easy">Easy · comfortable conversation</option>
                  <option value="steady">Steady · working but can talk</option>
                  <option value="hard">Hard · little room for conversation</option>
                </select>
              </div>
            </section>
            <WeatherFields form={form} weather={weather} update={update} />
          </div>
          <section className="form-section" aria-labelledby="containers-title">
            <h2 id="containers-title">What you’ll carry</h2>
            <div className="ride-kit-grid">
              <div className="kit-controls">
                <div id="guide-containers" className="guide-containers">
                  {draft.containers.map((container, index) => {
                    const name = container.kind === "gel" ? "Gel flask" : "Bottle";
                    return (
                      <div className="field" key={container.id}>
                        <label htmlFor={`size-${container.id}`}>{name} {index + 1}</label>
                        <div className="kit-input">
                          <div className="kit-amount">
                            <input type="number" min="1" step="1" required value={container.volume ?? ""}
                              id={`size-${container.id}`} aria-label={`${name} ${index + 1} size (mL)`}
                              onChange={event => resize(container.id, event.target.value)} />
                            <span className="kit-unit" aria-hidden="true">mL</span>
                          </div>
                          <button type="button" className="kit-remove" aria-label={`Remove ${name.toLowerCase()} ${index + 1}`}
                            onClick={() => remove(container.id)} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="guide-actions">
                  <button className="button outline" type="button" id="add-bottle" onClick={() => add("drink", 750)}>Add bottle</button>
                  <button className="button outline" type="button" id="add-flask" onClick={() => add("gel", 150)}>Add gel flask</button>
                </div>
              </div>
              <PackagedFuelFields items={form.packedItems} onChange={packedItems => update({ packedItems })} />
            </div>
            <PackingAdjustments form={form} advice={ready?.advice} bottle={bottle?.volume ?? undefined} update={update} />
            <p id="guide-error" className="message error" role="alert" tabIndex={-1} hidden={!error}>{error}</p>
          </section>
          <button className="button primary submit-plan" type="submit">Review packing plan <span aria-hidden="true">→</span></button>
        </form>
        {reviewing && <PackingResults plan={ready} draft={draft} feedback={feedback}
          forecastDescription={weather.conditions ? weather.message : undefined}
          onEditRide={editRide} onRestore={saved ? restore : undefined}
          onEditRecipe={editRecipe} onSave={save} onRefill={enableRefill} onSnack={addSnack} />}
      </div>
    </section>
  );
}
