from pathlib import Path
import sys
from typing import List, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.sim_history import (
    clear_simulation_history,
    delete_simulation,
    list_simulation_history,
    record_simulation,
)

FEA_SOLVER_DIR = Path(__file__).resolve().parents[3] / "fea-engine" / "solvers"
if str(FEA_SOLVER_DIR) not in sys.path:
    sys.path.insert(0, str(FEA_SOLVER_DIR))

from plane_stress_cst import run_plane_stress_cst  # type: ignore  # noqa: E402

router = APIRouter(tags=["FEA Sample Solver"])


class SampleFEARequest(BaseModel):
    plate_width_mm: float = Field(default=60.0, gt=0)
    plate_height_mm: float = Field(default=120.0, gt=0)
    thickness_mm: float = Field(default=4.0, gt=0)
    hole_diameter_mm: float = Field(default=10.0, gt=0)
    hole_center_x_mm: float = Field(default=30.0)
    hole_center_y_mm: float = Field(default=60.0)
    young_modulus_mpa: float = Field(default=71000.0, gt=0)
    poisson_ratio: float = Field(default=0.33, gt=0, lt=0.5)
    tensile_load_n: float = Field(default=1000.0, gt=0)


class SampleFEAResponse(BaseModel):
    solver_type: str
    nodes_xy: List[List[float]]
    triangles: List[List[int]]
    nodal_von_mises_mpa: List[float]
    nodal_sigma_x_mpa: List[float]
    nodal_sigma_y_mpa: List[float]
    nodal_ux_mm: List[float]
    nodal_uy_mm: List[float]
    peak_von_mises_mpa: float
    peak_sigma_x_mpa: float
    peak_sigma_y_mpa: float
    nominal_net_stress_mpa: float
    fea_kt: float
    analytical_kt: float
    kt_percent_diff: float
    max_displacement_mm: float
    node_count: int
    element_count: int
    execution_time_sec: float


class SimulationHistoryItem(BaseModel):
    id: str
    created_at: str
    status: str
    solver_type: str
    material_label: str
    plate_width_mm: float
    plate_height_mm: float
    thickness_mm: float
    hole_diameter_mm: float
    hole_center_x_mm: float
    hole_center_y_mm: float
    d_over_w: float
    young_modulus_mpa: float
    poisson_ratio: float
    tensile_load_n: float
    peak_von_mises_mpa: float
    peak_sigma_x_mpa: float
    peak_sigma_y_mpa: float
    nominal_net_stress_mpa: float
    fea_kt: float
    analytical_kt: float
    kt_percent_diff: float
    max_displacement_mm: float
    node_count: int
    element_count: int
    execution_time_sec: float


def _infer_material_label(young_modulus_mpa: float) -> str:
    if abs(young_modulus_mpa - 200000.0) < 5000.0:
        return "Structural Steel (ASTM A36)"
    if abs(young_modulus_mpa - 71000.0) < 5000.0:
        return "Aluminium Alloy (6061-T6)"
    return f"Custom (E={young_modulus_mpa:.0f} MPa)"


@router.post("/fea/sample-simulation", response_model=SampleFEAResponse)
def run_sample_fea(payload: SampleFEARequest) -> SampleFEAResponse:
    res = run_plane_stress_cst(
        plate_width_mm=payload.plate_width_mm,
        plate_height_mm=payload.plate_height_mm,
        thickness_mm=payload.thickness_mm,
        hole_diameter_mm=payload.hole_diameter_mm,
        hole_center_x_mm=payload.hole_center_x_mm,
        hole_center_y_mm=payload.hole_center_y_mm,
        young_modulus_mpa=payload.young_modulus_mpa,
        poisson_ratio=payload.poisson_ratio,
        tensile_load_n=payload.tensile_load_n,
    )
    record_simulation(
        {
            "solver_type": "python_2d_plane_stress_cst",
            "material_label": _infer_material_label(payload.young_modulus_mpa),
            "plate_width_mm": payload.plate_width_mm,
            "plate_height_mm": payload.plate_height_mm,
            "thickness_mm": payload.thickness_mm,
            "hole_diameter_mm": payload.hole_diameter_mm,
            "hole_center_x_mm": payload.hole_center_x_mm,
            "hole_center_y_mm": payload.hole_center_y_mm,
            "d_over_w": round(payload.hole_diameter_mm / payload.plate_width_mm, 4),
            "young_modulus_mpa": payload.young_modulus_mpa,
            "poisson_ratio": payload.poisson_ratio,
            "tensile_load_n": payload.tensile_load_n,
            "peak_von_mises_mpa": res.peak_von_mises_mpa,
            "peak_sigma_x_mpa": res.peak_sigma_x_mpa,
            "peak_sigma_y_mpa": res.peak_sigma_y_mpa,
            "nominal_net_stress_mpa": res.nominal_net_stress_mpa,
            "fea_kt": res.fea_kt,
            "analytical_kt": res.analytical_kt,
            "kt_percent_diff": res.kt_percent_diff,
            "max_displacement_mm": res.max_displacement_mm,
            "node_count": res.node_count,
            "element_count": res.element_count,
            "execution_time_sec": res.execution_time_sec,
        }
    )

    return SampleFEAResponse(
        solver_type="python_2d_plane_stress_cst",
        nodes_xy=res.nodes_xy,
        triangles=res.triangles,
        nodal_von_mises_mpa=res.nodal_von_mises_mpa,
        nodal_sigma_x_mpa=res.nodal_sigma_x_mpa,
        nodal_sigma_y_mpa=res.nodal_sigma_y_mpa,
        nodal_ux_mm=res.nodal_ux_mm,
        nodal_uy_mm=res.nodal_uy_mm,
        peak_von_mises_mpa=res.peak_von_mises_mpa,
        peak_sigma_x_mpa=res.peak_sigma_x_mpa,
        peak_sigma_y_mpa=res.peak_sigma_y_mpa,
        nominal_net_stress_mpa=res.nominal_net_stress_mpa,
        fea_kt=res.fea_kt,
        analytical_kt=res.analytical_kt,
        kt_percent_diff=res.kt_percent_diff,
        max_displacement_mm=res.max_displacement_mm,
        node_count=res.node_count,
        element_count=res.element_count,
        execution_time_sec=res.execution_time_sec,
    )


@router.get("/fea/history", response_model=List[SimulationHistoryItem])
def get_fea_history() -> List[SimulationHistoryItem]:
    return [SimulationHistoryItem(**item) for item in list_simulation_history()]


@router.delete("/fea/history/{sim_id}")
def remove_fea_history_item(sim_id: str) -> dict:
    deleted = delete_simulation(sim_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Simulation record not found")
    return {"deleted": True, "id": sim_id}


@router.delete("/fea/history")
def remove_all_fea_history() -> dict:
    removed = clear_simulation_history()
    return {"cleared": removed}
