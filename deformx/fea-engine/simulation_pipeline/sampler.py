"""
Reproducible Latin Hypercube parameter sampler for 2D plate-with-hole FEA designs.
Generates 1,500 in-range designs (70% train / 15% validation / 15% test = 1050/225/225)
and a separate out-of-range evaluation set (d/W in [0.50, 0.60]).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import List

import numpy as np
from scipy.stats import qmc

from geometry.plate_with_hole import PlateWithHoleDesign, validate_design_constraints


@dataclass
class SamplerConfig:
    seed: int = 42
    total_in_range: int = 1500
    train_ratio: float = 0.70
    val_ratio: float = 0.15
    test_ratio: float = 0.15
    out_of_range_count: int = 100
    width_range_mm: tuple[float, float] = (40.0, 120.0)
    l_over_w_range: tuple[float, float] = (1.8, 3.0)
    thickness_range_mm: tuple[float, float] = (2.0, 12.0)
    d_over_w_in_range: tuple[float, float] = (0.10, 0.50)
    d_over_w_oor_range: tuple[float, float] = (0.50, 0.60)
    traction_range_mpa: tuple[float, float] = (2.0, 40.0)
    min_edge_clearance_mm: float = 4.0
    central_hole_fraction: float = 0.50


def _sample_designs_block(
    count: int,
    d_over_w_bounds: tuple[float, float],
    cfg: SamplerConfig,
    seed_offset: int,
    id_prefix: str,
    splits: List[str],
) -> List[PlateWithHoleDesign]:
    sampler = qmc.LatinHypercube(d=8, seed=cfg.seed + seed_offset)
    u = sampler.random(n=count)

    designs: List[PlateWithHoleDesign] = []
    for i in range(count):
        w = cfg.width_range_mm[0] + u[i, 0] * (cfg.width_range_mm[1] - cfg.width_range_mm[0])
        l_over_w = cfg.l_over_w_range[0] + u[i, 1] * (cfg.l_over_w_range[1] - cfg.l_over_w_range[0])
        length = w * l_over_w
        t = cfg.thickness_range_mm[0] + u[i, 2] * (cfg.thickness_range_mm[1] - cfg.thickness_range_mm[0])
        d_over_w = d_over_w_bounds[0] + u[i, 3] * (d_over_w_bounds[1] - d_over_w_bounds[0])
        d = w * d_over_w
        traction = cfg.traction_range_mpa[0] + u[i, 4] * (cfg.traction_range_mpa[1] - cfg.traction_range_mpa[0])
        material = "steel" if u[i, 5] < 0.5 else "aluminium"

        is_central = bool(u[i, 6] < cfg.central_hole_fraction)
        r = d / 2.0
        clr = cfg.min_edge_clearance_mm

        if is_central:
            cx = length / 2.0
            cy = w / 2.0
        else:
            # Sample off-centre coordinates guaranteed to satisfy edge clearance
            cx_min = r + clr
            cx_max = length - r - clr
            cy_min = r + clr
            cy_max = w - r - clr
            if cy_max <= cy_min:
                cy = w / 2.0
            else:
                cy = cy_min + u[i, 7] * (cy_max - cy_min)
            # Deterministic offset in x using u[i, 6]
            frac_x = (u[i, 6] - cfg.central_hole_fraction) / max(1e-6, 1.0 - cfg.central_hole_fraction)
            cx = cx_min + frac_x * max(0.0, cx_max - cx_min)

        design = PlateWithHoleDesign(
            sim_id=f"{id_prefix}_{i + 1:04d}",
            material=material,  # type: ignore[arg-type]
            plate_length_mm=round(float(length), 2),
            plate_width_mm=round(float(w), 2),
            thickness_mm=round(float(t), 2),
            hole_diameter_mm=round(float(d), 3),
            hole_center_x_mm=round(float(cx), 2),
            hole_center_y_mm=round(float(cy), 2),
            applied_traction_mpa=round(float(traction), 3),
            split=splits[i],  # type: ignore[arg-type]
            is_central_hole=is_central,
        )
        ok, errs = validate_design_constraints(design, min_edge_clearance_mm=clr)
        if not ok:
            raise ValueError(f"Sampler produced invalid design {design.sim_id}: {errs}")
        designs.append(design)

    return designs


def generate_design_manifest(cfg: SamplerConfig | None = None) -> tuple[List[PlateWithHoleDesign], List[PlateWithHoleDesign]]:
    """Generate the 1,500 in-range designs (1050/225/225) and separate out-of-range set."""
    cfg = cfg or SamplerConfig()

    n_train = int(round(cfg.total_in_range * cfg.train_ratio))
    n_val = int(round(cfg.total_in_range * cfg.val_ratio))
    n_test = cfg.total_in_range - n_train - n_val

    rng = np.random.default_rng(cfg.seed)
    splits = ["train"] * n_train + ["validation"] * n_val + ["test"] * n_test
    rng.shuffle(splits)

    in_range = _sample_designs_block(
        count=cfg.total_in_range,
        d_over_w_bounds=cfg.d_over_w_in_range,
        cfg=cfg,
        seed_offset=0,
        id_prefix="DX",
        splits=splits,
    )

    oor_splits = ["out_of_range"] * cfg.out_of_range_count
    out_of_range = _sample_designs_block(
        count=cfg.out_of_range_count,
        d_over_w_bounds=cfg.d_over_w_oor_range,
        cfg=cfg,
        seed_offset=1000,
        id_prefix="DX_OOR",
        splits=oor_splits,
    )

    return in_range, out_of_range
