# DeformX Setup Guide (macOS 8 GB RAM Optimized)

## 1. Prerequisites
- **Python:** 3.11+ (`python3 --version`)
- **Node.js:** 20+ (`node --version`) and `npm`

### Optional External FEA Solvers (macOS)
Install Gmsh and CalculiX via Homebrew when ready for large-scale batch meshing:
```bash
brew install gmsh calculix
```
*(Note: On 8 GB RAM macOS, DeformX defaults to `MAX_CONCURRENT_FEA_JOBS=1` and includes a built-in Python/SciPy 2D plane-stress CST solver for immediate simulation.)*

## 2. Backend Startup
```bash
cd deformx/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Health check: `curl http://localhost:8000/api/v1/health`

## 3. Frontend Startup
```bash
cd deformx/frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.
