import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { RecipeEdit } from "./App";
import { durationText } from "./format";
import { estimateMinutes } from "./guide-model.ts";
import { numeric } from "./mix.ts";
import type { MixKind, Recipe } from "./mix.ts";
import { PackingResults } from "./PackingResults";
import { initialRide, newContainer, planRide, storeRide } from "./ride-draft";
import type { RideDraft, RideFields } from "./ride-draft";
import { useWeather } from "./useWeather";

interface PlannerProps {
  hidden: boolean;
  onEditRecipe: (recipe: Recipe, apply: RecipeEdit["apply"]) => void;
}

export function RidePlanner({ hidden, onEditRecipe }: PlannerProps) {
  const [initial] = useState(initialRide);
  const [draft, setDraft] = useState(initial.draft);
  const [saved, setSaved] = useState(initial.saved);
  const [preview, setPreview] = useState(false);
  const [feedback, setFeedback] = useState("");
  const snackDetails = useRef<HTMLDetailsElement>(null);
  const { form } = draft;
  const weather = useWeather(form, update);
  const estimate = estimateMinutes(numeric(form.distance), numeric(form.paceLow), numeric(form.paceHigh));
  const result = preview ? planRide(draft) : null;
  const error = result?.error ?? "";
  const plan = result && !("error" in result) ? result : null;
  const estimateText = !estimate ? "Enter your distance and a slower and faster pace to see a range." :
    `Roughly ${estimate.low === estimate.high ? durationText(estimate.low) : `${durationText(estimate.low)} to ${durationText(estimate.high)}`}. Use ${durationText(estimate.middle)} as a starting time and adjust it after.`;

  useEffect(() => {
    storeRide(draft, saved);
  }, [draft, saved]);

  useEffect(() => {
    if (initial.draft.form.snack && snackDetails.current) snackDetails.current.open = true;
  }, [initial]);

  function update(patch: Partial<RideFields>) {
    setDraft(previous => ({ ...previous, form: { ...previous.form, ...patch } }));
    setFeedback("");
  }

  function bind<K extends keyof RideFields>(name: K) {
    return {
      value: form[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        if (name === "hours" || name === "minutes" || name === "start") {
          weather.invalidate("The ride time changed. Refresh the forecast or enter the weather yourself.");
        }
        if (name === "temperature" || name === "humidity") weather.manualEdit();
        update({ [name]: event.target.value });
      },
    };
  }

  function focus(id: string) {
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }

  function useEstimate() {
    if (!estimate) return;
    weather.invalidate("The ride duration changed. Refresh your forecast or enter the weather.");
    update({ hours: String(Math.floor(estimate.middle / 60)), minutes: String(estimate.middle % 60) });
    document.querySelector<HTMLInputElement>('input[name="hours"]')?.focus();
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
    if ("error" in planRide(draft)) {
      requestAnimationFrame(() => document.getElementById("guide-error")?.scrollIntoView({ block: "nearest" }));
    } else {
      focus("guide-results");
    }
  }

  function editRecipe(id: string, recipe: Recipe) {
    onEditRecipe(recipe, edited => {
      setDraft(previous => ({ ...previous, overrides: { ...previous.overrides, [id]: edited } }));
      setFeedback("");
    });
  }

  function save() {
    setSaved(draft);
    setFeedback(storeRide(draft, draft) ? "Packing plan saved in this browser." :
      "Browser storage is unavailable. This plan is available until you close or reload the page.");
  }

  function restore() {
    if (!saved) return;
    weather.invalidate("", false);
    setDraft(saved);
    if (saved.form.snack && snackDetails.current) snackDetails.current.open = true;
    setPreview(true);
    setFeedback("");
    focus("guide-results");
  }

  function enableRefill() {
    setDraft(previous => ({ ...previous, showRefill: true }));
    setFeedback("");
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('#guide-results [data-refill="1"]')?.focus());
  }

  function addSnack(grams: number) {
    update({ snack: String(Number(form.snack || 0) + grams) });
    if (snackDetails.current) snackDetails.current.open = true;
    document.querySelector<HTMLInputElement>('input[name="snack"]')?.focus();
  }

  return (
      <section id="guide" aria-labelledby="guide-title" hidden={hidden}>
        <div className="section-heading guide-heading">
          <div><h2 id="guide-title" tabIndex={-1}>Plan your ride</h2><p>Start with the ride you’re doing and the bottles you’ll bring.</p></div>
        </div>
        <div className="guide-grid">
          <form id="guide-form" className="guide-form" noValidate onSubmit={submit}>
            <section className="panel guide-card" aria-labelledby="ride-details-title">
              <h3 id="ride-details-title">Your ride</h3>
              <div className="fields two">
                <label className="field">Distance <span className="input-unit"><input type="number" name="distance" min="0" step="any" placeholder="Optional" {...bind("distance")} /><span>km</span></span></label>
                <label className="field">Total climbing <span className="input-unit"><input type="number" name="climbing" min="0" step="any" placeholder="Optional" {...bind("climbing")} /><span>m</span></span></label>
              </div>
              <fieldset>
                <legend>Approximate riding time</legend>
                <div className="fields two">
                  <label className="input-unit"><span className="sr-only">Ride hours</span><input name="hours" type="number" min="0" step="1" placeholder="0" {...bind("hours")} /><span aria-hidden="true">h</span></label>
                  <label className="input-unit"><span className="sr-only">Ride minutes</span><input name="minutes" type="number" min="0" max="59" step="1" placeholder="0" {...bind("minutes")} /><span aria-hidden="true">min</span></label>
                </div>
              </fieldset>
              <details className="disclosure" id="time-estimator">
                <summary>Help me estimate the time</summary>
                <p>Enter a pace range you usually hold on similar terrain. Use a slower pace here if this ride climbs more than your usual route.</p>
                <div className="fields two">
                  <label className="field">Slower pace <span className="input-unit"><input name="paceLow" min="0.1" step="any" type="number" {...bind("paceLow")} /><span>km/h</span></span></label>
                  <label className="field">Faster pace <span className="input-unit"><input name="paceHigh" min="0.1" step="any" type="number" {...bind("paceHigh")} /><span>km/h</span></span></label>
                </div>
                <p id="pace-result" role="status">{estimateText}</p>
                <button className="button outline" type="button" id="use-estimate" disabled={!estimate} onClick={useEstimate}>Use estimated time</button>
              </details>
              <label className="field">How hard do you expect to ride?
                <select name="effort" {...bind("effort")}>
                  <option value="easy">Easy · comfortable conversation</option>
                  <option value="steady">Steady · working but can talk</option>
                  <option value="hard">Hard · little room for conversation</option>
                </select>
              </label>
            </section>

            <section className="panel guide-card" aria-labelledby="weather-title">
              <div><h3 id="weather-title">Weather</h3><p className="muted">Use a forecast for your route area or enter conditions yourself.</p></div>
              <label className="field">Ride start time <input name="start" type="datetime-local" {...bind("start")} /><small>Use the local time at the ride location.</small></label>
              <button className="button outline" id="current-forecast" type="button" disabled={weather.locating} onClick={weather.useLocation}>Use my location for the forecast</button>
              <p className="microcopy weather-disclosure">Forecast lookup shares an approximate location with Open-Meteo.</p>
              <div className="place-search">
                <label className="field">Or choose where you’ll ride <input name="town" type="search" placeholder="Town or postcode" autoComplete="off" {...bind("town")} /></label>
                <button className="button outline" id="find-town" type="button" onClick={weather.search}>Find place</button>
              </div>
              <div id="weather-places" hidden={!weather.places.length}>
                <label className="field">Choose a matching place
                  <select value={weather.choice} onChange={event => weather.choose(event.target.value)}>
                    <option value="">Select a place…</option>
                    {weather.places.map((place, index) => <option key={index} value={index}>{place.label}</option>)}
                  </select>
                </label>
              </div>
              <button className="button outline" id="refresh-forecast" type="button" hidden={!weather.place} onClick={weather.refresh}>Get forecast for selected place</button>
              <p id="weather-message" className="feedback" role="status">{weather.message}</p>
              <div className="fields two">
                <label className="field">Temperature <span className="input-unit"><input name="temperature" type="number" step="any" placeholder="Optional" {...bind("temperature")} /><span>°C</span></span></label>
                <label className="field">Humidity <span className="input-unit"><input name="humidity" type="number" min="0" max="100" step="any" placeholder="Optional" {...bind("humidity")} /><span>%</span></span></label>
              </div>
              <small className="muted">Forecast by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · Place data by <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a></small>
            </section>

            <section className="panel guide-card" aria-labelledby="containers-title">
              <div><h3 id="containers-title">What can you carry?</h3><p className="muted">Add one entry for each bottle or flask you’re bringing.</p></div>
              <div id="guide-containers" className="guide-containers">
                {draft.containers.map((container, index) => {
                  const name = container.kind === "gel" ? "Gel flask" : "Bottle";
                  return (
                    <div className="guide-container" key={container.id}>
                      <label className="field">{name} {index + 1} size (mL)
                        <input type="number" min="1" step="1" required value={container.volume ?? ""}
                          id={`size-${container.id}`} onChange={event => resize(container.id, event.target.value)} />
                      </label>
                      <button type="button" className="remove-button" aria-label={`Remove ${name.toLowerCase()} ${index + 1}`}
                        onClick={() => remove(container.id)}>×</button>
                    </div>
                  );
                })}
              </div>
              <div className="guide-actions">
                <button className="button outline" type="button" id="add-bottle" onClick={() => add("drink", 750)}>Add bottle</button>
                <button className="button outline" type="button" id="add-flask" onClick={() => add("gel", 150)}>Add gel flask</button>
              </div>
              <details className="disclosure" id="guide-snacks" ref={snackDetails}>
                <summary>Add a snack you already plan to bring</summary>
                <label className="field">Carbs from your snack
                  <span className="input-unit"><input type="number" name="snack" min="0" step="any" placeholder="Check packet" {...bind("snack")} /><span>g</span></span>
                </label>
              </details>
              <details className="disclosure">
                <summary>Adjust the estimated targets</summary>
                <div className="fields two">
                  <label className="field">Fuel <span className="input-unit"><input type="number" name="fuelTarget" min="0" step="any" placeholder="Use estimate" {...bind("fuelTarget")} /><span>g/h</span></span></label>
                  <label className="field">Fluid <span className="input-unit"><input type="number" name="waterTarget" min="0" step="any" placeholder="Use estimate" {...bind("waterTarget")} /><span>mL/h</span></span></label>
                </div>
              </details>
              <p id="guide-error" className="message error" role="alert" hidden={!error}>{error}</p>
              <button className="button primary" type="submit">Show my packing plan <span aria-hidden="true">↗</span></button>
            </section>
          </form>
          <div id="guide-results" className="guide-results" tabIndex={-1} aria-label="Your packing plan">
            <PackingResults plan={plan} hasError={Boolean(error)} draft={draft} saved={Boolean(saved)}
              feedback={feedback} onEditRecipe={editRecipe} onSave={save} onRestore={restore}
              onRefill={enableRefill} onSnack={addSnack} />
          </div>
        </div>
      </section>
  );
}
