"""Backend API for ML Training Center (B0, M1, M2) and 5-Run Model Comparison."""

from __future__ import annotations

import json
import pickle
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional

import pandas as pd
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.core.config import get_settings

ML_ENGINE_DIR = Path(__file__).resolve().parents[3] / "ml-engine"
if str(ML_ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_ENGINE_DIR))

from evaluation.five_run_eval import compute_scalar_metrics, run_five_seed_comparison  # noqa: E402
from models.b0_analytical import predict_b0  # noqa: E402
from models.m1_classical import build_feature_matrix, compute_physics_scales, train_and_evaluate_m1  # noqa: E402
from models.m2_unet import train_and_evaluate_m2  # noqa: E402

router = APIRouter(tags=["ML Training & Evaluation"])

_ML_LOCK = threading.Lock()
_TRAIN_STATE: Dict[str, Any] = {
    "status": "idle",
    "model": None,
    "dataset_version": None,
    "started_at": None,
    "finished_at": None,
    "metrics": None,
    "train_losses": [],
    "val_losses": [],
    "checkpoint_path": None,
    "error": None,
}
_COMPARE_STATE: Dict[str, Any] = {
    "status": "idle",
    "dataset_version": None,
    "started_at": None,
    "finished_at": None,
    "error": None,
}


class TrainModelRequest(BaseModel):
    dataset_version: str = Field(default="v1_1500")
    model_type: Literal["B0", "M1", "M2"] = "M1"
    m1_algo: Literal["xgboost", "random_forest", "mlp"] = "xgboost"
    seed: int = 42
    n_estimators: int = Field(default=250, ge=10, le=1000)
    max_depth: int = Field(default=6, ge=2, le=20)
    learning_rate: float = Field(default=0.06, gt=0, le=1.0)
    m2_epochs: int = Field(default=20, ge=1, le=200)


class CompareFiveRunRequest(BaseModel):
    dataset_version: str = Field(default="v1_1500")
    m1_algo: Literal["xgboost", "random_forest", "mlp"] = "xgboost"
    m2_epochs: int = Field(default=20, ge=1, le=200)


def _list_checkpoints() -> List[Dict[str, Any]]:
    models_root = get_settings().storage_path / "models"
    if not models_root.exists():
        return []
    out: List[Dict[str, Any]] = []
    for p in sorted(models_root.rglob("*")):
        if p.is_file() and p.suffix in (".joblib", ".pkl", ".pt"):
            out.append(
                {
                    "name": p.name,
                    "model_family": p.parent.name.upper(),
                    "size_kb": round(p.stat().st_size / 1024.0, 1),
                    "modified_at": datetime.fromtimestamp(p.stat().st_mtime, tz=timezone.utc).isoformat(),
                    "path": str(p),
                }
            )
    return out


@router.get("/ml/status")
def get_ml_status() -> Dict[str, Any]:
    with _ML_LOCK:
        state = dict(_TRAIN_STATE)
    state["checkpoints"] = _list_checkpoints()
    return state


@router.post("/ml/train")
def start_ml_training(payload: TrainModelRequest) -> Dict[str, Any]:
    settings = get_settings()
    ds_dir = settings.storage_path / "datasets" / payload.dataset_version
    if not (ds_dir / "train.csv").exists() or not (ds_dir / "test.csv").exists():
        raise HTTPException(status_code=404, detail=f"Dataset '{payload.dataset_version}' splits not found")

    with _ML_LOCK:
        if _TRAIN_STATE["status"] == "running":
            raise HTTPException(status_code=409, detail="A training job is already running")
        _TRAIN_STATE.update(
            {
                "status": "running",
                "model": payload.model_type,
                "dataset_version": payload.dataset_version,
                "started_at": datetime.now(timezone.utc).isoformat(),
                "finished_at": None,
                "metrics": None,
                "train_losses": [],
                "val_losses": [],
                "checkpoint_path": None,
                "error": None,
            }
        )

    def _worker() -> None:
        try:
            train_df = pd.read_csv(ds_dir / "train.csv")
            val_df = pd.read_csv(ds_dir / "validation.csv")
            test_df = pd.read_csv(ds_dir / "test.csv")
            oor_path = ds_dir / "out_of_range.csv"
            oor_df = pd.read_csv(oor_path) if oor_path.exists() else None

            y_te_s = test_df["max_von_mises_mpa"].to_numpy()
            y_te_d = test_df["max_deformation_mm"].to_numpy()
            models_dir = settings.storage_path / "models"

            if payload.model_type == "B0":
                s_pred, d_pred, meta = predict_b0(test_df)
                metrics = compute_scalar_metrics(y_te_s, s_pred, y_te_d, d_pred)
                metrics.update(meta)
                tr_losses, va_losses, ckpt = [], [], None
            elif payload.model_type == "M1":
                ckpt = str(models_dir / "m1" / f"m1_{payload.m1_algo}_seed{payload.seed}.pkl")
                out = train_and_evaluate_m1(
                    train_df, val_df, test_df, oor_df=oor_df,
                    algo=payload.m1_algo, seed=payload.seed,
                    n_estimators=payload.n_estimators, max_depth=payload.max_depth,
                    learning_rate=payload.learning_rate, checkpoint_path=ckpt,
                )
                metrics = compute_scalar_metrics(y_te_s, out["test_pred_stress"], y_te_d, out["test_pred_disp"])
                metrics["train_time_sec"] = out["train_time_sec"]
                metrics["per_sample_ms"] = out["per_sample_ms"]
                tr_losses, va_losses = [], []
            else:
                ckpt = str(models_dir / "m2" / f"m2_unet_seed{payload.seed}.pt")
                out = train_and_evaluate_m2(
                    train_df, val_df, test_df, dataset_dir=ds_dir, oor_df=oor_df,
                    seed=payload.seed, epochs=payload.m2_epochs, checkpoint_path=ckpt,
                )
                te = out["test"]
                metrics = compute_scalar_metrics(y_te_s, te["pred_peak_stress"], y_te_d, te["pred_max_disp"])
                metrics["map_stress_mae_mpa"] = te["map_stress_mae_mpa"]
                metrics["hole_region_stress_mae_mpa"] = te["hole_region_stress_mae_mpa"]
                metrics["train_time_sec"] = out["train_time_sec"]
                metrics["per_sample_ms"] = te["per_sample_ms"]
                tr_losses, va_losses = out["train_losses"], out["val_losses"]

            with _ML_LOCK:
                _TRAIN_STATE.update(
                    {
                        "status": "completed",
                        "finished_at": datetime.now(timezone.utc).isoformat(),
                        "metrics": metrics,
                        "train_losses": tr_losses,
                        "val_losses": va_losses,
                        "checkpoint_path": ckpt,
                    }
                )
        except Exception as exc:
            with _ML_LOCK:
                _TRAIN_STATE.update(
                    {
                        "status": "failed",
                        "finished_at": datetime.now(timezone.utc).isoformat(),
                        "error": f"{type(exc).__name__}: {exc}",
                    }
                )

    threading.Thread(target=_worker, daemon=True).start()
    return {"started": True, "model": payload.model_type, "dataset_version": payload.dataset_version}


@router.get("/ml/comparison")
def get_five_run_comparison() -> Dict[str, Any]:
    reports_dir = get_settings().storage_path / "reports"
    rep_file = reports_dir / "model_comparison_5run.json"
    report = json.loads(rep_file.read_text(encoding="utf-8")) if rep_file.exists() else None
    with _ML_LOCK:
        state = dict(_COMPARE_STATE)
    return {"job": state, "report": report}


@router.post("/ml/compare-5run")
def start_five_run_comparison(payload: CompareFiveRunRequest) -> Dict[str, Any]:
    settings = get_settings()
    ds_dir = settings.storage_path / "datasets" / payload.dataset_version
    if not (ds_dir / "train.csv").exists() or not (ds_dir / "test.csv").exists():
        raise HTTPException(status_code=404, detail=f"Dataset '{payload.dataset_version}' splits not found")

    with _ML_LOCK:
        if _COMPARE_STATE["status"] == "running":
            raise HTTPException(status_code=409, detail="5-run comparison is already running")
        _COMPARE_STATE.update(
            {
                "status": "running",
                "dataset_version": payload.dataset_version,
                "started_at": datetime.now(timezone.utc).isoformat(),
                "finished_at": None,
                "error": None,
            }
        )

    def _worker() -> None:
        try:
            run_five_seed_comparison(
                dataset_dir=ds_dir,
                reports_dir=settings.storage_path / "reports",
                m1_algo=payload.m1_algo,
                m2_epochs=payload.m2_epochs,
            )
            with _ML_LOCK:
                _COMPARE_STATE.update(
                    {
                        "status": "completed",
                        "finished_at": datetime.now(timezone.utc).isoformat(),
                    }
                )
        except Exception as exc:
            with _ML_LOCK:
                _COMPARE_STATE.update(
                    {
                        "status": "failed",
                        "finished_at": datetime.now(timezone.utc).isoformat(),
                        "error": f"{type(exc).__name__}: {exc}",
                    }
                )

    threading.Thread(target=_worker, daemon=True).start()
    return {"started": True, "dataset_version": payload.dataset_version}


@router.get("/ml/comparison/export/{fmt}")
def export_five_run_comparison(fmt: Literal["csv", "json"]) -> FileResponse:
    rep_file = get_settings().storage_path / "reports" / f"model_comparison_5run.{fmt}"
    if not rep_file.exists():
        raise HTTPException(status_code=404, detail="5-run comparison report not generated yet")
    return FileResponse(path=str(rep_file), filename=rep_file.name)


@router.get("/ml/registry")
def get_model_registry() -> Dict[str, Any]:
    settings = get_settings()
    reg_file = settings.storage_path / "models" / "registry.json"
    registry = {"approved_model": None, "approved_at": None, "notes": ""}
    if reg_file.exists():
        try:
            registry.update(json.loads(reg_file.read_text(encoding="utf-8")))
        except Exception:
            pass
    return {"registry": registry, "checkpoints": _list_checkpoints()}


@router.post("/ml/approve")
def approve_model(model_name: str, notes: str = "") -> Dict[str, Any]:
    settings = get_settings()
    models_dir = settings.storage_path / "models"
    models_dir.mkdir(parents=True, exist_ok=True)
    reg_file = models_dir / "registry.json"
    payload = {
        "approved_model": model_name,
        "approved_at": datetime.now(timezone.utc).isoformat(),
        "notes": notes,
    }
    reg_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


class SinglePredictRequest(BaseModel):
    plate_length_mm: float = Field(default=120.0, gt=0)
    plate_width_mm: float = Field(default=60.0, gt=0)
    thickness_mm: float = Field(default=4.0, gt=0)
    hole_diameter_mm: float = Field(default=10.0, gt=0)
    hole_center_x_mm: float = Field(default=60.0)
    hole_center_y_mm: float = Field(default=30.0)
    applied_traction_mpa: float = Field(default=4.1667, gt=0)
    young_modulus_mpa: float = Field(default=71000.0, gt=0)
    poisson_ratio: float = Field(default=0.33, gt=0, lt=0.5)
    is_central_hole: bool = True


@router.post("/ml/predict-single")
def predict_single_design(payload: SinglePredictRequest) -> Dict[str, Any]:
    """Predict peak stress & max deformation using B0 and trained M1 checkpoint on v1_1500."""
    settings = get_settings()
    row_df = pd.DataFrame(
        [
            {
                "plate_length_mm": payload.plate_length_mm,
                "plate_width_mm": payload.plate_width_mm,
                "thickness_mm": payload.thickness_mm,
                "hole_diameter_mm": payload.hole_diameter_mm,
                "d_over_w": payload.hole_diameter_mm / payload.plate_width_mm,
                "l_over_w": payload.plate_length_mm / payload.plate_width_mm,
                "hole_center_x_mm": payload.hole_center_x_mm,
                "hole_center_y_mm": payload.hole_center_y_mm,
                "applied_traction_mpa": payload.applied_traction_mpa,
                "young_modulus_mpa": payload.young_modulus_mpa,
                "poisson_ratio": payload.poisson_ratio,
                "is_central_hole": payload.is_central_hole,
            }
        ]
    )

    b0_s, b0_d, _ = predict_b0(row_df)

    m1_dir = settings.storage_path / "models" / "m1"
    ckpts = sorted(m1_dir.glob("*.pkl")) if m1_dir.exists() else []
    if not ckpts:
        # Auto-train and save default M1 checkpoint on v1_1500 if available
        ds_dir = settings.storage_path / "datasets" / "v1_1500"
        if (ds_dir / "train.csv").exists() and (ds_dir / "validation.csv").exists() and (ds_dir / "test.csv").exists():
            default_ckpt = m1_dir / "m1_xgboost_seed42.pkl"
            train_and_evaluate_m1(
                pd.read_csv(ds_dir / "train.csv"),
                pd.read_csv(ds_dir / "validation.csv"),
                pd.read_csv(ds_dir / "test.csv"),
                algo="xgboost",
                seed=42,
                checkpoint_path=default_ckpt,
            )
            ckpts = [default_ckpt]

    m1_stress = None
    m1_disp = None
    m1_model = None
    if ckpts:
        with ckpts[-1].open("rb") as f:
            bundle = pickle.load(f)
        X_s = bundle["scaler"].transform(build_feature_matrix(row_df))
        raw_s = float(bundle["model_stress"].predict(X_s)[0])
        raw_d = float(bundle["model_disp"].predict(X_s)[0])
        if bundle.get("dimensionless"):
            sn, ud = compute_physics_scales(row_df)
            raw_s *= float(sn[0])
            raw_d *= float(ud[0])
        m1_stress = round(raw_s, 4)
        m1_disp = round(raw_d, 6)
        m1_model = ckpts[-1].name

    return {
        "b0_stress_mpa": round(float(b0_s[0]), 4),
        "b0_disp_mm": round(float(b0_d[0]), 6),
        "m1_stress_mpa": m1_stress,
        "m1_disp_mm": m1_disp,
        "m1_model": m1_model,
    }
