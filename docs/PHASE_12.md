# Phase 12: Weekend Pre-Race Analysis Workspace

Branch: `docs/merge-fastf1-roadmap` (bagian dari konsolidasi [MERGE_FASTF1.md](MERGE_FASTF1.md)).

## Tujuan

Memindahkan fitur analisis strategi pre-race dari dashboard Streamlit `FastF1` ke dalam `to-the-flag` dengan satu design system (`DESIGN.md`), tanpa library chart eksternal, dan bersumber dari file SQLite terpisah `f1gstats-sessions.sqlite` (read-only).

## Arsitektur

- **T1 (Data & API):**
  - `config.ts`: `f1gstatsSessionsDb` (`F1GSTATS_SESSIONS_DB`, default `../F1GStats/f1gstats-sessions.sqlite`). Opsional: bila file belum ada, aplikasi tetap berjalan dan workspace Weekend menampilkan empty state.
  - `data/loadSessions.ts`: loader read-only (`schema_version >= 1`), `findReferenceRaceSession` (prioritas musim sebelumnya, fallback musim yang sama untuk pengujian 2026), serta `findRoundQualifyingSession` untuk lookup `starting_grid` sesi `Race`/`Sprint`.
  - `api/weekendLoader.ts`: memo in-memory per `mtimeMs:size + key + fetchedAt`.
  - `api/routes/weekend.ts`:
    - `GET /api/weekend` (opsional `?season=N`)
    - `GET /api/weekend/:sessionKey/practice` (menyertakan ringkasan `weather`)
    - `GET /api/weekend/:sessionKey/qualifying` (menyertakan ringkasan `weather`)
    - `GET /api/weekend/:sessionKey/race` (mendukung `Race` & `Sprint`, memo per `session_key + fetched_at + grid` sesi kualifikasi, menyertakan ringkasan `weather`)
    - `GET /api/weekend/round/:round/strategy` (opsional `?season=N`)
    - `GET /api/weekend/season/:season/h2h` (opsional `?driverA=&driverB=`, memo per `season` + aggregate `fetchedAt`)
    - `GET /api/weekend/season/:season/standings` (memo per `season` + aggregate `fetchedAt`)
  - `scripts/refresh.ts`: menjalankan `fetch_f1_data.py` dan `fetch_sessions.py` secara independen (mendukung `--standings-only` dan `--sessions-only`).

- **T2 (Engine TS murni):**
  - `engine/weekendTypes.ts`, `engine/laps.ts`, `engine/longRun.ts`, `engine/degradation.ts`, `engine/qualifying.ts`, `engine/pitLoss.ts`, `engine/strategy.ts`, `engine/raceAnalysis.ts` (Blok 1), `engine/weather.ts`, `engine/seasonH2h.ts`, `engine/standingsTrend.ts` (Blok 2).
  - Model card dan hasil kalibrasi/backtest 2026: [STRATEGY.md](STRATEGY.md).
  - Model odds kejuaraan tidak disentuh.

- **T3 (UI & Chart SVG):**
  - Token compound di `DESIGN.md` dan `web/styles/theme.css`: `--color-tyre-soft`, `--color-tyre-medium`, `--color-tyre-hard`, `--color-tyre-inter`, `--color-tyre-wet`.
  - Helper `teamColorByName` di `web/theme/teams.ts` (tanpa mengubah kunci `TEAM_COLORS`).
  - Geometri & skala chart murni di `web/viewModel/chart.ts` (termasuk pita vertikal SC/VSC/RED, domain eksplisit, garis putus-putus untuk rekan setim, serta `findLineHoverSnapshot` untuk hover crosshair + tooltip lap terdekat); formatter & pemilihan default di `web/viewModel/weekend.ts`.
  - Komponen SVG tipis di `web/components/charts/`: `LineChart` (dilengkapi crosshair vertikal, floating tooltip per lap otomatis, dan opsi `sortTooltipDescending`), `ScatterChart`, `StintBar`, `BarH`.
  - Switcher level atas `Title fight | Weekend` di `Header.tsx` / `AppShell.tsx` (disinkronkan dengan `?mode=weekend`).
  - Panel di `web/components/weekend/`: `WeekendShell` (tab `Practice | Qualifying | Strategy | Race | Season`), `SessionPicker`, `WeatherStrip`, `PracticePanel`, `QualifyingPanel`, `StrategyPanel`, `RacePanel`, `SeasonPanel`, plus hook `web/useWeekend.ts`.

- **Blok 1 (Race Analysis & Post-Race Strategy):**
  - Khusus pasca-sesi menggunakan data **OpenF1 free tier** (tanpa login F1TV dan tanpa live polling). Saat sesi `Race`/`Sprint` belum ada (sebelum balapan atau sedang live), `RacePanel` menampilkan pesan untuk menjalankan `bun run refresh` setelah sesi selesai; bila `isFinal === false`, tampil badge `Preliminary`.
  - Hasil & klasifikasi (`gridPosition`, `gridDelta`, status `FIN`/`DNF`/`DNS`/`DSQ`), ketiga chart progresi (`Lap time progression`, `Position progression`, `Gap to leader`) dapat bertukar posisi di slot penuh atas (`Primary chart` switcher & tombol `Expand ↑`), `Lap time progression` dilengkapi overlay toggleable `Est. fuel line` (`model estimate` `768 kg` dry + sisa bensin/bobot per lap di hover tooltip, scaling proporsional untuk `Sprint`) serta toggle **`Stint trend`** (garis regresi linear per stint per driver dengan *drag-and-drop* / keyboard slider untuk mengatur batas lap awal–akhir stint secara *real-time*, *Avg time* & *avg delta/lap* di hover tooltip + ringkasan stint di bawah chart, dan tombol reset per stint/semua), pita SC/VSC/RED, hover tooltip per lap, fastest lap, bar stint & pit stop aktual, serta kartu **`Pre-race estimate vs actual race`** (`StrategyComparisonCard`: perbandingan pit loss, jumlah stop, urutan compound, overlay kotak *predicted pit window* di atas `StintBar` Top-5, dan tabel degradasi FP vs Race) yang terbuka *in-place* dari tombol *"Compare with pre-race estimate"* di tab `Race` dan otomatis tampil pula di tab `Strategy` bila data sesi `Race` sudah tersedia.
  - Tab `Race` di workspace `Title fight` tidak berubah.

- **Blok 2 (Weather Cards, Season Head-to-Head & Standings Trend):**
  - Murni bersumber dari `f1gstats-sessions.sqlite` (read-only, siap multi-musim 2026 & 2027) dengan paritas poin 2026 terverifikasi (`0` selisih terhadap `f1gstats.sqlite` untuk seluruh 25 pembalap).
  - `WeatherStrip`: 4 kartu ringkas di atas `Practice`, `Qualifying`, dan `Race` (status `Dry`/`Mixed`/`Wet`, suhu trek median/rentang/delta, suhu udara/kelembapan/tekanan, dan angin dengan rata-rata arah sirkular).
  - Tab `Season` berisi 2 sub-tab: **Head-to-Head** (deteksi otomatis 11 pasangan rekan setim + 4 pasangan pengganti/swap tengah musim, komparator bebas 2 pembalap, gap kualifikasi fase tertinggi bersama `Q3 → Q2 → Q1` dalam detik & `%` median/mean, duel `Race`/`Sprint`/`Sprint Qualifying` terpisah, serta breakdown per round) dan **Standings trend** (progresi kumulatif WDC & WCC memakai `compareStanding` F1 countback untuk `Points`, `Position`, dan `Gap to leader`).

## Penutupan konsolidasi (Q9)

- Kode sumber dan aset `FastF1` (23 file, tanpa `venv/`, `cache/`, `cache_openf1/`, `derived/`) telah diarsipkan ke `FastF1-archive-2026-12-22.zip`, folder `FastF1` telah dihapus, dan sisa dependensi `fastf1` di `F1GStats/venv` telah dibersihkan. Konsolidasi `FastF1 → F1GStats + to-the-flag` selesai.
