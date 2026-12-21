import { cyclingRoutesFor, cyclingRoutesForPostalPlace } from "./cycling-places.ts";

export interface Place {
  label: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface PlaceSuggestion extends Place {
  cyclingRoutes?: number;
}

interface PlaceResponse {
  results?: { id: number; name: string; admin1?: string; country?: string; latitude: number; longitude: number; timezone?: string }[];
}

interface PostalResponse {
  country: string;
  places: { "place name": string; latitude: string; longitude: string; state: string }[];
}

interface ForecastResponse {
  timezone?: string;
  daily?: { sunset?: (number | null)[] };
  hourly?: {
    time: number[];
    temperature_2m?: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    apparent_temperature?: (number | null)[];
  };
}

const forecastEndpoint = "https://api.open-meteo.com/v1/forecast";
const placesEndpoint = "https://geocoding-api.open-meteo.com/v1/search";

async function request<T>(url: string, params: Record<string, string>, signal: AbortSignal) {
  const query = new URLSearchParams(params);
  const response = await fetch(`${url}?${query}`, { signal });
  if (!response.ok) throw new Error("The weather service did not return results.");
  return response.json() as Promise<T>;
}

function nameForSearch(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function distanceOrder(place: Place, nearby: Place | null | undefined) {
  if (!nearby) return 0;
  const rad = Math.PI / 180;
  return Math.sin((place.latitude - nearby.latitude) * rad / 2) ** 2 +
    Math.cos(place.latitude * rad) * Math.cos(nearby.latitude * rad) * Math.sin((place.longitude - nearby.longitude) * rad / 2) ** 2;
}

async function findPostalPlaces(name: string, signal: AbortSignal, defaultCountry?: string): Promise<PlaceSuggestion[]> {
  const [postcode, qualifier] = name.split(",").map(part => part.trim());
  const country = qualifier ? qualifier.toUpperCase() : defaultCountry;
  if (!country || !/^[A-Z]{2}$/.test(country) || !/^(?=.{3,10}$)(?=.*\d)[a-z\d]+(?:[ -][a-z\d]+)?$/i.test(postcode)) return [];
  const endpoint = `https://api.zippopotam.us/${country.toLowerCase()}/${encodeURIComponent(postcode.toUpperCase())}`;
  try {
    const data = await request<PostalResponse>(endpoint, {}, AbortSignal.any([signal, AbortSignal.timeout(3000)]));
    return data.places.map(place => ({
      label: [...new Set([place["place name"], place.state, data.country].filter(Boolean))].join(", "),
      latitude: Number(place.latitude), longitude: Number(place.longitude),
      cyclingRoutes: cyclingRoutesForPostalPlace(place["place name"], country, place.state),
    })).filter(place => Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
  } catch {
    signal.throwIfAborted();
    return [];
  }
}

export async function findPlaces(name: string, signal: AbortSignal, nearby?: Place | null, postalCountry?: string): Promise<PlaceSuggestion[]> {
  const postalPlaces = await findPostalPlaces(name, signal, postalCountry);
  if (postalPlaces.length) return postalPlaces.sort((a, b) => popularityOrder(a, b, nearby)).slice(0, 8);

  const { results = [] } = await request<PlaceResponse>(placesEndpoint, { name, count: "30", language: "en" }, signal);
  const query = nameForSearch(name.split(",", 1)[0]);
  const matches = results.map(place => {
    const placeName = nameForSearch(place.name);
    return {
      rank: placeName === query ? 0 : placeName.startsWith(query) ? 1 : 2,
      label: [...new Set([place.name, place.admin1, place.country].filter(Boolean))].join(", "),
      latitude: place.latitude, longitude: place.longitude, timezone: place.timezone,
      cyclingRoutes: cyclingRoutesFor(place.id),
    };
  });
  matches.sort((a, b) => a.rank - b.rank || popularityOrder(a, b, nearby));
  return matches.slice(0, 8).map(({ rank, ...place }) => place);
}

function popularityOrder(a: PlaceSuggestion, b: PlaceSuggestion, nearby?: Place | null) {
  return (b.cyclingRoutes ?? 0) - (a.cyclingRoutes ?? 0) || distanceOrder(a, nearby) - distanceOrder(b, nearby);
}

export function currentLocation() {
  return new Promise<Place>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Current location is unavailable."));
      return;
    }
    navigator.geolocation.getCurrentPosition(({ coords }) => resolve({
      latitude: coords.latitude, longitude: coords.longitude, label: "Current location",
    }), reject, { timeout: 10000, maximumAge: 300000 });
  });
}

export function localDateTime(date = new Date(), timezone?: string) {
  const fields = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const parts = Object.fromEntries(fields.map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function wallTime(epoch: number) {
  return new Date(epoch).toISOString().slice(0, 16);
}

export function suggestStart(now: Date, timezone?: string, minutes = 0, sunsets: (number | null)[] = []) {
  const local = localDateTime(now, timezone);
  const today = local.slice(0, 10);
  const clock = Date.parse(`${local}Z`);
  const hour = Number(local.slice(11, 13));
  const nextFive = hour < 5 ? `${today}T05:00` : wallTime(Date.parse(`${today}T05:00Z`) + 86_400_000);
  if (hour < 5 || hour >= 17) return nextFive;
  if (hour < 12) return wallTime(Math.max(Date.parse(`${today}T10:00Z`), Math.floor(clock / 1_800_000) * 1_800_000 + 1_800_000));

  const sunset = sunsets.find(epoch => epoch != null && Number.isFinite(epoch) &&
    localDateTime(new Date(epoch * 1000), timezone).startsWith(today));
  const preferred = Date.parse(`${today}T17:00Z`);
  const latest = sunset == null ? preferred :
    Math.floor((Date.parse(`${localDateTime(new Date(sunset * 1000), timezone)}Z`) - Math.max(minutes, 15) * 60_000) / 900_000) * 900_000;
  const start = Math.min(preferred, latest);
  return start > clock ? wallTime(start) : nextFive;
}

export function forecastWindow(from: string, until: string, today: string) {
  const dayLabel = (date: string) => {
    if (date === today) return "Today";
    if (date === wallTime(Date.parse(`${today}T00:00Z`) + 86_400_000).slice(0, 10)) return "Tomorrow";
    return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" })
      .format(new Date(`${date}T00:00Z`));
  };
  const time = (value: string) => {
    const hour = Number(value.slice(11, 13));
    const minutes = value.slice(14, 16);
    return { clock: `${hour % 12 || 12}${minutes === "00" ? "" : `:${minutes}`}`, period: hour < 12 ? "am" : "pm" };
  };
  const start = time(from);
  const end = time(until);
  const day = dayLabel(from.slice(0, 10));
  if (from === until) return `${day}, ${start.clock} ${start.period}`;
  if (from.slice(0, 10) !== until.slice(0, 10)) {
    return `${day}, ${start.clock} ${start.period} to ${dayLabel(until.slice(0, 10))}, ${end.clock} ${end.period}`;
  }
  return `${day}, ${start.clock}${start.period === end.period ? "" : ` ${start.period}`}–${end.clock} ${end.period}`;
}

export function conditionsFor(data: ForecastResponse, requestedStart: string, minutes: number) {
  const { hourly, timezone } = data;
  if (!Array.isArray(hourly?.time) || !timezone) throw new Error("No hourly forecast was available.");
  const startHour = requestedStart.slice(0, 13);
  const startIndex = hourly.time.findIndex(epoch => localDateTime(new Date(epoch * 1000), timezone).startsWith(startHour));
  if (startIndex < 0) throw new Error("That ride time is outside the available forecast. Enter conditions manually.");
  const offset = Number(requestedStart.slice(14, 16)) || 0;
  const bins = Math.max(1, Math.ceil((minutes + offset) / 60));
  const readings = hourly.time.slice(startIndex, startIndex + bins).map((_, i) => {
    const index = startIndex + i;
    const temperature = hourly.temperature_2m?.[index];
    const humidity = hourly.relative_humidity_2m?.[index];
    return { temperature, humidity, feels: hourly.apparent_temperature?.[index] ?? temperature };
  }).filter((reading): reading is { temperature: number; humidity: number; feels: number } =>
    typeof reading.temperature === "number" && Number.isFinite(reading.temperature) &&
    typeof reading.humidity === "number" && Number.isFinite(reading.humidity));
  if (readings.length !== bins) throw new Error("The forecast does not cover the whole ride. Enter conditions manually.");
  const warmest = readings.reduce((worst, point) => point.feels > worst.feels ? point : worst);
  const start = (hourly.time[startIndex] + offset * 60) * 1000;
  return { ...warmest, low: Math.min(...readings.map(point => point.temperature)),
    high: Math.max(...readings.map(point => point.temperature)),
    humidityLow: Math.min(...readings.map(point => point.humidity)),
    humidityHigh: Math.max(...readings.map(point => point.humidity)), timezone,
    from: localDateTime(new Date(start), timezone), until: localDateTime(new Date(start + minutes * 60000), timezone) };
}

export function getForecast(place: Place, signal: AbortSignal) {
  return request<ForecastResponse>(forecastEndpoint, {
    latitude: place.latitude.toFixed(2), longitude: place.longitude.toFixed(2),
    hourly: "temperature_2m,relative_humidity_2m,apparent_temperature",
    daily: "sunset", forecast_days: "16", timezone: "auto", timeformat: "unixtime",
  }, signal);
}

export type RideConditions = ReturnType<typeof conditionsFor>;

export interface SavedForecast {
  mode: "current" | "town";
  place: Place;
  minutes: number;
  start: string;
  conditions: RideConditions;
}
