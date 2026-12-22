# AGENTS.md

## What this is
To the Flag (working name): a what-if tool for F1 title fights. The owner sets results for the
remaining sessions and sees the final WDC table, the paths to the title, and model odds.
It also serves JSON feeds to the owner's streaming overlay (LiveOverlay Studio, port 3000).
Personal, local-first tool: no accounts, no hosting.

## Current status
Phases 0 (data, in the separate `F1GStats` repo), 1 (engine), 2 (API, web UI, overlay feed) and 3 (Monte Carlo odds: the "Likely?" tab, `/api/feed/odds`, the backtest and the model card) are done.
Phase 4 (model v2: history data, calibration, grid signal) is done (`docs/PHASE_4.md`, results in `docs/MODEL.md`). v2 defaults include the grid (`gridWeight` 1, `qualifyingNoise` 2); v1 and v2 without the grid stay reproducible with parameters.
Phase 5 (WCC Path Solver) is done (`docs/PHASE_5.md`): team status and path in the engine, `bun run check` for teams, `/api/feed/team-status` and `/api/feed/team-path/:team`, status tags in the WCC table, and a Constructors view in "Possible?".
Phase 6 (access and ops: LAN mode, write token, refresh, new-data notice, PNG export) is done (`docs/PHASE_6.md`).
Phase 7 (standings and positions: the `✕ No title` marker, the Best column, the "Title info" switch (Auto, On, Off), best places in the CLI and feed, F1GStats V5 and V6 hardening) is done (`docs/PHASE_7.md`); its optional Step 8 (position probabilities) was not built.
Phase 8 (race weekend: a manual starting grid that overrides the data grid for the next race, grid source tags and an OpenF1 notice, the "Race" tab with the race forecast, the starting-grid PNG, CSV and JSON export, `/api/feed/grid` and `/api/feed/race-forecast`, and F1GStats saying "no grid yet" as `[INFO]`) is done (`docs/PHASE_8.md`; the PNG cards are in `docs/EXPORT.md`).
Phase 9 (model v3 for the points chance and expected finish) is done (`docs/PHASE_9.md`): two candidate fixes were evaluated and rejected, so the model stays v2 and the race forecast keeps its "indicative" note (`docs/MODEL.md`, "Model v3").
Phase 10 (release V1.0: season edge states, the write-host allowlist, scenario export and import, credits, the rollover guide, screenshots, a rehearsal; see docs/PHASE_10.md and docs/REHEARSAL.md) is done and released as 1.0.0 in both repositories, tagged v1.0.0.
Phase 11 (multi-season prior, the last phase on the roadmap) is done (`docs/PHASE_11.md`): the carryover is in the engine and the evaluation ran, but no candidate passed D64, so the model stays v2, the runtime and UI steps were not built, and the project is now in maintenance (`docs/SEASON_ROLLOVER.md`).
Phase 12 (Weekend pre-race & post-race analysis, merging FastF1 into F1GStats + to-the-flag; `docs/MERGE_FASTF1.md`, `docs/PHASE_12.md`, `docs/STRATEGY.md`) adds the optional read-only `f1gstats-sessions.sqlite` loader, memoized `/api/weekend/*` routes (including `/api/weekend/:sessionKey/race`, `/api/weekend/season/:season/h2h`, and `/api/weekend/season/:season/standings`), dual `bun run refresh`, pure TS engine (`laps`, `longRun`, `degradation`, `qualifying`, `pitLoss`, `strategy`, `raceAnalysis` with `computeRaceStintRegression`, `weather`, `seasonH2h`, `standingsTrend`), custom SVG charts (including draggable/keyboard `LineChart` regression handles), `--color-tyre-*` tokens, the `Title fight | Weekend` switcher (`Practice | Qualifying | Strategy | Race | Season`), swappable Race charts (`Primary chart` / `Expand ↑`), `StrategyComparisonCard` (in-place on `Race` + auto on `Strategy`), collapsible `Rounds` rail, and action-driven UI animations (`web/motion.ts`, `Collapsible`, sliding `Tabs` pill). T4 calibration adds cool-down capping, contiguous/tiered long-run selection, Theil-Sen regression, paired within-(driver/team, session) offsets, empirical shrinkage, and piecewise thermal wear (`H=14`, `0.5×`) validated in `docs/STRATEGY.md`. Blok 1 adds post-session `Race`/`Sprint` analysis (free OpenF1 post-session only; no live polling). Blok 2 adds session `WeatherStrip` cards and the `Season` tab (`Head-to-Head | Standings trend`) purely from `f1gstats-sessions.sqlite`.

## Read first, in this order
1. `SPEC.md`: product, domain rules, data contract, phases, decisions.
2. `DESIGN.md`: visual rules and tokens.
3. `docs/PHASE_2.md` and `docs/PHASE_1.md` describe the finished web UI, feed and engine; read them for behavior and limits. `docs/FEED.md` documents the overlay feed.
4. `docs/PHASE_3.md` (the odds task list, as built) and `docs/MODEL.md` (the model card: parameters, backtest results, limits). Read `docs/MODEL.md` before changing anything in the odds model.
5. `docs/PHASE_4.md`: the model v2 task list, including the evaluation protocol and the adoption rule.
6. `docs/PHASE_5.md`: the WCC Path Solver task list, as built.
7. `docs/PHASE_6.md`: the access and ops task list.
8. `docs/PHASE_7.md`: the standings and positions task list, as built.
9. `docs/PHASE_8.md`: the race weekend task list.
10. `docs/EXPORT.md`: the PNG card (how it is built, its rules, and the steps to add content). Read it before touching the export.
11. `docs/PHASE_11.md`: the multi-season prior task list and D61 to D65. Read it (and the Phase 11 section of `docs/MODEL.md`) before touching `priorCarryover` or the carryover evaluation.
12. `docs/MERGE_FASTF1.md`, `docs/PHASE_12.md`, and `docs/STRATEGY.md`: the FastF1 → F1GStats + to-the-flag merge roadmap, Phase 12 Weekend workspace architecture, and pre-race strategy model card (with 2026 calibration and backtest).

If code and documents disagree, follow the documents and ask the owner.

## Stack and commands (from Phase 1)
Bun + TypeScript, Elysia (API), Tailwind v4 (web), `bun:sqlite`.
Phase 1 must provide these scripts with exactly these names:
- `bun install`
- `bun run dev`
- `bun test`
- `bun run typecheck`
- `bun run check`: prints season status (with the best place of each entry) and paths (drivers and constructors) from the real data file; `-- --driver CODE` and `-- --team ID` pick one
- `bun run build`: bundles the web UI into `dist/` (the page and the odds worker, `dist/oddsWorker.js`)
- `bun run start`: serves the built UI and API
- `bun run refresh`: runs the F1GStats fetch to update local data
- `bun run backtest`: walk-forward test of the odds model (`scripts/backtest.ts`); rerun it after any change to the model and update `docs/MODEL.md`. `-- --grid-weight 0` gives the numbers without the grid
- `bun run calibrate`: the multi-season protocol (D30); needs the history files in `../F1GStats/history`, not in git. `-- --grid-signal`, `-- --qualifying-noise` or `-- --carryover` run only those parts
- `bun run title-check`: the what-if sensitivity table and, with the history files, the title odds against the real champions

## Planned layout
- `engine/`: pure functions (points, standings, countback, Path Solver for drivers and for teams (`teams`, `teamStatus`, `teamSolver`), Monte Carlo odds: `strength`, `simulate`, `odds`, `rng`, and Phase 12 weekend analysis: `weekendTypes`, `laps`, `longRun`, `degradation`, `qualifying`, `pitLoss`, `strategy`, `raceAnalysis`, `weather`, `seasonH2h`, `standingsTrend`)
- `data/`: read-only loaders for `f1gstats.sqlite` (`loadSeason.ts`) and optional `f1gstats-sessions.sqlite` (`loadSessions.ts`) — the only place besides `scripts/` that touches the database
- `scripts/`: CLI tools (`check.ts`, `exportFixture.ts`, `addClassified.ts`, `backtest.ts`, `calibrate.ts`, `titleCheck.ts`, `strategyBacktest.ts`)
- `api/`: Elysia routes, including `/api/feed/*` for the overlay and `/api/weekend/*` for Weekend analysis
- `web/`: what-if UI (`components/`, `components/weekend/`, `components/charts/` custom SVGs, `viewModel/` for testable logic including `chart.ts` and `weekend.ts`, hooks including `useWeekend.ts`, and `oddsWorker.ts`, which is bundled as its own file)
- `shared/`: small pure helpers used by both server and browser (scenario share codec)
- `tests/fixtures/`: small hand-made season data for rule tests

## Hard rules
- `engine/` is pure: no imports from Elysia, the DOM, `fs`, or `bun:sqlite`; plain data in, plain data out. Only `data/` and `scripts/` read files or the database.
- Never write to `f1gstats.sqlite`. Open it read-only. Scenarios go in `to-the-flag.sqlite`.
- Check `meta.schema_version >= 2` when opening the data file; refuse to run otherwise.
- Never hardcode round count, driver count, sprint weekends, or team colors. Derive from data.
- Use only tokens from `DESIGN.md`. No raw hex in components. Fonts are self-hosted.
- Team colors come only from `teamColor()` in `web/theme/teams.ts`. Never type a team hex anywhere else.
- No strike-through anywhere in the UI or the PNG card; "no title" is the `✕ No title` tag.
- "Best" is a points-ceiling floor. Label it "on points alone" and never present it as a promise.
- A starting grid that comes from the qualifying order must always be labeled as such ("may differ from the real grid"); never present it as the official grid.
- "Possible?" (no model) and "Likely?" (Monte Carlo) stay visually separate.
- Never show 0% or 100% from simulation; show `<1%` / `>99%`. Label simulated numbers "Model estimate". The one exception is a complete season (no session left, `OddsResult.final`): the odds are exact, so the champion shows `100%`, labeled "Final", and nothing is simulated.
- Model changes need evidence: follow the protocol and adoption rule in `docs/PHASE_4.md`, never tune on the 2026 season before the confirmation run, and record every result in `docs/MODEL.md`.
- Odds code lives in flat files in `engine/`, uses only the seeded `createRng` (never `Math.random`), and formats every probability through `formatProbability`.
- `PORT` (default 3100) and `HOST` (default 127.0.0.1) come from env. Never hardcode `localhost` in URLs.
- The browser never touches SQLite. It gets one `SeasonState` from `/api/season` and runs the engine locally.
- The web UI makes no external network requests; fonts and assets are bundled.
- No secrets in the repo. Do not commit `.sqlite` files or `.env`.
- Anything added to the PNG card follows `docs/EXPORT.md`: layout stays pure in `web/viewModel/card.ts`, the numbers come from the table view-model, colors are tokens, and `docs/EXPORT.md` and the README export list are updated in the same commit.

## How to work
- One phase at a time, in the order given in `SPEC.md`. Do not add features from later phases.
- Write the rule tests (points tables, shortened races, countback) before the engine code.
- Small commits with clear messages. Run `bun test` and `bun run typecheck` before saying "done".
- Tests must not depend on `../F1GStats/f1gstats.sqlite`. Build databases with `tests/dbHelpers.ts` (`buildDb`, or `buildFixtureDb` for the Round 16 season).
- A test that opens a scenario database (`ttfDbPath`) uses its own file per test (see `tests/oddsFeed.test.ts`). The owner works on Windows, where an open SQLite file cannot be deleted, so a shared file leaks one test's scenarios into the next.
- Logic that can be tested without a browser goes in `web/viewModel/` or `engine/`, with tests; components stay thin. For anything visual, say what was checked in a real browser and what was not.
- If a model default changes, say why in `docs/MODEL.md` and update the tests that pin it (`tests/strength.test.ts`, `tests/simulate.test.ts`, the golden snapshot in `tests/odds.test.ts`).
- If a rule is ambiguous, ask the owner instead of guessing.