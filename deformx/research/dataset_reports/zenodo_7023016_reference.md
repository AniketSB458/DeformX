# Zenodo Record 7023016 — Verified Research Reference Summary

- **Title:** *Stress Study by the Finite Element Analysis of a Plate with a Central Hole*
- **Authors:** Ammar Yaseen Burjes, Abdulkahliq Ayuob Sulaiman, Haneafa Yahya Najm (2022)
- **Original URL:** https://zenodo.org/records/7023016
- **DOI:** `10.5281/jgsr.2022.7023016`
- **Downloaded File:** `research/papers/zenodo_7023016_jgsr15920102.pdf` (`330,660` bytes / `323 KB`)
- **Classification:** **C. Reference and validation only** (PDF study; no raw nodal mesh/result files available for direct ML training).

## Target Object Extracted from Paper
- **Geometry:** 2D rectangular flat plate with a **central circular hole**
- **Plate Width ($W$):** `60 mm`
- **Hole Diameter ($D$):** `10 mm` ($D/W = 10/60 = 0.1667$, within DeformX SOW training range `0.10–0.50`)
- **Thickness Cases ($t$):** `4 mm`, `6 mm`, `8 mm`, `10 mm`
- **Applied Tensile Load ($F$):** `1,000 N` (uniform static tension)
- **Materials Studied:**
  - **Aluminium Alloy:** $E = 71,000\text{ MPa}$, $\nu = 0.33$ *(Matches DeformX SOW Aluminium scope)*
  - **Titanium Alloy:** $E = 96,000\text{ MPa}$, $\nu = 0.36$ *(Outside SOW Steel/Aluminium scope; reference only)*

## Published Benchmark Results (Aluminium Alloy, $D=10\text{ mm}, W=60\text{ mm}, F=1,000\text{ N}$)
| Thickness (mm) | Nominal Stress (MPa) | ANSYS Max Stress (MPa) | Max Deformation (mm) | FEA $K_t$ | Analytical $K_t$ | Graphical $K_t$ |
|---:|---:|---:|---:|---:|---:|---:|
| 4 | 5.000 | 12.539 | 0.044679 | 2.5078 | 2.572 | 2.52 |
| 6 | 3.333 | 8.3137 | 0.023066 | 2.4944 | 2.572 | 2.52 |
| 8 | 2.500 | 6.2156 | 0.080712 | 2.4862 | 2.572 | 2.52 |
| 10 | 2.000 | 4.9350 | 0.007329 | 2.4675 | 2.572 | 2.52 |
