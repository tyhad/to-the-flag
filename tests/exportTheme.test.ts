/**
 * Tests for the Dark / Light export theme view-model and ExportThemeSwitch component.
 */
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExportThemeSwitch } from "../web/components/ExportThemeSwitch";
import { EXPORT_THEMES, parseExportTheme, themeFilenameSuffix } from "../web/viewModel/exportTheme";
import { nextRadioOption } from "../web/viewModel/radio";

describe("exportTheme view-model", () => {
  test("parses stored theme safely, defaulting to dark", () => {
    expect(parseExportTheme("dark")).toBe("dark");
    expect(parseExportTheme("light")).toBe("light");
    expect(parseExportTheme(null)).toBe("dark");
    expect(parseExportTheme(undefined)).toBe("dark");
    expect(parseExportTheme("invalid")).toBe("dark");
  });

  test("keyboard navigation moves between Dark and Light with arrows, Home and End", () => {
    expect(nextRadioOption(EXPORT_THEMES, "dark", "ArrowRight")).toBe("light");
    expect(nextRadioOption(EXPORT_THEMES, "light", "ArrowRight")).toBe("dark");
    expect(nextRadioOption(EXPORT_THEMES, "dark", "ArrowLeft")).toBe("light");
    expect(nextRadioOption(EXPORT_THEMES, "light", "ArrowUp")).toBe("dark");
    expect(nextRadioOption(EXPORT_THEMES, "dark", "ArrowDown")).toBe("light");
    expect(nextRadioOption(EXPORT_THEMES, "light", "Home")).toBe("dark");
    expect(nextRadioOption(EXPORT_THEMES, "dark", "End")).toBe("light");
    expect(nextRadioOption(EXPORT_THEMES, "dark", "Enter")).toBeNull();
  });

  test("adds -light suffix only for light mode filenames", () => {
    expect(themeFilenameSuffix("dark")).toBe("");
    expect(themeFilenameSuffix("light")).toBe("-light");
  });

  test("exports both themes in order", () => {
    expect(EXPORT_THEMES).toEqual(["dark", "light"]);
  });
});

describe("ExportThemeSwitch", () => {
  test("renders accessible radiogroup with selected radio checked and roving tabIndex", () => {
    const darkHtml = renderToStaticMarkup(createElement(ExportThemeSwitch, { theme: "dark", onChange: () => {} }));
    expect(darkHtml).toContain('role="radiogroup"');
    expect(darkHtml).toContain('aria-label="Export card theme"');
    expect(darkHtml).toContain('role="radio" aria-checked="true" tabindex="0"');
    expect(darkHtml).toContain('role="radio" aria-checked="false" tabindex="-1"');
    expect(darkHtml).toContain(">Dark</button>");
    expect(darkHtml).toContain(">Light</button>");

    const lightHtml = renderToStaticMarkup(createElement(ExportThemeSwitch, { theme: "light", onChange: () => {} }));
    expect(lightHtml).toMatch(/aria-checked="false"[^>]*>Dark</);
    expect(lightHtml).toMatch(/aria-checked="true"[^>]*>Light</);
  });
});
