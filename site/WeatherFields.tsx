import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { number } from "./format";
import type { RideFields } from "./ride-draft";
import type { useWeather } from "./useWeather";

type WeatherRangeProps = {
  id: string;
  label: string;
  unit: string;
  unitLabel: string;
  low: string;
  high: string;
  limits?: readonly [number, number];
  onLow: (value: string) => void;
  onHigh: (value: string) => void;
};

function WeatherRange({ id, label, unit, unitLabel, low, high, limits, onLow, onHigh }: WeatherRangeProps) {
  const rail = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; side: "low" | "high" | null; origin: number } | null>(null);
  const parse = (value: string) => value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  const lowValue = parse(low);
  const highValue = parse(high);
  const min = limits?.[0] ?? Math.min(-20, lowValue ?? 0, highValue ?? 0);
  const max = limits?.[1] ?? Math.max(50, lowValue ?? 0, highValue ?? 0);
  const clamp = (value: number) => Math.max(min, Math.min(max, value));
  const start = clamp(lowValue ?? min);
  const end = clamp(highValue ?? max);
  const lowThumb = Math.min(start, end);
  const highThumb = Math.max(start, end);
  const metric = label.toLowerCase();
  const valueText = (value: number | null) => value == null ? "Not set" : `${value} ${unitLabel}`;
  const trackStyle = {
    "--range-low": `${100 * (lowThumb - min) / (max - min)}%`,
    "--range-high": `${100 * (highThumb - min) / (max - min)}%`,
  } as CSSProperties;

  function setBound(side: "low" | "high", value: number) {
    const rounded = clamp(Math.round(value));
    if (side === "low") onLow(String(Math.min(rounded, end)));
    else onHigh(String(Math.max(rounded, start)));
  }

  function pointerValue(event: PointerEvent<HTMLDivElement>) {
    const bounds = rail.current?.getBoundingClientRect();
    return bounds?.width ? min + (event.clientX - bounds.left) * (max - min) / bounds.width : min;
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const value = pointerValue(event);
    // Wait for direction if both handles are at the pointer.
    const side = lowThumb === highThumb && Math.abs(value - lowThumb) < 2 ? null :
      Math.abs(value - lowThumb) <= Math.abs(value - highThumb) ? "low" : "high";
    drag.current = { pointer: event.pointerId, side, origin: value };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (side) {
      event.currentTarget.querySelector<HTMLInputElement>(`[data-edge="${side}"]`)?.focus({ preventScroll: true });
      setBound(side, value);
    }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const value = pointerValue(event);
    if (!active.side && Math.abs(value - active.origin) >= 1) {
      active.side = value < active.origin ? "low" : "high";
      event.currentTarget.querySelector<HTMLInputElement>(`[data-edge="${active.side}"]`)?.focus({ preventScroll: true });
    }
    if (active.side) setBound(active.side, value);
  }

  return (
    <fieldset className="weather-range">
      <legend>{label} <span className="muted" aria-hidden="true">({unit})</span><span className="sr-only"> in {unitLabel}</span></legend>
      <div className="range-values">
        <input id={id} type="number" min={limits?.[0]} max={limits?.[1]} step="any"
          aria-label={`Low ${metric}`} placeholder="Low" value={low} onChange={event => onLow(event.target.value)} />
        <div className="weather-slider" style={trackStyle} onPointerDown={startDrag} onPointerMove={moveDrag}
          onLostPointerCapture={() => { drag.current = null; }}>
          <div className="slider-track" ref={rail} aria-hidden="true">
            {lowValue != null && highValue != null && start <= end && <span />}
          </div>
          <input type="range" min={min} max={max} step="any" value={lowThumb}
            aria-label={`Lower ${metric} bound`} aria-valuetext={valueText(lowValue)} aria-valuemax={end}
            data-edge="low" data-set={lowValue != null}
            onChange={event => setBound("low", event.currentTarget.valueAsNumber)} />
          <input type="range" min={min} max={max} step="any" value={highThumb}
            aria-label={`Upper ${metric} bound`} aria-valuetext={valueText(highValue)} aria-valuemin={start}
            data-edge="high" data-set={highValue != null}
            onChange={event => setBound("high", event.currentTarget.valueAsNumber)} />
        </div>
        <input id={`${id}-high`} type="number" min={low || limits?.[0]} max={limits?.[1]} step="any"
          aria-label={`High ${metric}`} placeholder="High" value={high} onChange={event => onHigh(event.target.value)} />
      </div>
    </fieldset>
  );
}

export function WeatherFields({ form, weather, update }: {
  form: RideFields; weather: ReturnType<typeof useWeather>; update: (patch: Partial<RideFields>) => void;
}) {
  const townInput = useRef<HTMLInputElement>(null);
  const suggestions = useRef<HTMLUListElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const expanded = searchOpen && !form.manualWeather && weather.places.length > 0;
  const activePlace = expanded ? weather.places[activeIndex] : undefined;

  useLayoutEffect(() => {
    const list = suggestions.current;
    const input = townInput.current;
    if (!expanded || !list || !input) return;

    const viewport = window.visualViewport;
    function position() {
      if (!list || !input) return;
      const rect = input.getBoundingClientRect();
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportEnd = viewportTop + (viewport?.height ?? window.innerHeight);
      const before = rect.top - viewportTop;
      const after = viewportEnd - rect.bottom;
      const above = after < Math.min(list.scrollHeight + 12, 230) && before > after;
      list.dataset.above = String(above);
      list.style.maxHeight = `${Math.max(44, Math.min(230, (above ? before : after) - 12))}px`;
    }

    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [expanded, weather.places.length]);

  useLayoutEffect(() => {
    const list = suggestions.current;
    const option = list?.children[activeIndex] as HTMLElement | undefined;
    if (!expanded || !list || !option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [activeIndex, expanded]);

  function closeSearch() {
    setSearchOpen(false);
    setActiveIndex(-1);
  }

  function choosePlace(index: number) {
    const place = weather.places[index];
    if (!place) return;
    update({ townPlace: place });
    townInput.current?.focus();
    closeSearch();
  }

  function navigatePlaces(event: KeyboardEvent<HTMLInputElement>) {
    const { key } = event;
    if (key === "Escape" && expanded) {
      event.preventDefault();
      closeSearch();
    } else if (key === "Enter") {
      event.preventDefault();
      if (activePlace) choosePlace(activeIndex);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      const count = weather.places.length;
      if (!count) return;
      event.preventDefault();
      setSearchOpen(true);
      const delta = key === "ArrowDown" ? 1 : -1;
      setActiveIndex(index => index < 0 ? (delta > 0 ? 0 : count - 1) : (index + delta + count) % count);
    }
  }

  function toggleManual() {
    closeSearch();
    update({ manualWeather: !form.manualWeather });
    requestAnimationFrame(() => (form.manualWeather ? townInput.current : document.getElementById("ride-temperature"))?.focus());
  }

  return (
    <section className="form-section weather-section" aria-labelledby="weather-title">
      <h2 id="weather-title" className="sr-only">Start time and weather</h2>
      <label className="field">Ride start time
        <input name="start" type="datetime-local" value={form.start || weather.suggestedStart}
          onChange={event => update({ start: event.target.value })} />
      </label>
      <div className="weather-start-note">
        <p className="microcopy">{form.start ? "" : "Suggested · "}{weather.startLabel}
          {weather.timezone ? ` · ${weather.timezone.replaceAll("_", " ")}` : " · Your device’s time zone"}</p>
        {form.start && <button className="inline-button" type="button" onClick={() => update({ start: "" })}>Use suggested start</button>}
      </div>

      {form.manualWeather ? <>
        <div className="weather-ranges" aria-describedby="weather-range-note">
          <WeatherRange id="ride-temperature" label="Temperature" unit="°C" unitLabel="degrees Celsius"
            low={form.temperature} high={form.temperatureHigh}
            onLow={temperature => update({ temperature })} onHigh={temperatureHigh => update({ temperatureHigh })} />
          <WeatherRange id="ride-humidity" label="Humidity" unit="%" unitLabel="percent" limits={[0, 100]}
            low={form.humidity} high={form.humidityHigh}
            onLow={humidity => update({ humidity })} onHigh={humidityHigh => update({ humidityHigh })} />
        </div>
        <p id="weather-range-note" className="microcopy">Enter one value or a range. Packing advice uses the higher values.</p>
        <button type="button" className="inline-button" onClick={toggleManual}>Use a forecast</button>
      </> : <>
        <div className="town-picker field">
          <label htmlFor="ride-town">Town or postcode</label>
          <input id="ride-town" name="town" type="search" role="combobox"
            aria-autocomplete="list" aria-expanded={expanded} aria-controls="matching-places"
            aria-activedescendant={activePlace ? `place-option-${activeIndex}` : undefined}
            value={form.locationMode === "town" ? form.townPlace?.label ?? form.town : ""}
            autoComplete="off" ref={townInput} onFocus={() => setSearchOpen(true)} onBlur={closeSearch}
            onChange={event => {
              setSearchOpen(true);
              setActiveIndex(-1);
              update({ locationMode: "town", town: event.target.value, townPlace: null });
            }}
            onKeyDown={navigatePlaces} />
          <ul id="matching-places" className="place-suggestions" role="listbox" aria-label="Matching places" ref={suggestions} hidden={!expanded}>
            {weather.places.map((place, index) => {
              const [town, ...region] = place.label.split(", ");
              return <li id={`place-option-${index}`} role="option" aria-selected={index === activeIndex} key={index}
                onPointerDown={event => event.preventDefault()} onClick={() => choosePlace(index)}>
                <span>{town}</span>
                <small>{region.join(", ") || place.label}
                  {place.cyclingRoutes != null && ` · About ${number(place.cyclingRoutes)} Bikemap routes`}</small>
              </li>;
            })}
          </ul>
        </div>
        {form.locationMode === "town" && /\d/.test(form.town) && !form.town.includes(",") && !weather.place &&
          <small className="muted">For an overseas postcode, add the country code after a comma.</small>}
        <p className={weather.conditions ? "forecast-window" : "weather-status microcopy"} role="status">
          {weather.message || (!weather.places.length ? "Forecast is optional." : "Choose the place closest to your ride.")}
        </p>
        <div className="location-options">
          {weather.retry && <button className="button outline" type="button" onClick={weather.retry}>Try forecast again</button>}
          <button className="inline-button" type="button" aria-describedby="forecast-sharing"
            disabled={form.locationMode === "current" && weather.locating} onClick={weather.useCurrentLocation}>Use my location</button>
          <button className="inline-button" type="button" onClick={toggleManual}>Enter weather manually</button>
        </div>
        <small className="muted" id="forecast-sharing">Forecast lookup shares an approximate location with <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · Place data by <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>
          {form.locationMode === "town" && /\d/.test(form.town) && <> and <a href="https://zippopotam.us/" target="_blank" rel="noreferrer">Zippopotam.us</a></>}
          {" · Route counts from "}<a href="https://www.bikemap.net/en/" target="_blank" rel="noreferrer">Bikemap</a>
        </small>
      </>}
    </section>
  );
}
