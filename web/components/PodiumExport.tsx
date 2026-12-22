import { useState } from "react";
import type { SeasonState } from "../../engine";
import { exportPodiumCard } from "../exportCard";
import { useExportTheme } from "../useExportTheme";
import { EXPORT_BTN_PLAIN, EXPORT_SELECT, usePictureExport } from "../usePictureExport";
import { seasonPhase } from "../viewModel/seasonPhase";
import { ExportThemeSwitch } from "./ExportThemeSwitch";
import {
  buildPodiumView,
  podiumDriverOptions,
  podiumRaceLine,
  podiumRound,
  type PodiumMode,
} from "../viewModel/podiumCard";

const EMPTY: [string, string, string] = ["", "", ""];

/**
 * A small podium picture: choose Prediction or Race result, pick P1, P2 and P3, and export a 1080×1080 PNG.
 * The picks are the owner's own and start empty; nothing is saved, a reload clears them. No token is needed.
 */
export function PodiumExport({ state }: { state: SeasonState }) {
  const [mode, setMode] = useState<PodiumMode>(() =>
    seasonPhase(state) === "complete" ? "result" : "prediction",
  );
  const [theme, setTheme] = useExportTheme();
  const [codes, setCodes] = useState<[string, string, string]>(EMPTY);
  const pictureExport = usePictureExport();

  const round = podiumRound(state, mode);
  const drivers = podiumDriverOptions(state);
  const ready = round !== null && codes.every((code) => code !== "");
  const raceLine = podiumRaceLine(state, mode);

  function choose(index: number, code: string) {
    setCodes((old) => {
      const next = [...old] as [string, string, string];
      next[index] = code;
      return next;
    });
  }

  async function exportPicture() {
    const view = buildPodiumView(state, mode, codes);
    if (!view) return;
    await pictureExport.run(() => exportPodiumCard(view, theme));
  }

  return (
    <section aria-label="Export a podium picture" className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="type-heading text-text">Podium picture</h3>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Podium picture mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as PodiumMode)}
          className={EXPORT_SELECT}
        >
          <option value="prediction">Prediction</option>
          <option value="result">Race result</option>
        </select>
        {codes.map((code, i) => (
          <select
            key={i}
            aria-label={`P${i + 1} driver`}
            value={code}
            onChange={(e) => choose(i, e.target.value)}
            className={EXPORT_SELECT}
          >
            <option value="">P{i + 1}</option>
            {drivers
              .filter((d) => d.code === code || !codes.includes(d.code))
              .map((d) => (
                <option key={d.code} value={d.code}>
                  {d.code}
                </option>
              ))}
          </select>
        ))}
        <ExportThemeSwitch theme={theme} onChange={setTheme} />
        <button type="button" disabled={pictureExport.exporting || !ready} onClick={() => void exportPicture()} className={EXPORT_BTN_PLAIN}>
          {pictureExport.exporting ? "Exporting…" : "Export picture"}
        </button>
      </div>
      <p className="type-note text-text-2">{raceLine}</p>
      {pictureExport.error ? (
        <p role="alert" className="type-note text-red">
          {pictureExport.error}
        </p>
      ) : null}
      {pictureExport.notice ? (
        <p role="status" className="type-note text-text-2">
          {pictureExport.notice}
        </p>
      ) : null}
    </section>
  );
}
