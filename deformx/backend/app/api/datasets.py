"""Backend API for FEA Dataset Center & Generator."""

from __future__ import annotations

import json
import sys
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.core.config import get_settings

FEA_ENGINE_DIR = Path(__file__).resolve().parents[3] / "fea-engine"
if str(FEA_ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(FEA_ENGINE_DIR))

from simulation_pipeline.dataset_builder import BatchProgress, run_dataset_generation  # noqa: E402
from simulation_pipeline.sampler import SamplerConfig, generate_design_manifest  # noqa: E402

router = APIRouter(tags=["Dataset Center & Generator"])

_JOBS_LOCK = threading.Lock()
_ACTIVE_JOBS: Dict[str, Dict[str, Any]] = {}


class GenerateDatasetRequest(BaseModel):
    version: str = Field(default="v1_1500", min_length=1, max_length=64)
    in_range_count: int = Field(default=1500, ge=10, le=5000)
    out_of_range_count: int = Field(default=100, ge=0, le=1000)
    max_workers: int = Field(default=2, ge=1, le=4)
    use_mesh_convergence: bool = True
    seed: int = 42


def _datasets_root() -> Path:
    root = get_settings().storage_path / "datasets"
    root.mkdir(parents=True, exist_ok=True)
    return root


def _read_json_safe(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _inspect_dataset_dir(ds_dir: Path) -> Dict[str, Any]:
    version = ds_dir.name
    manifest_csv = ds_dir / "designs_manifest.csv"
    meta_csv = ds_dir / "simulation_metadata.csv"
    version_json = _read_json_safe(ds_dir / "version_manifest.json", {})
    quality_json = _read_json_safe(ds_dir / "reports" / "dataset_quality_report.json", {})
    failed_json = _read_json_safe(ds_dir / "reports" / "failed_simulations_report.json", [])
    conv_json = _read_json_safe(ds_dir / "reports" / "mesh_convergence_report.json", [])

    total_target = 0
    if manifest_csv.exists():
        try:
            total_target = len(pd.read_csv(manifest_csv))
        except Exception:
            total_target = 0

    completed_count = 0
    split_counts = {"train": 0, "validation": 0, "test": 0, "out_of_range": 0}
    material_counts = {"steel": 0, "aluminium": 0}
    recent_rows: List[dict] = []

    if meta_csv.exists():
        try:
            df = pd.read_csv(meta_csv)
            completed_count = len(df)
            for s in split_counts:
                split_counts[s] = int((df["split"] == s).sum()) if "split" in df.columns else 0
            for m in material_counts:
                material_counts[m] = int((df["material"] == m).sum()) if "material" in df.columns else 0
            recent_rows = df.tail(15).iloc[::-1].fillna("").to_dict(orient="records")
        except Exception:
            pass

    failed_count = len(failed_json) if isinstance(failed_json, list) else 0
    pending_count = max(0, total_target - completed_count - failed_count)

    with _JOBS_LOCK:
        job_info = _ACTIVE_JOBS.get(version)
        job_status = job_info["progress"].status if job_info else ("completed" if total_target > 0 and pending_count == 0 else "idle")
        recent_logs = list(job_info["progress"].recent_logs) if job_info else []

    conv_count = len(conv_json) if isinstance(conv_json, list) else 0
    conv_ok = sum(1 for c in conv_json if isinstance(c, dict) and c.get("converged")) if conv_count else 0

    return {
        "version": version,
        "status": job_status,
        "frozen": bool(version_json.get("frozen", False)),
        "total_target": total_target,
        "completed_count": completed_count,
        "pending_count": pending_count,
        "failed_count": failed_count,
        "split_counts": split_counts,
        "material_counts": material_counts,
        "quality_report": quality_json,
        "failed_report": failed_json[:25] if isinstance(failed_json, list) else [],
        "convergence_summary": {
            "recorded_cases": conv_count,
            "converged_cases": conv_ok,
            "convergence_rate_pct": round((conv_ok / conv_count) * 100.0, 2) if conv_count else 0.0,
        },
        "recent_logs": recent_logs,
        "recent_rows": recent_rows,
        "checksums_sha256": version_json.get("checksums_sha256", {}),
    }


@router.get("/datasets")
def list_datasets() -> List[Dict[str, Any]]:
    root = _datasets_root()
    dirs = sorted([d for d in root.iterdir() if d.is_dir()], key=lambda p: p.name)
    return [_inspect_dataset_dir(d) for d in dirs]


@router.get("/datasets/{version}/status")
def get_dataset_status(version: str) -> Dict[str, Any]:
    ds_dir = _datasets_root() / version
    if not ds_dir.exists():
        raise HTTPException(status_code=404, detail=f"Dataset '{version}' not found")
    return _inspect_dataset_dir(ds_dir)


@router.post("/datasets/generate")
def start_dataset_generation(payload: GenerateDatasetRequest) -> Dict[str, Any]:
    safe_ver = "".join(ch for ch in payload.version if ch.isalnum() or ch in ("_", "-"))
    if not safe_ver:
        raise HTTPException(status_code=400, detail="Invalid dataset version name")

    with _JOBS_LOCK:
        existing = _ACTIVE_JOBS.get(safe_ver)
        if existing and existing["progress"].status == "running":
            raise HTTPException(status_code=409, detail=f"Generation job for '{safe_ver}' is already running")

        cancel_ev = threading.Event()
        prog = BatchProgress(
            dataset_version=safe_ver,
            status="running",
            total_target=payload.in_range_count + payload.out_of_range_count,
        )
        _ACTIVE_JOBS[safe_ver] = {"cancel": cancel_ev, "progress": prog}

    ds_dir = _datasets_root() / safe_ver

    def _worker() -> None:
        cfg = SamplerConfig(
            seed=payload.seed,
            total_in_range=payload.in_range_count,
            out_of_range_count=payload.out_of_range_count,
        )
        in_range, oor = generate_design_manifest(cfg)
        all_designs = in_range + oor

        def _cb(p: BatchProgress) -> None:
            with _JOBS_LOCK:
                if safe_ver in _ACTIVE_JOBS:
                    _ACTIVE_JOBS[safe_ver]["progress"] = p

        run_dataset_generation(
            designs=all_designs,
            dataset_dir=ds_dir,
            dataset_version=safe_ver,
            max_workers=payload.max_workers,
            use_mesh_convergence=payload.use_mesh_convergence,
            cancel_event=cancel_ev,
            progress_cb=_cb,
        )

    t = threading.Thread(target=_worker, daemon=True)
    t.start()
    return {"started": True, "version": safe_ver, "total_target": payload.in_range_count + payload.out_of_range_count}


@router.post("/datasets/{version}/cancel")
def cancel_dataset_generation(version: str) -> Dict[str, Any]:
    with _JOBS_LOCK:
        job = _ACTIVE_JOBS.get(version)
        if not job or job["progress"].status != "running":
            return {"cancelled": False, "detail": "No active running job for this version"}
        job["cancel"].set()
        return {"cancelled": True, "version": version}


@router.post("/datasets/{version}/freeze")
def toggle_freeze_dataset(version: str, frozen: bool = True) -> Dict[str, Any]:
    ds_dir = _datasets_root() / version
    if not ds_dir.exists():
        raise HTTPException(status_code=404, detail="Dataset not found")
    vfile = ds_dir / "version_manifest.json"
    data = _read_json_safe(vfile, {"dataset_version": version})
    data["frozen"] = frozen
    vfile.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return {"version": version, "frozen": frozen}


@router.get("/datasets/{version}/export/{target}")
def export_dataset_file(version: str, target: str) -> FileResponse:
    ds_dir = _datasets_root() / version
    file_map = {
        "all": ds_dir / "simulation_metadata.csv",
        "train": ds_dir / "train.csv",
        "validation": ds_dir / "validation.csv",
        "test": ds_dir / "test.csv",
        "out_of_range": ds_dir / "out_of_range.csv",
        "quality_report": ds_dir / "reports" / "dataset_quality_report.json",
        "convergence_report": ds_dir / "reports" / "mesh_convergence_report.json",
        "failed_report": ds_dir / "reports" / "failed_simulations_report.json",
    }
    fpath = file_map.get(target)
    if not fpath or not fpath.exists():
        raise HTTPException(status_code=404, detail=f"Export target '{target}' not available for '{version}'")
    return FileResponse(path=str(fpath), filename=f"{version}_{fpath.name}")


@router.get("/datasets/{version}/raw/{sim_id}")
def list_raw_simulation_files(version: str, sim_id: str) -> Dict[str, Any]:
    ds_dir = _datasets_root() / version
    raw_dir = ds_dir / "raw" / sim_id
    npz_file = ds_dir / "processed" / "fields" / f"{sim_id}.npz"
    if not raw_dir.exists():
        raise HTTPException(status_code=404, detail=f"Raw directory for '{sim_id}' not found")
    files = sorted(f.name for f in raw_dir.iterdir() if f.is_file())
    return {
        "sim_id": sim_id,
        "raw_dir": str(raw_dir),
        "raw_files": files,
        "processed_npz_exists": npz_file.exists(),
    }


@router.get("/datasets/{version}/cases")
def list_dataset_cases(version: str, split: Optional[str] = None, limit: int = 200) -> List[Dict[str, Any]]:
    ds_dir = _datasets_root() / version
    meta_csv = ds_dir / "simulation_metadata.csv"
    if not meta_csv.exists():
        raise HTTPException(status_code=404, detail=f"Dataset '{version}' metadata not found")
    df = pd.read_csv(meta_csv)
    if split:
        df = df[df["split"] == split]
    cols = [
        "sim_id",
        "split",
        "material",
        "plate_length_mm",
        "plate_width_mm",
        "thickness_mm",
        "hole_diameter_mm",
        "hole_center_x_mm",
        "hole_center_y_mm",
        "d_over_w",
        "applied_traction_mpa",
        "applied_force_n",
        "max_von_mises_mpa",
        "max_deformation_mm",
        "stress_concentration_kt_net",
    ]
    avail = [c for c in cols if c in df.columns]
    return df[avail].head(max(1, min(limit, 500))).fillna(0).to_dict(orient="records")

