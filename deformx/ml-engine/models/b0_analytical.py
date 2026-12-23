"""
B0 Analytical Handbook Baseline for 2D plate-with-hole under uniaxial tension.
Uses Peterson's 3rd ed. finite-width Kt polynomial and Kirsch's infinite-plate limit,
and explicitly flags off-centre and finite-width limitations.
"""

from __future__ import annotations

import time
from typing import Dict, Tuple

import numpy as np
import pandas as pd


def predict_b0(df: pd.DataFrame) -> Tuple[np.ndarray, np.ndarray, Dict[str, float]]:
    """
    Return (pred_peak_stress_mpa, pred_max_def_mm, metadata) for a dataframe of designs.
    """
    t0 = time.perf_counter()
    w = df["plate_width_mm"].to_numpy(dtype=np.float64)
    length = df["plate_length_mm"].to_numpy(dtype=np.float64)
    d = df["hole_diameter_mm"].to_numpy(dtype=np.float64)
    traction = df["applied_traction_mpa"].to_numpy(dtype=np.float64)
    e_mpa = df["young_modulus_mpa"].to_numpy(dtype=np.float64)

    r = d / np.maximum(w, 1e-6)
    ktn = 3.000 - 3.140 * r + 3.667 * (r ** 2) - 1.527 * (r ** 3)
    sigma_net = traction * w / np.maximum(w - d, 1e-6)

    pred_stress = ktn * sigma_net
    # 1D axial bar approximation (ignores local hole compliance)
    pred_disp = (traction * length) / np.maximum(e_mpa, 1e-6)

    elapsed = time.perf_counter() - t0
    off_centre_frac = float((~df["is_central_hole"].astype(bool)).mean()) if "is_central_hole" in df.columns else 0.0

    meta = {
        "inference_time_sec": round(elapsed, 6),
        "per_sample_ms": round((elapsed / max(1, len(df))) * 1000.0, 4),
        "off_centre_fraction": round(off_centre_frac, 4),
        "limitation_note": (
            "B0 uses Peterson's central-hole finite-width polynomial and 1D axial elongation; "
            "it does not model off-centre eccentricity or local hole compliance."
        ),
    }
    return pred_stress, pred_disp, meta
