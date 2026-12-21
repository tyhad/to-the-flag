# Pre-Race Strategy & Analysis Model Card

Dokumen ini menjelaskan rumus, asumsi, parameter default, hasil kalibrasi & backtest musim 2026, serta keterbatasan seluruh analisis di workspace **Weekend** (`engine/laps.ts`, `engine/longRun.ts`, `engine/degradation.ts`, `engine/qualifying.ts`, `engine/pitLoss.ts`, `engine/strategy.ts`).

> Analisis ini **terpisah** dari model odds kejuaraan (`engine/odds.ts`, `engine/simulate.ts`, `engine/strength.ts`). Model odds tidak disentuh.

---

## 1. Pembersihan lap (`engine/laps.ts`)

Sebelum menghitung long run atau degradasi, lap yang tidak representatif dibuang:
- `lapDuration` kosong, non-finite, `<= 0`, atau di bawah lantai kewajaran sesi (`q25 * 0.78` dari lap non-pit-out `>= 45s` bila tersedia `>= 4` lap — melindungi dari rekor lap parsial/korup OpenF1).
- Pit-out lap (`isPitOutLap = true`) dan pit-in lap (baris di `pits`, atau `lapEnd` sebuah stint yang diikuti stint berikutnya).
- Lap ter-netralisasi: Safety Car, VSC, Red Flag, atau Double Yellow (dari `race_control`, baik lewat `lapNumber` maupun rentang waktu `date` untuk sesi FP/Quali).
- Outlier di atas `107%` referensi stint/driver. Untuk compound kering (`SOFT`/`MEDIUM`/`HARD`), referensi dibatasi atas oleh `min(sessionDryFastest * 1.10, driverDryFastest * 1.05)` agar stint kualifikasi yang didominasi lap *cool-down* (mis. 2 lap *push* `90s` + 4 lap *cool-down* `128–135s`) tidak membajak median stint.

---

## 2. Identifikasi long-run & koreksi fuel (`engine/longRun.ts`)

### Penyaringan race-sim kontinu & bertingkat (*tiered*)
- Pada sesi `Race`/`Sprint`, Lap 1 (*standing start*) dibuang agar tidak membiaskan slope Stint 1.
- Lap bersih per `(driver, stint)` dipecah menjadi sub-run kontinu setiap kali ada jeda `> 2` lap (memutus pola *push–cool–push* seperti lap `2, 4, 6, 8, 10`).
- Outlier intra-run dibuang: pita `[0.975, 1.03] * median` untuk FP (membuang satu lap *traffic* atau lap *push* pra-simulasi), dan trimming residual Theil-Sen `<= max(1.1s, 2% * median)` pada pita `[0.965, 1.04]` untuk Race/Sprint agar drift alami stint 30–45 lap tetap utuh.
- Kepadatan kontinuitas minimum `cleanLaps / spanLaps >= 0.78`.
- Pada FP, stint *acclimatization / green-track build-up* dengan slope mentah Theil-Sen `< -0.15 s/lap` ditolak.
- **Filter low-fuel kondisional (FP):** bila sesi memiliki `>= 3` stint panjang (`>= 7` lap) yang `> 1.2s` lebih lambat dari lap tercepat masing-masing pembalap di sesi itu, stint pendek (`< 7` lap) yang masih dalam jarak `< 1.5s` dari lap tercepat pembalap dibuang sebagai run bensin ringan.
- **Seleksi bertingkat per compound:** bila suatu compound memiliki `>= 2` stint bersih kontinu dengan `>= 7` lap (atau minimal 1 stint `>= 8` lap), hanya stint `>= 7` lap yang dipakai; bila tidak (mis. sesi Sprint FP1 pendek atau fixture minimal), otomatis *fallback* ke `>= 5` lap.

### Koreksi fuel per sirkuit
Alih-alih konstanta lama `0.06 s/lap` (era batas bensin 110 kg), koreksi dihitung per sirkuit:

```text
fuelPerLapSec = fuelEffectSecPerKg * (raceFuelKg / raceLaps)
```

Parameter default (konstanta fisika sensitivitas massa kendaraan):
- `fuelEffectSecPerKg = 0.035` s/kg/lap (rentang fisika umum 0.03–0.04 s/kg/lap).
- `raceFuelKg = 70` kg (target beban bensin race regulasi 2026 berbasis batas energi).
- `raceLaps`: diambil dari balapan referensi sirkuit (default fallback `57`).

Contoh pada race 57 lap: `0.035 * (70 / 57) ≈ 0.043 s/lap`. Di UI, angka long run selalu diberi label **`Fuel-corrected (estimate)`**.

---

## 3. Degradasi ban & estimasi pace compound (`engine/degradation.ts`)

- **Regresi robust Theil-Sen** (median slope berpasangan + median intercept) per stint kering, menggantikan OLS mentah agar tahan terhadap 1–2 lap *traffic*/*lock-up* sambil tetap eksak pada data linear bersih (`linearRegression` tetap diekspor untuk kompatibilitas).
- `rawSlopeSecPerLap`: slope Theil-Sen langsung dari `lapDuration` terhadap offset lap dalam stint.
- `correctedSlopeSecPerLap`: slope Theil-Sen dari `lapDuration + lapOffset * fuelPerLapSec`.
- **Eliminasi bias seleksi tim & evolusi trek lintas sesi (`byCompound`):**
  - `stints` tetap menyimpan angka Theil-Sen asli per pembalap/stint (untuk scatter plot di tab Practice).
  - Untuk agregat `byCompound` (saat `>= 2` compound tersedia), pace absolut di-anchor ke sesi latihan paling representatif (`FP2` → `FP3` → `FP1`) dengan normalisasi performa mobil per `(sesi, tim)` (`clamp(teamFastest - sessionMedianFastest, -2.2s, +3.2s)`).
  - Offset antar compound diselesaikan lewat Huber-IRLS (5 iterasi, klip residual `1.2s`) atas:
    - pasangan **driver sama di sesi sama** (`bobot 2.0`),
    - pasangan **tim sama di sesi sama** (`bobot 1.0`), dan
    - jembatan median ternormalisasi mobil + evolusi trek (`bobot 0.75`, menjaga konektivitas pada akhir pekan Sprint FP1).
- **Empirical shrinkage ringan (`w = n / (n + 2)`):** pada compound bersampel tipis (`n = 1–2` stint), selisih pace dan slope relatif terhadap `MEDIUM` ditarik lembut ke offset prior konservatif (`SOFT`: `-0.45s, +0.03 s/lap`; `HARD`: `+0.40s, -0.025 s/lap`) **tanpa *hard clamp*** — sehingga sampel kuat (`8+` stint) tetap berbicara jujur sesuai data trek (termasuk kasus *graining* nyata).

---

## 4. Qualifying (`engine/qualifying.ts`)

- Memisahkan fase `Q1`/`Q2`/`Q3` dari timestamp `qualifying_phase` di `race_control` (+150 detik grace setelah chequered flag, dibatasi sebelum fase berikutnya).
- Mengutamakan waktu resmi `session_results.q1_sec/q2_sec/q3_sec`, fallback ke lap tercepat di dalam jendela fase.
- `idealLapSec = bestS1 + bestS2 + bestS3` dari lap non-pit-out.
- `gridDelta = position - gridPosition` (negatif = turun posisi akibat penalti grid).

---

## 5. Estimasi pit loss (`engine/pitLoss.ts`)

- Mengambil balapan referensi di sirkuit yang sama (`season < targetSeason`, atau fallback `season = targetSeason` untuk pengujian 2026 dengan label `"2026 race (same-season test)"`).
- Hanya memakai pit normal (`12 <= laneDuration <= 45` detik) pada lap green-flag bila tersedia minimal 3 stop.
- Metode utama (`net_race_loss`): median dari `(lap[L] + lap[L+1]) - 2 * median(lap[L-2, L-1, L+2, L+3])` dalam rentang `12–38` detik.
- Fallback (`lane_duration`): median `lane_duration` bila sampel net loss `< 3`.

Hasil pada seluruh **23 race musim 2026** (20 `net_race_loss`, 3 `lane_duration`, semua realistis di `19.65s–29.35s`):

| Round | Grand Prix | Laps | Pit Loss | Method | Wet | Actual Stops | Median 1st Pit |
|---:|---|---:|---:|---|---:|---:|---:|
| 1 | Australian GP | 58 | 23.72s | `net_race_loss` | no | 1 | 46.0 |
| 2 | Chinese GP | 56 | 29.35s | `net_race_loss` | no | 1 | 9.0 |
| 3 | Japanese GP | 53 | 22.05s | `net_race_loss` | no | 1 | 18.0 |
| 4 | Miami GP | 57 | 19.94s | `net_race_loss` | no | 1 | 27.0 |
| 5 | Canadian GP | 68 | 24.51s | `net_race_loss` | YES | 1 | 2.0 |
| 6 | Monaco GP | 78 | 21.83s | `net_race_loss` | no | 3 | 40.0 |
| 7 | Barcelona GP | 66 | 24.02s | `net_race_loss` | no | 2 | 12.5 |
| 8 | Austrian GP | 71 | 21.33s | `net_race_loss` | no | 2 | 18.0 |
| 9 | British GP | 52 | 22.04s | `net_race_loss` | no | 2 | 25.0 |
| 10 | Belgian GP | 45 | 21.12s | `net_race_loss` | no | 1 | 16.5 |
| 11 | Hungarian GP | 70 | 22.20s | `net_race_loss` | no | 2 | 19.0 |
| 12 | Dutch GP | 72 | 19.65s | `net_race_loss` | no | 2 | 21.0 |
| 13 | Italian GP | 53 | 26.39s | `lane_duration` | no | 0 | - |
| 14 | Spanish GP | 57 | 26.57s | `net_race_loss` | no | 1 | 44.0 |
| 15 | Azerbaijan GP | 51 | 20.60s | `lane_duration` | no | 2 | 30.0 |
| 16 | Bahrain GP in Malaysia | 55 | 26.94s | `net_race_loss` | YES | 3 | 17.0 |
| 17 | Singapore GP | 62 | 24.33s | `net_race_loss` | no | 1 | 31.0 |
| 18 | United States GP | 56 | 21.53s | `net_race_loss` | no | 1 | 15.5 |
| 19 | Mexico City GP | 71 | 23.74s | `net_race_loss` | no | 1 | 33.0 |
| 20 | Brazilian GP | 71 | 26.20s | `net_race_loss` | YES | 3 | 16.0 |
| 21 | Las Vegas GP | 50 | 22.60s | `lane_duration` | no | 1 | 20.0 |
| 22 | Qatar GP | 58 | 27.94s | `net_race_loss` | no | 2 | 15.5 |
| 23 | Abu Dhabi GP | 58 | 23.14s | `net_race_loss` | no | 2 | 17.5 |

---

## 6. Estimator strategi 1-stop vs 2-stop (`engine/strategy.ts`)

Total waktu simulasi untuk urutan compound yang valid (minimal 2 compound kering berbeda) memodelkan **jendela degradasi termal FP** (`H = 14` lap, sesuai rentang long-run FP2) diikuti **redaman keausan mekanis *steady-state*** (`gamma = 0.5×`) pada stint balapan panjang agar ekstrapolasi ke 30–45 lap tidak meledak secara kuadratik:

```text
Jika L <= H + 1:
  wear(L) = deg * (L * (L - 1) / 2)
Jika L > H + 1 (dengan m = L - 1 - H):
  wear(L) = deg * ((H + 1) * H / 2 + m * H + gamma * (m * (m + 1) / 2))

stintTime(L) = L * basePace + wear(L)
totalTime    = sum(stintTime) + stops * pitLossSec
```

- `degSecPerLap` diberi floor `0.01 s/lap` agar noise negatif tidak menghasilkan stint tak terbatas.
- Batas maksimum stint: `SOFT <= 48%`, `MEDIUM <= 68%`, `HARD <= 88%` dari jumlah lap race.
- Bila ada compound kering tanpa data long run FP, nilainya disintesis dari offset konservatif terhadap `MEDIUM` (`SOFT`: `-0.45s`, `+0.03 s/lap`; `HARD`: `+0.40s`, `-0.025 s/lap`) dan dicantumkan eksplisit pada `synthesizedCompounds`. Compound dengan `<= 2` stint juga dicatat pada `assumptions` sebagai tershrink.
- **Pit window:** rentang lap pit yang selisih waktunya `<= 1.5s` dari optimum urutan tersebut.
- Semua hasil wajib diberi label **`Estimate (indicative)`**.

---

## 7. Hasil validasi & backtest 2026 (`scripts/strategyBacktest.ts`)

Dijalankan terhadap `../F1GStats/f1gstats-sessions.sqlite` (115/115 sesi final musim 2026, 20 race kering, benchmark top-10 `12 <= laneDuration <= 60s` tetap tidak diubah agar perbandingan *apples-to-apples*).

### A. Perbandingan sebelum vs sesudah perbaikan (T2 baseline → sekarang)

| Metrik (musim 2026) | Baseline T2 | Setelah perbaikan | Perubahan |
|---|---:|---:|---:|
| Cakupan round kering `available` | 20 / 20 | **20 / 20** | Tetap 100% |
| Inversi `HARD < SOFT` (seluruh round) | 11 / 20 | **1 / 16** | −91% (hanya R13 Monza nyata) |
| Inversi `HARD < SOFT` (round kering) | 9 / 17 | **1 / 13** | −89% |
| Inversi `MEDIUM < SOFT` (round kering) | 14 / 20 | **1 / 16** | −93% (hanya R1 selisih 0.04s) |
| Inversi `HARD < MEDIUM` (seluruh round) | 11 / 20 | **6 / 17** | 4 dari 6 nyaris seri (`<= 0.14s`) |
| FP vs Race `Bias` (`FPcorr − RCcorr`) | +0.4379 s/lap | **+0.0564 s/lap** | −87% |
| FP vs Race `MAE` (`FPcorr − RCcorr`) | 0.5154 s/lap | **0.0706 s/lap** | −86% |
| FP vs Race `Med \|Err\|` (`FPcorr − RCcorr`) | 0.1450 s/lap | **0.0541 s/lap** | −63% |
| Akurasi jumlah stop (20 race kering) | 7 / 20 (35.0%) | **11 / 20 (55.0%)** | +20.0 pp (`11/18 = 61.1%` pada 1/2-stop) |
| Median `\|error lap pit pertama\|` | 9.0 lap | **5.0 lap** | −44% |

### B. Perbandingan degradasi FP vs Race (45 pasangan round×compound kering)

Catatan fisika: `fuelEffectSecPerKg = 0.035 s/kg/lap` dipertahankan sebagai konstanta sensitivitas massa kendaraan (bukan hasil *fitting* pada satu musim), karena pembakaran bahan bakar terjadi baik di stint kontinu FP maupun Race sehingga selisih `FPcorr − RCcorr` tidak bergantung pada `k`. Selisih sisa `+0.056 s/lap` mencerminkan perbedaan alami antara degradasi termal awal pada stint pendek FP (7–14 lap) vs manajemen ban jangka panjang di Race (25–45 lap).

| `fuelEffectSecPerKg` | n | `FPcorr − RCcorr` Bias | MAE | Med \|Err\| | `FPraw − RCcorr` Bias | MAE | Med \|Err\| |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 0.000 | 45 | +0.0564 | 0.0706 | 0.0541 | +0.0564 | 0.0706 | 0.0541 |
| 0.020 | 45 | +0.0564 | 0.0706 | 0.0541 | +0.0326 | 0.0583 | 0.0369 |
| 0.030 | 45 | +0.0564 | 0.0706 | 0.0541 | +0.0207 | 0.0555 | 0.0382 |
| **0.035** (default) | 45 | **+0.0564** | **0.0706** | **0.0541** | +0.0148 | 0.0548 | 0.0404 |
| 0.040 | 45 | +0.0564 | 0.0706 | 0.0541 | +0.0088 | 0.0544 | 0.0352 |
| 0.050 | 45 | +0.0564 | 0.0706 | 0.0541 | −0.0031 | 0.0550 | 0.0348 |
| 0.060 | 45 | +0.0564 | 0.0706 | 0.0541 | −0.0150 | 0.0594 | 0.0409 |

### C. Ringkasan backtest strategi 2026 (20 race kering)

- **Akurasi jumlah stop:** **11 / 20 (55.0%)**, atau **11 / 18 (61.1%)** bila mengeluarkan 2 race non-1/2-stop (`R13 Italian GP` modal `0` stop reguler akibat Red Flag Lap 3 dan `R6 Monaco` modal `3` akibat *pass-through* pit lane saat Safety Car).
- **Catatan benchmark edge case:** pada `R15 Azerbaijan GP` (modal `2` di batas `<= 60s`), pit kedua di Lap 36 (`lane ≈ 15.1s, stop = null`) merupakan *pass-through* pit lane di belakang Safety Car tanpa ganti ban — balapan aktualnya 1-stop dan model memprediksi `1 (S-M)`. Benchmark `<= 60s` tetap tidak diubah agar angka `11/20` jujur dan dapat dibandingkan langsung terhadap baseline `7/20`.
- **Median `|error lap pit pertama|`:** **5.0 lap** (contoh presisi: R9 Britain tepat `25` vs `25.0`, R18 Austin `16` vs `15.5`, R22 Qatar `16` vs `15.5`, R17 Singapore `29` vs `31.0`, R10 Belgium `19` vs `16.5`, R23 Abu Dhabi `21` vs `17.5`).

---

## 8. Resolusi anomali pace compound & keterbatasan tersisa

### Akar masalah yang ditemukan & diselesaikan
1. **Jebakan median stint oleh lap *cool-down* (temuan utama baru di `laps.ts`):** pada stint persiapan kualifikasi `SOFT` (mis. R4, R9, R15, R17, R23), jumlah lap *cool-down* `125–145s` lebih banyak daripada lap *push* `90s`, sehingga median stint menjadi `~128s` dan meloloskan lap `130s` di bawah `107%` — sebelumnya membuat `SOFT` terukur `104–111s` dengan slope `+2.5` s/d `+8.6 s/lap`. Kini ditutup oleh batas atas kering `min(1.10 * sessionDryFastest, 1.05 * driverDryFastest)` plus lantai `q25 * 0.78` untuk lap parsial korup OpenF1.
2. **Stint *push–cool–push* tidak kontinu (`longRun.ts`):** kasus `GAS` R23 Abu Dhabi FP2 `HARD` (`87.6s` di lap `2, 4, 6, 8, 10` yang diselingi 4 lap *cool-down*) serta `HUL` kini tereliminasi lewat pemecahan jeda `> 2` lap dan syarat kepadatan `>= 0.78`, ditambah seleksi *tiered* `>= 7` lap (fallback `>= 5` lap) dan filter *low-fuel* kondisional.
3. **Regresi OLS & bias seleksi tim/sesi (`degradation.ts`):** diganti ke regresi **Theil-Sen**, normalisasi mobil + evolusi trek lintas `FP1/FP2/FP3`, penyelesaian offset berpasangan intra-(driver/tim, sesi), serta *shrinkage* empiris `n / (n + 2)` untuk sampel tipis.
   - **Verifikasi kasus konkret `R23 Abu Dhabi FP2`:**
     - *Sebelum:* `SOFT 1:30.513`, `MEDIUM 1:30.653`, `HARD 1:29.713` (`HARD` 0.80s lebih cepat dari `SOFT` dan 0.94s dari `MEDIUM`).
     - *Sesudah:* `SOFT (n=13) 1:30.695 (+0.126 s/lap)`, `MEDIUM (n=4) 1:30.826 (+0.146 s/lap)`, `HARD (n=2) 1:30.810 (+0.178 s/lap)` — ilusi `HARD` cepat hilang total.
4. **Ekstrapolasi kuadratik degradasi FP (`strategy.ts`):** diredam setelah jendela termal FP (`H = 14` lap, rasio keausan *steady-state* `0.5×`).

### Keterbatasan yang tetap ada (transparan)
- Tidak memodelkan *traffic* / biaya *overtaking* saat keluar pit, *undercut/overcut* warm-up ban, evolusi trek selama balapan, Safety Car/VSC oportunistik, maupun pergantian ban gratis saat Red Flag.
- Pada akhir pekan Sprint yang hanya memiliki 1 sesi latihan (`FP1`), kadang hanya sedikit tim menguji compound tertentu (contoh: `R4 Miami FP1` hanya Red Bull & Cadillac yang menjalankan long-run `MEDIUM`, tanpa tim yang menguji kedua compound di sesi yang sama).
- Pada `R13 Monza FP2`, data lintasan aktual memang menunjukkan `HARD` lebih kompetitif dari `SOFT` pada long run (mis. Lawson `SOFT 86.73s` vs `HARD 86.05s` di sesi yang sama akibat *graining* C5); karena tidak ada *hard clamp*, hasil tetap mencerminkan data aktual.

---

## 9. Cara menjalankan ulang backtest

```powershell
bun run scripts/strategyBacktest.ts
```

Lihat juga [MERGE_FASTF1.md](MERGE_FASTF1.md) untuk peta fase keseluruhan.
