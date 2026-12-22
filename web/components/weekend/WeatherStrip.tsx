import type { WeatherSummary } from "../../../engine/weather";
import {
  formatRainCondition,
  formatTempC,
  formatTempDeltaC,
  formatWindMs,
} from "../../viewModel/weekend";

interface WeatherStripProps {
  weather: WeatherSummary | null | undefined;
}

export function WeatherStrip({ weather }: WeatherStripProps) {
  if (!weather || !weather.available) {
    return (
      <div className="rounded-control border border-line/60 bg-s2 px-3 py-2 text-[13px] text-text-3">
        Weather telemetry unavailable for this session.
      </div>
    );
  }

  const rain = formatRainCondition(weather.rain);
  const rainColor =
    rain.tone === "wet"
      ? "var(--color-tyre-wet)"
      : rain.tone === "yellow"
        ? "var(--color-yellow)"
        : "var(--color-text)";

  const trackDelta = formatTempDeltaC(weather.trackTemp?.delta);
  const deltaClass =
    trackDelta.tone === "red"
      ? "text-orange"
      : trackDelta.tone === "green"
        ? "text-green"
        : "text-text-3";

  const windDir =
    weather.wind?.cardinal && weather.wind.predominantDirectionDeg !== null
      ? `${weather.wind.cardinal} ${weather.wind.predominantDirectionDeg}°`
      : "—";

  return (
    <section
      aria-label="Session weather summary"
      className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
    >
      <div className="rounded-control border border-line/60 bg-s2 px-3 py-2">
        <p className="text-[13px] text-text-3">Condition</p>
        <p
          className="mt-0.5 flex items-center gap-1.5 text-lg font-bold leading-tight"
          style={{ color: rainColor }}
        >
          <span aria-hidden="true">{rain.symbol}</span>
          <span>{rain.label}</span>
        </p>
        <p className="mt-0.5 text-[13px] tabular-nums text-text-3">{rain.detail}</p>
      </div>

      <div className="rounded-control border border-line/60 bg-s2 px-3 py-2">
        <p className="text-[13px] text-text-3">Track temp</p>
        <p className="mt-0.5 flex items-baseline gap-2">
          <span className="text-lg font-bold leading-tight tabular-nums text-text">
            {formatTempC(weather.trackTemp?.median)}
          </span>
          <span className={`text-[13px] font-medium tabular-nums ${deltaClass}`}>
            {trackDelta.text}
          </span>
        </p>
        <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
          {weather.trackTemp
            ? `${weather.trackTemp.min.toFixed(1)}–${weather.trackTemp.max.toFixed(1)}°C`
            : "—"}
        </p>
      </div>

      <div className="rounded-control border border-line/60 bg-s2 px-3 py-2">
        <p className="text-[13px] text-text-3">Air & humidity</p>
        <p className="mt-0.5 flex items-baseline gap-2">
          <span className="text-lg font-bold leading-tight tabular-nums text-text">
            {formatTempC(weather.airTemp?.median)}
          </span>
          <span className="text-[13px] tabular-nums text-text-2">
            {weather.humidity ? `${Math.round(weather.humidity.median)}% RH` : "—"}
          </span>
        </p>
        <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
          {weather.airTemp
            ? `${weather.airTemp.min.toFixed(1)}–${weather.airTemp.max.toFixed(1)}°C`
            : "—"}
          {weather.pressureMedianHpa !== null
            ? ` · ${Math.round(weather.pressureMedianHpa)} hPa`
            : ""}
        </p>
      </div>

      <div className="rounded-control border border-line/60 bg-s2 px-3 py-2">
        <p className="text-[13px] text-text-3">Wind</p>
        <p className="mt-0.5 flex items-baseline gap-2">
          <span className="text-lg font-bold leading-tight tabular-nums text-text">
            {formatWindMs(weather.wind?.medianSpeedMs)}
          </span>
          <span className="text-[13px] font-medium tabular-nums text-text-2">
            {windDir}
          </span>
        </p>
        <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
          {weather.wind ? `Max ${weather.wind.maxSpeedMs.toFixed(1)} m/s` : "—"}
        </p>
      </div>
    </section>
  );
}
