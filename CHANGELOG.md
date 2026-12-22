# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Phase 12 (Weekend pre-race analysis): konsolidasi fitur pre-race dari dashboard `FastF1` ke workspace **Weekend** (`Title fight | Weekend` switcher, `?mode=weekend`):
  - **T1**: konfigurasi opsional `F1GSTATS_SESSIONS_DB`, loader read-only `data/loadSessions.ts`, endpoint memoized `/api/weekend`, `/api/weekend/:sessionKey/practice`, `/api/weekend/:sessionKey/qualifying`, `/api/weekend/round/:round/strategy`, serta `bun run refresh` ganda (`--standings-only`, `--sessions-only`).
  - **T2**: engine TypeScript murni (`laps`, `longRun` dengan koreksi fuel per sirkuit, `degradation`, `qualifying`, `pitLoss`, `strategy`), skrip `scripts/strategyBacktest.ts`, dan model card `docs/STRATEGY.md`. Model odds tidak berubah.
  - **T3**: token ban `--color-tyre-*` di `DESIGN.md`/`web/styles/theme.css`, `teamColorByName`, chart SVG buatan sendiri (`web/viewModel/chart.ts` + `web/components/charts/`), serta panel Practice, Qualifying, dan Strategy (`web/components/weekend/`). Dokumentasi: `docs/PHASE_12.md` dan `docs/MERGE_FASTF1.md`.
  - **T4**: perbaikan anomali pace compound dan kalibrasi strategi pre-race 2026: batas atas *cool-down* & lantai lap parsial korup di `engine/laps.ts`, ekstraksi long-run kontinu & bertingkat (`>=7L` prioritas / `>=5L` fallback) di `engine/longRun.ts`, regresi Theil-Sen + offset berpasangan intra-(driver/tim, sesi) + *empirical shrinkage* (`n/(n+2)`) di `engine/degradation.ts`, serta kurva keausan pasca-termal (`H=14`, `0.5×`) di `engine/strategy.ts`. Hasil 2026 (`scripts/strategyBacktest.ts`): `HARD < SOFT` 11/20 → 1/16, `MEDIUM < SOFT` 14/20 → 1/16, bias degradasi FP vs Race +0.44 → +0.056 s/lap, akurasi jumlah stop 7/20 → 11/20, median error lap pit pertama 9.0 → 5.0 lap (`docs/STRATEGY.md`).
  - **Blok 1 (Race Analysis & Post-Race Strategy)**: tab `Race` baru di dalam workspace `Weekend` (`Practice | Qualifying | Strategy | Race`, tidak mengganti tab `Race` di `Title fight`) khusus data pasca-sesi OpenF1 free tier (tanpa login F1TV/live polling). Menambah `engine/raceAnalysis.ts`, route memoized `GET /api/weekend/:sessionKey/race` (lookup `starting_grid` dari `Qualifying`/`Sprint Qualifying`), ekstensi pita SC/VSC/RED, garis putus-putus rekan setim, serta hover crosshair + floating tooltip per lap pada `LineChart` (`findLineHoverSnapshot`), tooltip detail `StintBar`, dan `RacePanel` dengan klasifikasi, position chart, lap time (`Clean laps` / `All laps`), gap to leader (`invertY`), fastest laps, serta bar stint/pit aktual dengan tombol cepat *"Compare with pre-race estimate →"*.
  - **Blok 2 (Weather Cards, Season Head-to-Head & Standings Trend)**: menambah engine murni `engine/weather.ts` (ringkasan suhu udara/trek min/median/max/delta, kelembapan, tekanan, angin dengan rata-rata arah sirkular, dan status `dry`/`mixed`/`wet`), `engine/seasonH2h.ts` (deteksi rekan setim + swap tengah musim, komparator 2 pembalap bebas, gap kualifikasi fase tertinggi bersama `Q3 → Q2 → Q1` dalam detik & `%` median/mean, duel `Race`/`Sprint`/`Sprint Qualifying` terpisah), dan `engine/standingsTrend.ts` (progresi kumulatif WDC/WCC dengan F1 countback `compareStanding`). Menambah `loadSeasonOverviewData` (khusus sesi kompetitif), field `weather` pada `GET /api/weekend/:sessionKey/{practice,qualifying,race}`, route memoized `GET /api/weekend/season/:season/h2h` dan `GET /api/weekend/season/:season/standings`, opsi `sortTooltipDescending` di `LineChart`, komponen `WeatherStrip` di 3 panel sesi, dan tab ke-5 `Season` (`Head-to-Head | Standings trend`). Paritas poin WDC 2026 terverifikasi `0` selisih terhadap `f1gstats.sqlite`.
  - **RacePanel layout & estimated fuel/weight trendline**: menukar `Lap time progression` ke posisi full-width di atas (`Position progression` & `Gap to leader` berdampingan di bawah), menambah `buildRaceFuelProfile` (`768 kg` dry mass regulasi 2026, scaling proporsional untuk `Sprint` dari jarak GP sirkuit), serta overlay garis referensi `Est. fuel line` (toggle On/Off, ditandai `model estimate` lengkap dengan estimasi `kg` bobot mobil & sisa bensin per lap pada hover tooltip).
  - **RacePanel swappable charts, draggable stint regression & real strategy comparison**: ketiga chart progresi (`Lap time progression`, `Position progression`, `Gap to leader`) kini bisa bertukar posisi di slot penuh atas lewat switcher `Primary chart` maupun tombol `Expand ↑`. Menambah `computeRaceStintRegression` di `engine/raceAnalysis.ts`, toggle **`Stint trend`** dengan *drag-and-drop* / keyboard slider handle pada titik awal–akhir tiap stint di `LineChart` (menghitung ulang `Avg time` & `avg delta/lap` secara *real-time* dalam batas lap bersih stint, penanda *edited* sage + reset per stint/semua). Menambah komponen `StrategyComparisonCard` dan `buildStrategyComparison` sehingga tombol *"Compare with pre-race estimate"* menampilkan perbandingan nyata *Pre-race estimate vs actual race* (pit loss, stop count, urutan compound, overlay kotak *predicted pit window* di atas `StintBar` Top-5, dan tabel degradasi FP vs Race) secara *in-place* di tab `Race` serta otomatis di tab `Strategy` bila data `Race` tersedia.
  - **Action-driven layout & transition animations (`DESIGN.md` §7)**: menambah kurva timing-tower (`--ease-out-expo`, `--ease-timing`, `160–260 ms`) di `theme.css`, `useLayoutFlip` (2D FLIP untuk tukar posisi 3 chart di `RacePanel`), `useViewReveal` + `tabDirection` (transisi panel searah tanpa animasi saat load awal), komponen akordeon `Collapsible` (CSS Grid `0fr ↔ 1fr` + `inert` saat menutup, dipakai pada `StrategyComparisonCard`, strip `Stint trend`, `PositionPicker` di `SessionCard`, dan form/Compare bar di `ScenarioStrip`), *sliding active pill* di `Tabs.tsx`, animasi buka/tutup halus side panel `Sessions` & `Analysis` (`Title fight`) serta tombol toggle **`Rounds`** baru di `Weekend`, transisi `Title fight ↔ Weekend`, dan fade/scale `TokenDialog`. Semua otomatis instan saat `prefers-reduced-motion: reduce`.
  - **Q9 (Pensiun & arsip `FastF1`)**: mengarsipkan kode sumber dan aset `FastF1` (23 file / 214.59 KB, tanpa `venv/`, `cache/`, `cache_openf1/`, `derived/`) ke `FastF1-archive-2026-12-22.zip`, menghapus folder `FastF1`, membersihkan sisa dependensi `fastf1` di `F1GStats/venv`, serta menutup status konsolidasi di `docs/MERGE_FASTF1.md` dan `docs/PHASE_12.md`.
- A podium picture in the Race tab: pick P1, P2 and P3 for a prediction or a race result and export a 1080×1080
  PNG. Nothing is saved.

### Changed

- Phase 11: the multi-season prior (the carryover) was evaluated under D64 and rejected; the engine
  parameters stay with a default of 0, so the app behaves as in 1.0.0 (`docs/MODEL.md`).

## [1.0.0] - 2026-11-18

First release. A personal, local-first what-if tool for F1 title fights: you set the results of the
sessions left and see the final tables, the paths to both titles and the model odds. No accounts, no
hosting; it runs on your machine and, with a write token, on a trusted LAN.

### Added

- Phase 1: the engine for both championships: points, countback, remaining points, and the Path
  Solver for drivers and teams.
- Phase 2: the web UI and the overlay feed (`/api/feed/*`); the table, status and path update while
  you type.
- Phase 3: the *Likely?* tab, the odds feed, a walk-forward backtest and the model card.
- Phase 4: model v2: history data, calibration and the grid signal.
- Phase 5: the Constructors' Path Solver, team feeds and a Constructors view.
- Phase 6: LAN mode with a write token, `bun run refresh`, the new-data notice and PNG export.
- Phase 7: the `✕ No title` marker, the *Best* column, the *Title info* control, best places in the
  CLI and the feed.
- Phase 8: a manual starting grid, the *Race* tab with the race forecast, and grid PNG, CSV and JSON
  export and feed.
- Phase 10: season edge states, the write-host allowlist, scenario export and import, third-party
  notices, the season rollover guide, README screenshots and a release rehearsal.

### Changed

- Phase 9: the points chance and expected finish keep their "indicative" note; model v3 was
  evaluated under D53 and rejected with numbers (`docs/MODEL.md`).

### Notes

- No license is granted; see the README. The data comes from third-party sources under their own
  terms (`docs/DATA_TERMS.md`).
