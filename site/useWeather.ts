import { useEffect, useRef, useState } from "react";
import { conditionsFor, currentLocation, findPlaces, forecastWindow, getForecast, localDateTime, suggestStart } from "./forecast.ts";
import type { Place, PlaceSuggestion, RideConditions, SavedForecast } from "./forecast.ts";
import { number } from "./format";
import type { RideFields } from "./ride-draft";

const timeout = () => AbortSignal.timeout(12_000);

function postalCountry() {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (timezone.startsWith("Australia/")) return "AU";
  if (timezone === "Pacific/Auckland" || timezone === "Pacific/Chatham") return "NZ";
  return navigator.languages.map(language => new Intl.Locale(language).region)
    .find(region => region && /^[A-Z]{2}$/.test(region));
}

function weatherRange(low: number, high: number, unit: string) {
  return low === high ? `${number(low)}${unit}` : `${number(low)}–${number(high)}${unit}`;
}

export function useWeather(form: RideFields, minutes: number | null, update: (patch: Partial<RideFields>) => void,
  saved?: SavedForecast) {
  const [current, setCurrent] = useState<Place | null>(null);
  const [locationMessage, setLocationMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const locationPending = useRef(false);
  const [searchResult, setSearchResult] = useState<{ query: string; places: PlaceSuggestion[]; message: string } | null>(null);
  const [download, setDownload] = useState<{
    place: Place; data?: Awaited<ReturnType<typeof getForecast>>; error?: string;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const place = form.locationMode === "current" ? current : form.townPlace;
  const query = form.locationMode === "town" && !form.manualWeather && !form.townPlace ? form.town.trim() : "";

  async function useLocation() {
    if (locationPending.current) return;
    locationPending.current = true;
    setLocating(true);
    setLocationMessage("Waiting for your browser location…");
    try {
      setCurrent(await currentLocation());
      setLocationMessage("");
    } catch {
      setLocationMessage("Current location is unavailable. Choose a town or enter weather manually.");
    } finally {
      locationPending.current = false;
      setLocating(false);
    }
  }

  useEffect(() => {
    if (form.manualWeather || form.locationMode !== "current" || current || !navigator.permissions) return;
    let active = true;
    let permission: PermissionStatus | undefined;
    function checkPermission() {
      if (!active || !permission) return;
      if (permission.state === "granted") void useLocation();
      if (permission.state === "denied") {
        setLocationMessage("Location permission is off. Choose a town or enter weather manually.");
      }
    }

    void navigator.permissions.query({ name: "geolocation" }).then(status => {
      if (!active) return;
      permission = status;
      permission.addEventListener("change", checkPermission);
      checkPermission();
    }).catch(() => { /* The browser can still request location on demand. */ });
    return () => {
      active = false;
      permission?.removeEventListener("change", checkPermission);
    };
  }, [form.manualWeather, form.locationMode, current]);

  useEffect(() => {
    if (!place || form.manualWeather) return;
    const request = new AbortController();
    void getForecast(place, AbortSignal.any([request.signal, timeout()])).then(data => {
      if (!request.signal.aborted) setDownload({ place, data });
    }).catch(error => {
      if (request.signal.aborted) return;
      const message = error instanceof Error && error.name === "TimeoutError" ? "The weather lookup timed out." :
        "Forecast unavailable. Try again or enter weather manually.";
      setDownload({ place, error: message });
    });
    return () => request.abort();
  }, [place, form.manualWeather, retry]);

  useEffect(() => {
    if (query.length < 2) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      void findPlaces(query, AbortSignal.any([request.signal, timeout()]), current, postalCountry()).then(places => {
        if (request.signal.aborted) return;
        setSearchResult({ query, places, message: places.length ? "" : "No matches. Try a different town or postcode." });
      }).catch(() => {
        if (request.signal.aborted) return;
        setSearchResult({ query, places: [], message: "Place search is unavailable. Try another search or enter weather manually." });
      });
    }, 300);
    return () => { clearTimeout(timer); request.abort(); };
  }, [query, current]);

  function useCurrentLocation() {
    update({ locationMode: "current" });
    if (!current) void useLocation();
  }

  const downloaded = download?.place === place ? download : null;
  const data = downloaded?.data;
  const matchesLocation = place ? place.latitude.toFixed(2) === saved?.place.latitude.toFixed(2) &&
    place.longitude.toFixed(2) === saved?.place.longitude.toFixed(2) : form.locationMode === "current";
  const remembered = !form.manualWeather && saved?.mode === form.locationMode && matchesLocation &&
    saved.start === form.start && saved.minutes === minutes ? saved : undefined;
  const timezone = data?.timezone ?? place?.timezone ?? remembered?.conditions.timezone;
  const now = new Date();
  const today = localDateTime(now, timezone).slice(0, 10);
  const suggestedStart = suggestStart(now, timezone, minutes ?? 0, data?.daily?.sunset);
  const start = form.start || suggestedStart;
  const startLabel = forecastWindow(start, start, today);
  const visibleSearch = query === searchResult?.query ? searchResult : null;
  const places = visibleSearch?.places ?? [];
  let message = form.locationMode === "current" ? locationMessage :
    visibleSearch?.message ?? (query.length >= 2 ? "Searching for places…" : "");
  let conditions: RideConditions | null = null;
  if (place && !form.manualWeather) {
    message = downloaded?.error ?? (data ? "" : `Looking up ${place.label}…`);
    if (data && minutes) {
      try {
        conditions = conditionsFor(data, start, minutes);
      } catch (error) {
        message = error instanceof Error ? error.message : "Forecast unavailable. Enter weather manually.";
      }
    } else if (data) {
      message = "Set your moving time to see the forecast for the ride.";
    }
  }
  const hasLiveForecast = Boolean(conditions);
  conditions ??= remembered?.conditions ?? null;
  if (conditions) {
    const temperature = weatherRange(conditions.low, conditions.high, " °C");
    const humidity = weatherRange(conditions.humidityLow, conditions.humidityHigh, "% humidity");
    message = `${hasLiveForecast ? "" : "Saved forecast · "}${forecastWindow(conditions.from, conditions.until, today)} · ${temperature} · ${humidity}`;
  }
  const snapshot = conditions && place && minutes ? {
    mode: form.locationMode,
    place: { ...place, latitude: Number(place.latitude.toFixed(2)), longitude: Number(place.longitude.toFixed(2)) },
    minutes, start, conditions,
  } : remembered;

  return {
    message, place, places, conditions, timezone, suggestedStart, startLabel, locating, snapshot,
    useCurrentLocation,
    retry: downloaded?.error ? () => { setDownload(null); setRetry(value => value + 1); } : null,
  };
}
