import { useMemo, type Dispatch } from "react";
import { activeDrivers, type SeasonState } from "../../engine";
import { lockDisabledReason, seasonPhase, sessionsMessage } from "../viewModel/seasonPhase";
import { buildSessionCards } from "../viewModel/sessions";
import { canUndo, presetTargets, type Workspace, type WorkspaceMessage } from "../viewModel/workspace";
import { ContenderBar } from "./ContenderBar";
import { EmptyState } from "./EmptyState";
import { SessionCard } from "./SessionCard";

const RAIL = "flex min-h-0 flex-1 scroll-p-3 flex-col gap-3 overflow-y-auto rounded-panel bg-s1 p-4";

interface SessionsRailProps {
  state: SeasonState;
  workspace: Workspace;
  dispatch: Dispatch<WorkspaceMessage>;
}

export function SessionsRail({ state, workspace, dispatch }: SessionsRailProps) {
  const cards = useMemo(() => buildSessionCards(state, workspace.scenario), [state, workspace.scenario]);
  const targets = presetTargets(state, workspace);
  const hasLocks = Object.keys(workspace.scenario.locks).length > 0;
  const undoAvailable = canUndo(workspace);
  const phase = seasonPhase(state);
  const phaseMessage = sessionsMessage(phase);
  const disabledReason = lockDisabledReason(phase);

  return (
    <aside aria-labelledby="sessions-title" className={RAIL}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="sessions-title" className="type-title text-text">
          Sessions
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-disabled={!undoAvailable}
            title="Undo last scenario change (Ctrl+Z)"
            onClick={() => {
              if (undoAvailable) dispatch({ type: "undo" });
            }}
            className="type-label h-8 rounded-control border border-line px-2.5 text-text-2 hover:border-accent-hover aria-disabled:cursor-not-allowed aria-disabled:text-text-3 aria-disabled:hover:border-line"
          >
            Undo
          </button>
          <button
            type="button"
            aria-disabled={!hasLocks}
            title={disabledReason ?? undefined}
            onClick={() => {
              if (hasLocks) dispatch({ type: "reset" });
            }}
            className="type-label h-8 rounded-control border border-line px-3 text-text-2 hover:border-accent-hover aria-disabled:cursor-not-allowed aria-disabled:text-text-3 aria-disabled:hover:border-line"
          >
            Reset scenario
          </button>
        </div>
      </div>

      {phaseMessage ? (
        <EmptyState title={phaseMessage.title}>{phaseMessage.text}</EmptyState>
      ) : cards.length === 0 ? (
        <EmptyState title="No sessions left">Every session has a result.</EmptyState>
      ) : (
        <>
          <ContenderBar
            state={state}
            workspace={workspace}
            dispatch={dispatch}
            targets={targets}
            activeCount={activeDrivers(state).length}
          />
          <p className="type-note text-text-2">Drivers outside your selection score 0 in locked sessions.</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Remaining sessions">
            {cards.map((card) => (
              <SessionCard key={card.key} state={state} card={card} workspace={workspace} dispatch={dispatch} />
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}

/** Shown while the season loads, or when it could not be loaded. */
export function SessionsPlaceholder({ title, message }: { title: string; message: string | null }) {
  return (
    <aside aria-labelledby="sessions-title" className={RAIL}>
      <h2 id="sessions-title" className="type-title text-text">
        Sessions
      </h2>
      <EmptyState title={title}>{message}</EmptyState>
    </aside>
  );
}
