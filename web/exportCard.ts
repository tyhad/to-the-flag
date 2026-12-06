/**
 * web/exportCard.ts – Canvas renderer and PNG download for the standings card.
 * Browser-only: uses OffscreenCanvas / HTMLCanvasElement and the DOM.
 * Resolves design-token CSS vars from the page's computed styles (no raw hex).
 * The share token, write token, and server path never appear in the output.
 */
import {
  buildCard,
  cardDimensions,
  runsStartX,
  type CardSize,
  type CardView,
  type DrawCommand,
  type ExportTheme,
} from "./viewModel/card";
import { themeFilenameSuffix } from "./viewModel/exportTheme";
import { buildGridCard } from "./viewModel/gridCard";
import { gridExportFilename, type GridCardView } from "./viewModel/gridExport";
import { buildPodiumCard, podiumFilename, type PodiumCardView } from "./viewModel/podiumCard";
import { buildScheduleCard, scheduleFilename, type ScheduleCardView } from "./viewModel/scheduleCard";

export type { CardSize, ExportTheme };

/** Reads a CSS custom property from the root element's computed style. */
function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Replaces `var(--foo)` references in a string with the live value from the page. */
function resolveToken(value: string): string {
  return value.replace(/var\((--[^)]+)\)/g, (_, prop: string) => cssVar(prop) || "currentColor");
}

/** Fonts used by the Tyhad Design System export cards. Explicitly loaded before canvas drawing. */
const EXPORT_FONTS = [
  '600 16px "Barlow Condensed"',
  '700 16px "Barlow Condensed"',
  '800 16px "Barlow Condensed"',
  'italic 800 16px "Barlow Condensed"',
  '500 16px "Manrope"',
  '600 16px "Manrope"',
  '700 16px "Manrope"',
  '500 16px "JetBrains Mono"',
  '600 16px "JetBrains Mono"',
  '700 16px "JetBrains Mono"',
];

/** Renders a list of DrawCommands onto a 2D canvas context. */
export function renderCommands(ctx: CanvasRenderingContext2D, commands: DrawCommand[]): void {
  for (const cmd of commands) {
    if (cmd.type === "rect") {
      ctx.save();
      if (cmd.skewX) {
        const cx = cmd.x + cmd.width / 2;
        const cy = cmd.y + cmd.height / 2;
        ctx.translate(cx, cy);
        ctx.transform(1, 0, Math.tan((cmd.skewX * Math.PI) / 180), 1, 0, 0);
        ctx.translate(-cx, -cy);
      }
      ctx.beginPath();
      if (cmd.radius && cmd.radius > 0) {
        ctx.roundRect(cmd.x, cmd.y, cmd.width, cmd.height, cmd.radius);
      } else {
        ctx.rect(cmd.x, cmd.y, cmd.width, cmd.height);
      }
      if (cmd.fill && cmd.fill !== "none") {
        ctx.fillStyle = resolveToken(cmd.fill);
        ctx.fill();
      }
      if (cmd.stroke) {
        ctx.strokeStyle = resolveToken(cmd.stroke);
        ctx.lineWidth = cmd.strokeWidth ?? 1;
        ctx.stroke();
      }
      ctx.restore();
    } else if (cmd.type === "radialGlow") {
      const grad = ctx.createRadialGradient(cmd.cx, cmd.cy, 0, cmd.cx, cmd.cy, cmd.r);
      grad.addColorStop(0, resolveToken(cmd.innerColor));
      grad.addColorStop(1, resolveToken(cmd.outerColor));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    } else if (cmd.type === "grain") {
      // Deterministic per-pixel triangular-PDF monochrome dithering (anti-banding, zero tiling).
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const frame = ctx.getImageData(0, 0, w, h);
      const data = frame.data;
      const amp = 255 * cmd.intensity;
      let state = (cmd.seed | 0) || 0x9e3779b9;
      for (let i = 0; i < data.length; i += 4) {
        // Two fast xorshift32 steps per pixel -> triangular noise in (-1, 1) centered at 0.
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        const u1 = (state >>> 0) / 4294967296;
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        const u2 = (state >>> 0) / 4294967296;
        const delta = Math.round((u1 - u2) * amp);
        if (delta !== 0) {
          const r = data[i]! + delta;
          const g = data[i + 1]! + delta;
          const b = data[i + 2]! + delta;
          data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
          data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
          data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
        }
      }
      ctx.putImageData(frame, 0, 0);
    } else if (cmd.type === "path") {
      ctx.save();
      ctx.translate(cmd.x, cmd.y);
      ctx.scale(cmd.scale, cmd.scale);
      ctx.fillStyle = resolveToken(cmd.fill);
      ctx.fill(new Path2D(cmd.d), cmd.fillRule ?? "nonzero");
      ctx.restore();
    } else if (cmd.type === "text") {
      ctx.textBaseline = cmd.baseline;
      if (cmd.runs && cmd.runs.length > 0) {
        // Pieces with their own color: measure them all, then draw left to right from the aligned start.
        ctx.textAlign = "left";
        const fonts = cmd.runs.map((run) => resolveToken(run.font ?? cmd.font));
        const widths = cmd.runs.map((run, i) => {
          ctx.font = fonts[i]!;
          return ctx.measureText(run.text).width;
        });
        let x = runsStartX(cmd.align, cmd.x, widths.reduce((sum, w) => sum + w, 0));
        cmd.runs.forEach((run, i) => {
          ctx.font = fonts[i]!;
          ctx.fillStyle = resolveToken(run.fill);
          ctx.fillText(run.text, x, cmd.y);
          x += widths[i]!;
        });
      } else {
        ctx.font = resolveToken(cmd.font);
        ctx.fillStyle = resolveToken(cmd.fill);
        ctx.textAlign = cmd.align;
        ctx.fillText(cmd.text, cmd.x, cmd.y);
      }
    } else if (cmd.type === "line") {
      ctx.strokeStyle = resolveToken(cmd.stroke);
      ctx.lineWidth = cmd.lineWidth;
      ctx.beginPath();
      ctx.moveTo(cmd.x1, cmd.y1);
      ctx.lineTo(cmd.x2, cmd.y2);
      ctx.stroke();
    }
  }
}

/** Draws the commands on a canvas of this size and downloads it as a PNG with this file name. */
async function downloadPng(commands: DrawCommand[], width: number, height: number, filename: string): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not get 2D context from canvas.");

  // Explicitly trigger loading of export-only Tyhad fonts (the app UI does not use them in DOM).
  await Promise.allSettled(EXPORT_FONTS.map((f) => document.fonts.load(f)));
  await document.fonts.ready;

  renderCommands(ctx, commands);

  // Download via a temporary <a> element.
  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Canvas produced no image."));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      requestAnimationFrame(() => {
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve();
      });
    }, "image/png");
  });
}

/**
 * Draws the standings card onto an offscreen canvas and downloads it as a PNG.
 *
 * @param view   The card data (assembled by buildCardView).
 * @param size   "feed" (1080×1350) or "wide" (1920×1080).
 * @param theme  "dark" (Dark Pitwall) or "light" (Paddock Light).
 */
export async function exportCard(view: CardView, size: CardSize, theme: ExportTheme = "dark"): Promise<void> {
  const { width, height } = cardDimensions(size);
  const tabPrefix = view.tab === "wcc" ? "wcc-" : "";
  const filename = `standings-${tabPrefix}${size}-${view.season}-r${view.asOfRound}${themeFilenameSuffix(theme)}.png`;
  await downloadPng(buildCard(view, size, theme), width, height, filename);
}

/** Draws the starting-grid card (Phase 8) and downloads it as a PNG. */
export async function exportGridCard(view: GridCardView, size: CardSize, theme: ExportTheme = "dark"): Promise<void> {
  const { width, height } = cardDimensions(size);
  const filename = gridExportFilename("png", { season: view.season, round: view.round, size, range: view.range, theme });
  await downloadPng(buildGridCard(view, size, theme), width, height, filename);
}

/** Draws the podium card (4:5 1080×1350) and downloads it as a PNG. */
export async function exportPodiumCard(view: PodiumCardView, theme: ExportTheme = "dark"): Promise<void> {
  const { width, height } = cardDimensions("feed");
  await downloadPng(buildPodiumCard(view, theme), width, height, podiumFilename(view, theme));
}

/** Draws the race weekend schedule card (4:5 1080×1350) and downloads it as a PNG. */
export async function exportScheduleCard(view: ScheduleCardView, theme: ExportTheme = "dark"): Promise<void> {
  const { width, height } = cardDimensions("feed");
  await downloadPng(buildScheduleCard(view, theme), width, height, scheduleFilename(view, theme));
}
