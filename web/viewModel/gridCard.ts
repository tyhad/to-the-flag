/**
 * The starting-grid card (Phase 8, Step 7): the grid drawn like a real one. Pure: drawing commands in, nothing else.
 * Styled with the Tyhad Design System ("The Luminous Pitwall" & "Paddock Light") Brand Book Section 5.
 */
import { gridTag } from "./grid";
import { formatGridRange, type GridCardRow, type GridCardView } from "./gridExport";
import {
  buildBrandLockupCommands,
  buildCanvasBgCommands,
  buildEditorialFooterCommands,
  buildMonoPillCommands,
  cardDimensions,
  exportPalette,
  type CardSize,
  type DrawCommand,
  type ExportTheme,
} from "./card";
import { teamColor } from "../theme/teams";

export interface SlotRect {
  position: number;
  code: string;
  teamId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridCardLayout {
  width: number;
  height: number;
  /** The safe content frame inside the full-bleed canvas. */
  panel: Rect;
  /** The places on the grid, pole first. */
  grid: SlotRect[];
  /** The pit-lane starters. */
  pit: SlotRect[];
  /** The sub-surface track card behind the grid slots, or null when no place of the grid is shown. */
  track: Rect | null;
  /** Where the pit-lane block starts (its label), or null when there are no pit-lane starters in view. */
  pitBlock: Rect | null;
  /** Where the editorial footer sits. */
  creditY: number;
  /** The header lines, top to bottom. */
  header: HeaderLine[];
  /** The places that are drawn (all of them when there is no range). */
  visible: GridCardRow[];
}

export interface HeaderLine {
  text: string;
  x: number;
  y: number;
  font: string;
  fill: string;
  runs?: { text: string; fill: string }[];
}

/** The pieces of the card that are not data, word for word. */
export const GRID_CARD_TITLE = "Starting grid";
export const GRID_CARD_PIT_LABEL = "Pit lane";
export const GRID_CARD_EMPTY = "No grid positions in this range.";

const SLOT_RATIO = 0.78;
const STAGGER = 0.5;

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : text.slice(0, maxLength - 1) + "…";
}

/** The places the card shows, in order. */
export function visibleGridRows(view: GridCardView): GridCardRow[] {
  const range = view.range;
  return view.rows
    .filter((r) => !range || (r.position >= range.from && r.position <= range.to))
    .sort((a, b) => a.position - b.position);
}

/** Where everything goes, for one size and theme. */
export function layoutGridCard(view: GridCardView, size: CardSize, theme: ExportTheme = "dark"): GridCardLayout {
  const isWide = size === "wide";
  const { width, height } = cardDimensions(size);
  const p = exportPalette(theme);
  const padX = isWide ? 72 : 64;
  const padTop = isWide ? 48 : 64;
  const padBottom = isWide ? 44 : 52;
  const panel: Rect = { x: padX, y: padTop, w: width - padX * 2, h: height - padTop - padBottom };
  const leftX = panel.x;
  const rightX = panel.x + panel.w;
  const creditY = height - padBottom;
  const bottom = creditY - 46;

  // ---- header (below top brand bar, no eyebrow above heading)
  const visible = visibleGridRows(view);
  const gridRows = visible.filter((r) => !r.pit);
  const pitRows = visible.filter((r) => r.pit);
  const tag = gridTag(view.source);

  const raceUpper = view.raceName ? truncate(view.raceName.toUpperCase(), isWide ? 24 : 28) : "";
  const titleLead = isWide ? "STARTING GRID" : raceUpper ? "STARTING GRID · " : "STARTING GRID";
  const titleAccent = isWide ? "" : raceUpper;
  const header: HeaderLine[] = [];
  let y = padTop + (isWide ? 82 : 88);

  header.push({
    text: titleLead + titleAccent,
    x: leftX,
    y,
    font: isWide ? "800 50px var(--ty-font-display)" : "800 52px var(--ty-font-display)",
    fill: p.inkPrimary,
    runs: titleAccent ? [{ text: titleLead, fill: p.inkPrimary }, { text: titleAccent, fill: p.accent }] : undefined,
  });
  y += isWide ? 44 : 46;

  if (isWide && raceUpper) {
    header.push({
      text: raceUpper,
      x: leftX,
      y,
      font: "italic 800 34px var(--ty-font-display)",
      fill: p.accent,
    });
    y += 38;
  }

  header.push({
    text: tag.text,
    x: leftX,
    y,
    font: "600 15px var(--ty-font-mono)",
    fill: tag.tone === "warn" ? p.flagAmber : p.inkSecondary,
  });
  y += 28;

  const headerBottom = y;

  // ---- the pit-lane block: below the grid on feed, in the left column on wide
  let pitBlock: Rect | null = null;
  const pit: SlotRect[] = [];
  if (pitRows.length > 0) {
    const blockW = isWide ? 540 : rightX - leftX;
    const gap = 16;
    const minW = 150;
    const perLine = Math.max(1, Math.floor((blockW + gap) / (minW + gap)));
    const slotW = Math.min(220, (blockW - (perLine - 1) * gap) / Math.min(perLine, pitRows.length));
    const slotH = isWide ? 56 : 52;
    const lineCount = Math.ceil(pitRows.length / perLine);
    const labelH = 30;
    const blockH = labelH + lineCount * slotH + (lineCount - 1) * 12;
    pitBlock = { x: leftX, y: bottom - blockH, w: blockW, h: blockH };
    pitRows.forEach((row, i) => {
      const col = i % perLine;
      const line = Math.floor(i / perLine);
      pit.push({
        position: row.position,
        code: row.code,
        teamId: row.teamId,
        x: leftX + col * (slotW + gap),
        y: pitBlock!.y + labelH + line * (slotH + 12),
        w: slotW,
        h: slotH,
      });
    });
  }

  // ---- the grid: the area it may use, and the size of a row
  const area: Rect = isWide
    ? { x: leftX + 540 + 44, y: padTop + 52, w: rightX - (leftX + 540 + 44), h: bottom - (padTop + 52) }
    : { x: leftX, y: headerBottom + 12, w: rightX - leftX, h: (pitBlock ? pitBlock.y - 18 : bottom) - (headerBottom + 12) };

  const grid: SlotRect[] = [];
  let track: Rect | null = null;
  if (gridRows.length > 0) {
    const firstRow = Math.ceil(gridRows[0]!.position / 2);
    const units = gridRows.map((r) => ({ r, top: Math.ceil(r.position / 2) - firstRow + (r.position % 2 === 0 ? STAGGER : 0) }));
    const minTop = Math.min(...units.map((u) => u.top));
    const extent = Math.max(...units.map((u) => u.top + SLOT_RATIO)) - minTop;
    const trackPad = 24;
    const pitch = Math.min(isWide ? 124 : 112, (area.h - trackPad * 2) / extent);
    const slotH = SLOT_RATIO * pitch;
    const slotW = Math.max(
      120,
      Math.min(Math.round(pitch * 3.6), isWide ? 400 : 380, Math.floor((area.w - trackPad * 2 - 0.3 * pitch * 3.6) / 2)),
    );
    const colGap = Math.round(slotW * 0.3);
    const gridW = slotW * 2 + colGap;
    const gridH = extent * pitch;
    const gridX = area.x + (area.w - gridW) / 2;
    const gridY = area.y + (area.h - gridH) / 2;
    for (const { r, top } of units) {
      grid.push({
        position: r.position,
        code: r.code,
        teamId: r.teamId,
        x: Math.round(gridX + (r.position % 2 === 1 ? 0 : slotW + colGap)),
        y: Math.round(gridY + (top - minTop) * pitch),
        w: slotW,
        h: Math.round(slotH),
      });
    }
    track = {
      x: Math.round(gridX - trackPad),
      y: Math.round(gridY - trackPad),
      w: Math.round(gridW + trackPad * 2),
      h: Math.round(gridH + trackPad * 2),
    };
  }

  return { width, height, panel, grid, pit, track, pitBlock, creditY, header, visible };
}

/** One marked box with the place, the team color and the code. Open at the back: the front line and both sides. */
function slotCommands(slot: SlotRect, size: CardSize, pole: boolean, theme: ExportTheme): DrawCommand[] {
  const isWide = size === "wide";
  const p = exportPalette(theme);
  const lw = isWide ? 4 : 3;
  const stroke = pole ? p.accent : p.borderStrong;
  const half = lw / 2;
  const commands: DrawCommand[] = [];

  if (pole) {
    commands.push({
      type: "rect",
      x: slot.x + half,
      y: slot.y + half,
      width: slot.w - lw,
      height: slot.h - half,
      fill: p.sageTint,
    });
  }

  commands.push(
    { type: "line", x1: slot.x - half, y1: slot.y, x2: slot.x + slot.w + half, y2: slot.y, stroke, lineWidth: lw },
    { type: "line", x1: slot.x, y1: slot.y, x2: slot.x, y2: slot.y + slot.h, stroke, lineWidth: lw },
    { type: "line", x1: slot.x + slot.w, y1: slot.y, x2: slot.x + slot.w, y2: slot.y + slot.h, stroke, lineWidth: lw },
  );

  const codeSize = Math.max(16, Math.min(50, Math.round(slot.h * 0.6)));
  const placeSize = Math.max(14, Math.min(22, Math.round(slot.h * 0.34)));
  const stripH = Math.round(slot.h * 0.56);
  const stripW = isWide ? 6 : 5;
  const stripX = slot.x + Math.round(slot.w * 0.06);
  const centerY = slot.y + Math.round(slot.h * 0.56);

  commands.push({
    type: "rect",
    x: stripX,
    y: slot.y + Math.round(slot.h * 0.2),
    width: stripW,
    height: stripH,
    fill: teamColor(slot.teamId),
    radius: 2,
  });
  commands.push({
    type: "text",
    text: String(slot.position),
    x: stripX + stripW + 12,
    y: centerY,
    font: `700 ${placeSize}px var(--ty-font-mono)`,
    fill: pole ? p.accent : p.inkSecondary,
    align: "left",
    baseline: "middle",
  });
  commands.push({
    type: "text",
    text: slot.code,
    x: slot.x + slot.w - Math.round(slot.w * 0.08),
    y: centerY,
    font: `800 ${codeSize}px var(--ty-font-display)`,
    fill: p.inkPrimary,
    align: "right",
    baseline: "middle",
  });
  return commands;
}

/** The starting-grid card as drawing commands, for feed (1080×1350) or wide (1920×1080). */
export function buildGridCard(view: GridCardView, size: CardSize, theme: ExportTheme = "dark"): DrawCommand[] {
  const layout = layoutGridCard(view, size, theme);
  const isWide = size === "wide";
  const p = exportPalette(theme);
  const leftX = layout.panel.x;
  const rightX = layout.panel.x + layout.panel.w;
  const brandY = layout.panel.y + 18;

  const commands: DrawCommand[] = [...buildCanvasBgCommands(layout.width, layout.height, theme)];

  // Top brand bar: [Chicane Mark] TYHAD + Round pill (+ optional range pill)
  commands.push(...buildBrandLockupCommands(leftX, brandY, isWide ? 28 : 30, isWide ? 28 : 30, "left", theme));
  const roundPill = buildMonoPillCommands(`Season ${view.season} · Round ${view.round}`, rightX, brandY, {
    fill: p.bgSurface,
    stroke: p.borderHairline,
    textColor: p.inkSecondary,
    fontSize: 14,
    height: 34,
    padX: 16,
  });
  commands.push(...roundPill.commands);

  if (view.range) {
    const rangePill = buildMonoPillCommands(`${formatGridRange(view.range)} of ${view.rows.length}`, rightX - roundPill.width - 12, brandY, {
      fill: p.sageTint,
      stroke: p.sageBorder,
      textColor: p.accent,
      fontSize: 14,
      height: 34,
      padX: 14,
    });
    commands.push(...rangePill.commands);
  }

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

  if (layout.track) {
    commands.push({
      type: "rect",
      x: layout.track.x,
      y: layout.track.y,
      width: layout.track.w,
      height: layout.track.h,
      fill: p.bgSurface,
      stroke: p.borderHairline,
      strokeWidth: 1,
      radius: 14,
    });
  }
  for (const slot of layout.grid) commands.push(...slotCommands(slot, size, slot.position === 1, theme));

  if (layout.visible.length === 0) {
    commands.push({
      type: "text",
      text: GRID_CARD_EMPTY,
      x: layout.width / 2,
      y: layout.height / 2,
      font: isWide ? "600 26px var(--ty-font-body)" : "600 20px var(--ty-font-body)",
      fill: p.inkSecondary,
      align: "center",
      baseline: "middle",
    });
  }

  if (layout.pitBlock) {
    commands.push({
      type: "text",
      text: GRID_CARD_PIT_LABEL,
      x: layout.pitBlock.x,
      y: layout.pitBlock.y + 12,
      font: isWide ? "700 18px var(--ty-font-mono)" : "700 16px var(--ty-font-mono)",
      fill: p.inkSecondary,
      align: "left",
      baseline: "middle",
    });
    for (const slot of layout.pit) commands.push(...slotCommands(slot, size, false, theme));
  }

  commands.push(...buildEditorialFooterCommands(leftX, rightX, layout.creditY, theme));
  return commands;
}
