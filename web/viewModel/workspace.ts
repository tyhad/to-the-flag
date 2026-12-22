/**
 * Workspace state for the sessions rail: the scenario plus the settings that shape how it is edited.
 * A pure reducer, so every rule is testable without a DOM. The standings read `scenario` from here.
 */
import { InvalidScenarioError, validateScenario, type Scenario, type SeasonState, type SessionKey } from "../../engine";
import { defaultContenders, defaultFocus, defaultRival, sanitizeContenders, toggleContender } from "./contenders";
import { applyLockAction, describeScenarioError, type LockContext, type LockPreset } from "./locks";
import { defaultTeam } from "./teamPath";
import { sameScenario } from "./path";

const MAX_UNDO = 20;

/** "contenders": only contenders can take a position. "all": any active driver can. */
export type WorkspaceMode = "contenders" | "all";

export interface Notice {
  /** Where to show the message: under one session card, at the contender list, or in the Possible? panel. */
  scope: SessionKey | "contenders" | "path" | "strip";
  message: string;
  /** "info": a remark after something worked (shown calmly). Otherwise the message says why something was refused. */
  tone?: "info";
}

export interface Workspace {
  scenario: Scenario;
  contenders: string[];
  mode: WorkspaceMode;
  /** The contender the "Contender wins" preset works on. Always one of `contenders`, or null. */
  focus: string | null;
  /** The team the constructors' "Possible?" panel works on: any team of the season, or null if there is none. */
  team: string | null;
  notice: Notice | null;
  /** Previous scenarios for undo (newest last, capped at MAX_UNDO). */
  past?: readonly Scenario[];
}

export type WorkspaceMessage =
  | { type: "lock"; key: SessionKey }
  | { type: "unlock"; key: SessionKey }
  | { type: "assign"; key: SessionKey; driver: string; position: number }
  | { type: "unassign"; key: SessionKey; driver: string }
  | { type: "out"; key: SessionKey; driver: string }
  | { type: "preset"; key: SessionKey; preset: LockPreset }
  | { type: "reset" }
  | { type: "undo" }
  /**
   * Replace the scenario with a ready-made one: the easiest path, a saved scenario, a shared link.
   * It must pass validateScenario. Contenders that come with it are applied if any can still win.
   * `scope` says where a refusal is shown (default: the Possible? panel). `notice` is shown in the same place after a
   * successful load, for example to say that not every contender fit.
   */
  | { type: "loadScenario"; scenario: Scenario; contenders?: readonly string[]; scope?: "path" | "strip"; notice?: string }
  | { type: "setMode"; mode: WorkspaceMode }
  | { type: "toggleContender"; driver: string }
  | { type: "setFocus"; driver: string }
  | { type: "setTeam"; team: string }
  | { type: "dismissNotice" };

export function initialWorkspace(state: SeasonState): Workspace {
  const contenders = defaultContenders(state);
  return {
    scenario: { locks: {} },
    contenders,
    mode: "contenders",
    focus: defaultFocus(state, contenders),
    team: defaultTeam(state),
    notice: null,
  };
}

/** Who the presets point at right now: the focus contender and the best-placed other driver. */
export function presetTargets(state: SeasonState, ws: Workspace): { contender: string | null; rival: string | null } {
  return { contender: ws.focus, rival: defaultRival(state, ws.scenario, ws.focus) };
}

export function lockContext(ws: Pick<Workspace, "mode" | "contenders">): LockContext {
  return { assignable: ws.mode === "all" ? null : ws.contenders };
}

export function canUndo(ws: Pick<Workspace, "past">): boolean {
  return Boolean(ws.past && ws.past.length > 0);
}

function pushPast(ws: Workspace, nextScenario: Scenario): readonly Scenario[] | undefined {
  if (sameScenario(ws.scenario, nextScenario)) return ws.past;
  return [...(ws.past ?? []), ws.scenario].slice(-MAX_UNDO);
}

export function workspaceReducer(state: SeasonState, ws: Workspace, message: WorkspaceMessage): Workspace {
  switch (message.type) {
    case "undo": {
      if (!ws.past || ws.past.length === 0) return ws;
      const previous = ws.past[ws.past.length - 1]!;
      return { ...ws, scenario: previous, past: ws.past.slice(0, -1), notice: null };
    }

    case "setMode":
      return { ...ws, mode: message.mode, notice: null };

    case "setFocus":
      return ws.contenders.includes(message.driver) ? { ...ws, focus: message.driver, notice: null } : ws;

    case "setTeam":
      return state.teams.some((t) => t.id === message.team) ? { ...ws, team: message.team, notice: null } : ws;

    case "dismissNotice":
      return ws.notice ? { ...ws, notice: null } : ws;

    case "toggleContender": {
      const result = toggleContender(state, ws.contenders, message.driver);
      if (result.error) return { ...ws, notice: { scope: "contenders", message: result.error } };
      const focus = result.contenders.includes(ws.focus ?? "") ? ws.focus : defaultFocus(state, result.contenders);
      return { ...ws, contenders: result.contenders, focus, notice: null };
    }

    case "loadScenario": {
      try {
        validateScenario(state, message.scenario);
      } catch (error) {
        if (error instanceof InvalidScenarioError) {
          return { ...ws, notice: { scope: message.scope ?? "path", message: describeScenarioError(error) } };
        }
        throw error;
      }
      const wanted = message.contenders ? sanitizeContenders(state, message.contenders) : [];
      const contenders = wanted.length > 0 ? wanted : ws.contenders;
      const focus = contenders.includes(ws.focus ?? "") ? ws.focus : defaultFocus(state, contenders);
      const notice: Notice | null = message.notice
        ? { scope: message.scope ?? "path", message: message.notice, tone: "info" }
        : null;
      return { ...ws, scenario: message.scenario, contenders, focus, notice, past: pushPast(ws, message.scenario) };
    }

    case "reset": {
      if (Object.keys(ws.scenario.locks).length === 0) return ws;
      const result = applyLockAction(state, ws.scenario, { type: "reset" }, lockContext(ws));
      return {
        ...ws,
        scenario: result.scenario,
        past: pushPast(ws, result.scenario),
        notice: { scope: "strip", message: "Scenario cleared.", tone: "info" },
      };
    }

    case "preset": {
      const { contender, rival } = presetTargets(state, ws);
      const action = { ...message, ...(contender ? { contender } : {}), ...(rival ? { rival } : {}) };
      return afterLockAction(ws, applyLockAction(state, ws.scenario, action, lockContext(ws)), message.key);
    }

    default:
      return afterLockAction(ws, applyLockAction(state, ws.scenario, message, lockContext(ws)), message.key);
  }
}

function afterLockAction(
  ws: Workspace,
  result: { scenario: Scenario; error: string | null },
  key: SessionKey,
): Workspace {
  if (result.error) return { ...ws, notice: { scope: key, message: result.error } };
  return { ...ws, scenario: result.scenario, notice: null, past: pushPast(ws, result.scenario) };
}
