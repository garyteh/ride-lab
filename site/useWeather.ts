import { useEffect, useRef, useState } from "react";
import { currentLocation, findPlaces, getForecast } from "./forecast.ts";
import type { Place } from "./forecast.ts";
import { number } from "./format";
import { readTime } from "./ride-draft";
import type { RideFields } from "./ride-draft";

export function useWeather(form: RideFields, update: (patch: Partial<RideFields>) => void) {
  const [message, setMessage] = useState("");
  const [place, setPlace] = useState<Place | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [choice, setChoice] = useState("");
  const [locating, setLocating] = useState(false);
  const selected = useRef(false);
  const forecastRequest = useRef<AbortController | null>(null);
  const searchRequest = useRef<AbortController | null>(null);
  const locationVersion = useRef(0);
  const latestForm = useRef(form);
  latestForm.current = form;

  useEffect(() => () => {
    forecastRequest.current?.abort();
    searchRequest.current?.abort();
    locationVersion.current += 1;
  }, []);

  function invalidate(reason: string, clearConditions = true) {
    const hadRequest = Boolean(forecastRequest.current);
    forecastRequest.current?.abort();
    forecastRequest.current = null;
    if (selected.current && clearConditions) update({ temperature: "", humidity: "" });
    if (selected.current || hadRequest) setMessage(reason);
    selected.current = false;
  }

  function manualEdit() {
    invalidate("", false);
    setMessage("Using the temperature and humidity shown below, including your edits.");
  }

  async function fetchForPlace(nextPlace: Place) {
    const { start } = latestForm.current;
    const minutes = readTime(latestForm.current);
    setPlace(nextPlace);
    if (!minutes || !start) {
      setMessage("Enter your ride duration and start time, then get the forecast for this place.");
      return;
    }

    invalidate("Refreshing the forecast…");
    const request = new AbortController();
    forecastRequest.current = request;
    setMessage(`Looking up ${nextPlace.label}…`);
    try {
      const forecast = await getForecast(nextPlace, start, minutes,
        AbortSignal.any([request.signal, AbortSignal.timeout(12000)]));
      if (request !== forecastRequest.current) return;
      selected.current = true;
      update({ temperature: String(forecast.temperature), humidity: String(forecast.humidity) });
      const from = forecast.from.replace("T", " ");
      const until = forecast.from.slice(0, 10) === forecast.until.slice(0, 10)
        ? forecast.until.slice(11) : forecast.until.replace("T", " ");
      setMessage(`${nextPlace.label} · ${from} to ${until} (${forecast.timezone.replaceAll("_", " ")}). ${number(forecast.low)}–${number(forecast.high)}°C at this location. ${number(forecast.temperature)}°C and ${number(forecast.humidity)}% humidity are from the hour that feels hottest.`);
    } catch (error) {
      if (request !== forecastRequest.current) return;
      const reason = error instanceof Error && error.name === "TimeoutError" ? "The weather lookup timed out." :
        error instanceof TypeError ? "Couldn’t reach the weather service." :
        error instanceof Error ? error.message : "The weather service could not return a forecast.";
      setMessage(`${reason} You can enter conditions below.`);
    } finally {
      if (request === forecastRequest.current) forecastRequest.current = null;
    }
  }

  async function useLocation() {
    if (!readTime(form) || !form.start) {
      setMessage("Enter your ride duration and start time first.");
      return;
    }
    const version = ++locationVersion.current;
    setLocating(true);
    setMessage("Waiting for your browser location…");
    try {
      const location = await currentLocation();
      if (version === locationVersion.current) await fetchForPlace(location);
    } catch {
      if (version === locationVersion.current) {
        setMessage("Current location is unavailable. Find a place or enter the weather yourself.");
      }
    } finally {
      if (version === locationVersion.current) setLocating(false);
    }
  }

  async function search() {
    const name = form.town.trim();
    if (name.length < 2) {
      setMessage("Enter a town or postcode.");
      return;
    }
    searchRequest.current?.abort();
    const request = new AbortController();
    searchRequest.current = request;
    setPlaces([]);
    setChoice("");
    setMessage("Searching for places…");
    try {
      const results = await findPlaces(name, AbortSignal.any([request.signal, AbortSignal.timeout(12000)]));
      if (request !== searchRequest.current) return;
      setPlaces(results);
      setMessage(results.length ? "Choose the place closest to your ride."
        : "No matching place. Try a nearby town or enter the weather yourself.");
    } catch {
      if (request !== searchRequest.current) return;
      setMessage("Couldn’t search for places. You can enter the weather yourself.");
    }
  }

  function choose(value: string) {
    setChoice(value);
    const nextPlace = value !== "" ? places[Number(value)] : undefined;
    if (!nextPlace) return;
    locationVersion.current += 1;
    setLocating(false);
    void fetchForPlace(nextPlace);
  }

  return {
    message, place, places, choice, locating, invalidate, manualEdit, useLocation, search, choose,
    refresh: () => { if (place) void fetchForPlace(place); },
  };
}
