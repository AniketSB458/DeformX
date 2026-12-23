# DeformX — Intelligent Stress & Deformation Prediction Platform

**Simulate. Predict. Optimize.**

DeformX is a full-stack computational mechanics and machine learning research platform for rapid 2D plane-stress and deformation prediction in rectangular flat plates with a circular hole under static tensile loading.

## Strict Research Scope (SOW)
- **Geometry:** 2D rectangular flat plate with one circular hole (central and off-centre)
- **Physics:** 2D plane stress, linear elastic, small deformation, static tensile loading
- **Materials:** Structural Steel & Aluminium
- **Training Hole Ratio ($d/W$):** `0.10` – `0.50`
- **Out-of-Range Evaluation ($d/W$):** `0.50` – `0.60`

## Monorepo Structure
- `frontend/` — React + TypeScript + Vite + Tailwind CSS + Three.js
- `backend/` — Python FastAPI + Pydantic + NumPy + SciPy
- `fea-engine/` — 2D plane-stress CST solver & Gmsh + CalculiX/FEniCS pipeline
- `ml-engine/` — B0 Analytical Baseline, M1 XGBoost, M2 PyTorch U-Net CNN
- `research/` — External dataset reports (Mendeley, SimuStruct, Zenodo) and SOW methodology
- `storage/` — Local disk artifact store (raw, processed, simulations, models, reports)
- `docs/` — Setup guide (macOS 8 GB RAM)

## Quick Start
See [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md) for complete setup instructions.
