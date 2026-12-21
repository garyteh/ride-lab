import { useRef } from "react";
import { number } from "./format";
import type { RideFields } from "./ride-draft";
import type { useWeather } from "./useWeather";

export function WeatherFields({ form, weather, update }: {
  form: RideFields; weather: ReturnType<typeof useWeather>; update: (patch: Partial<RideFields>) => void;
}) {
  const townInput = useRef<HTMLInputElement>(null);
  const suggestions = useRef<HTMLUListElement>(null);

  function openTownSearch() {
    update({ locationMode: "town" });
    requestAnimationFrame(() => townInput.current?.focus());
  }

  function toggleManual() {
    update({ manualWeather: !form.manualWeather });
  }

  return (
    <section className="panel guide-card" aria-labelledby="weather-title">
      <h3 id="weather-title">Start time and weather</h3>
      <label className="field">Ride start time
        <input name="start" type="datetime-local" value={form.start || weather.suggestedStart}
          onChange={event => update({ start: event.target.value })} />
      </label>
      <p className="muted">{form.start ? "" : "Suggested · "}{weather.startLabel}
        {weather.timezone ? ` · ${weather.timezone.replaceAll("_", " ")}` : " · Your device’s time zone"}</p>
      {form.start && <button className="inline-button" type="button" onClick={() => update({ start: "" })}>Use suggested start</button>}

      {form.manualWeather ? <>
        <div className="fields two">
          <label className="field">Temperature
            <span className="input-unit"><input name="temperature" type="number" step="any" placeholder="Optional"
              value={form.temperature} onChange={event => update({ temperature: event.target.value })} /><span>°C</span></span>
          </label>
          <label className="field">Humidity
            <span className="input-unit"><input name="humidity" type="number" min="0" max="100" step="any" placeholder="Optional"
              value={form.humidity} onChange={event => update({ humidity: event.target.value })} /><span>%</span></span>
          </label>
        </div>
        <button type="button" className="inline-button" onClick={toggleManual}>Use a forecast</button>
      </> : <>
        <fieldset>
          <legend>Forecast location</legend>
          <div className="location-options">
            <button className="button outline" type="button" aria-pressed={form.locationMode === "current"}
              disabled={form.locationMode === "current" && weather.locating} onClick={weather.useCurrentLocation}>Use my location</button>
            <button className="button outline" type="button" aria-pressed={form.locationMode === "town"}
              onClick={openTownSearch}>Town or postcode</button>
          </div>
        </fieldset>
        {form.locationMode === "town" && <>
          <label className="field">Town or postcode
            <input name="town" type="search" value={form.town} autoComplete="off" ref={townInput}
              onChange={event => update({ town: event.target.value, townPlace: null })}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === "ArrowDown") {
                  event.preventDefault();
                  suggestions.current?.querySelector("button")?.focus();
                }
              }} />
          </label>
          {/\d/.test(form.town) && !form.town.includes(",") && !weather.place &&
            <small className="muted">For an overseas postcode, add the country code after a comma.</small>}
          {weather.places.length > 0 && <ul className="place-suggestions" aria-label="Matching places" ref={suggestions}>
            {weather.places.map((place, index) => <li key={index}>
              <button type="button" onClick={() => {
                update({ townPlace: place });
                townInput.current?.focus();
              }}>
                <span>{place.label}</span>
                {place.cyclingRoutes != null && <small>About {number(place.cyclingRoutes)} Bikemap routes</small>}
              </button>
            </li>)}
          </ul>}
        </>}
        {weather.place && form.locationMode === "town" && <p className="forecast-place">{weather.place.label}</p>}
        <p className={weather.conditions ? "forecast-window" : "feedback"} role="status">{weather.message}</p>
        {weather.retry && <button className="button outline" type="button" onClick={weather.retry}>Try forecast again</button>}
        <button className="inline-button" type="button" onClick={toggleManual}>Enter weather manually</button>
        <small className="muted">Forecast lookup shares an approximate location with <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · Place data by <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>
          {form.locationMode === "town" && /\d/.test(form.town) && <> and <a href="https://zippopotam.us/" target="_blank" rel="noreferrer">Zippopotam.us</a></>}
          {weather.places.some(place => place.cyclingRoutes != null) && <> · Route counts from <a href="https://www.bikemap.net/en/" target="_blank" rel="noreferrer">Bikemap</a></>}
        </small>
      </>}
    </section>
  );
}
