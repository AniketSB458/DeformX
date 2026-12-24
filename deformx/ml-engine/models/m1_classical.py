"""
M1 Classical Machine Learning models (XGBoost / RandomForest / MLP)
predicting peak von Mises stress and maximum deformation from design parameters.
"""

from __future__ import annotations

import pickle
import time
from pathlib import Path
from typing import Any, Dict, Tuple

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

FEATURE_COLS = [
    "plate_length_mm",
    "plate_width_mm",
    "thickness_mm",
    "hole_diameter_mm",
    "d_over_w",
    "l_over_w",
    "hole_center_x_mm",
    "hole_center_y_mm",
    "applied_traction_mpa",
    "young_modulus_mpa",
    "poisson_ratio",
    "is_central_hole",
]


def build_feature_matrix(df: pd.DataFrame) -> np.ndarray:
    work = df.copy()
    work["is_central_hole"] = work["is_central_hole"].astype(float)
    base = work[FEATURE_COLS].to_numpy(dtype=np.float64)

    # Physics-informed engineered features
    w = work["plate_width_mm"].to_numpy(dtype=np.float64)
    length = work["plate_length_mm"].to_numpy(dtype=np.float64)
    d = work["hole_diameter_mm"].to_numpy(dtype=np.float64)
    cx = work["hole_center_x_mm"].to_numpy(dtype=np.float64)
    cy = work["hole_center_y_mm"].to_numpy(dtype=np.float64)
    traction = work["applied_traction_mpa"].to_numpy(dtype=np.float64)
    e_mpa = work["young_modulus_mpa"].to_numpy(dtype=np.float64)

    ecc_x = np.abs(cx - length / 2.0) / np.maximum(length, 1e-6)
    ecc_y = np.abs(cy - w / 2.0) / np.maximum(w, 1e-6)
    d_over_w = d / np.maximum(w, 1e-6)
    d_over_l = d / np.maximum(length, 1e-6)
    peterson_ktn = 3.000 - 3.140 * d_over_w + 3.667 * (d_over_w ** 2) - 1.527 * (d_over_w ** 3)
    sigma_net = traction * w / np.maximum(w - d, 1e-6)
    axial_disp_est = (traction * length) / np.maximum(e_mpa, 1e-6)

    return np.column_stack([base, ecc_x, ecc_y, d_over_l, peterson_ktn, sigma_net, axial_disp_est])


def compute_physics_scales(df: pd.DataFrame) -> Tuple[np.ndarray, np.ndarray]:
    """Return (sigma_net_mpa, axial_disp_mm) physics normalization scales."""
    w = df["plate_width_mm"].to_numpy(dtype=np.float64)
    length = df["plate_length_mm"].to_numpy(dtype=np.float64)
    d = df["hole_diameter_mm"].to_numpy(dtype=np.float64)
    traction = df["applied_traction_mpa"].to_numpy(dtype=np.float64)
    e_mpa = df["young_modulus_mpa"].to_numpy(dtype=np.float64)

    sigma_net = traction * w / np.maximum(w - d, 1e-6)
    axial_disp = (traction * length) / np.maximum(e_mpa, 1e-6)
    return sigma_net, axial_disp


def _make_regressor(algo: str, seed: int, n_estimators: int, max_depth: int, lr: float) -> Any:
    if algo == "random_forest":
        return RandomForestRegressor(n_estimators=n_estimators, max_depth=max_depth or None, random_state=seed, n_jobs=-1)
    if algo == "mlp":
        return MLPRegressor(hidden_layer_sizes=(128, 64), max_iter=500, random_state=seed, early_stopping=True)
    return XGBRegressor(
        n_estimators=n_estimators,
        max_depth=max_depth,
        learning_rate=lr,
        subsample=0.9,
        colsample_bytree=0.9,
        random_state=seed,
        n_jobs=1,
    )


def train_and_evaluate_m1(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    oor_df: pd.DataFrame | None = None,
    algo: str = "xgboost",
    seed: int = 42,
    n_estimators: int = 350,
    max_depth: int = 5,
    learning_rate: float = 0.05,
    checkpoint_path: str | Path | None = None,
) -> Dict[str, Any]:
    """Train M1 on train_df ONLY, validate on val_df, and evaluate on test_df & oor_df."""
    X_train = build_feature_matrix(train_df)
    X_val = build_feature_matrix(val_df)
    X_test = build_feature_matrix(test_df)

    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_val_s = scaler.transform(X_val)
    X_test_s = scaler.transform(X_test)

    # Dimensionless physics-normalized targets: Kt_vm = seqv / sigma_net, u_bar = disp / axial_disp
    sn_tr, ud_tr = compute_physics_scales(train_df)
    sn_va, ud_va = compute_physics_scales(val_df)
    sn_te, ud_te = compute_physics_scales(test_df)

    y_train_s = train_df["max_von_mises_mpa"].to_numpy(dtype=np.float64) / np.maximum(sn_tr, 1e-6)
    y_train_d = train_df["max_deformation_mm"].to_numpy(dtype=np.float64) / np.maximum(ud_tr, 1e-9)

    model_stress = _make_regressor(algo, seed, n_estimators, max_depth, learning_rate)
    model_disp = _make_regressor(algo, seed + 1, n_estimators, max_depth, learning_rate)

    t_train0 = time.perf_counter()
    model_stress.fit(X_train_s, y_train_s)
    model_disp.fit(X_train_s, y_train_d)
    train_time = time.perf_counter() - t_train0

    t_inf0 = time.perf_counter()
    pred_test_s = model_stress.predict(X_test_s) * sn_te
    pred_test_d = model_disp.predict(X_test_s) * ud_te
    inf_time = time.perf_counter() - t_inf0

    pred_val_s = model_stress.predict(X_val_s) * sn_va
    pred_val_d = model_disp.predict(X_val_s) * ud_va

    out: Dict[str, Any] = {
        "algo": algo,
        "seed": seed,
        "dimensionless": True,
        "train_time_sec": round(train_time, 3),
        "inference_time_sec": round(inf_time, 6),
        "per_sample_ms": round((inf_time / max(1, len(test_df))) * 1000.0, 4),
        "val_pred_stress": pred_val_s,
        "val_pred_disp": pred_val_d,
        "test_pred_stress": pred_test_s,
        "test_pred_disp": pred_test_d,
    }

    if oor_df is not None and len(oor_df) > 0:
        X_oor_s = scaler.transform(build_feature_matrix(oor_df))
        sn_oor, ud_oor = compute_physics_scales(oor_df)
        out["oor_pred_stress"] = model_stress.predict(X_oor_s) * sn_oor
        out["oor_pred_disp"] = model_disp.predict(X_oor_s) * ud_oor

    if checkpoint_path is not None:
        cp = Path(checkpoint_path)
        cp.parent.mkdir(parents=True, exist_ok=True)
        with cp.open("wb") as f:
            pickle.dump(
                {
                    "scaler": scaler,
                    "model_stress": model_stress,
                    "model_disp": model_disp,
                    "algo": algo,
                    "seed": seed,
                    "dimensionless": True,
                },
                f,
            )
        out["checkpoint_path"] = str(cp)

    return out
