import { useState } from "react";
import type { SeasonState } from "../../engine";
import { exportScheduleCard } from "../exportCard";
import { useExportTheme } from "../useExportTheme";
import { EXPORT_BTN_PLAIN, EXPORT_SELECT, usePictureExport } from "../usePictureExport";
import { ExportThemeSwitch } from "./ExportThemeSwitch";
import {
  buildScheduleView,
  defaultScheduleTarget,
  scheduleRaceLine,
  type ScheduleTarget,
} from "../viewModel/scheduleCard";

/**
 * Export the current or next race weekend schedule as a 1080×1080 PNG showing both track local time and the
 * user's browser local time. No token is needed.
 */
export function ScheduleExport({ state }: { state: SeasonState }) {
  const [target, setTarget] = useState<ScheduleTarget>(() => defaultScheduleTarget(state));
  const [theme, setTheme] = useExportTheme();
  const pictureExport = usePictureExport();

  const view = buildScheduleView(state, target);
  const raceLine = scheduleRaceLine(state, target);

  async function exportPicture() {
    if (!view) return;
    await pictureExport.run(() => exportScheduleCard(view, theme));
  }

  return (
    <section aria-label="Export weekend schedule" className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="type-heading text-text">Weekend schedule</h3>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Weekend schedule target"
          value={target}
          onChange={(e) => setTarget(e.target.value as ScheduleTarget)}
          className={EXPORT_SELECT}
        >
          <option value="now">Current weekend</option>
          <option value="next">Next weekend</option>
        </select>
        <ExportThemeSwitch theme={theme} onChange={setTheme} />
        <button type="button" disabled={pictureExport.exporting || !view} onClick={() => void exportPicture()} className={EXPORT_BTN_PLAIN}>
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
