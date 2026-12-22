import { useEffect, useRef, useState, type FormEvent } from "react";
import type { OddsResult } from "../../engine/odds";
import type { SeasonState } from "../../engine";
import type { ScenarioStore } from "../useScenarioStore";
import type { Strip } from "../useStrip";
import { useAccess, type AccessInfo } from "../useAccess";
import { compareOptions } from "../viewModel/compare";
import {
  IMPORT_HINT,
  describeImport,
  exportDisabledReason,
  importFileProblem,
  type ImportReport,
} from "../viewModel/scenarioFile";
import { MAX_NAME_LENGTH, buildChips, isDirty } from "../viewModel/scenarios";
import { canUndo, type Workspace, type WorkspaceMessage } from "../viewModel/workspace";
import type { Dispatch } from "react";
import { buildCardView } from "../viewModel/cardView";
import { seasonPhase } from "../viewModel/seasonPhase";
import type { CardRowsChoice } from "../viewModel/card";
import type { TowerTab } from "../viewModel/tower";
import type { TitleInfoMode } from "../viewModel/titleInfo";
import { exportCard, type CardSize } from "../exportCard";
import { useExportTheme } from "../useExportTheme";
import { EXPORT_BTN_PLAIN, EXPORT_BTN_PRIMARY, EXPORT_SELECT, usePictureExport } from "../usePictureExport";
import { AlertIcon } from "./icons";
import { Collapsible } from "./Collapsible";
import { ExportThemeSwitch } from "./ExportThemeSwitch";
import { ScenarioChip } from "./ScenarioChip";
import { TokenDialog } from "./TokenDialog";

const BANNER_TONE = { info: "text-text-2", warn: "text-yellow", error: "text-red" } as const;

type FormMode = "idle" | "naming" | "renaming" | "deleting";

interface ScenarioStripProps {
  state: SeasonState;
  workspace: Workspace;
  store: ScenarioStore;
  strip: Strip;
  access?: AccessInfo;
  /** Latest WDC odds result from the "Likely?" tab. Null when the tab has not been opened or odds are not ready. */
  oddsResult?: OddsResult | null;
  /** The "Title info" choice; the PNG card follows it. Defaults to auto. */
  titleInfoMode?: TitleInfoMode;
  /** Active standings tab (WDC or WCC). The PNG export follows it. Defaults to wdc. */
  standingsTab?: TowerTab;
  /** Optional dispatcher so an inline Undo button can restore cleared locks. */
  dispatch?: Dispatch<WorkspaceMessage>;
  /** Initial open state for the Share & export drawer. Defaults to false for a single-row footer. */
  defaultShareOpen?: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The strip needs one access state for the whole page (the token dialog and the grid notice share it), so the page
 * passes it in. Without it the strip makes its own. The hook is only called in that case: two access states at once
 * would each ask the server, and each would register its own handler for a refused write.
 */
export function ScenarioStrip(props: ScenarioStripProps) {
  return props.access ? <ScenarioStripView {...props} access={props.access} /> : <ScenarioStripWithOwnAccess {...props} />;
}

function ScenarioStripWithOwnAccess(props: ScenarioStripProps) {
  const access = useAccess();
  return <ScenarioStripView {...props} access={access} />;
}

function ScenarioStripView({
  state,
  workspace,
  store,
  strip,
  access,
  oddsResult = null,
  titleInfoMode,
  standingsTab = "wdc",
  dispatch,
  defaultShareOpen = false,
}: Omit<ScenarioStripProps, "access"> & { access: AccessInfo }) {
  const canWrite = access.canWrite;

  const [mode, setMode] = useState<FormMode>("idle");
  const [draft, setDraft] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [exportSize, setExportSize] = useState<CardSize>("feed");
  const [exportTheme, setExportTheme] = useExportTheme();
  const [exportPreset, setExportPreset] = useState<"10" | "12" | "all" | "custom">("12");
  const [customFrom, setCustomFrom] = useState<number>(1);
  const [customTo, setCustomTo] = useState<number>(12);
  const [shareOpen, setShareOpen] = useState(defaultShareOpen);
  const pictureExport = usePictureExport();
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const footerRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** The `data-focus-id` of the control that opened a form, so closing the form can put focus back on it. */
  const openerRef = useRef<string | null>(null);

  // Switching to another chip closes any open form.
  useEffect(() => {
    setMode("idle");
    setFormError(null);
  }, [strip.selectedId]);

  const lockCount = Object.keys(workspace.scenario.locks).length;
  const selected = store.scenarios.find((s) => s.id === strip.selectedId);
  const phase = seasonPhase(state);
  const isComplete = phase === "complete";
  const chips = buildChips(state.asOfRound, store.scenarios, strip.selectedId, store.activeId, isComplete, state.season);
  const selectedChip = chips.find((c) => c.selected && c.kind === "saved");
  // An invalid scenario cannot be loaded, so there is nothing for the sandbox to differ from.
  const dirty = selected?.valid ? isDirty(workspace.scenario, workspace.contenders, selected) : false;
  const stripNotice = workspace.notice?.scope === "strip" ? workspace.notice : null;

  const readOnlyNotice =
    access.verdict === "needs-token"
      ? "Enter the write token to save or edit scenarios."
      : access.verdict === "local-only"
        ? "Writing is only allowed from this computer."
        : undefined;

  const canOverlay = selected !== undefined && selected.valid && !dirty && canWrite;
  const isLive = selected !== undefined && store.activeId === selected.id;
  const overlayHint = !canWrite
    ? access.verdict === "needs-token"
      ? "Enter the write token to show on overlay."
      : "Writing is only allowed from this computer."
    : !selected
      ? "Save the scenario and select it to show it on the overlay."
      : !selected.valid
        ? "This scenario no longer fits the data."
        : dirty
          ? "Save your changes first, so the overlay shows what you see."
          : undefined;

  /** Focus the selected scenario chip (or Base). The fallback when the control that had focus is gone. */
  function focusSelectedChip() {
    const chips = footerRef.current?.querySelectorAll<HTMLElement>("ul[aria-label='Saved scenarios'] button");
    const pressed = Array.from(chips ?? []).find((c) => c.getAttribute("aria-pressed") === "true");
    (pressed ?? chips?.[0])?.focus();
  }

  /** After an action removes the control that had focus, move focus somewhere sensible instead of losing it. */
  function settleFocus(preferId: string | null) {
    requestAnimationFrame(() => {
      const prefer = preferId ? footerRef.current?.querySelector<HTMLElement>(`[data-focus-id="${preferId}"]`) : null;
      if (prefer && !prefer.hasAttribute("disabled")) {
        prefer.focus();
        return;
      }
      const active = document.activeElement;
      if (!active || active === document.body) focusSelectedChip();
    });
  }

  function open(next: FormMode, text = "") {
    if (next !== "idle") openerRef.current = document.activeElement?.getAttribute("data-focus-id") ?? null;
    setMode(next);
    setDraft(text);
    setFormError(null);
  }

  async function submit(event: FormEvent, action: (name: string) => Promise<string | null>) {
    event.preventDefault();
    const error = await action(draft);
    if (error) setFormError(error);
    else {
      open("idle");
      settleFocus(openerRef.current);
    }
  }

  async function handleExport() {
    await pictureExport.run(async () => {
      const positionRange =
        exportPreset === "custom"
          ? { from: customFrom, to: customTo }
          : undefined;
      const rowLimit =
        exportPreset === "10" ? "10" : exportPreset === "12" ? "12" : exportPreset === "all" ? "all" : undefined;

      const view = buildCardView(
        state,
        workspace,
        store.scenarios,
        strip.selectedId,
        oddsResult,
        titleInfoMode,
        standingsTab,
        rowLimit ?? "12",
        positionRange,
      );
      await exportCard(view, exportSize, exportTheme);
    }, "Picture exported.");
  }

  const exportReason = exportDisabledReason(store.scenarios.length);

  /** The server sends the file with a name and "attachment", so the browser saves it. A plain link does the work. */
  function handleExportFile() {
    if (exportReason) return;
    const link = document.createElement("a");
    link.href = "/api/scenarios/export";
    link.download = "";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function handleImportFile(file: File | undefined) {
    if (!file) return;
    const problem = importFileProblem(file);
    if (problem) {
      setImportReport({ headline: problem, details: [], tone: "error" });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setImportReport({ headline: "That file could not be read.", details: [], tone: "error" });
      return;
    }
    const result = await store.importFile(text);
    setImportReport(result.ok ? describeImport(result.data) : { headline: result.message, details: [], tone: "error" });
  }

  const nameForm = (label: string, action: (name: string) => Promise<string | null>, submitLabel: string) => (
    <form onSubmit={(e) => void submit(e, action)} className="flex flex-wrap items-center gap-2">
      <label htmlFor="scenario-name" className="type-label text-text-2">
        {label}
      </label>
      <input
        id="scenario-name"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={MAX_NAME_LENGTH + 20}
        autoFocus
        autoComplete="off"
        placeholder="For example: Norris wins all"
        aria-invalid={formError ? true : undefined}
        aria-describedby={formError ? "scenario-name-error" : undefined}
        className={`${EXPORT_SELECT} w-64`}
      />
      <button type="submit" disabled={store.busy || !canWrite} className={EXPORT_BTN_PRIMARY}>
        {submitLabel}
      </button>
      <button
        type="button"
        onClick={() => {
          open("idle");
          settleFocus(openerRef.current);
        }}
        className={EXPORT_BTN_PLAIN}
      >
        Cancel
      </button>
      {formError ? (
        <p id="scenario-name-error" role="alert" className="type-note w-full text-red">
          {formError}
        </p>
      ) : null}
    </form>
  );

  const options = compareOptions(store.scenarios);

  return (
    <footer ref={footerRef} aria-label="Scenarios" className="col-span-full flex flex-col gap-2 rounded-panel bg-s1 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="m-0 flex list-none flex-wrap items-center gap-2 p-0" aria-label="Saved scenarios">
          {chips.map((chip) => (
            <li key={chip.id ?? "base"}>
              <ScenarioChip chip={chip} onSelect={strip.selectChip} />
            </li>
          ))}
          <li>
            <button
              type="button"
              data-focus-id="new"
              disabled={lockCount === 0 || store.status !== "ready" || !canWrite}
              onClick={() => open("naming")}
              title={
                !canWrite
                  ? readOnlyNotice
                  : lockCount === 0
                    ? "Lock a result first, then save it as a new scenario."
                    : undefined
              }
              className="type-label h-9 rounded-control border border-dashed border-line px-3 text-text-2 hover:border-accent-hover disabled:cursor-not-allowed disabled:text-text-3 disabled:hover:border-line"
            >
              + New
            </button>
          </li>
        </ul>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Scenario actions">
          <button type="button" aria-pressed={strip.compare.open} onClick={strip.toggleCompare} className={EXPORT_BTN_PLAIN}>
            Compare
          </button>
          <button
            type="button"
            aria-pressed={isLive}
            aria-disabled={!canOverlay || store.busy}
            onClick={() => {
              if (canOverlay && !store.busy) void strip.toggleOverlay();
            }}
            title={overlayHint}
            className={EXPORT_BTN_PLAIN}
          >
            {isLive ? "Stop showing on overlay" : "Show on overlay"}
          </button>
          <button
            type="button"
            aria-pressed={shareOpen}
            onClick={() => setShareOpen((v) => !v)}
            className={EXPORT_BTN_PLAIN}
          >
            Share & export
          </button>
        </div>
      </div>

      <Collapsible open={shareOpen}>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2" role="group" aria-label="Share and export">
          <button
            type="button"
            disabled={lockCount === 0}
            onClick={() => void strip.copyLink()}
            title={lockCount === 0 ? "Lock a result first. A link to Base has nothing to share." : undefined}
            className={EXPORT_BTN_PLAIN}
          >
            Copy link
          </button>
          <button
            type="button"
            data-focus-id="export-scenarios"
            aria-disabled={exportReason !== null}
            title={exportReason ?? "Saves every scenario of this season in one file."}
            onClick={handleExportFile}
            className={EXPORT_BTN_PLAIN}
          >
            Export scenarios
          </button>
          <button
            type="button"
            data-focus-id="import-scenarios"
            aria-disabled={!canWrite || store.busy || store.status !== "ready"}
            title={!canWrite ? readOnlyNotice : IMPORT_HINT}
            onClick={() => {
              if (canWrite && !store.busy && store.status === "ready") fileInputRef.current?.click();
            }}
            className={EXPORT_BTN_PLAIN}
          >
            Import scenarios
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            aria-label="Scenario file to import"
            className="hidden"
            onChange={(e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              input.value = "";
              void handleImportFile(file);
            }}
          />
          <select
            aria-label="Export picture size"
            value={exportSize}
            onChange={(e) => setExportSize(e.target.value as CardSize)}
            className={EXPORT_SELECT}
          >
            <option value="feed">Feed 4:5 (1080×1350)</option>
            <option value="wide">Wide (1920×1080)</option>
          </select>
          <select
            aria-label="Export row count"
            value={exportPreset}
            onChange={(e) => setExportPreset(e.target.value as "10" | "12" | "all" | "custom")}
            className={EXPORT_SELECT}
          >
            <option value="10">Top 10</option>
            <option value="12">Top 12</option>
            <option value="all">All</option>
            <option value="custom">Custom (P...–P...)</option>
          </select>
          {exportPreset === "custom" ? (
            <div className="flex items-center gap-1">
              <span className="type-label text-text-2">P</span>
              <input
                type="number"
                min={1}
                max={customTo}
                value={customFrom}
                onChange={(e) => setCustomFrom(Math.max(1, parseInt(e.target.value, 10) || 1))}
                aria-label="From position"
                className={`${EXPORT_SELECT} w-14 text-center`}
              />
              <span className="type-label text-text-3">–</span>
              <span className="type-label text-text-2">P</span>
              <input
                type="number"
                min={customFrom}
                max={99}
                value={customTo}
                onChange={(e) => setCustomTo(Math.max(customFrom, parseInt(e.target.value, 10) || customFrom))}
                aria-label="To position"
                className={`${EXPORT_SELECT} w-14 text-center`}
              />
            </div>
          ) : null}
          <ExportThemeSwitch theme={exportTheme} onChange={setExportTheme} />
          <button
            type="button"
            disabled={pictureExport.exporting}
            onClick={() => void handleExport()}
            className={EXPORT_BTN_PLAIN}
          >
            {pictureExport.exporting ? "Exporting…" : "Export picture"}
          </button>
        </div>
      </Collapsible>

      {!canWrite && access.verdict === "needs-token" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="type-note text-text-2">
            Read-only. Enter the write token to save or share scenarios.
          </p>
          <button
            type="button"
            onClick={access.openDialog}
            className={EXPORT_BTN_PLAIN}
          >
            Enter token
          </button>
        </div>
      ) : !canWrite && access.verdict === "local-only" ? (
        <p role="status" className="type-note text-text-2">
          Read-only. Writing is allowed only from this computer.
        </p>
      ) : null}

      <Collapsible open={strip.compare.open}>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="compare-left" className="type-label text-text-2">
            Compare
          </label>
          <select
            id="compare-left"
            value={strip.compare.left}
            onChange={(e) => strip.setCompareSide("left", e.target.value)}
            className={EXPORT_SELECT}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <label htmlFor="compare-right" className="type-label text-text-2">
            with
          </label>
          <select
            id="compare-right"
            value={strip.compare.right}
            onChange={(e) => strip.setCompareSide("right", e.target.value)}
            className={EXPORT_SELECT}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </Collapsible>

      <Collapsible open={mode === "naming"}>
        {nameForm("Name this scenario", strip.saveNew, "Save scenario")}
      </Collapsible>
      <Collapsible open={mode === "renaming"}>
        {nameForm("New name", strip.rename, "Rename")}
      </Collapsible>

      <Collapsible open={mode === "deleting" && Boolean(selected)}>
        {selected ? (
          <div className="flex flex-wrap items-center gap-2" role="alertdialog" aria-label={`Delete ${selected.name}?`}>
            <p className="type-body text-text">Delete "{selected.name}"? This cannot be undone.</p>
            <button
              type="button"
              disabled={store.busy || !canWrite}
              onClick={() => {
                open("idle");
                void strip.removeSelected().then(() => settleFocus(null));
              }}
              className={EXPORT_BTN_PRIMARY}
            >
              Delete
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => {
                open("idle");
                settleFocus(openerRef.current);
              }}
              className={EXPORT_BTN_PLAIN}
            >
              Keep it
            </button>
          </div>
        ) : null}
      </Collapsible>

      {mode === "idle" || mode === "naming" ? (
        <div className="flex flex-wrap items-center gap-3">
          {selected && selectedChip ? (
            <>
              <p className="type-label text-text">
                {selected.name}
                {dirty ? <span className="text-text-2"> · unsaved changes</span> : null}
              </p>
              {selectedChip.note ? (
                <p className="type-note inline-flex items-center gap-1 text-text-2">
                  {!selected.valid ? <AlertIcon /> : null}
                  {selectedChip.note}
                </p>
              ) : null}
              {selected.valid && dirty ? (
                <button
                  type="button"
                  aria-disabled={store.busy || !canWrite}
                  title={!canWrite ? readOnlyNotice : undefined}
                  onClick={() => {
                    if (!store.busy && canWrite) void strip.saveChanges().then(() => settleFocus(null));
                  }}
                  className={`${EXPORT_BTN_PRIMARY} aria-disabled:cursor-not-allowed`}
                >
                  Save changes
                </button>
              ) : null}
              <button
                type="button"
                data-focus-id="rename"
                disabled={!canWrite}
                title={!canWrite ? readOnlyNotice : undefined}
                onClick={() => open("renaming", selected.name)}
                className={EXPORT_BTN_PLAIN}
              >
                Rename
              </button>
              <button
                type="button"
                data-focus-id="delete"
                disabled={!canWrite}
                title={!canWrite ? readOnlyNotice : undefined}
                onClick={() => open("deleting")}
                className={EXPORT_BTN_PLAIN}
              >
                Delete
              </button>
            </>
          ) : lockCount > 0 ? (
            <>
              <p className="type-body text-text-2">Unsaved scenario: {plural(lockCount, "session", "sessions")} locked.</p>
              <button
                type="button"
                data-focus-id="save-new"
                disabled={store.status !== "ready" || !canWrite}
                title={!canWrite ? readOnlyNotice : undefined}
                onClick={() => open("naming")}
                className={EXPORT_BTN_PRIMARY}
              >
                Save as new scenario
              </button>
            </>
          ) : store.scenarios.length === 0 ? (
            <p className="type-body text-text-2">
              {isComplete
                ? "Season complete. Export final standings or inspect saved scenarios."
                : "No saved scenarios yet. Lock a result, then save the scenario to compare it later."}
            </p>
          ) : (
            <p className="type-body text-text-2">
              {isComplete
                ? "Season complete. Base shows the final results."
                : "Base shows the real results. Pick a scenario, or lock a result."}
            </p>
          )}
        </div>
      ) : null}

      {store.status === "error" ? (
        <p role="alert" className="type-note text-red">
          Saved scenarios are not available. {store.loadMessage} You can still lock results, compare against Base, and copy a link.
        </p>
      ) : null}

      {strip.banner ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className={`type-note inline-flex items-center gap-1 ${BANNER_TONE[strip.banner.tone]}`}>
            {strip.banner.tone !== "info" ? <AlertIcon /> : null}
            {strip.banner.text}
          </p>
          {strip.banner.action ? (
            <button
              type="button"
              onClick={strip.banner.action.onClick}
              className="type-label h-7 rounded-control border border-line px-2.5 text-text hover:border-accent-hover"
            >
              {strip.banner.action.label}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              strip.dismissBanner();
              settleFocus(null);
            }}
            className="type-note text-text-2 underline hover:text-text"
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {importReport ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <p
              role={importReport.tone === "error" ? "alert" : "status"}
              className={`type-note inline-flex items-center gap-1 ${BANNER_TONE[importReport.tone]}`}
            >
              {importReport.tone !== "info" ? <AlertIcon /> : null}
              {importReport.headline}
            </p>
            <button
              type="button"
              onClick={() => {
                setImportReport(null);
                settleFocus("import-scenarios");
              }}
              className="type-note text-text-2 underline hover:text-text"
            >
              Dismiss
            </button>
          </div>
          {importReport.details.length > 0 ? (
            <ul aria-label="Import details" className="type-note m-0 flex list-none flex-col gap-0.5 p-0 text-text-2">
              {importReport.details.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {stripNotice ? (
        <div className="flex flex-wrap items-center gap-3">
          <p
            role={stripNotice.tone === "info" ? "status" : "alert"}
            className={`type-note ${stripNotice.tone === "info" ? "text-text-2" : "text-red"}`}
          >
            {stripNotice.message}
          </p>
          {stripNotice.tone === "info" && dispatch && canUndo(workspace) ? (
            <button
              type="button"
              onClick={() => dispatch({ type: "undo" })}
              className="type-label h-7 rounded-control border border-line px-2.5 text-text hover:border-accent-hover"
            >
              Undo
            </button>
          ) : null}
          {dispatch ? (
            <button
              type="button"
              onClick={() => dispatch({ type: "dismissNotice" })}
              className="type-note text-text-2 underline hover:text-text"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}
      {pictureExport.error || pictureExport.notice ? (
        <div className="flex flex-wrap items-center gap-3">
          <p
            role={pictureExport.error ? "alert" : "status"}
            className={`type-note inline-flex items-center gap-1 ${pictureExport.error ? "text-red" : "text-text-2"}`}
          >
            {pictureExport.error ? <AlertIcon /> : null}
            {pictureExport.error ?? pictureExport.notice}
          </p>
          <button
            type="button"
            onClick={pictureExport.clearFeedback}
            className="type-note text-text-2 underline hover:text-text"
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {strip.manualLink ? (
        <div className="flex items-center gap-2">
          <label htmlFor="manual-link" className="type-label text-text-2">
            Link
          </label>
          <input
            id="manual-link"
            readOnly
            value={strip.manualLink}
            onFocus={(e) => e.currentTarget.select()}
            className={`${EXPORT_SELECT} w-full max-w-xl`}
          />
        </div>
      ) : null}

      <TokenDialog
        open={access.dialogOpen}
        onClose={access.closeDialog}
        onSubmit={access.submitToken}
      />
    </footer>
  );
}

/** Shown while the season loads, or when it could not be loaded. */
export function ScenarioStripPlaceholder() {
  return (
    <footer aria-label="Scenarios" className="col-span-full flex min-h-14 items-center gap-3 rounded-panel bg-s1 px-4 py-2">
      <span className="type-label rounded-control border border-accent bg-s2 px-3 py-2 text-text">Base</span>
      <p className="type-body text-text-2">Scenarios appear here once season data is loaded.</p>
    </footer>
  );
}