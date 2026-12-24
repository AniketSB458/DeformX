"""
5-Run Controlled Reproducibility Evaluation & Statistical Comparison (B0 vs M1 vs M2).
Evaluates each model across 5 fixed random seeds on the exact same frozen test split
and separately on the out-of-range (d/W 0.50-0.60) split.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from scipy import stats

ML_ENGINE_DIR = Path(__file__).resolve().parents[1]
if str(ML_ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_ENGINE_DIR))

from models.b0_analytical import predict_b0  # noqa: E402
from models.m1_classical import train_and_evaluate_m1  # noqa: E402
from models.m2_unet import load_unet_tensors, train_and_evaluate_m2  # noqa: E402

SEEDS = [42, 101, 202, 303, 404]


def compute_scalar_metrics(
    y_true_stress: np.ndarray,
    y_pred_stress: np.ndarray,
    y_true_disp: np.ndarray,
    y_pred_disp: np.ndarray,
) -> Dict[str, float]:
    s_err = np.abs(y_pred_stress - y_true_stress)
    s_pct = s_err / np.maximum(np.abs(y_true_stress), 1e-6) * 100.0
    d_err = np.abs(y_pred_disp - y_true_disp)
    d_pct = d_err / np.maximum(np.abs(y_true_disp), 1e-6) * 100.0

    within_5_s = float(np.mean(s_pct <= 5.0) * 100.0)
    within_5_d = float(np.mean(d_pct <= 5.0) * 100.0)
    both_within_5 = float(np.mean((s_pct <= 5.0) & (d_pct <= 5.0)) * 100.0)

    under_s = float(np.mean(y_pred_stress < y_true_stress) * 100.0)
    under_d = float(np.mean(y_pred_disp < y_true_disp) * 100.0)

    return {
        "peak_stress_mae_mpa": round(float(np.mean(s_err)), 4),
        "peak_stress_mape_pct": round(float(np.mean(s_pct)), 3),
        "peak_stress_within_5pct": round(within_5_s, 2),
        "max_def_mae_mm": round(float(np.mean(d_err)), 6),
        "max_def_mape_pct": round(float(np.mean(d_pct)), 3),
        "max_def_within_5pct": round(within_5_d, 2),
        "both_within_5pct": round(both_within_5, 2),
        "underprediction_stress_pct": round(under_s, 2),
        "underprediction_disp_pct": round(under_d, 2),
    }


def _aggregate_runs(runs: List[Dict[str, Any]]) -> Dict[str, Any]:
    numeric_keys = [k for k in runs[0].keys() if isinstance(runs[0][k], (int, float)) and k != "seed"]
    summary: Dict[str, Any] = {}
    for k in numeric_keys:
        vals = [float(r[k]) for r in runs]
        summary[k] = {
            "mean": round(float(np.mean(vals)), 4),
            "std": round(float(np.std(vals, ddof=1)) if len(vals) > 1 else 0.0, 4),
        }
    return summary


def run_five_seed_comparison(
    dataset_dir: str | Path,
    reports_dir: str | Path,
    m1_algo: str = "xgboost",
    m2_epochs: int = 20,
    seeds: List[int] = SEEDS,
) -> Dict[str, Any]:
    ds_path = Path(dataset_dir).resolve()
    rep_path = Path(reports_dir).resolve()
    rep_path.mkdir(parents=True, exist_ok=True)

    train_df = pd.read_csv(ds_path / "train.csv")
    val_df = pd.read_csv(ds_path / "validation.csv")
    test_df = pd.read_csv(ds_path / "test.csv")
    oor_path = ds_path / "out_of_range.csv"
    oor_df = pd.read_csv(oor_path) if oor_path.exists() else pd.DataFrame()

    y_te_s = test_df["max_von_mises_mpa"].to_numpy(dtype=np.float64)
    y_te_d = test_df["max_deformation_mm"].to_numpy(dtype=np.float64)
    fea_total_time = float(test_df["execution_time_sec"].sum()) if "execution_time_sec" in test_df.columns else 0.0
    fea_per_sample_ms = (fea_total_time / max(1, len(test_df))) * 1000.0

    # B0 Analytical (deterministic across 5 runs)
    b0_s, b0_d, b0_meta = predict_b0(test_df)
    b0_metrics = compute_scalar_metrics(y_te_s, b0_s, y_te_d, b0_d)
    b0_metrics["per_sample_ms"] = b0_meta["per_sample_ms"]
    b0_metrics["speedup_vs_fea"] = round(fea_per_sample_ms / max(b0_meta["per_sample_ms"], 1e-6), 1)
    b0_runs = [{"seed": s, **b0_metrics} for s in seeds]

    m1_runs: List[Dict[str, Any]] = []
    m2_runs: List[Dict[str, Any]] = []
    m1_err_vectors: List[np.ndarray] = []
    m2_err_vectors: List[np.ndarray] = []
    m2_learning_curves: List[Dict[str, Any]] = []

    oor_summary: Dict[str, Any] = {}
    m1_oor_runs: List[Dict[str, Any]] = []
    m2_oor_runs: List[Dict[str, Any]] = []

    stress_scale = max(float(train_df["max_von_mises_mpa"].max()), 50.0)
    disp_scale = max(float(train_df["max_deformation_mm"].max()), 0.01)
    X_tr, Y_tr, M_tr, H_tr = load_unet_tensors(train_df, ds_path, stress_scale, disp_scale)
    X_va, Y_va, M_va, H_va = load_unet_tensors(val_df, ds_path, stress_scale, disp_scale)
    X_te, Y_te, M_te, H_te = load_unet_tensors(test_df, ds_path, stress_scale, disp_scale)
    preloaded_m2: Dict[str, Any] = {
        "stress_scale": stress_scale,
        "disp_scale": disp_scale,
        "train": (X_tr, Y_tr, M_tr, H_tr),
        "val": (X_va, Y_va, M_va, H_va),
        "test": (X_te, Y_te, M_te, H_te),
    }
    if len(oor_df) > 0:
        preloaded_m2["oor"] = load_unet_tensors(oor_df, ds_path, stress_scale, disp_scale)

    for s in seeds:
        print(f"[5-Run Eval] Seed {s}...", flush=True)
        m1_out = train_and_evaluate_m1(
            train_df, val_df, test_df, oor_df=oor_df if len(oor_df) > 0 else None,
            algo=m1_algo, seed=s,
        )
        m1_m = compute_scalar_metrics(y_te_s, m1_out["test_pred_stress"], y_te_d, m1_out["test_pred_disp"])
        m1_m["per_sample_ms"] = m1_out["per_sample_ms"]
        m1_m["speedup_vs_fea"] = round(fea_per_sample_ms / max(m1_out["per_sample_ms"], 1e-6), 1)
        m1_runs.append({"seed": s, **m1_m})
        m1_err_vectors.append(np.abs(m1_out["test_pred_stress"] - y_te_s) / np.maximum(y_te_s, 1e-6) * 100.0)

        m2_out = train_and_evaluate_m2(
            train_df, val_df, test_df, dataset_dir=ds_path,
            oor_df=oor_df if len(oor_df) > 0 else None,
            seed=s, epochs=m2_epochs, preloaded=preloaded_m2,
        )
        te_res = m2_out["test"]
        m2_m = compute_scalar_metrics(y_te_s, te_res["pred_peak_stress"], y_te_d, te_res["pred_max_disp"])
        m2_m["map_stress_mae_mpa"] = te_res["map_stress_mae_mpa"]
        m2_m["hole_region_stress_mae_mpa"] = te_res["hole_region_stress_mae_mpa"]
        m2_m["per_sample_ms"] = te_res["per_sample_ms"]
        m2_m["speedup_vs_fea"] = round(fea_per_sample_ms / max(te_res["per_sample_ms"], 1e-6), 1)
        m2_runs.append({"seed": s, **m2_m})
        m2_err_vectors.append(np.abs(te_res["pred_peak_stress"] - y_te_s) / np.maximum(y_te_s, 1e-6) * 100.0)
        m2_learning_curves.append({"seed": s, "train_losses": m2_out["train_losses"], "val_losses": m2_out["val_losses"]})

        if len(oor_df) > 0:
            y_o_s = oor_df["max_von_mises_mpa"].to_numpy(dtype=np.float64)
            y_o_d = oor_df["max_deformation_mm"].to_numpy(dtype=np.float64)
            m1_om = compute_scalar_metrics(y_o_s, m1_out["oor_pred_stress"], y_o_d, m1_out["oor_pred_disp"])
            m1_oor_runs.append({"seed": s, **m1_om})
            m2_om = compute_scalar_metrics(y_o_s, m2_out["oor"]["pred_peak_stress"], y_o_d, m2_out["oor"]["pred_max_disp"])
            m2_om["map_stress_mae_mpa"] = m2_out["oor"]["map_stress_mae_mpa"]
            m2_om["hole_region_stress_mae_mpa"] = m2_out["oor"]["hole_region_stress_mae_mpa"]
            m2_oor_runs.append({"seed": s, **m2_om})

    # Statistical comparison between M2 and M1 on per-case test % error (averaged across 5 runs)
    m1_case_err = np.mean(np.vstack(m1_err_vectors), axis=0)
    m2_case_err = np.mean(np.vstack(m2_err_vectors), axis=0)
    t_stat, t_pval = stats.ttest_rel(m2_case_err, m1_case_err)
    try:
        w_stat, w_pval = stats.wilcoxon(m2_case_err, m1_case_err)
    except Exception:
        w_stat, w_pval = 0.0, 1.0

    if len(oor_df) > 0:
        y_o_s = oor_df["max_von_mises_mpa"].to_numpy(dtype=np.float64)
        y_o_d = oor_df["max_deformation_mm"].to_numpy(dtype=np.float64)
        b0_os, b0_od, _ = predict_b0(oor_df)
        oor_summary = {
            "count": len(oor_df),
            "B0": compute_scalar_metrics(y_o_s, b0_os, y_o_d, b0_od),
            "M1": _aggregate_runs(m1_oor_runs),
            "M2": _aggregate_runs(m2_oor_runs),
        }

    # Sample-size learning curve (how many FEA cases are needed)
    sample_sizes = [n for n in (150, 300, 500, 750, len(train_df)) if n <= len(train_df)]
    sample_learning_curve: List[Dict[str, Any]] = []
    for n_cases in sample_sizes:
        sub_tr = train_df.iloc[:n_cases]
        m1_lc = train_and_evaluate_m1(sub_tr, val_df, test_df, algo=m1_algo, seed=seeds[0])
        lc_m = compute_scalar_metrics(y_te_s, m1_lc["test_pred_stress"], y_te_d, m1_lc["test_pred_disp"])
        sample_learning_curve.append({"train_cases": int(n_cases), **lc_m})

    report = {
        "dataset_dir": str(ds_path),
        "test_count": len(test_df),
        "seeds": seeds,
        "fea_avg_time_ms": round(fea_per_sample_ms, 2),
        "models": {
            "B0": {"runs": b0_runs, "summary": _aggregate_runs(b0_runs), "notes": b0_meta["limitation_note"]},
            "M1": {"algo": m1_algo, "runs": m1_runs, "summary": _aggregate_runs(m1_runs)},
            "M2": {"epochs": m2_epochs, "runs": m2_runs, "summary": _aggregate_runs(m2_runs), "learning_curves": m2_learning_curves},
        },
        "sample_size_learning_curve": sample_learning_curve,
        "statistical_test_m2_vs_m1": {
            "paired_t_stat": round(float(t_stat), 4),
            "paired_t_pvalue": float(t_pval),
            "wilcoxon_stat": round(float(w_stat), 4),
            "wilcoxon_pvalue": float(w_pval),
            "m1_mean_case_error_pct": round(float(np.mean(m1_case_err)), 3),
            "m2_mean_case_error_pct": round(float(np.mean(m2_case_err)), 3),
        },
        "out_of_range": oor_summary,
    }

    (rep_path / "model_comparison_5run.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Export flat CSV of all individual runs
    csv_rows = []
    for name, rlist in (("B0", b0_runs), ("M1", m1_runs), ("M2", m2_runs)):
        for r in rlist:
            csv_rows.append({"model": name, **r})
    pd.DataFrame(csv_rows).to_csv(rep_path / "model_comparison_5run.csv", index=False)

    return report
