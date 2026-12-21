# Pre-Race Strategy & Analysis Model Card

Dokumen ini menjelaskan rumus, asumsi, parameter default, hasil backtest musim 2026, dan keterbatasan seluruh analisis di workspace **Weekend** (`engine/laps.ts`, `engine/longRun.ts`, `engine/degradation.ts`, `engine/qualifying.ts`, `engine/pitLoss.ts`, `engine/strategy.ts`).

> Analisis ini **terpisah** dari model odds kejuaraan (`engine/odds.ts`, `engine/simulate.ts`, `engine/strength.ts`). Model odds tidak disentuh.

---

## 1. Pembersihan lap (`engine/laps.ts`)

Sebelum menghitung long run atau degradasi, lap yang tidak representatif dibuang:
- `lapDuration` kosong, non-finite, atau `<= 0`.
- Pit-out lap (`isPitOutLap = true`) dan pit-in lap (baris di `pits`, atau `lapEnd` sebuah stint yang diikuti stint berikutnya).
- Lap ter-netralisasi: Safety Car, VSC, Red Flag, atau Double Yellow (dari `race_control`, baik lewat `lapNumber` maupun rentang waktu `date` untuk sesi FP/Quali).
- Outlier di atas `107%` median stint (fallback ke median driver bila stint memiliki `< 3` lap).

*Catatan temuan 2026:* di sesi FP, sebagian stint mencampur lap push dan lap cool-down yang masih berada di dalam batas `107%`, sehingga menaikkan bias slope OLS. Lihat bagian kalibrasi di bawah.

---

## 2. Koreksi fuel (`engine/longRun.ts`)

Alih-alih konstanta lama `0.06 s/lap` (berasal dari era batas bensin 110 kg), koreksi dihitung per sirkuit:

```text
fuelPerLapSec = fuelEffectSecPerKg * (raceFuelKg / raceLaps)
```

Parameter default:
- `fuelEffectSecPerKg = 0.035` s/kg/lap (rentang fisika umum 0.03–0.04 s/kg/lap).
- `raceFuelKg = 70` kg (target beban bensin race di regulasi 2026 berbasis batas energi).
- `raceLaps`: diambil dari balapan referensi sirkuit (default fallback `57`).

Contoh pada race 57 lap: `0.035 * (70 / 57) ≈ 0.043 s/lap`. Di UI, angka long run selalu diberi label **`Fuel-corrected (estimate)`**.

---

## 3. Degradasi ban (`engine/degradation.ts`)

- Menggunakan regresi linier biasa (OLS) per stint kering (`SOFT`, `MEDIUM`, `HARD`) dengan minimal **5 lap bersih**.
- `rawSlopeSecPerLap`: slope langsung dari `lapDuration` terhadap offset lap dalam stint.
- `correctedSlopeSecPerLap = rawSlopeSecPerLap + fuelPerLapSec`.
- Agregasi lintas stint memakai **median** agar tahan terhadap satu stint yang berisik.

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

Total waktu simulasi untuk urutan compound yang valid (minimal 2 compound kering berbeda):

```text
stintTime(L) = L * basePace + deg * (L * (L - 1) / 2)
totalTime    = sum(stintTime) + stops * pitLossSec
```

- `degSecPerLap` diberi floor `0.01 s/lap` agar noise negatif tidak menghasilkan stint tak terbatas.
- Batas maksimum stint: `SOFT <= 48%`, `MEDIUM <= 68%`, `HARD <= 88%` dari jumlah lap race.
- Bila ada compound kering tanpa data long run FP, nilainya disintesis dari offset konservatif terhadap `MEDIUM` (`SOFT`: `-0.45s`, `+0.03 s/lap`; `HARD`: `+0.40s`, `-0.025 s/lap`) dan dicantumkan eksplisit pada `synthesizedCompounds`.
- **Pit window:** rentang lap pit yang selisih waktunya `<= 1.5s` dari optimum urutan tersebut.
- Semua hasil wajib diberi label **`Estimate (indicative)`**.

---

## 7. Hasil kalibrasi & backtest 2026 (`scripts/strategyBacktest.ts`)

Dijalankan terhadap `F1GStats/f1gstats-sessions.sqlite` (115/115 sesi final musim 2026, 20 race kering).

### A. Kalibrasi fuel correction (52 pasangan round×compound)

Membandingkan `rawSlope` FP (bahan bakar relatif konstan per stint pendek) vs `correctedSlope` Race (beban bensin turun sepanjang balapan):

| `fuelEffectSecPerKg` | n | Bias (s/lap) | MAE (s/lap) | Median \|Err\| (s/lap) |
|---:|---:|---:|---:|---:|
| 0.000 | 52 | +0.4379 | 0.5154 | 0.1450 |
| 0.020 | 52 | +0.4141 | 0.5049 | 0.1354 |
| 0.030 | 52 | +0.4022 | 0.5005 | 0.1288 |
| **0.035** (default) | 52 | +0.3963 | 0.4988 | **0.1276** |
| 0.040 | 52 | +0.3903 | 0.4974 | 0.1257 |
| 0.050 | 52 | +0.3784 | 0.4956 | 0.1172 |
| 0.060 | 52 | +0.3665 | 0.4940 | 0.1172 |

**Analisis sensitivitas outlier threshold (diagnostik):**

| `outlierThreshold` | n | Med FP Raw | Med Race Raw | Med \|FPraw − RCcorr\| | Med \|FPraw − RCraw\| |
|---:|---:|---:|---:|---:|---:|
| 1.07 (saat ini) | 59 | 0.1017 | 0.0057 | 0.1379 | 0.1524 |
| 1.04 | 59 | 0.0985 | 0.0033 | 0.1102 | 0.1231 |
| 1.03 | 59 | 0.0948 | 0.0035 | 0.0981 | 0.1065 |
| 1.02 | 59 | 0.0772 | 0.0033 | 0.0877 | 0.0923 |

Temuan jujur:
1. Koreksi fuel secara konsisten memperkecil error antara FP dan Race di seluruh threshold (`0.1379 < 0.1524`, `0.0877 < 0.0923`).
2. Default tetap **`0.035 s/kg/lap`** karena berada tepat di tengah rentang fisika (tidak di-tuning berlebihan pada noise FP).
3. Bias besar (`+0.396 s/lap`) bukan berasal dari koreksi fuel, melainkan karena sebagian stint FP mencampur lap push dan cool-down di bawah batas `107%`. Memperketat filter outlier khusus long-run (mis. `1.02–1.03` atau filter MAD) adalah kandidat perbaikan paling berdampak untuk iterasi berikutnya.

### B. Backtest strategi 1-stop vs 2-stop (20 race kering 2026)

- Akurasi jumlah stop (modal top-10 finisher vs prediksi): **7 / 20 (35.0%)**.
- Median `|error lap pit pertama|`: **9.0 lap**.
- Keterbatasan utama: tidak memodelkan traffic, undercut/overcut, warm-up ban, evolusi trek antar hari, Safety Car/VSC oportunistik, maupun pergantian ban saat Red Flag (contoh: R13 Monza modal `0` stop normal pada batas `<= 60s`).

---

## 8. Anomali diketahui (prioritas investigasi berikutnya)

Pada data 2026 (`f1gstats-sessions.sqlite`), ditemukan anomali urutan pace antar compound:

- **`HARD.basePaceSec < SOFT.basePaceSec`** pada **11 / 20** round yang memiliki kedua compound.
- **`HARD.basePaceSec < MEDIUM.basePaceSec`** pada **11 / 20** round yang memiliki kedua compound.
- **Contoh konkret (`R23 Abu Dhabi FP2`):**
  - `SOFT` (13 stint): base `1:30.513`, slope `+0.104 s/lap`
  - `MEDIUM` (5 stint): base `1:30.653`, slope `+0.163 s/lap`
  - `HARD` (4 stint): base `1:29.713`, slope `+0.075 s/lap`
  - Penyebab langsung terlihat di stint `HARD` tersebut: `GAS` 5-lap `mean 87.61s / base 87.76s (slope -0.038, r2 0.38)` bercampur dengan `GAS` 11-lap `mean 91.37s / base 90.12s (slope +0.251, r2 0.89)` serta `HUL` 5-lap `base 94.39s (slope -0.546, r2 0.03)`.

### 4 akar masalah yang terverifikasi

1. **Stint pendek low-fuel tercampur dengan race sim high-fuel:** `minStintLaps = 5` masih meloloskan stint 5-lap bahan bakar ringan (mis. `GAS HARD 87.76s`) berdampingan dengan stint race sim 11-lap (`90.12s`).
2. **Bias seleksi tim/driver:** membandingkan median waktu absolut lintas seluruh grid mencampur mobil papan atas dan papan bawah saat tim yang berbeda menguji compound yang berbeda.
3. **Threshold outlier terlalu longgar (`107%`) & intercept OLS terdistorsi:** lap cool-down/push di dalam `107%` menghasilkan stint ber-R² sangat rendah (mis. `r2 = 0.03, slope = -0.546 s/lap`) yang merusak slope sekaligus `basePaceSec` hasil ekstrapolasi intercept.
4. **Penggabungan lintas sesi (`FP1 + FP2 + FP3`) tanpa offset evolusi trek:** sesi FP1 yang masih *green track* lazimnya 1–2 detik lebih lambat dibanding FP2/FP3.

### Usulan perbaikan untuk iterasi berikutnya

1. **Perketat kelayakan long-run & filter outlier:** naikkan syarat minimum (mis. `>= 7–8` lap bersih), tambahkan filter pita pace terhadap waktu tercepat sesi (mis. `+3.5%` s/d `+8%` untuk memisahkan race sim dari run low-fuel), dan perketat outlier dalam stint ke `1.02–1.03` atau MAD/IQR (buang pasangan lap cool-down).
2. **Gunakan offset compound relatif dalam driver/tim yang sama:** hitung delta antar compound dari driver/tim yang sama pada sesi yang sama (atau kurangi baseline kecepatan tim) alih-alih median absolut lintas grid.
3. **Normalisasi evolusi trek & regresi robust:** beri offset per sesi sebelum menggabungkan FP1/FP2/FP3 (atau prioritaskan FP2 untuk akhir pekan standar dan FP1 untuk sprint), serta gunakan median/Theil-Sen/Huber alih-alih intercept OLS mentah untuk `basePaceSec`.
4. **Validasi ulang** setiap perubahan dengan `bun run scripts/strategyBacktest.ts` (target: urutan `SOFT < MEDIUM < HARD` masuk akal dan akurasi jumlah stop 2026 meningkat).

---

## 9. Cara menjalankan ulang backtest

```powershell
bun run scripts/strategyBacktest.ts
```

Lihat juga [MERGE_FASTF1.md](MERGE_FASTF1.md) untuk peta fase keseluruhan.
