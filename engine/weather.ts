/**
 * Pure session weather summarization engine for OpenF1 `weather` rows.
 * No I/O, no DOM, no `new Date(`.
 */
import { median, parseIsoUtcMs } from "./laps";
import type { SessionWeather } from "./weekendTypes";

export interface WeatherStatRange {
  min: number;
  median: number;
  max: number;
}

export interface WeatherTempSummary {
  min: number;
  median: number;
  max: number;
  start: number;
  end: number;
  delta: number;
}

export interface WeatherWindSummary {
  medianSpeedMs: number;
  maxSpeedMs: number;
  predominantDirectionDeg: number | null;
  cardinal: string | null;
}

export interface WeatherRainSummary {
  hasRain: boolean;
  rainSampleCount: number;
  rainShare: number;
  condition: "dry" | "mixed" | "wet";
}

export interface WeatherSummary {
  available: boolean;
  sampleCount: number;
  airTemp: WeatherTempSummary | null;
  trackTemp: WeatherTempSummary | null;
  humidity: WeatherStatRange | null;
  pressureMedianHpa: number | null;
  wind: WeatherWindSummary | null;
  rain: WeatherRainSummary;
}

export interface SummarizeWeatherOptions {
  sessionDateStart?: string | null;
  sessionDateEnd?: string | null;
}

const CARDINALS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function summarizeTemp(values: readonly number[]): WeatherTempSummary | null {
  if (values.length === 0) return null;
  let min = values[0]!;
  let max = values[0]!;
  for (let i = 1; i < values.length; i++) {
    const v = values[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const med = median(values)!;
  const start = values[0]!;
  const end = values[values.length - 1]!;
  return {
    min: round2(min),
    median: round2(med),
    max: round2(max),
    start: round2(start),
    end: round2(end),
    delta: round2(end - start),
  };
}

function summarizeRange(values: readonly number[]): WeatherStatRange | null {
  if (values.length === 0) return null;
  let min = values[0]!;
  let max = values[0]!;
  for (let i = 1; i < values.length; i++) {
    const v = values[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const med = median(values)!;
  return {
    min: round2(min),
    median: round2(med),
    max: round2(max),
  };
}

function circularMeanDeg(degrees: readonly number[]): number | null {
  if (degrees.length === 0) return null;
  let sumSin = 0;
  let sumCos = 0;
  for (const d of degrees) {
    const rad = (d * Math.PI) / 180;
    sumSin += Math.sin(rad);
    sumCos += Math.cos(rad);
  }
  if (Math.hypot(sumSin, sumCos) <= 1e-6) return null;
  const raw = ((Math.atan2(sumSin, sumCos) * 180) / Math.PI + 360) % 360;
  return Math.round(raw) % 360;
}

export function degToCardinal(deg: number | null): string | null {
  if (deg === null || !Number.isFinite(deg)) return null;
  const normalized = ((deg % 360) + 360) % 360;
  return CARDINALS[Math.round(normalized / 45) % 8] ?? null;
}

function isFiniteNum(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function summarizeSessionWeather(
  weather: readonly SessionWeather[],
  opts?: SummarizeWeatherOptions,
): WeatherSummary {
  if (weather.length === 0) {
    return {
      available: false,
      sampleCount: 0,
      airTemp: null,
      trackTemp: null,
      humidity: null,
      pressureMedianHpa: null,
      wind: null,
      rain: {
        hasRain: false,
        rainSampleCount: 0,
        rainShare: 0,
        condition: "dry",
      },
    };
  }

  const tagged = weather.map((row, idx) => ({
    row,
    idx,
    ms: parseIsoUtcMs(row.date),
  }));

  tagged.sort((a, b) => {
    if (a.ms !== null && b.ms !== null && a.ms !== b.ms) return a.ms - b.ms;
    return a.idx - b.idx;
  });

  let active = tagged;
  const startMs = parseIsoUtcMs(opts?.sessionDateStart);
  const endMs = parseIsoUtcMs(opts?.sessionDateEnd);
  if (startMs !== null && endMs !== null && startMs < endMs) {
    const withinWindow = tagged.filter((t) => t.ms !== null && t.ms >= startMs && t.ms <= endMs);
    if (withinWindow.length >= 2) {
      active = withinWindow;
    }
  }

  const rows = active.map((t) => t.row);
  const airTemps: number[] = [];
  const trackTemps: number[] = [];
  const humidities: number[] = [];
  const pressures: number[] = [];
  const windSpeeds: number[] = [];
  const windDirs: number[] = [];

  let rainSampleCount = 0;
  let rainKnownCount = 0;

  for (const w of rows) {
    // OpenF1 emits 0.0 placeholders on weather sensor dropouts; ignore non-positive readings.
    if (isFiniteNum(w.airTemperature) && w.airTemperature > 0) airTemps.push(w.airTemperature);
    if (isFiniteNum(w.trackTemperature) && w.trackTemperature > 0) trackTemps.push(w.trackTemperature);
    if (isFiniteNum(w.humidity) && w.humidity > 0) humidities.push(w.humidity);
    if (isFiniteNum(w.pressure) && w.pressure > 0) pressures.push(w.pressure);
    if (isFiniteNum(w.windSpeed) && w.windSpeed >= 0) windSpeeds.push(w.windSpeed);
    if (isFiniteNum(w.windDirection)) windDirs.push(w.windDirection);
    if (w.rainfall !== null) {
      rainKnownCount++;
      if (w.rainfall) rainSampleCount++;
    }
  }

  let wind: WeatherWindSummary | null = null;
  if (windSpeeds.length > 0) {
    const predominantDirectionDeg = circularMeanDeg(windDirs);
    wind = {
      medianSpeedMs: round2(median(windSpeeds)!),
      maxSpeedMs: round2(Math.max(...windSpeeds)),
      predominantDirectionDeg,
      cardinal: degToCardinal(predominantDirectionDeg),
    };
  }

  const denom = rainKnownCount > 0 ? rainKnownCount : rows.length;
  const hasRain = rainSampleCount > 0;
  const rainShare = denom > 0 ? rainSampleCount / denom : 0;
  const condition: WeatherRainSummary["condition"] = !hasRain
    ? "dry"
    : rainShare >= 0.5
      ? "wet"
      : "mixed";

  const pressureMed = median(pressures);

  return {
    available: true,
    sampleCount: rows.length,
    airTemp: summarizeTemp(airTemps),
    trackTemp: summarizeTemp(trackTemps),
    humidity: summarizeRange(humidities),
    pressureMedianHpa: pressureMed !== null ? round2(pressureMed) : null,
    wind,
    rain: {
      hasRain,
      rainSampleCount,
      rainShare: round2(rainShare),
      condition,
    },
  };
}
