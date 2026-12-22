import { describe, expect, test } from "bun:test";
import { degToCardinal, summarizeSessionWeather } from "../engine/weather";
import type { SessionWeather } from "../engine/weekendTypes";

function w(overrides: Partial<SessionWeather> & { date: string }): SessionWeather {
  return {
    airTemperature: 20,
    trackTemperature: 35,
    humidity: 50,
    pressure: 1013,
    rainfall: false,
    windDirection: 90,
    windSpeed: 2,
    ...overrides,
  };
}

describe("engine/weather", () => {
  test("returns unavailable summary on empty weather input", () => {
    const out = summarizeSessionWeather([]);
    expect(out.available).toBe(false);
    expect(out.sampleCount).toBe(0);
    expect(out.airTemp).toBeNull();
    expect(out.trackTemp).toBeNull();
    expect(out.wind).toBeNull();
    expect(out.rain).toEqual({
      hasRain: false,
      rainSampleCount: 0,
      rainShare: 0,
      condition: "dry",
    });
  });

  test("computes min/median/max/start/end/delta and classifies dry weather", () => {
    // Intentionally unsorted to verify chronological ordering before start/end delta.
    const out = summarizeSessionWeather([
      w({ date: "2026-05-01T14:30:00Z", airTemperature: 22, trackTemperature: 38, humidity: 48, pressure: 1012, windSpeed: 3.0 }),
      w({ date: "2026-05-01T14:00:00Z", airTemperature: 20, trackTemperature: 42, humidity: 52, pressure: 1014, windSpeed: 1.5 }),
      w({ date: "2026-05-01T15:00:00Z", airTemperature: 24, trackTemperature: 34, humidity: 45, pressure: 1011, windSpeed: 4.5 }),
    ]);

    expect(out.available).toBe(true);
    expect(out.sampleCount).toBe(3);
    expect(out.airTemp).toEqual({ min: 20, median: 22, max: 24, start: 20, end: 24, delta: 4 });
    expect(out.trackTemp).toEqual({ min: 34, median: 38, max: 42, start: 42, end: 34, delta: -8 });
    expect(out.humidity).toEqual({ min: 45, median: 48, max: 52 });
    expect(out.pressureMedianHpa).toBe(1012);
    expect(out.wind?.medianSpeedMs).toBe(3);
    expect(out.wind?.maxSpeedMs).toBe(4.5);
    expect(out.rain.condition).toBe("dry");
    expect(out.rain.hasRain).toBe(false);
  });

  test("classifies mixed and wet conditions accurately", () => {
    const mixed = summarizeSessionWeather([
      w({ date: "2026-06-01T14:00:00Z", rainfall: false }),
      w({ date: "2026-06-01T14:01:00Z", rainfall: false }),
      w({ date: "2026-06-01T14:02:00Z", rainfall: false }),
      w({ date: "2026-06-01T14:03:00Z", rainfall: true }),
    ]);
    expect(mixed.rain.hasRain).toBe(true);
    expect(mixed.rain.rainSampleCount).toBe(1);
    expect(mixed.rain.rainShare).toBe(0.25);
    expect(mixed.rain.condition).toBe("mixed");

    const wet = summarizeSessionWeather([
      w({ date: "2026-06-01T14:00:00Z", rainfall: true }),
      w({ date: "2026-06-01T14:01:00Z", rainfall: true }),
      w({ date: "2026-06-01T14:02:00Z", rainfall: false }),
    ]);
    expect(wet.rain.hasRain).toBe(true);
    expect(wet.rain.condition).toBe("wet");
    expect(wet.rain.rainShare).toBeCloseTo(0.67, 2);
  });

  test("uses circular mean for wind direction across North wrap-around", () => {
    const out = summarizeSessionWeather([
      w({ date: "2026-06-01T14:00:00Z", windDirection: 350, windSpeed: 2 }),
      w({ date: "2026-06-01T14:01:00Z", windDirection: 10, windSpeed: 2 }),
    ]);
    expect(out.wind?.predominantDirectionDeg).toBe(0);
    expect(out.wind?.cardinal).toBe("N");
    expect(degToCardinal(225)).toBe("SW");
    expect(degToCardinal(90)).toBe("E");
    expect(degToCardinal(null)).toBeNull();
  });

  test("filters to session date window when >= 2 samples fall inside, else falls back", () => {
    const samples = [
      w({ date: "2026-07-01T13:00:00Z", airTemperature: 10 }),
      w({ date: "2026-07-01T14:05:00Z", airTemperature: 25 }),
      w({ date: "2026-07-01T14:30:00Z", airTemperature: 27 }),
      w({ date: "2026-07-01T16:00:00Z", airTemperature: 40 }),
    ];

    const filtered = summarizeSessionWeather(samples, {
      sessionDateStart: "2026-07-01T14:00:00Z",
      sessionDateEnd: "2026-07-01T15:00:00Z",
    });
    expect(filtered.sampleCount).toBe(2);
    expect(filtered.airTemp?.min).toBe(25);
    expect(filtered.airTemp?.max).toBe(27);

    const fallback = summarizeSessionWeather(samples, {
      sessionDateStart: "2026-07-01T19:00:00Z",
      sessionDateEnd: "2026-07-01T20:00:00Z",
    });
    expect(fallback.sampleCount).toBe(4);
  });

  test("ignores 0.0 OpenF1 sensor dropout values in temperature, humidity, and pressure", () => {
    const out = summarizeSessionWeather([
      w({ date: "2026-08-01T14:00:00Z", airTemperature: 22, trackTemperature: 28.7, humidity: 48, pressure: 1013 }),
      w({ date: "2026-08-01T14:10:00Z", airTemperature: 0, trackTemperature: 0, humidity: 0, pressure: 0 }),
      w({ date: "2026-08-01T14:20:00Z", airTemperature: 23, trackTemperature: 28.1, humidity: 50, pressure: 1012 }),
    ]);
    expect(out.airTemp).toEqual({ min: 22, median: 22.5, max: 23, start: 22, end: 23, delta: 1 });
    expect(out.trackTemp).toEqual({ min: 28.1, median: 28.4, max: 28.7, start: 28.7, end: 28.1, delta: -0.6 });
    expect(out.humidity).toEqual({ min: 48, median: 49, max: 50 });
    expect(out.pressureMedianHpa).toBe(1012.5);

    const allZero = summarizeSessionWeather([
      w({ date: "2026-08-01T14:00:00Z", airTemperature: 0, trackTemperature: 0, humidity: 0, pressure: 0 }),
    ]);
    expect(allZero.airTemp).toBeNull();
    expect(allZero.trackTemp).toBeNull();
    expect(allZero.humidity).toBeNull();
    expect(allZero.pressureMedianHpa).toBeNull();
  });
});
