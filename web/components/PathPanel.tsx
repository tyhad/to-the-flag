import { useMemo, useRef, type Dispatch, type ReactNode } from "react";
import { teamCars, type Scenario, type SeasonState } from "../../engine";
import { buildPathView, sameScenario, type DifficultyMeter as MeterView } from "../viewModel/path";
import { buildTeamPathView, planTeamLoad, teamOptions } from "../viewModel/teamPath";
import type { Notice, Workspace, WorkspaceMessage } from "../viewModel/workspace";
import { DifficultyMeter } from "./DifficultyMeter";
import { EmptyState } from "./EmptyState";

interface PathPanelProps {
  state: SeasonState;
  workspace: Workspace;
  dispatch: Dispatch<WorkspaceMessage>;
}

interface PathPanelBodyProps {
  picker: ReactNode;
  rivalsId: string;
  headline: string;
  meter: MeterView | null;
  conditions: readonly string[];
  rivals: readonly string[];
  estimateNote: string | null;
  easiest: Scenario | null;
  loaded: boolean;
  easiestHint: string;
  onLoadEasiest: () => void;
  notice: Notice | null;
  headlineRef: React.RefObject<HTMLParagraphElement | null>;
}

function PathPanelBody({
  picker,
  rivalsId,
  headline,
  meter,
  conditions,
  rivals,
  estimateNote,
  easiest,
  loaded,
  easiestHint,
  onLoadEasiest,
  notice,
  headlineRef,
}: PathPanelBodyProps) {
  return (
    <div className="flex flex-col gap-4">
      {picker}

      <p ref={headlineRef} tabIndex={-1} className="type-title text-text">
        {headline}
      </p>

      {meter ? <DifficultyMeter meter={meter} /> : null}

      {conditions.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {conditions.map((line) => (
            <li key={line} className="type-body text-text">
              {line}
            </li>
          ))}
        </ul>
      ) : null}

      {rivals.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby={rivalsId}>
          <h3 id={rivalsId} className="type-label text-text-2">
            What the rivals may still score
          </h3>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {rivals.map((line) => (
              <li key={line} className="type-note border-l-2 border-line pl-3 text-text-2">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {estimateNote ? <p className="type-note text-text-2">{estimateNote}</p> : null}

      {easiest ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-disabled={loaded || undefined}
            onClick={() => {
              if (!loaded) onLoadEasiest();
            }}
            className="type-label h-10 rounded-control bg-accent-fill px-4 text-text hover:bg-accent-fill-hover aria-disabled:cursor-not-allowed aria-disabled:bg-s2 aria-disabled:text-text-3 aria-disabled:hover:bg-s2"
          >
            {loaded ? "Easiest path is loaded" : "Load easiest path into sandbox"}
          </button>
          <p className="type-caption text-text-2">{easiestHint}</p>
        </div>
      ) : null}

      {notice ? (
        notice.tone === "info" ? (
          <p role="status" className="type-note text-text-2">
            {notice.message}
          </p>
        ) : (
          <p role="alert" className="type-note text-red">
            {notice.message}
          </p>
        )
      ) : null}
    </div>
  );
}

/** "Possible?": what has to happen for one contender to win the title. Math only, no model. */
export function PathPanel({ state, workspace, dispatch }: PathPanelProps) {
  const { focus, scenario } = workspace;
  const view = useMemo(() => (focus ? buildPathView(state, scenario, focus) : null), [state, scenario, focus]);
  const notice = workspace.notice?.scope === "path" ? workspace.notice : null;
  const headlineRef = useRef<HTMLParagraphElement>(null);

  if (!focus || !view) {
    return <EmptyState title="Pick a contender">See what it takes to win the title, in plain words.</EmptyState>;
  }

  const easiest = view.easiest;
  const loaded = easiest !== null && sameScenario(easiest, scenario);

  return (
    <PathPanelBody
      picker={
        <div className="flex flex-col gap-1">
          <label htmlFor="path-contender" className="type-label text-text-2">
            Contender
          </label>
          <select
            id="path-contender"
            value={focus}
            onChange={(event) => dispatch({ type: "setFocus", driver: event.target.value })}
            className="type-body h-9 rounded-control border border-line bg-s2 px-2 text-text"
          >
            {workspace.contenders.map((code) => (
              <option key={code} value={code}>
                {code} · {state.drivers.find((d) => d.code === code)?.name ?? code}
              </option>
            ))}
          </select>
        </div>
      }
      rivalsId="rivals-title"
      headline={view.headline}
      meter={view.meter}
      conditions={view.conditions}
      rivals={view.rivals}
      estimateNote={view.estimateNote}
      easiest={easiest}
      loaded={loaded}
      easiestHint={`Locks every open session so ${view.name} wins when a win is needed and finishes second otherwise.`}
      onLoadEasiest={() => {
        if (!easiest) return;
        dispatch({ type: "loadScenario", scenario: easiest });
        requestAnimationFrame(() => headlineRef.current?.focus());
      }}
      notice={notice}
      headlineRef={headlineRef}
    />
  );
}

/** "Possible?" for constructors: what has to happen for one team to win the constructors' title. Math only, no model. */
export function TeamPathPanel({ state, workspace, dispatch }: PathPanelProps) {
  const { team, scenario } = workspace;
  const view = useMemo(() => (team ? buildTeamPathView(state, scenario, team) : null), [state, scenario, team]);
  const options = useMemo(() => teamOptions(state), [state]);
  const notice = workspace.notice?.scope === "path" ? workspace.notice : null;
  const headlineRef = useRef<HTMLParagraphElement>(null);

  if (!team || !view) {
    return <EmptyState title="Pick a team">See what it takes to win the constructors' title, in plain words.</EmptyState>;
  }

  const easiest = view.easiest;
  const loaded = easiest !== null && sameScenario(easiest, scenario);
  const inFight = options.filter((o) => o.inFight);
  const rest = options.filter((o) => !o.inFight);

  return (
    <PathPanelBody
      picker={
        <div className="flex flex-col gap-1">
          <label htmlFor="path-team" className="type-label text-text-2">
            Team
          </label>
          <select
            id="path-team"
            value={team}
            onChange={(event) => dispatch({ type: "setTeam", team: event.target.value })}
            className="type-body h-9 rounded-control border border-line bg-s2 px-2 text-text"
          >
            {inFight.length > 0 ? (
              <optgroup label="Still in the title fight">
                {inFight.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {rest.length > 0 ? (
              <optgroup label="Out of the title fight">
                {rest.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </div>
      }
      rivalsId="team-rivals-title"
      headline={view.headline}
      meter={view.meter}
      conditions={view.conditions}
      rivals={view.rivals}
      estimateNote={view.estimateNote}
      easiest={easiest}
      loaded={loaded}
      easiestHint={`Locks every open session so ${view.name} finish 1-2 when a one-two is needed and take P2 and P3 otherwise.`}
      onLoadEasiest={() => {
        if (!easiest) return;
        const plan = planTeamLoad(state, workspace.contenders, teamCars(state).get(team) ?? []);
        dispatch({
          type: "loadScenario",
          scenario: easiest,
          contenders: plan.contenders,
          ...(plan.notice ? { notice: plan.notice } : {}),
        });
        requestAnimationFrame(() => headlineRef.current?.focus());
      }}
      notice={notice}
      headlineRef={headlineRef}
    />
  );
}
