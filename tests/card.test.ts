import { describe, expect, test } from "bun:test";
import {
  CREDIT_LEAD,
  CREDIT_NAME,
  buildCard,
  formatCardDriverName,
  runsStartX,
  type CardView,
  type DrawCommand,
} from "../web/viewModel/card";

const mockRows = [
  {
    rank: 1,
    driverCode: "VER",
    driverName: "Max Verstappen",
    constructorId: "red_bull",
    currentPoints: 412,
    projectedPoints: 437,
    deltaPoints: 25,
    statusText: "Clinched",
    oddsDisplay: ">99%",
    bestText: "P1",
  },
  {
    rank: 2,
    driverCode: "NOR",
    driverName: "Lando Norris",
    constructorId: "mclaren",
    currentPoints: 398,
    projectedPoints: 410,
    deltaPoints: 12,
    statusText: "Alive",
    oddsDisplay: "<1%",
    bestText: "P1",
  },
  {
    rank: 3,
    driverCode: "ALB",
    driverName: "Alexander Ansusinhathelongestnameinthepitlane",
    constructorId: "williams",
    currentPoints: 70,
    projectedPoints: 70,
    deltaPoints: 0,
    statusText: "✕ No title",
    oddsDisplay: "—",
    bestText: "P10",
  },
];

// Generate 25 rows to test row count limiting
const manyRows = Array.from({ length: 25 }, (_, i) => ({
  rank: i + 1,
  driverCode: `D${i + 1}`,
  driverName: `Driver Name ${i + 1}`,
  constructorId: "ferrari",
  currentPoints: 100 - i,
  projectedPoints: 110 - i,
  deltaPoints: 10,
  statusText: i === 0 ? "Alive" : "✕ No title",
  oddsDisplay: i === 0 ? "50%" : "<1%",
}));

const baseView: CardView = {
  season: 2026,
  asOfRound: 16,
  scenarioName: "Norris Win All Remaining Sessions",
  rows: mockRows,
  hasOdds: true,
};

function verifyBounds(commands: DrawCommand[], maxWidth: number, maxHeight: number) {
  for (const cmd of commands) {
    if (cmd.type === "rect") {
      expect(cmd.x).toBeGreaterThanOrEqual(0);
      expect(cmd.y).toBeGreaterThanOrEqual(0);
      expect(cmd.x + cmd.width).toBeLessThanOrEqual(maxWidth);
      expect(cmd.y + cmd.height).toBeLessThanOrEqual(maxHeight);
    } else if (cmd.type === "line") {
      expect(cmd.x1).toBeGreaterThanOrEqual(0);
      expect(cmd.x1).toBeLessThanOrEqual(maxWidth);
      expect(cmd.x2).toBeGreaterThanOrEqual(0);
      expect(cmd.x2).toBeLessThanOrEqual(maxWidth);
      expect(cmd.y1).toBeGreaterThanOrEqual(0);
      expect(cmd.y1).toBeLessThanOrEqual(maxHeight);
      expect(cmd.y2).toBeGreaterThanOrEqual(0);
      expect(cmd.y2).toBeLessThanOrEqual(maxHeight);
    } else if (cmd.type === "text") {
      expect(cmd.x).toBeGreaterThanOrEqual(0);
      expect(cmd.x).toBeLessThanOrEqual(maxWidth);
      expect(cmd.y).toBeGreaterThanOrEqual(0);
      expect(cmd.y).toBeLessThanOrEqual(maxHeight);
    }
  }
}

describe("web/viewModel/card: standings card layout", () => {
  describe("bounds and positioning", () => {
    test("every command stays inside card for feed size (1080x1350) in both dark and light themes", () => {
      for (const theme of ["dark", "light"] as const) {
        const commands = buildCard(baseView, "feed", theme);
        expect(commands.length).toBeGreaterThan(10);
        verifyBounds(commands, 1080, 1350);
      }
    });

    test("every command stays inside card for wide size (1920x1080) in both dark and light themes", () => {
      for (const theme of ["dark", "light"] as const) {
        const commands = buildCard(baseView, "wide", theme);
        expect(commands.length).toBeGreaterThan(10);
        verifyBounds(commands, 1920, 1080);
      }
    });
  });

  describe("header and labels", () => {
    test("includes brand, season, round, and scenario name", () => {
      const commands = buildCard(baseView, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c) => (c as any).text);

      expect(texts).toContain("TYHAD");
      expect(texts).toContain("@tyhad_");
      expect(texts).toContain("to the flag by Tyhad | F1 Watchalong");
      expect(texts.some((t) => t.includes("Season 2026") && t.includes("Round 16"))).toBe(true);
      expect(texts.some((t) => t.includes("Norris Win All"))).toBe(true);
    });
  });

  describe("credit line", () => {
    const credit = (size: "feed" | "wide", theme: "dark" | "light" = "dark") =>
      buildCard(baseView, size, theme).find(
        (c): c is Extract<DrawCommand, { type: "text" }> =>
          c.type === "text" && c.text === "to the flag by Tyhad | F1 Watchalong",
      )!;

    test("the name is brighter/stronger than the lead-in, both from tokens", () => {
      for (const size of ["feed", "wide"] as const) {
        const runsDark = credit(size, "dark").runs!;
        expect(runsDark.map((r) => r.text)).toEqual([CREDIT_LEAD, CREDIT_NAME]);
        expect(runsDark[0]!.fill).toBe("var(--ty-ink-secondary)");
        expect(runsDark[1]!.fill).toBe("var(--ty-ink-primary)");

        const runsLight = credit(size, "light").runs!;
        expect(runsLight[0]!.fill).toBe("var(--ty-light-ink-secondary)");
        expect(runsLight[1]!.fill).toBe("var(--ty-light-ink-primary)");
      }
    });

    test("the runs joined are the whole line, and the line is aligned in the editorial footer", () => {
      const line = credit("feed");
      expect(line.runs!.map((r) => r.text).join("")).toBe(line.text);
      expect(line.align).toBe("left");
      expect(line.x).toBe(64);
    });

    test("runsStartX aligns the whole line", () => {
      expect(runsStartX("left", 100, 40)).toBe(100);
      expect(runsStartX("center", 100, 40)).toBe(80);
      expect(runsStartX("right", 100, 40)).toBe(60);
    });
  });

  describe("odds display and label", () => {
    test("displays 'Model estimate' and odds values when hasOdds is true", () => {
      const commands = buildCard({ ...baseView, hasOdds: true }, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c) => (c as any).text);

      expect(texts.some((t) => t.includes("Model estimate"))).toBe(true);
      expect(texts).toContain(">99%");
      expect(texts).toContain("<1%");
    });

    test("does not display 'Model estimate' when hasOdds is false", () => {
      const commands = buildCard({ ...baseView, hasOdds: false }, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c) => (c as any).text);

      expect(texts.some((t) => t.includes("Model estimate"))).toBe(false);
      expect(texts).not.toContain(">99%");
    });
  });

  describe("no-title mark", () => {
    const statusCommands = (view: CardView, theme: "dark" | "light" = "dark") =>
      buildCard(view, "feed", theme).filter(
        (c): c is Extract<DrawCommand, { type: "text" }> => c.type === "text" && /Clinched|Alive|No title/.test(c.text),
      );

    test("a driver who cannot win the title shows '✕ No title'", () => {
      const texts = statusCommands(baseView).map((c) => c.text);
      expect(texts).toContain("✕ No title");
      expect(texts).not.toContain("Eliminated");
    });

    test("it is drawn in muted ink, never in red (DESIGN.md: no-title is not an alarm)", () => {
      const cmd = statusCommands(baseView).find((c) => c.text === "✕ No title");
      expect(cmd?.fill).toBe("var(--ty-ink-muted)");
      expect(cmd?.fill).not.toContain("red");
    });

    test("the other tags keep their colors", () => {
      const fills = Object.fromEntries(statusCommands(baseView).map((c) => [c.text, c.fill]));
      expect(fills["Clinched"]).toBe("var(--ty-flag-purple)");
      expect(fills["Alive"]).toBe("var(--ty-flag-clear)");
    });

    test("nothing on the card is a strike-through (the draw commands have no such command)", () => {
      for (const size of ["feed", "wide"] as const) {
        const types = new Set(buildCard(baseView, size).map((c) => c.type));
        expect([...types].sort()).toEqual(["grain", "line", "path", "radialGlow", "rect", "text"]);
        // the only lines are the table header divider and footer hairline, neither of which crosses a row
        const lines = buildCard(baseView, size).filter((c) => c.type === "line");
        expect(lines).toHaveLength(2);
      }
    });

    test("background micro-grain dithering (2.5%–3%) sits directly after background/glow and before cards and text", () => {
      for (const theme of ["dark", "light"] as const) {
        const commands = buildCard(baseView, "feed", theme);
        const grainIndex = commands.findIndex((c) => c.type === "grain");
        const firstTextIndex = commands.findIndex((c) => c.type === "text");
        expect(grainIndex).toBe(theme === "dark" ? 2 : 1);
        expect(grainIndex).toBeLessThan(firstTextIndex);
        const grain = commands[grainIndex] as Extract<DrawCommand, { type: "grain" }>;
        expect(grain.intensity).toBeGreaterThanOrEqual(0.025);
        expect(grain.intensity).toBeLessThanOrEqual(0.03);
      }
    });
  });

  describe("title info hidden (Off, or Auto while nobody is out)", () => {
    const texts = (view: CardView, size: "feed" | "wide" = "feed") =>
      buildCard(view, size).filter((c): c is Extract<DrawCommand, { type: "text" }> => c.type === "text");
    const hidden: CardView = { ...baseView, showTitleInfo: false };

    test("no STATUS header and no status text on any row", () => {
      for (const size of ["feed", "wide"] as const) {
        const all = texts(hidden, size).map((c) => c.text);
        expect(all).not.toContain("STATUS");
        expect(all).not.toContain("BEST");
        for (const status of ["Clinched", "Alive", "Long shot", "✕ No title"]) expect(all).not.toContain(status);
      }
    });

    test("rank, driver, points and the change column stay", () => {
      for (const size of ["feed", "wide"] as const) {
        const all = texts(hidden, size).map((c) => c.text);
        for (const header of ["#", "DRIVER", "POINTS", "+/-"]) expect(all).toContain(header);
        expect(all).toContain("VER · Max VERSTAPPEN");
        expect(all).toContain("412 → 437");
        expect(all).toContain("+25");
      }
    });

    test("the odds column stays when there are odds", () => {
      const all = texts({ ...hidden, hasOdds: true }).map((c) => c.text);
      expect(all).toContain("ODDS");
      expect(all).toContain(">99%");
    });

    test("shown by default: a view without the flag draws the status column as before", () => {
      const all = texts(baseView).map((c) => c.text);
      expect(all).toContain("STATUS");
      expect(all).toContain("BEST");
      expect(all).toContain("Clinched");
      expect(texts({ ...baseView, showTitleInfo: true }).map((c) => c.text)).toContain("STATUS");
    });

    test("only the title info texts and status pills are gone: the same commands otherwise", () => {
      const withInfo = buildCard({ ...baseView, showTitleInfo: true }, "feed");
      const without = buildCard(hidden, "feed");
      const statusTexts = new Set(["STATUS", "BEST", "Clinched", "Alive", "Long shot", "✕ No title"]);
      const stripped = withInfo.filter(
        (c) =>
          !(c.type === "text" && (statusTexts.has(c.text) || c.x === 755)) &&
          !(c.type === "rect" && c.x === 804),
      );
      expect(without).toEqual(stripped);
    });
  });

  describe("truncation", () => {
    test("truncates long driver names so they do not overflow", () => {
      const commands = buildCard(baseView, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c) => (c as any).text);

      const albonText = texts.find((t) => t.includes("ALB"));
      expect(albonText).toBeDefined();
      expect(albonText).toContain("…");
      expect(albonText!.length).toBeLessThan(35);
    });

    test("limits row count when given many drivers", () => {
      const commands = buildCard({ ...baseView, rows: manyRows }, "feed");
      const rankTexts = commands
        .filter((c) => c.type === "text" && (c as any).align === "right")
        .map((c) => (c as any).text);

      expect(rankTexts).toContain("1");
      expect(rankTexts).toContain("10");
      expect(rankTexts).not.toContain("25");
    });
  });

  describe("right-aligned numerals", () => {
    test("points and delta numerals are right-aligned", () => {
      const commands = buildCard(baseView, "feed");
      const rightAlignedTexts = commands
        .filter((c) => c.type === "text" && (c as any).align === "right")
        .map((c) => (c as any).text);

      expect(rightAlignedTexts.some((t) => t.includes("412 → 437"))).toBe(true);
      expect(rightAlignedTexts.some((t) => t.includes("+25"))).toBe(true);
    });
  });

  describe("security: no secrets in card commands", () => {
    test("does not leak tokens, localhost, or file paths", () => {
      const commands = buildCard(baseView, "wide");
      for (const cmd of commands) {
        if (cmd.type === "text") {
          expect(cmd.text).not.toContain("token");
          expect(cmd.text).not.toContain("127.0.0.1");
          expect(cmd.text).not.toContain("localhost");
          expect(cmd.text).not.toContain("/api/");
          expect(cmd.text).not.toContain(".sqlite");
        }
      }
    });
  });

  describe("driver name formatting (Point 6)", () => {
    test("formats 3-word name to word before surname (capitalized) + surname (uppercase)", () => {
      expect(formatCardDriverName("Andrea Kimi Antonelli")).toBe("Kimi ANTONELLI");
    });

    test("formats 2-word name to first name (capitalized) + surname (uppercase)", () => {
      expect(formatCardDriverName("Max Verstappen")).toBe("Max VERSTAPPEN");
      expect(formatCardDriverName("Lando Norris")).toBe("Lando NORRIS");
      expect(formatCardDriverName("Lewis Hamilton")).toBe("Lewis HAMILTON");
    });

    test("formats single word to uppercase", () => {
      expect(formatCardDriverName("Verstappen")).toBe("VERSTAPPEN");
    });

    test("handles empty string", () => {
      expect(formatCardDriverName("")).toBe("");
      expect(formatCardDriverName("   ")).toBe("");
    });
  });

  describe("WCC card export (Point 1)", () => {
    const wccView: CardView = {
      season: 2026,
      asOfRound: 16,
      scenarioName: "Base",
      tab: "wcc",
      rows: [
        {
          rank: 1,
          driverCode: "McLaren",
          constructorId: "mclaren",
          currentPoints: 500,
          projectedPoints: 500,
          deltaPoints: 0,
          statusText: "Alive",
          oddsDisplay: "75%",
          bestText: "P1",
        },
        {
          rank: 2,
          driverCode: "Ferrari",
          constructorId: "ferrari",
          currentPoints: 470,
          projectedPoints: 495,
          deltaPoints: 25,
          statusText: "Alive",
          oddsDisplay: "25%",
          bestText: "P1",
        },
      ],
      hasOdds: true,
      showTitleInfo: true,
    };

    test("header says CONSTRUCTOR instead of DRIVER", () => {
      const texts = buildCard(wccView, "feed").filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts).toContain("CONSTRUCTOR");
      expect(texts).not.toContain("DRIVER");
    });

    test("headline includes CONSTRUCTORS", () => {
      const texts = buildCard(wccView, "feed").filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts.some((t) => t.includes("CONSTRUCTORS"))).toBe(true);
    });

    test("constructor rows display team name without driver code prefix", () => {
      const texts = buildCard(wccView, "feed").filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts).toContain("McLaren");
      expect(texts).toContain("Ferrari");
    });
  });

  describe("Best column (Point 2)", () => {
    test("BEST column header and row values appear when showTitleInfo is true", () => {
      const commands = buildCard({ ...baseView, showTitleInfo: true }, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts).toContain("BEST");
      expect(texts).toContain("P1");
      expect(texts).toContain("P10");
    });

    test("BEST column header is absent when showTitleInfo is false", () => {
      const commands = buildCard({ ...baseView, showTitleInfo: false }, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts).not.toContain("BEST");
    });
  });

  describe("row count choices (Point 3)", () => {
    test("rowLimit '10' limits rows to 10", () => {
      const commands = buildCard({ ...baseView, rows: manyRows, rowLimit: "10" }, "feed");
      const rankTexts = commands
        .filter((c) => c.type === "text" && (c as any).align === "right")
        .map((c: any) => c.text);
      expect(rankTexts).toContain("1");
      expect(rankTexts).toContain("10");
      expect(rankTexts).not.toContain("11");
    });

    test("rowLimit '12' limits rows to 12", () => {
      const commands = buildCard({ ...baseView, rows: manyRows, rowLimit: "12" }, "feed");
      const rankTexts = commands
        .filter((c) => c.type === "text" && (c as any).align === "right")
        .map((c: any) => c.text);
      expect(rankTexts).toContain("1");
      expect(rankTexts).toContain("12");
      expect(rankTexts).not.toContain("13");
    });

    test("positionRange filters rows to custom range, e.g. P3-P15", () => {
      const commands = buildCard(
        { ...baseView, rows: manyRows, positionRange: { from: 3, to: 15 } },
        "feed",
      );
      const rankTexts = commands
        .filter((c) => c.type === "text" && (c as any).align === "right")
        .map((c: any) => c.text);
      expect(rankTexts).not.toContain("1");
      expect(rankTexts).not.toContain("2");
      expect(rankTexts).toContain("3");
      expect(rankTexts).toContain("15");
      expect(rankTexts).not.toContain("16");
      verifyBounds(commands, 1080, 1350);
    });
  });

  describe("simulation mode header", () => {
    test("displays Simulation to Round when in simulation mode", () => {
      const commands = buildCard(
        { ...baseView, isSimulation: true, simulationRound: 24 },
        "feed",
      );
      const texts = commands.filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts.some((t) => t.includes("Simulation to Round 24"))).toBe(true);
    });
  });

  describe("dynamic row scaling for small lists", () => {
    test("scales row font and height when few rows are exported", () => {
      const fewRowsCommands = buildCard(
        { ...baseView, rows: mockRows.slice(0, 3) },
        "feed",
      );
      verifyBounds(fewRowsCommands, 1080, 1350);
      const rankCmd = fewRowsCommands.find(
        (c) => c.type === "text" && (c as any).text === "1",
      );
      expect(rankCmd).toBeDefined();
      if (rankCmd && rankCmd.type === "text") {
        const match = rankCmd.font.match(/(\d+)px/);
        expect(match).toBeDefined();
        expect(Number(match![1])).toBeGreaterThan(20);
      }
    });
  });

  describe("points display when unchanged (Point 4)", () => {
    test("displays only projected points when points are unchanged", () => {
      const commands = buildCard(baseView, "feed");
      const texts = commands.filter((c) => c.type === "text").map((c: any) => c.text);
      expect(texts).toContain("70");
      expect(texts).not.toContain("70 → 70");
      expect(texts).toContain("412 → 437");
    });
  });
});