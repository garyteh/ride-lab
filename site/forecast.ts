export interface Place {
  label: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

interface PlaceResponse {
  results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; timezone?: string }[];
}

interface ForecastResponse {
  timezone?: string;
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

export async function findPlaces(name: string, signal: AbortSignal): Promise<Place[]> {
  const { results = [] } = await request<PlaceResponse>(placesEndpoint, { name, count: "8", language: "en" }, signal);
  return results.map(place => ({
    label: [...new Set([place.name, place.admin1, place.country].filter(Boolean))].join(", "),
    latitude: place.latitude, longitude: place.longitude, timezone: place.timezone,
  }));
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
    high: Math.max(...readings.map(point => point.temperature)), timezone,
    from: localDateTime(new Date(start), timezone), until: localDateTime(new Date(start + minutes * 60000), timezone) };
}

export async function getForecast(place: Place, requestedStart: string, minutes: number, signal: AbortSignal) {
  const data = await request<ForecastResponse>(forecastEndpoint, {
    latitude: place.latitude.toFixed(2), longitude: place.longitude.toFixed(2),
    hourly: "temperature_2m,relative_humidity_2m,apparent_temperature",
    forecast_days: "16", timezone: "auto", timeformat: "unixtime",
  }, signal);
  return conditionsFor(data, requestedStart, minutes);
}
