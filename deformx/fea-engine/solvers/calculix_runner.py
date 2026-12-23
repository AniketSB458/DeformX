"""
CalculiX 2.23 + Gmsh 5.0.0-git 2D plane-stress runner via PyCalculiX.
Produces validated nodal results, reaction force balance checks, and 64x64
interpolated field maps with binary plate/hole masks for U-Net training.
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.interpolate import griddata

from geometry.plate_with_hole import MATERIALS, PlateWithHoleDesign
from postprocessing.frd_compat import (
    apply_pycalculix_frd_adapter,
    clear_logged_unsupported_blocks,
    get_logged_unsupported_blocks,
)

GRID_RES = 64


@dataclass
class CalculixRunResult:
    sim_id: str
    status: str
    solver_version: str
    node_count: int
    element_count: int
    mesh_size_mult: float
    hole_ediv_total: int
    execution_time_sec: float
    max_von_mises_mpa: float
    max_deformation_mm: float
    max_sx_mpa: float
    max_sy_mpa: float
    max_sxy_mpa: float
    max_ux_mm: float
    max_uy_mm: float
    hole_edge_seqv_mpa: float
    hole_edge_sx_mpa: float
    reaction_fx_n: float
    reaction_fy_n: float
    applied_force_n: float
    reaction_balance_error_pct: float
    stress_concentration_kt_net: float
    safety_factor: float
    unsupported_frd_blocks: List[str]
    node_ids: np.ndarray
    node_xy_mm: np.ndarray
    node_disp_mm: np.ndarray
    node_stress_mpa: np.ndarray
    grid_seqv_mpa: np.ndarray
    grid_utot_mm: np.ndarray
    grid_ux_mm: np.ndarray
    grid_uy_mm: np.ndarray
    grid_mask: np.ndarray
    raw_dir: str
    error_message: Optional[str] = None


def _ensure_fea_path() -> None:
    extra = ["/Users/aniketbandgar/bin", "/opt/homebrew/bin"]
    cur = os.environ.get("PATH", "")
    parts = cur.split(":") if cur else []
    for p in reversed(extra):
        if p not in parts:
            parts.insert(0, p)
    os.environ["PATH"] = ":".join(parts)
    os.environ.setdefault("MPLCONFIGDIR", "/tmp/mplconfig")


def _interpolate_to_grid(
    xy_mm: np.ndarray,
    values: np.ndarray,
    length_mm: float,
    width_mm: float,
    hole_cx_mm: float,
    hole_cy_mm: float,
    hole_d_mm: float,
    res: int = GRID_RES,
) -> Tuple[np.ndarray, np.ndarray]:
    """Interpolate scattered FEA nodal values onto a fixed (res x res) grid with hole mask."""
    xs = np.linspace(0.0, length_mm, res)
    ys = np.linspace(0.0, width_mm, res)
    gx, gy = np.meshgrid(xs, ys)

    dist = np.hypot(gx - hole_cx_mm, gy - hole_cy_mm)
    mask = (dist >= (hole_d_mm / 2.0)).astype(np.float32)

    lin = griddata(xy_mm, values, (gx, gy), method="linear")
    nan_mask = np.isnan(lin)
    if np.any(nan_mask):
        near = griddata(xy_mm, values, (gx, gy), method="nearest")
        lin[nan_mask] = near[nan_mask]

    lin = lin * mask
    return lin.astype(np.float32), mask


def run_calculix_plate_with_hole(
    design: PlateWithHoleDesign,
    work_dir: str | Path,
    hole_ediv_per_quadrant: int = 8,
    mesh_size_mult: float = 0.85,
) -> CalculixRunResult:
    """Build, mesh (Gmsh), solve (CalculiX 2.23), and extract validated FEA fields."""
    _ensure_fea_path()
    apply_pycalculix_frd_adapter()
    clear_logged_unsupported_blocks()

    import pycalculix as pyc

    work_path = Path(work_dir).resolve()
    work_path.mkdir(parents=True, exist_ok=True)
    job_name = design.sim_id.lower()

    t0 = time.perf_counter()
    cwd = os.getcwd()
    try:
        os.chdir(work_path)

        L_m = design.plate_length_mm / 1000.0
        W_m = design.plate_width_mm / 1000.0
        t_m = design.thickness_mm / 1000.0
        cx_m = design.hole_center_x_mm / 1000.0
        cy_m = design.hole_center_y_mm / 1000.0
        r_m = (design.hole_diameter_mm / 2.0) / 1000.0
        traction_pa = design.applied_traction_mpa * 1e6

        mat_spec = MATERIALS[design.material]
        E_pa = mat_spec.young_modulus_mpa * 1e6
        nu = mat_spec.poisson_ratio
        rho = mat_spec.density_kg_m3

        model = pyc.FeaModel(job_name)
        model.set_units("m")
        part = pyc.Part(model)
        part.goto(0.0, 0.0)
        l_bot, p0, _ = part.draw_line_to(L_m, 0.0)
        l_right, _, _ = part.draw_line_to(L_m, W_m)
        l_top, _, _ = part.draw_line_to(0.0, W_m)
        l_left, _, _ = part.draw_line_to(0.0, 0.0)
        hole_lines = part.draw_hole(cx_m, cy_m, r_m)

        model.set_eshape("quad", 2)
        model.set_etype("plstress", part, t_m)
        for hl in hole_lines:
            hl.set_ediv(hole_ediv_per_quadrant)

        model.mesh(mesh_size_mult, "fineness", "gmsh")

        mat = pyc.Material(design.material.upper())
        mat.set_mech_props(rho, E_pa, nu)
        model.set_matl(mat, part)

        model.set_constr("fix", [l_left], "x")
        model.set_constr("fix", p0, "y")
        model.set_load("press", [l_right], -traction_pa)

        prob = pyc.Problem(model, "struct")
        prob.solve()

        res_dict: Dict[int, Dict[str, float]] = prob.rfile._ResultsFile__results[1.0]["node"]
        n_nodes = len(model.nodes)
        n_elems = len(model.elements)

        node_ids = np.zeros(n_nodes, dtype=np.int32)
        xy_mm = np.zeros((n_nodes, 2), dtype=np.float32)
        disp_mm = np.zeros((n_nodes, 3), dtype=np.float32)
        stress_mpa = np.zeros((n_nodes, 4), dtype=np.float32)

        for idx, node in enumerate(model.nodes):
            nid = node.id
            r = res_dict[nid]
            node_ids[idx] = nid
            xy_mm[idx, 0] = node.x * 1000.0
            xy_mm[idx, 1] = node.y * 1000.0
            disp_mm[idx, 0] = r["ux"] * 1000.0
            disp_mm[idx, 1] = r["uy"] * 1000.0
            disp_mm[idx, 2] = r["utot"] * 1000.0
            stress_mpa[idx, 0] = r["Sx"] / 1e6
            stress_mpa[idx, 1] = r["Sy"] / 1e6
            stress_mpa[idx, 2] = r["Sxy"] / 1e6
            stress_mpa[idx, 3] = r["Seqv"] / 1e6

        hole_nids = {n.id for hl in hole_lines for n in hl.nodes}
        hole_seqv = max(res_dict[nid]["Seqv"] / 1e6 for nid in hole_nids)
        hole_sx = max(res_dict[nid]["Sx"] / 1e6 for nid in hole_nids)

        left_nids = {n.id for n in l_left.nodes}
        # CalculiX CPS8 nodal reaction forces in .frd are per unit thickness (1.0 m)
        rx_n = sum(res_dict[nid]["fx"] for nid in left_nids) * t_m
        ry_n = sum(res_dict[nid]["fy"] for nid in left_nids) * t_m
        applied_f = design.applied_force_n
        balance_err = abs(abs(rx_n) - applied_f) / max(1e-9, applied_f) * 100.0

        max_vm = float(np.max(stress_mpa[:, 3]))
        max_sx = float(np.max(stress_mpa[:, 0]))
        max_sy = float(np.max(stress_mpa[:, 1]))
        max_sxy = float(np.max(np.abs(stress_mpa[:, 2])))
        max_ux = float(np.max(disp_mm[:, 0]))
        max_uy = float(np.max(np.abs(disp_mm[:, 1])))
        max_def = float(np.max(disp_mm[:, 2]))

        net_area_mm2 = max(1e-6, (design.plate_width_mm - design.hole_diameter_mm) * design.thickness_mm)
        sigma_net = applied_f / net_area_mm2
        kt_net = hole_sx / max(1e-9, sigma_net)
        sf = mat_spec.yield_strength_mpa / max(1e-9, max_vm)

        grid_seqv, grid_mask = _interpolate_to_grid(
            xy_mm, stress_mpa[:, 3], design.plate_length_mm, design.plate_width_mm,
            design.hole_center_x_mm, design.hole_center_y_mm, design.hole_diameter_mm,
        )
        grid_utot, _ = _interpolate_to_grid(
            xy_mm, disp_mm[:, 2], design.plate_length_mm, design.plate_width_mm,
            design.hole_center_x_mm, design.hole_center_y_mm, design.hole_diameter_mm,
        )
        grid_ux, _ = _interpolate_to_grid(
            xy_mm, disp_mm[:, 0], design.plate_length_mm, design.plate_width_mm,
            design.hole_center_x_mm, design.hole_center_y_mm, design.hole_diameter_mm,
        )
        grid_uy, _ = _interpolate_to_grid(
            xy_mm, disp_mm[:, 1], design.plate_length_mm, design.plate_width_mm,
            design.hole_center_x_mm, design.hole_center_y_mm, design.hole_diameter_mm,
        )

        elapsed = round(time.perf_counter() - t0, 3)

        return CalculixRunResult(
            sim_id=design.sim_id,
            status="completed",
            solver_version="CalculiX 2.23 + Gmsh 5.0.0-git + PyCalculiX 1.1.4",
            node_count=n_nodes,
            element_count=n_elems,
            mesh_size_mult=mesh_size_mult,
            hole_ediv_total=hole_ediv_per_quadrant * 4,
            execution_time_sec=elapsed,
            max_von_mises_mpa=round(max_vm, 4),
            max_deformation_mm=round(max_def, 6),
            max_sx_mpa=round(max_sx, 4),
            max_sy_mpa=round(max_sy, 4),
            max_sxy_mpa=round(max_sxy, 4),
            max_ux_mm=round(max_ux, 6),
            max_uy_mm=round(max_uy, 6),
            hole_edge_seqv_mpa=round(hole_seqv, 4),
            hole_edge_sx_mpa=round(hole_sx, 4),
            reaction_fx_n=round(rx_n, 4),
            reaction_fy_n=round(ry_n, 4),
            applied_force_n=round(applied_f, 4),
            reaction_balance_error_pct=round(balance_err, 5),
            stress_concentration_kt_net=round(kt_net, 4),
            safety_factor=round(sf, 4),
            unsupported_frd_blocks=get_logged_unsupported_blocks(),
            node_ids=node_ids,
            node_xy_mm=xy_mm,
            node_disp_mm=disp_mm,
            node_stress_mpa=stress_mpa,
            grid_seqv_mpa=grid_seqv,
            grid_utot_mm=grid_utot,
            grid_ux_mm=grid_ux,
            grid_uy_mm=grid_uy,
            grid_mask=grid_mask,
            raw_dir=str(work_path),
        )
    finally:
        os.chdir(cwd)
