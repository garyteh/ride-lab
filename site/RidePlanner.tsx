import { useEffect, useRef, useState } from "react";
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
  const foodDetails = useRef<HTMLDetailsElement>(null);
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

  useEffect(() => {
    if (initial.draft.form.packedItems.length && foodDetails.current) foodDetails.current.open = true;
  }, [initial]);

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

  function changeTimeMode() {
    const timeMode = form.timeMode === "ftp" ? "manual" : "ftp";
    update({ timeMode });
    focus(timeMode === "ftp" ? "ftp-value" : "ride-hours");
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
    const snapshot = { ...draft, forecast: weather.snapshot, form: { ...form, start: form.start || weather.suggestedStart } };
    setSaved(snapshot);
    setFeedback(storeRide(draft, snapshot) ? "Packing plan saved in this browser." :
      "Browser storage is unavailable. This plan is available until you close or reload the page.");
  }

  function restore() {
    if (!saved) return;
    setDraft(saved);
    if (saved.form.packedItems.length && foodDetails.current) foodDetails.current.open = true;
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
    const item = newPackagedItem({ product: "custom", name: "Snack", carbs: String(grams) });
    update({ packedItems: [...form.packedItems, item] });
    if (foodDetails.current) foodDetails.current.open = true;
    focus(`food-carbs-${item.id}`);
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
              <label className="field">How hard do you expect to ride?
                <select name="effort" {...bind("effort")}>
                  <option value="easy">Easy · comfortable conversation</option>
                  <option value="steady">Steady · working but can talk</option>
                  <option value="hard">Hard · little room for conversation</option>
                </select>
              </label>
              <fieldset className="moving-time">
                <legend>Moving time</legend>
                {form.timeMode === "manual" ? (
                  <div className="fields two">
                    <label className="input-unit"><span className="sr-only">Ride hours</span><input id="ride-hours" name="hours" type="number" min="0" step="1" placeholder="0" {...bind("hours")} /><span aria-hidden="true">h</span></label>
                    <label className="input-unit"><span className="sr-only">Ride minutes</span><input name="minutes" type="number" min="0" max="59" step="1" placeholder="0" {...bind("minutes")} /><span aria-hidden="true">min</span></label>
                  </div>
                ) : <div className="ftp-fields" id="time-estimator">
                  <div className="field">
                    <label htmlFor="ftp-value">FTP</label>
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
                      <input name="riderKg" min="0" step="any" type="number" inputMode="decimal" {...bind("riderKg")} />
                      <span>kg</span>
                    </span>
                  </label>}
                  <div className="time-estimate">
                    <p role="status">{estimate ? <>
                      Estimated moving time <strong>{durationText(estimate.low)}{estimate.low !== estimate.high && ` to ${durationText(estimate.high)}`}</strong>
                    </> : estimatePrompt}</p>
                    {estimate && <button className="button outline" type="button" onClick={useEstimate}>Use {durationText(estimate.middle)} and edit</button>}
                  </div>
                  <p>
                    Uses {easier}–{harder}% of FTP on paved roads in calm wind, with 10 kg for bike and gear.
                    {!relativeFtp && ` Rider weight is ${riderKg > 0 ? riderKg : defaultRiderKg} kg in this estimate.`}
                    {" "}Climbing is averaged across the route. Leave climbing blank for a flat estimate.
                  </p>
                </div>}
                <button type="button" className="inline-button" onClick={changeTimeMode}>
                  {form.timeMode === "ftp" ? "Enter time manually" : "Estimate from my FTP"}
                </button>
              </fieldset>
            </section>

            <WeatherFields form={form} weather={weather} update={update} />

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
              <PackagedFuelFields items={form.packedItems} onChange={packedItems => update({ packedItems })} detailsRef={foodDetails} />
              <PackingAdjustments form={form} advice={ready?.advice} bottle={bottle?.volume ?? undefined} update={update} />
              <p id="guide-error" className="message error" role="alert" hidden={!error}>{error}</p>
              <button className="button primary" type="submit">Show my packing plan <span aria-hidden="true">↗</span></button>
            </section>
          </form>
          <div id="guide-results" className="guide-results" tabIndex={-1} aria-label="Your packing plan">
            <PackingResults plan={preview ? ready : null} hasError={Boolean(error)} draft={draft} saved={Boolean(saved)}
              feedback={feedback} onEditRecipe={editRecipe} onSave={save} onRestore={restore}
              onRefill={enableRefill} onSnack={addSnack} />
          </div>
        </div>
      </section>
  );
}
