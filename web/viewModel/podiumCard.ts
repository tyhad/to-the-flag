/**
 * The podium card (4:5 1080×1350): P1, P2 and P3 on three steps, for a prediction or a race result.
 * Pure: data in, drawing commands out, no DOM and no canvas.
 * Styled with the Tyhad Design System ("The Luminous Pitwall" & "Paddock Light") Brand Book Section 5.
 */
import { activeDrivers, teamCars } from "../../engine";
import type { SeasonState } from "../../engine";
import { teamColor } from "../theme/teams";
import {
  buildBrandLockupCommands,
  buildCanvasBgCommands,
  buildEditorialFooterCommands,
  buildSkewedBadgeCommands,
  cardDimensions,
  exportPalette,
  type DrawCommand,
  type ExportTheme,
} from "./card";
import { themeFilenameSuffix } from "./exportTheme";

export type PodiumMode = "prediction" | "result";

export interface PodiumPick {
  position: 1 | 2 | 3;
  code: string;
  teamId: string;
  teamName: string;
}

export interface PodiumCardView {
  season: number;
  round: number;
  /** The name of the race, when the schedule has it. */
  raceName: string | null;
  hasSprint: boolean;
  mode: PodiumMode;
  /** P1, P2 and P3, in place order. */
  picks: PodiumPick[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PodiumBlock extends Rect {
  position: 1 | 2 | 3;
  code: string;
  teamId: string;
  teamName: string;
}

export interface PodiumHeaderLine {
  text: string;
  x: number;
  y: number;
  font: string;
  fill: string;
  runs?: { text: string; fill: string }[];
}

export interface PodiumCardLayout {
  width: number;
  height: number;
  panel: Rect;
  header: PodiumHeaderLine[];
  /** The label in the top right corner. */
  mode: PodiumHeaderLine;
  /** Left to right: P2, P1, P3. */
  blocks: PodiumBlock[];
  creditY: number;
}

/** The label in the top right corner. The prediction carries the brand; a result is just a result. */
export const PODIUM_MODE_LABEL: Record<PodiumMode, string> = {
  prediction: "Tyhad | F1 Watchalong's Prediction",
  result: "Race result",
};

export const SPRINT_WEEKEND_NOTE = "Sprint weekend";

/** The round the picture is about: the next one for a prediction, the last completed one for a result. */
export function podiumRound(state: SeasonState, mode: PodiumMode): number | null {
  if (mode === "result") return state.asOfRound > 0 ? state.asOfRound : null;
  const next = state.asOfRound + 1;
  return next <= state.rounds.length ? next : null;
}

/** The line under the controls: which race the picture is about, or why there is none. */
export function podiumRaceLine(state: SeasonState, mode: PodiumMode): string {
  const round = podiumRound(state, mode);
  if (round === null) return mode === "prediction" ? "The season is complete." : "No race has finished yet.";
  const info = state.rounds.find((r) => r.round === round);
  return `${info?.name || `Round ${round}`} · Round ${round}${info?.hasSprint ? ` · ${SPRINT_WEEKEND_NOTE}` : ""}`;
}

export interface PodiumDriverOption {
  code: string;
  /** "" when the data has no team for the driver yet (before the first race). */
  teamId: string;
  teamName: string;
}

/** The drivers the pickers offer: the active ones, sorted by code. A season with no result yet offers everyone. */
export function podiumDriverOptions(state: SeasonState): PodiumDriverOption[] {
  const teamOf = new Map<string, string>();
  for (const [team, codes] of teamCars(state)) for (const code of codes) teamOf.set(code, team);
  const names = new Map(state.teams.map((t) => [t.id, t.name]));
  const active = activeDrivers(state);
  const codes = active.length > 0 ? active : state.drivers.map((d) => d.code);
  return [...codes].sort().map((code) => {
    const teamId = teamOf.get(code) ?? "";
    return { code, teamId, teamName: names.get(teamId) ?? teamId };
  });
}

/** The picture's data, or null when there is no race for the mode or a pick is not a driver of this season. */
export function buildPodiumView(
  state: SeasonState,
  mode: PodiumMode,
  codes: readonly string[],
): PodiumCardView | null {
  const round = podiumRound(state, mode);
  if (round === null || codes.length !== 3 || new Set(codes).size !== 3) return null;
  const options = new Map(podiumDriverOptions(state).map((d) => [d.code, d]));
  const picks: PodiumPick[] = [];
  for (let i = 0; i < 3; i++) {
    const option = options.get(codes[i]!);
    if (!option) return null;
    picks.push({ position: (i + 1) as 1 | 2 | 3, ...option });
  }
  const info = state.rounds.find((r) => r.round === round);
  return {
    season: state.season,
    round,
    raceName: info?.name || null,
    hasSprint: info?.hasSprint ?? false,
    mode,
    picks,
  };
}

/** `podium-prediction-2026-r17.png` / `podium-prediction-2026-r17-light.png`. */
export function podiumFilename(view: PodiumCardView, theme: ExportTheme = "dark"): string {
  return `podium-${view.mode}-${view.season}-r${view.round}${themeFilenameSuffix(theme)}.png`;
}

const PAD_X = 64;
const PAD_TOP = 64;
const PAD_BOTTOM = 52;

/** The step heights, as a share of the space there is. P1 is the tallest. */
const HEIGHT_RATIO: Record<1 | 2 | 3, number> = { 1: 0.9, 2: 0.76, 3: 0.64 };
const LEFT_TO_RIGHT: (1 | 2 | 3)[] = [2, 1, 3];

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : text.slice(0, maxLength - 1) + "…";
}

/** Where everything goes on the 4:5 (1080×1350) canvas. */
export function layoutPodiumCard(view: PodiumCardView, theme: ExportTheme = "dark"): PodiumCardLayout {
  const { width, height } = cardDimensions("feed");
  const p = exportPalette(theme);
  const panel: Rect = { x: PAD_X, y: PAD_TOP, w: width - PAD_X * 2, h: height - PAD_TOP - PAD_BOTTOM };
  const leftX = panel.x;
  const rightX = panel.x + panel.w;
  const creditY = height - PAD_BOTTOM;
  const brandY = PAD_TOP + 18;

  const header: PodiumHeaderLine[] = [];
  let y = brandY + 74;

  if (view.raceName) {
    const raceText = truncate(view.raceName.toUpperCase(), 28);
    header.push({
      text: `${raceText} PODIUM`,
      x: leftX,
      y,
      font: "italic 800 54px var(--ty-font-display)",
      fill: p.inkPrimary,
      runs: [
        { text: `${raceText} `, fill: p.inkPrimary },
        { text: "PODIUM", fill: p.accent },
      ],
    });
    y += 48;
  } else {
    header.push({
      text: "GRAND PRIX PODIUM",
      x: leftX,
      y,
      font: "italic 800 54px var(--ty-font-display)",
      fill: p.inkPrimary,
      runs: [
        { text: "GRAND PRIX ", fill: p.inkPrimary },
        { text: "PODIUM", fill: p.accent },
      ],
    });
    y += 48;
  }

  header.push({
    text: `Season ${view.season} · Round ${view.round}`,
    x: leftX,
    y,
    font: "600 18px var(--ty-font-mono)",
    fill: p.inkSecondary,
  });
  y += 32;

  if (view.hasSprint) {
    header.push({
      text: SPRINT_WEEKEND_NOTE,
      x: leftX,
      y,
      font: "700 15px var(--ty-font-mono)",
      fill: p.accent,
    });
    y += 28;
  }

  const areaTop = y + 26;
  const baseY = creditY - 52;
  const areaH = baseY - areaTop;
  const gap = 24;
  const blockW = Math.floor((rightX - leftX - gap * 2) / 3);

  const blocks = LEFT_TO_RIGHT.map((position, index) => {
    const pick = view.picks.find((pk) => pk.position === position)!;
    const h = Math.round(areaH * HEIGHT_RATIO[position]);
    return {
      position,
      code: pick.code,
      teamId: pick.teamId,
      teamName: pick.teamName,
      x: leftX + index * (blockW + gap),
      y: baseY - h,
      w: blockW,
      h,
    };
  });

  return {
    width,
    height,
    panel,
    header,
    mode: {
      text: PODIUM_MODE_LABEL[view.mode],
      x: rightX - 6,
      y: brandY,
      font: "700 14px var(--ty-font-mono)",
      fill: view.mode === "prediction" ? p.accent : p.inkPrimary,
    },
    blocks,
    creditY,
  };
}

/** One step: sub-surface card, centered team swatch pill, place, jumbo driver code, team name. */
function blockCommands(block: PodiumBlock, theme: ExportTheme): DrawCommand[] {
  const p = exportPalette(theme);
  const centerX = block.x + block.w / 2;
  const isFirst = block.position === 1;
  const commands: DrawCommand[] = [
    {
      type: "rect",
      x: block.x,
      y: block.y,
      width: block.w,
      height: block.h,
      fill: isFirst ? p.sageTint : p.bgSurface,
      stroke: isFirst ? p.sageBorder : p.borderHairline,
      strokeWidth: 1,
      radius: 14,
    },
    {
      type: "rect",
      x: centerX - 36,
      y: block.y + 20,
      width: 72,
      height: 8,
      fill: teamColor(block.teamId),
      radius: 4,
    },
    {
      type: "text",
      text: `P${block.position}`,
      x: centerX,
      y: block.y + 68,
      font: "700 38px var(--ty-font-mono)",
      fill: isFirst ? p.accent : p.inkSecondary,
      align: "center",
      baseline: "middle",
    },
    {
      type: "text",
      text: block.code,
      x: centerX,
      y: block.y + Math.round(block.h * 0.54),
      font: "800 92px var(--ty-font-display)",
      fill: p.inkPrimary,
      align: "center",
      baseline: "middle",
    },
  ];
  if (block.teamName) {
    commands.push({
      type: "text",
      text: truncate(block.teamName, 24),
      x: centerX,
      y: block.y + block.h - 40,
      font: "600 19px var(--ty-font-body)",
      fill: p.inkSecondary,
      align: "center",
      baseline: "middle",
    });
  }
  return commands;
}

/** The podium card (4:5 1080×1350) as drawing commands. */
export function buildPodiumCard(view: PodiumCardView, theme: ExportTheme = "dark"): DrawCommand[] {
  const layout = layoutPodiumCard(view, theme);
  const p = exportPalette(theme);
  const leftX = layout.panel.x;
  const rightX = layout.panel.x + layout.panel.w;
  const brandY = layout.panel.y + 18;

  const badge = buildSkewedBadgeCommands(layout.mode.text, layout.mode.x, layout.mode.y, {
    fill: view.mode === "prediction" ? p.sageTint : p.bgElevated,
    stroke: view.mode === "prediction" ? p.sageBorder : p.borderHairline,
    textColor: layout.mode.fill,
    fontSize: 14,
    height: 34,
    padX: 16,
  });

  const commands: DrawCommand[] = [
    ...buildCanvasBgCommands(layout.width, layout.height, theme),
    ...buildBrandLockupCommands(leftX, brandY, 30, 30, "left", theme),
    ...badge.commands,
  ];

  for (const line of layout.header) {
    commands.push({
      type: "text",
      text: line.text,
      x: line.x,
      y: line.y,
      font: line.font,
      fill: line.fill,
      align: "left",
      baseline: "middle",
      runs: line.runs,
    });
  }
  for (const block of layout.blocks) commands.push(...blockCommands(block, theme));
  commands.push(...buildEditorialFooterCommands(leftX, rightX, layout.creditY, theme));
  return commands;
}
