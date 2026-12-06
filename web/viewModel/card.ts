/**
 * web/viewModel/card.ts - Standings card drawing layout generator (pure).
 * Generates drawing commands for canvas rendering without any DOM or Canvas APIs.
 * Styled with the Tyhad Design System ("The Luminous Pitwall" & "Paddock Light") Brand Book Section 5.
 */
import { teamColor } from "../theme/teams";
import type { ExportTheme } from "./exportTheme";
import type { TowerTab } from "./tower";
import { NO_TITLE_TEXT } from "./tower";

export type { ExportTheme };

export type CardSize = "feed" | "wide";
export type CardRowsChoice = "10" | "12" | "all";

export function cardDimensions(size: CardSize): { width: number; height: number } {
  return size === "wide" ? { width: 1920, height: 1080 } : { width: 1080, height: 1350 };
}

export interface CardPositionRange {
  from: number;
  to: number;
}

export interface CardRow {
  rank: number;
  driverCode: string;
  driverName?: string;
  constructorId: string;
  currentPoints: number;
  projectedPoints: number;
  deltaPoints: number;
  statusText: string;
  oddsDisplay?: string;
  bestText?: string;
}

export interface CardView {
  season: number;
  asOfRound: number;
  scenarioName: string;
  rows: CardRow[];
  hasOdds?: boolean;
  /**
   * Draw the status column and best column (the same decision as the table's "Title info" choice).
   * Defaults to true; false gives a plain standings card: rank, driver, points and change (and odds).
   */
  showTitleInfo?: boolean;
  tab?: TowerTab;
  rowLimit?: CardRowsChoice;
  positionRange?: CardPositionRange;
  isSimulation?: boolean;
  simulationRound?: number;
  /** The season is complete (Phase 10, D60): "Final" replaces "Round N", there is no simulation line, and odds are exact. */
  isFinal?: boolean;
}

/** Semantic CSS token map for Dark Pitwall and Paddock Light export cards. */
export interface CardPalette {
  bgBase: string;
  bgSurface: string;
  bgElevated: string;
  borderHairline: string;
  borderStrong: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  accent: string;
  sageTint: string;
  sageBorder: string;
  sparkBg: string;
  sparkInk: string;
  sparkSub: string;
  markLeft: string;
  markRight: string;
  flagClear: string;
  flagClearBg: string;
  flagAmber: string;
  flagAmberBg: string;
  flagRed: string;
  flagRedBg: string;
  flagPurple: string;
  flagPurpleBg: string;
}

const DARK_PALETTE: CardPalette = {
  bgBase: "var(--ty-bg-base)",
  bgSurface: "var(--ty-bg-surface)",
  bgElevated: "var(--ty-bg-elevated)",
  borderHairline: "var(--ty-border-hairline)",
  borderStrong: "var(--ty-border-strong)",
  inkPrimary: "var(--ty-ink-primary)",
  inkSecondary: "var(--ty-ink-secondary)",
  inkMuted: "var(--ty-ink-muted)",
  accent: "var(--ty-luminous-sage)",
  sageTint: "var(--ty-sage-tint)",
  sageBorder: "var(--ty-sage-border)",
  sparkBg: "var(--ty-luminous-sage)",
  sparkInk: "var(--ty-ink-on-spark)",
  sparkSub: "var(--ty-ink-on-spark)",
  markLeft: "var(--ty-ink-primary)",
  markRight: "var(--ty-luminous-sage)",
  flagClear: "var(--ty-flag-clear)",
  flagClearBg: "var(--ty-flag-clear-bg)",
  flagAmber: "var(--ty-flag-amber)",
  flagAmberBg: "var(--ty-flag-amber-bg)",
  flagRed: "var(--ty-flag-red)",
  flagRedBg: "var(--ty-flag-red-bg)",
  flagPurple: "var(--ty-flag-purple)",
  flagPurpleBg: "var(--ty-flag-purple-bg)",
};

const LIGHT_PALETTE: CardPalette = {
  bgBase: "var(--ty-light-bg-base)",
  bgSurface: "var(--ty-light-bg-surface)",
  bgElevated: "var(--ty-light-bg-elevated)",
  borderHairline: "var(--ty-light-border-hairline)",
  borderStrong: "var(--ty-light-border-strong)",
  inkPrimary: "var(--ty-light-ink-primary)",
  inkSecondary: "var(--ty-light-ink-secondary)",
  inkMuted: "var(--ty-light-ink-muted)",
  accent: "var(--ty-light-accent)",
  sageTint: "var(--ty-light-sage-tint)",
  sageBorder: "var(--ty-light-sage-border)",
  sparkBg: "var(--ty-light-spark-bg)",
  sparkInk: "var(--ty-light-spark-ink)",
  sparkSub: "var(--ty-light-spark-sub)",
  markLeft: "var(--ty-light-ink-primary)",
  markRight: "var(--ty-light-accent)",
  flagClear: "var(--ty-light-flag-clear)",
  flagClearBg: "var(--ty-light-flag-clear-bg)",
  flagAmber: "var(--ty-light-flag-amber)",
  flagAmberBg: "var(--ty-light-flag-amber-bg)",
  flagRed: "var(--ty-light-flag-red)",
  flagRedBg: "var(--ty-light-flag-red-bg)",
  flagPurple: "var(--ty-light-flag-purple)",
  flagPurpleBg: "var(--ty-light-flag-purple-bg)",
};

export function exportPalette(theme: ExportTheme = "dark"): CardPalette {
  return theme === "light" ? LIGHT_PALETTE : DARK_PALETTE;
}

/** One piece of a text line that has its own color (and, optionally, its own font). */
export interface DrawTextRun {
  text: string;
  fill: string;
  font?: string;
}

/** Where a line of `totalWidth` starts so that it is left, center or right aligned at `x`. Pure; used by the renderer. */
export function runsStartX(align: "left" | "right" | "center", x: number, totalWidth: number): number {
  if (align === "center") return x - totalWidth / 2;
  if (align === "right") return x - totalWidth;
  return x;
}

/** Canonical Tyhad Chicane Mark vector geometry (512×512 viewBox). */
const CHICANE_LEFT_PATH =
  "M 216.6 44.4 L 270.4 44.0 Q 270.4 44.0 272.6 45.5 Q 274.8 47.0 274.6 49.6 Q 274.4 52.2 274.4 52.2 L 231.8 101.4 Q 231.8 101.4 229.6 104.9 Q 227.4 108.5 224.9 116.3 Q 222.5 124.0 222.9 132.2 Q 223.3 140.3 226.2 147.3 Q 229.0 154.2 231.2 157.3 Q 233.4 160.5 233.4 160.5 L 311.7 252.0 Q 311.7 252.0 315.0 260.6 Q 318.3 269.2 318.3 276.9 Q 318.3 284.6 317.0 289.1 Q 315.8 293.6 311.1 301.3 Q 306.4 308.9 306.4 308.9 L 170.7 466.8 Q 170.7 466.8 169.3 467.4 Q 167.8 468.0 167.8 468.0 L 115.4 467.9 Q 115.4 467.9 113.2 465.7 Q 110.9 463.4 112.3 460.4 Q 113.7 457.3 113.7 457.3 L 152.3 413.1 Q 152.3 413.1 155.3 408.7 Q 158.3 404.4 160.8 397.4 Q 163.3 390.4 163.3 381.9 Q 163.3 373.4 161.6 368.0 Q 160.0 362.7 157.3 358.4 Q 154.7 354.0 154.7 354.0 L 75.7 261.7 Q 75.7 261.7 72.0 253.1 Q 68.3 244.4 68.3 235.1 Q 68.3 225.7 69.5 221.6 Q 70.7 217.5 74.2 211.6 Q 77.6 205.6 77.6 205.6 Z M 175.2 168.0 L 146.5 200.6 Q 146.5 200.6 141.8 207.0 Q 137.2 213.4 134.7 221.2 Q 132.2 229.0 132.7 237.1 Q 133.1 245.3 135.9 252.2 Q 138.8 259.2 141.0 262.3 Q 143.2 265.4 143.2 265.4 L 211.3 344.0 L 248.5 299.4 Q 248.5 299.4 251.0 292.4 Q 253.5 285.4 253.5 276.9 Q 253.5 268.4 251.8 263.1 Q 250.2 257.7 246.3 251.7 Q 242.5 245.8 242.5 245.8 Z";

const CHICANE_RIGHT_PATH =
  "M 342.9 44.4 L 397.5 44.0 Q 397.5 44.0 399.7 46.3 Q 401.9 48.6 399.7 52.4 Q 397.5 56.3 397.5 56.3 L 355.3 106.0 Q 355.3 106.0 352.4 113.0 Q 349.6 119.9 349.6 129.7 Q 349.6 139.5 352.0 146.0 Q 354.5 152.6 357.5 156.9 Q 360.6 161.3 360.6 161.3 L 433.6 245.8 Q 433.6 245.8 436.6 250.1 Q 439.6 254.4 442.1 261.4 Q 444.6 268.4 444.6 276.9 Q 444.6 285.4 442.9 290.8 Q 441.3 296.1 437.4 302.1 Q 433.6 308.1 433.6 308.1 L 333.9 424.1 Q 333.9 424.1 332.5 424.7 Q 331.0 425.4 331.0 425.4 L 277.8 425.3 Q 277.8 425.3 276.0 423.4 Q 274.1 421.6 274.3 419.8 Q 274.4 418.0 274.4 418.0 L 369.6 307.3 Q 369.6 307.3 373.4 300.9 Q 377.3 294.5 378.5 290.4 Q 379.8 286.3 379.8 276.9 Q 379.8 267.6 376.9 260.2 Q 374.0 252.8 374.0 252.8 L 293.3 158.0 Q 293.3 158.0 290.3 152.4 Q 287.3 146.8 286.0 142.7 Q 284.8 138.6 284.8 130.1 Q 284.8 121.6 287.7 113.8 Q 290.5 106.0 290.5 106.0 Z";

export const TYHAD_BRAND_TEXT = "TYHAD";
export const TYHAD_HANDLE = "@tyhad_";

/** Full-bleed canvas background + subtle top-right sage atmosphere + deterministic 2.5%–3% micro-grain dithering. */
export function buildCanvasBgCommands(width: number, height: number, theme: ExportTheme = "dark"): DrawCommand[] {
  const p = exportPalette(theme);
  const commands: DrawCommand[] = [{ type: "rect", x: 0, y: 0, width, height, fill: p.bgBase }];
  if (theme === "dark") {
    commands.push({
      type: "radialGlow",
      cx: Math.round(width * 0.8),
      cy: Math.round(height * 0.14),
      r: Math.round(width * 0.65),
      innerColor: "var(--ty-sage-glow)",
      outerColor: "var(--ty-transparent)",
    });
  }
  // Applied right after background & glow (before cards and text) to eliminate gradient banding without softening type.
  commands.push({
    type: "grain",
    intensity: theme === "light" ? 0.025 : 0.028,
    seed: width * 31 + height * 17 + (theme === "light" ? 1 : 0),
  });
  return commands;
}

/** Draws the dual-tone Tyhad Chicane Mark at (x, y) with given square size. */
export function buildChicaneMarkCommands(
  x: number,
  y: number,
  size: number,
  theme: ExportTheme = "dark",
): DrawCommand[] {
  const p = exportPalette(theme);
  const scale = size / 512;
  return [
    { type: "path", d: CHICANE_LEFT_PATH, x, y, scale, fill: p.markLeft, fillRule: "evenodd" },
    { type: "path", d: CHICANE_RIGHT_PATH, x, y, scale, fill: p.markRight, fillRule: "evenodd" },
  ];
}

/** Draws the persistent Tyhad brand signature lockup: [Chicane Mark] TYHAD (800 Italic Barlow Condensed). */
export function buildBrandLockupCommands(
  x: number,
  centerY: number,
  markSize = 28,
  fontSize = 28,
  align: "left" | "right" = "left",
  theme: ExportTheme = "dark",
): DrawCommand[] {
  const p = exportPalette(theme);
  if (align === "right") {
    const wordWidth = Math.round(fontSize * 2.55);
    const gap = 8;
    const markX = x - wordWidth - gap - markSize;
    return [
      ...buildChicaneMarkCommands(markX, centerY - markSize / 2, markSize, theme),
      {
        type: "text",
        text: TYHAD_BRAND_TEXT,
        x,
        y: centerY + 1,
        font: `italic 800 ${fontSize}px var(--ty-font-display)`,
        fill: p.inkPrimary,
        align: "right",
        baseline: "middle",
      },
    ];
  }
  return [
    ...buildChicaneMarkCommands(x, centerY - markSize / 2, markSize, theme),
    {
      type: "text",
      text: TYHAD_BRAND_TEXT,
      x: x + markSize + 10,
      y: centerY + 1,
      font: `italic 800 ${fontSize}px var(--ty-font-display)`,
      fill: p.inkPrimary,
      align: "left",
      baseline: "middle",
    },
  ];
}

/** Rounded mono context pill (e.g. "Season 2026 · Round 16") right-aligned at `rightX`, returning its width. */
export function buildMonoPillCommands(
  text: string,
  rightX: number,
  centerY: number,
  opts: {
    fill: string;
    stroke?: string;
    textColor: string;
    fontSize?: number;
    height?: number;
    padX?: number;
  },
): { commands: DrawCommand[]; width: number } {
  const fontSize = opts.fontSize ?? 14;
  const height = opts.height ?? 32;
  const padX = opts.padX ?? 14;
  const estTextW = Math.ceil(text.length * fontSize * 0.61);
  const width = estTextW + padX * 2;
  const rectX = rightX - width;
  const rectY = Math.round(centerY - height / 2);
  return {
    width,
    commands: [
      {
        type: "rect",
        x: rectX,
        y: rectY,
        width,
        height,
        fill: opts.fill,
        stroke: opts.stroke,
        strokeWidth: opts.stroke ? 1 : undefined,
        radius: 6,
      },
      {
        type: "text",
        text,
        x: rectX + width / 2,
        y: centerY,
        font: `600 ${fontSize}px var(--ty-font-mono)`,
        fill: opts.textColor,
        align: "center",
        baseline: "middle",
      },
    ],
  };
}

/** Skewed (-10deg) Tyhad motorsport badge right-aligned to `rightX` and centered vertically at `centerY`. */
export function buildSkewedBadgeCommands(
  text: string,
  rightX: number,
  centerY: number,
  opts: {
    fill: string;
    stroke?: string;
    textColor: string;
    fontSize?: number;
    height?: number;
    padX?: number;
  },
): { commands: DrawCommand[]; width: number } {
  const fontSize = opts.fontSize ?? 14;
  const height = opts.height ?? 32;
  const padX = opts.padX ?? 14;
  const estTextW = Math.ceil(text.length * fontSize * 0.62);
  const width = estTextW + padX * 2;
  const rectX = rightX - width;
  const rectY = Math.round(centerY - height / 2);
  return {
    width,
    commands: [
      {
        type: "rect",
        x: rectX,
        y: rectY,
        width,
        height,
        fill: opts.fill,
        stroke: opts.stroke,
        strokeWidth: opts.stroke ? 1 : undefined,
        radius: 3,
        skewX: -10,
      },
      {
        type: "text",
        text,
        x: rectX + width / 2,
        y: centerY,
        font: `700 ${fontSize}px var(--ty-font-mono)`,
        fill: opts.textColor,
        align: "center",
        baseline: "middle",
      },
    ],
  };
}

/** The credit line at the bottom of every card: a quiet lead-in and a brighter name. */
export const CREDIT_LEAD = "to the flag by ";
export const CREDIT_NAME = "Tyhad | F1 Watchalong";

/** Where a card's credit line goes. */
export function buildCreditCommand(
  x: number,
  y: number,
  theme: ExportTheme = "dark",
  align: "left" | "center" | "right" = "center",
): DrawCommand {
  const p = exportPalette(theme);
  return {
    type: "text",
    text: CREDIT_LEAD + CREDIT_NAME,
    x,
    y,
    font: "500 15px var(--ty-font-body)",
    fill: p.inkSecondary,
    align,
    baseline: "middle",
    runs: [
      { text: CREDIT_LEAD, fill: p.inkSecondary },
      { text: CREDIT_NAME, fill: p.inkPrimary, font: "700 15px var(--ty-font-body)" },
    ],
  };
}

/** Editorial Brand Book footer: subtle hairline, @tyhad_ on the right, and credit line last. */
export function buildEditorialFooterCommands(
  leftX: number,
  rightX: number,
  footerY: number,
  theme: ExportTheme = "dark",
): DrawCommand[] {
  const p = exportPalette(theme);
  return [
    {
      type: "line",
      x1: leftX,
      y1: footerY - 26,
      x2: rightX,
      y2: footerY - 26,
      stroke: p.borderHairline,
      lineWidth: 1,
    },
    {
      type: "text",
      text: TYHAD_HANDLE,
      x: rightX,
      y: footerY,
      font: "700 16px var(--ty-font-mono)",
      fill: p.accent,
      align: "right",
      baseline: "middle",
    },
    buildCreditCommand(leftX, footerY, theme, "left"),
  ];
}

export type DrawCommand =
  | {
      type: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      fill: string;
      radius?: number;
      stroke?: string;
      strokeWidth?: number;
      /** Horizontal skew in degrees (e.g. -10 for Tyhad Chicane motorsport badges). */
      skewX?: number;
    }
  | {
      type: "radialGlow";
      cx: number;
      cy: number;
      r: number;
      innerColor: string;
      outerColor: string;
    }
  | {
      type: "grain";
      /** Peak monochrome dithering intensity as a fraction of 255 (e.g. 0.025–0.03). */
      intensity: number;
      /** Deterministic PRNG seed so identical exports produce identical pixels. */
      seed: number;
    }
  | {
      type: "text";
      text: string;
      x: number;
      y: number;
      font: string;
      fill: string;
      align: "left" | "right" | "center";
      baseline: "top" | "middle" | "bottom" | "alphabetic";
      /**
       * Optional: the same line drawn in pieces with their own color (and font). `text` must be the pieces joined,
       * so anything that reads `text` still sees the whole line. `align` and `x` apply to the line as a whole.
       */
      runs?: DrawTextRun[];
    }
  | {
      type: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      lineWidth: number;
    }
  | {
      type: "path";
      d: string;
      x: number;
      y: number;
      scale: number;
      fill: string;
      fillRule?: "nonzero" | "evenodd";
    };

function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + "…";
}

/**
 * Formats driver name for the standings card to at most 2 words:
 * The word before the surname (first letter capitalized, rest lowercase),
 * and the surname/main name in UPPERCASE.
 */
export function formatCardDriverName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!.toUpperCase();

  const surname = parts[parts.length - 1]!.toUpperCase();
  const given = parts[parts.length - 2]!;
  const formattedGiven = given.charAt(0).toUpperCase() + given.slice(1).toLowerCase();

  return `${formattedGiven} ${surname}`;
}

function statusColors(statusText: string, p: CardPalette): { text: string; bg?: string } {
  switch (statusText.toLowerCase()) {
    case "clinched":
      return { text: p.flagPurple, bg: p.flagPurpleBg };
    case "alive":
      return { text: p.flagClear, bg: p.flagClearBg };
    case "long shot":
      return { text: p.flagAmber, bg: p.flagAmberBg };
    case NO_TITLE_TEXT.toLowerCase():
      // No fill and muted ink, never red or struck through (DESIGN.md & Dormant Flag Rule).
      return { text: p.inkMuted };
    default:
      return { text: p.inkSecondary };
  }
}

export function buildCard(view: CardView, size: CardSize, theme: ExportTheme = "dark"): DrawCommand[] {
  const isWide = size === "wide";
  const isWcc = view.tab === "wcc";
  const { width, height } = cardDimensions(size);
  const p = exportPalette(theme);

  let rows = view.rows;
  if (view.positionRange) {
    const from = Math.max(1, view.positionRange.from);
    const to = Math.max(from, view.positionRange.to);
    rows = rows.filter((r) => r.rank >= from && r.rank <= to);
  } else {
    const rowLimit = view.rowLimit ?? "12";
    const maxRows = rowLimit === "10" ? 10 : rowLimit === "all" ? rows.length : 12;
    rows = rows.slice(0, maxRows);
  }
  const showStatus = view.showTitleInfo !== false;

  const padX = isWide ? 72 : 64;
  const padTop = isWide ? 48 : 64;
  const padBottom = isWide ? 44 : 52;
  const leftX = padX;
  const rightX = width - padX;

  const commands: DrawCommand[] = [...buildCanvasBgCommands(width, height, theme)];

  // 1. Top Brand Bar: [Chicane Mark] TYHAD + Season/Round mono pill + optional Model estimate / Final badge
  const brandY = padTop + 18;
  commands.push(...buildBrandLockupCommands(leftX, brandY, isWide ? 28 : 30, isWide ? 28 : 30, "left", theme));

  const roundLabel = view.isFinal ? `Season ${view.season} · Final` : `Season ${view.season} · Round ${view.asOfRound}`;
  const roundPill = buildMonoPillCommands(roundLabel, rightX, brandY, {
    fill: p.bgSurface,
    stroke: p.borderHairline,
    textColor: p.inkSecondary,
    fontSize: 14,
    height: 34,
    padX: 16,
  });
  commands.push(...roundPill.commands);

  if (view.hasOdds) {
    const badge = buildSkewedBadgeCommands(view.isFinal ? "Final" : "Model estimate", rightX - roundPill.width - 14, brandY, {
      fill: p.sageTint,
      stroke: p.sageBorder,
      textColor: p.accent,
      fontSize: 14,
      height: 34,
      padX: 16,
    });
    commands.push(...badge.commands);
  }

  // 2. Two-tone Barlow Condensed 800 Hero Headline (Brand Book Template 2 — no eyebrow above heading)
  const headlineY = brandY + (isWide ? 58 : 74);
  const headlineLead = isWcc ? "WORLD CONSTRUCTORS' " : "WORLD DRIVERS' ";
  const headlineAccent = "STANDINGS";
  const headlineFont = isWide ? "800 52px var(--ty-font-display)" : "800 56px var(--ty-font-display)";
  commands.push({
    type: "text",
    text: headlineLead + headlineAccent,
    x: leftX,
    y: headlineY,
    font: headlineFont,
    fill: p.inkPrimary,
    align: "left",
    baseline: "middle",
    runs: [
      { text: headlineLead, fill: p.inkPrimary },
      { text: headlineAccent, fill: p.accent },
    ],
  });

  // 3. Optional Simulation / Custom Scenario Callout Bar (Flag Amber semantic signal)
  const isSim = !view.isFinal && Boolean(view.isSimulation || view.simulationRound);
  const hasCustomScenario = !view.isFinal && Boolean(view.scenarioName && view.scenarioName !== "Base");
  const hasSub = isSim || hasCustomScenario;
  let tableBoxTop = headlineY + (isWide ? 44 : 52);

  if (hasSub) {
    const simText = isSim
      ? `Simulation to Round ${view.simulationRound ?? view.asOfRound}${hasCustomScenario ? ` · ${truncate(view.scenarioName, isWide ? 60 : 38)}` : ""}`
      : truncate(view.scenarioName, isWide ? 70 : 44);
    const barY = headlineY + (isWide ? 42 : 48);
    const barH = 38;
    commands.push(
      {
        type: "rect",
        x: leftX,
        y: barY,
        width: rightX - leftX,
        height: barH,
        fill: p.flagAmberBg,
        stroke: p.flagAmber,
        strokeWidth: 1,
        radius: 8,
      },
      {
        type: "text",
        text: simText,
        x: leftX + 16,
        y: barY + barH / 2,
        font: "600 15px var(--ty-font-mono)",
        fill: p.flagAmber,
        align: "left",
        baseline: "middle",
      },
    );
    tableBoxTop = barY + barH + (isWide ? 18 : 22);
  }

  // 4. Footer reservation
  const footerY = height - padBottom;
  const tableBoxBottom = footerY - 46;
  const tableBoxH = tableBoxBottom - tableBoxTop;

  // Sub-surface container card for the standings table (Pitwall Surface / Paddock Card)
  commands.push({
    type: "rect",
    x: leftX,
    y: tableBoxTop,
    width: rightX - leftX,
    height: tableBoxH,
    fill: p.bgSurface,
    stroke: p.borderHairline,
    strokeWidth: 1,
    radius: 14,
  });

  const innerPadX = isWide ? 28 : 24;
  const innerLeft = leftX + innerPadX;
  const innerRight = rightX - innerPadX;

  // 5. Column X positions inside the sub-surface card
  const colRank = innerLeft + (isWide ? 32 : 28);
  const colDriver = innerLeft + (isWide ? 104 : 78);
  const colPoints = isWide ? 1290 : 620;
  const colDelta = isWide ? 1390 : 695;
  const colBest = isWide ? 1475 : 755;
  const colStatus = isWide ? 1565 : 810;
  const colOdds = innerRight;

  // Table column headers (JetBrains Mono)
  const headerY = tableBoxTop + 26;
  const headerFont = "600 14px var(--ty-font-mono)";
  const headerColor = p.inkSecondary;

  commands.push(
    { type: "text", text: "#", x: colRank, y: headerY, font: headerFont, fill: headerColor, align: "right", baseline: "middle" },
    { type: "text", text: isWcc ? "CONSTRUCTOR" : "DRIVER", x: colDriver, y: headerY, font: headerFont, fill: headerColor, align: "left", baseline: "middle" },
    { type: "text", text: "POINTS", x: colPoints, y: headerY, font: headerFont, fill: headerColor, align: "right", baseline: "middle" },
    { type: "text", text: "+/-", x: colDelta, y: headerY, font: headerFont, fill: headerColor, align: "right", baseline: "middle" },
  );

  if (showStatus) {
    commands.push(
      { type: "text", text: "BEST", x: colBest, y: headerY, font: headerFont, fill: headerColor, align: "center", baseline: "middle" },
      { type: "text", text: "STATUS", x: colStatus, y: headerY, font: headerFont, fill: headerColor, align: "left", baseline: "middle" },
    );
  }

  if (view.hasOdds) {
    commands.push({ type: "text", text: "ODDS", x: colOdds, y: headerY, font: headerFont, fill: headerColor, align: "right", baseline: "middle" });
  }

  // Subtle hairline under table headers
  const headerDividerY = headerY + 20;
  commands.push({
    type: "line",
    x1: innerLeft,
    y1: headerDividerY,
    x2: innerRight,
    y2: headerDividerY,
    stroke: p.borderHairline,
    lineWidth: 1,
  });

  // 6. Dynamic Table rows
  const tableTopY = headerDividerY + 10;
  const availHeight = tableBoxBottom - 16 - tableTopY;
  const idealRowHeight = Math.floor(availHeight / Math.max(1, rows.length));
  const rowHeight = Math.max(28, Math.min(isWide ? 84 : 92, idealRowHeight));
  const tableHeight = rows.length * rowHeight;
  const extraVertical = Math.max(0, availHeight - tableHeight);
  const rowStartY = tableTopY + Math.min(60, Math.floor(extraVertical * 0.3));

  const driverFontSize = Math.max(15, Math.min(34, Math.round(rowHeight * 0.42)));
  const monoFontSize = Math.max(14, Math.min(26, Math.round(rowHeight * 0.32)));
  const statusFontSize = Math.max(14, Math.min(18, Math.round(rowHeight * 0.28)));
  const oddsFontSize = Math.max(14, Math.min(28, Math.round(rowHeight * 0.34)));
  const stripHeight = Math.max(16, Math.min(46, Math.round(rowHeight * 0.56)));
  const stripWidth = rowHeight >= 68 ? 5 : 4;
  const centerYOffset = Math.floor(rowHeight / 2);
  const stripYOffset = Math.floor((rowHeight - stripHeight) / 2);

  const driverFont = `700 ${driverFontSize}px var(--ty-font-display)`;
  const rankFont = `700 ${monoFontSize}px var(--ty-font-mono)`;
  const pointsFont = `700 ${monoFontSize}px var(--ty-font-mono)`;
  const deltaFont = `600 ${monoFontSize}px var(--ty-font-mono)`;
  const statusFont = `700 ${statusFontSize}px var(--ty-font-mono)`;
  const oddsFont = `700 ${oddsFontSize}px var(--ty-font-mono)`;

  rows.forEach((row, idx) => {
    const rowY = rowStartY + idx * rowHeight;
    const centerY = rowY + centerYOffset;
    const isLeader = row.rank === 1;

    if (isLeader) {
      commands.push({
        type: "rect",
        x: innerLeft - 8,
        y: rowY + 3,
        width: innerRight - innerLeft + 16,
        height: rowHeight - 6,
        fill: p.sageTint,
        stroke: p.sageBorder,
        strokeWidth: 1,
        radius: 8,
      });
    } else if (idx % 2 === 1) {
      commands.push({
        type: "rect",
        x: innerLeft - 8,
        y: rowY + 3,
        width: innerRight - innerLeft + 16,
        height: rowHeight - 6,
        fill: p.bgElevated,
        radius: 8,
      });
    }

    // Rank
    commands.push({
      type: "text",
      text: String(row.rank),
      x: colRank,
      y: centerY,
      font: rankFont,
      fill: isLeader ? p.accent : p.inkSecondary,
      align: "right",
      baseline: "middle",
    });

    // Team color strip
    const stripX = colDriver - 16;
    commands.push({
      type: "rect",
      x: stripX,
      y: rowY + stripYOffset,
      width: stripWidth,
      height: stripHeight,
      fill: teamColor(row.constructorId),
      radius: 2,
    });

    // Driver or constructor label
    let driverLabel: string;
    if (isWcc) {
      const maxChars = isWide ? 40 : 20;
      driverLabel = truncate(row.driverName ?? row.driverCode, maxChars);
    } else {
      const maxChars = isWide ? 30 : 18;
      const formattedName = row.driverName ? formatCardDriverName(row.driverName) : undefined;
      driverLabel = formattedName ? `${row.driverCode} · ${truncate(formattedName, maxChars)}` : row.driverCode;
    }

    commands.push({
      type: "text",
      text: driverLabel,
      x: colDriver,
      y: centerY,
      font: driverFont,
      fill: p.inkPrimary,
      align: "left",
      baseline: "middle",
    });

    // Points
    const pointsText =
      row.currentPoints !== row.projectedPoints
        ? `${row.currentPoints} → ${row.projectedPoints}`
        : `${row.projectedPoints}`;

    commands.push({
      type: "text",
      text: pointsText,
      x: colPoints,
      y: centerY,
      font: pointsFont,
      fill: p.inkPrimary,
      align: "right",
      baseline: "middle",
    });

    // Delta
    const deltaStr = row.deltaPoints > 0 ? `+${row.deltaPoints}` : row.deltaPoints < 0 ? `${row.deltaPoints}` : "—";
    const deltaColor = row.deltaPoints > 0 ? p.flagClear : row.deltaPoints < 0 ? p.flagRed : p.inkMuted;

    commands.push({
      type: "text",
      text: deltaStr,
      x: colDelta,
      y: centerY,
      font: deltaFont,
      fill: deltaColor,
      align: "right",
      baseline: "middle",
    });

    // Best and Status (chip for Clinched / Alive / Long shot; plain muted text for ✕ No title)
    if (showStatus) {
      commands.push({
        type: "text",
        text: row.bestText ?? "—",
        x: colBest,
        y: centerY,
        font: deltaFont,
        fill: p.inkSecondary,
        align: "center",
        baseline: "middle",
      });

      const sc = statusColors(row.statusText, p);
      if (sc.bg) {
        const pillH = Math.max(22, Math.min(30, Math.round(rowHeight * 0.48)));
        const pillW = Math.ceil(row.statusText.length * statusFontSize * 0.62) + 16;
        commands.push({
          type: "rect",
          x: colStatus - 6,
          y: Math.round(centerY - pillH / 2),
          width: pillW,
          height: pillH,
          fill: sc.bg,
          radius: 4,
        });
      }
      commands.push({
        type: "text",
        text: row.statusText,
        x: sc.bg ? colStatus + 2 : colStatus,
        y: centerY,
        font: statusFont,
        fill: sc.text,
        align: "left",
        baseline: "middle",
      });
    }

    // Odds
    if (view.hasOdds) {
      commands.push({
        type: "text",
        text: row.oddsDisplay ?? "—",
        x: colOdds,
        y: centerY,
        font: oddsFont,
        fill: isLeader ? p.accent : p.inkPrimary,
        align: "right",
        baseline: "middle",
      });
    }
  });

  // 7. Editorial Footer (Credit line last)
  commands.push(...buildEditorialFooterCommands(leftX, rightX, footerY, theme));

  return commands;
}
