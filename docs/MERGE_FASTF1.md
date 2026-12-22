# Merge FastF1 → F1GStats + to-the-flag

Dokumen peta jalan gabungan untuk mengonsolidasikan tiga repository (`FastF1`, `F1GStats`, `to-the-flag`) menjadi **dua repository**. Dibuat sebagai rujukan lintas fase agar siapa pun dapat melanjutkan pekerjaan tanpa kehilangan konteks keputusan.

---

## Tujuan

- **F1GStats**: satu-satunya fetcher dan validator data.
- **to-the-flag**: satu-satunya UI (dashboard + what-if title fight).
- **FastF1** (dashboard Streamlit): dipensiunkan setelah seluruh fitur setara tersedia di `to-the-flag`.

Prioritas pertama adalah **analisis strategi pre-race** untuk musim **2027**. Musim **2026** dipakai untuk pengujian dan disimpan permanen sebagai referensi *"tahun lalu di sirkuit ini"*.

```mermaid
flowchart LR
  OF1["OpenF1"] --> G["F1GStats"]
  JOL["Jolpica (requests langsung)"] --> G
  G --> A["f1gstats.sqlite (kontrak lama, ringan)"]
  G --> B["f1gstats-sessions.sqlite (BARU: laps, stints, pit, weather, race control, results)"]
  A --> LO["LiveOverlay Studio (tidak berubah)"]
  A --> T["to-the-flag API"]
  B --> T
  T --> UI1["Workspace: Title fight"]
  T --> UI2["Workspace: Weekend (BARU)"]
```

---

## Keputusan yang sudah dikunci (Q1–Q12)

| # | Keputusan |
|---|---|
| Q1 | Hasil akhir dua repo (`F1GStats` + `to-the-flag`). `FastF1` dipensiunkan bertahap. |
| Q2 | Semua fitur `FastF1` akhirnya di-port. Prioritas: strategi pre-race. Visual mengikuti `DESIGN.md`; logika perhitungan boleh dikaji ulang. |
| Q3 | Data lap-level disimpan di **file SQLite kedua** `f1gstats-sessions.sqlite`. Kontrak `f1gstats.sqlite` tidak berubah agar `LiveOverlay Studio` aman. |
| Q4 | Library Python `fastf1` dihapus. Sumber hybrid: Jolpica langsung via `requests` untuk jadwal/standings/hasil resmi, OpenF1 untuk data sesi/lap/grid. Bug `starting_grid` OpenF1 diperbaiki. |
| Q5 | `F1GStats` hanya menyimpan data sesi mentah yang sudah dinormalisasi. Seluruh perhitungan analisis/strategi ditulis sebagai fungsi murni TypeScript di `to-the-flag/engine/`, dihitung di server, dan di-memo per sesi (`session_key + fetched_at`). |
| Q6 | Target utama musim **2027**. Musim **2026** dipakai untuk testing. |
| Q7 | Fitur prioritas pre-race: long run pace FP (fuel-corrected), degradasi ban per compound (regresi OLS + perbandingan tim), Qualifying Q1–Q3 / sector gap / ideal lap, estimasi pit loss sirkuit, serta perkiraan strategi 1-stop vs 2-stop dan jendela pit optimal. **Tidak** diintegrasikan ke model odds/Race forecast yang sudah ada. |
| Q8 | Data musim **2026** disimpan permanen di `f1gstats-sessions.sqlite` sebagai referensi *"2026 reference"* untuk pit loss dan degradasi. Di-fetch ulang **bersih** dari OpenF1 (tidak mengimpor cache `FastF1` yang tercampur). |
| Q9 | Folder `FastF1` dibiarkan selama transisi. Setelah semua fitur selesai di `to-the-flag`: kode di-zip (tanpa `venv/`, `cache/`, `cache_openf1/`, `derived/`) lalu foldernya dihapus. |
| Q10 | Switcher workspace di level atas `to-the-flag`: **Title fight \| Weekend**. Satu app, satu server, satu design system. |
| Q11 | Chart memakai **SVG buatan sendiri** tanpa library chart baru. Geometri/skala murni di `web/viewModel/`, komponen tipis, warna hanya lewat token `DESIGN.md` dan `teamColor()`. |
| Q12 | CLI terpisah `fetch_sessions.py` di `F1GStats` dengan `schema_version`, `data_health`, dan exit code 0/1/2 sendiri. `bun run refresh` menjalankan keduanya secara independen (kegagalan satu tidak menjatuhkan yang lain). |

---

## Metodologi koreksi fuel (untuk Fase T2)

Alih-alih memakai konstanta tetap `0.06 s/lap` (aturan era lama 110 kg bensin), koreksi fuel dihitung per sirkuit dengan rumus:

```text
fuel_per_lap_s = fuel_effect_s_per_kg * (race_fuel_kg / race_laps)
```

- Di bawah regulasi 2026, batas energi menurunkan beban bensin race ke sekitar **70 kg**. Dengan efek berat sekitar **0.035 s/kg/lap** pada race ~57 lap, koreksinya kira-kira **0.04 s/lap** (bukan `0.06`).
- Semua angka dijadikan parameter dan **dikalibrasi/di-backtest terhadap lap race 2026** di `docs/STRATEGY.md`. Jika data menunjukkan angka default yang berbeda, default mengikuti bukti (sesuai aturan model di repo ini).
- Di UI, nilai long run diberi label `"fuel-corrected (estimate)"`.

---

## Temuan penting dari riset

1. **Penyebab `starting_grid` OpenF1 tidak pernah jalan:** `fetch_openf1_starting_grid` di `F1GStats` meminta `starting_grid` dengan `session_key` sesi **Race**. Faktanya, OpenF1 mempublikasikan `starting_grid` di bawah `session_key` sesi **Qualifying**.
   - Terverifikasi pada 2026 R20 São Paulo, R21 Las Vegas, R22 Lusail, R23 Yas Marina: `starting_grid` pada key `Qualifying` cocok 22/22 dengan grid race aktual pasca-penalti dari Jolpica, sementara berbeda dari urutan kualifikasi (contoh Las Vegas: ANT P1 → P6, VER P2 → P1).
   - Pada Abu Dhabi 2026, key Race `11436` menjawab `404`, sedangkan key Qualifying `11432` mengembalikan 22 baris grid lengkap.
   - Pencocokan sesi juga diperkuat memakai `quali_start_utc` (selisih terdekat ≤ 18 jam) agar tidak rapuh terhadap perbedaan ejaan string `location`.
2. **Akses Jolpica via Python `requests`:** dengan header `User-Agent` yang jelas (`F1GStats/1.0 (+https://github.com/tyhad/F1GStats)`), `api.jolpi.ca` mengembalikan HTTP `200 application/json` normal (walaupun pemanggilan PowerShell polos sebelumnya memicu halaman Cloudflare).
3. **Cache `FastF1` tercampur:** folder `FastF1` berisi `cache/` (API FastF1, ~1.6 GB) dan `cache_openf1/` (~53 MB). Tidak ada satu pun yang diimpor ke `F1GStats`.

---

## Peta fase & status

| Fase | Repo | Branch | Ruang lingkup | Status |
|---|---|---|---|---|
| **G1** | `F1GStats` | `fix/openf1-grid` | Fix OpenF1 `starting_grid` (`Qualifying` `session_key` + date matching via `quali_start_utc`), tes offline, verifikasi live 2026 | Done (merged) |
| **G2 (Phase 11)** | `F1GStats` | `fix/openf1-grid` | Hapus dependency `fastf1`, tambah `jolpica.py` (jadwal + standings + hasil via `requests`), verifikasi paritas baris-per-baris tabel lama lewat `compare_db.py` | Done (merged) |
| **G3 (Phase 12)** | `F1GStats` | `fix/openf1-grid` | Tambah `openf1.py`, `fetch_sessions.py`, `sessions_validation.py`, `docs/SESSIONS_CONTRACT.md`, output `f1gstats-sessions.sqlite` (2026 + 2027, inkremental, 1 transaksi/sesi, exit 0/1/2). Verifikasi 2026: **115/115 sesi final & ok, 11.52 MB, 68.051 laps, 9.408 stints, 2.913 pits, 10.622 race_control** | Done (merged) |
| **T1 (Phase 12)** | `to-the-flag` | `docs/merge-fastf1-roadmap` | Config & loader opsional `f1gstats-sessions.sqlite` (read-only), `/api/weekend/*` dengan memo (`session_key + fetched_at` + mtime), `bun run refresh` menjalankan kedua fetcher | Done (merged) |
| **T2 (Phase 12)** | `to-the-flag` | `docs/merge-fastf1-roadmap` | Engine TS murni: `laps`, `longRun` (koreksi fuel per sirkuit `0.035 * 70 / raceLaps`), `degradation` (OLS), `qualifying` (Q1–Q3, sector gap, ideal lap), `pitLoss` (label `"2026 reference"`), `strategy` (1 vs 2 stop + jendela pit). Tulis [STRATEGY.md](STRATEGY.md) + backtest 2026 | Done (merged) |
| **T3 (Phase 12)** | `to-the-flag` | `docs/merge-fastf1-roadmap` | Switcher `Title fight \| Weekend`, panel Practice / Qualifying / Strategy, chart SVG kustom (`viewModel/chart.ts` + komponen tipis), token compound di `DESIGN.md`, dokumentasi [PHASE_12.md](PHASE_12.md) | Done (merged) |
| **T4 (Kalibrasi)** | `to-the-flag` | `docs/merge-fastf1-roadmap` | Perbaikan anomali pace compound (`HARD < SOFT` 11/20 → **1/16**, `MEDIUM < SOFT` 14/20 → **1/16**, bias deg FP vs Race `+0.44` → **`+0.056 s/lap`**) & akurasi strategi 2026 (`7/20` → **`11/20`**, median `\|error 1st pit\|` `9.0` → **`5.0` lap**). Bukti lengkap di [STRATEGY.md](STRATEGY.md) | Done (merged) |
| **Blok 1 (Race & Post-Race)** | `to-the-flag` | `feat/weekend-race-analysis` | Engine murni `raceAnalysis.ts`, route `GET /api/weekend/:sessionKey/race` (lookup `starting_grid` dari Qualifying/Sprint Qualifying), ekstensi SVG `LineChart` (pita SC/VSC/RED, domain, dashed rekan setim, hover crosshair + floating lap tooltip) & `StintBar`, tab `Race` di workspace `Weekend` (`Practice \| Qualifying \| Strategy \| Race`) | Done (merged) |
| **Blok 2 (Weather, H2H & Standings Trend)** | `to-the-flag` | `feat/weekend-season-weather` | Engine murni `weather.ts`, `seasonH2h.ts`, `standingsTrend.ts`; loader ringan `loadSeasonOverviewData` (hanya sesi kompetitif); route memoized `GET /api/weekend/season/:season/h2h` & `/standings` + `weather` di `practice/qualifying/race`; `WeatherStrip` di 3 panel sesi & tab `Season` (`Head-to-Head \| Standings trend`) | Done (merged) |
| **Q9 (Pensiun FastF1)** | `FastF1` | — | Arsip zip kode `FastF1` (`FastF1-archive-2026-12-22.zip`, 23 file / 214.59 KB, tanpa `venv/`, `cache/`, `cache_openf1/`, `derived/`), hapus folder `FastF1`, dan bersihkan sisa dependensi `fastf1` di `F1GStats/venv` | Done |

---

## Aturan git & serah terima

- Setiap fase dikerjakan di **branch terpisah dari `main`** di repo terkait.
- Commit lokal diperbolehkan. **Jangan `git push`, `git merge` ke `main`, `gh pr create`, atau `gh pr merge` tanpa konfirmasi eksplisit pemilik.** PR dan merge ke `main` dilakukan pemilik di GitHub.
- Jangan meninggalkan atau meng-commit file `.sqlite` sementara.
- Perbarui `CHANGELOG.md`, `README.md`, dan `AGENTS.md` (serta `SPEC.md` bila roadmap berubah) pada fase yang sama agar dokumen dan kode selalu sinkron.
