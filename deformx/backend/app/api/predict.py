from pathlib import Path
import sys
import time
from typing import Optional

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.api.fea import SampleFEAResponse, _infer_material_label
from app.core.config import get_settings
from app.services.sim_history import record_simulation

FEA_SOLVER_DIR = Path(__file__).resolve().parents[3] / "fea-engine" / "solvers"
if str(FEA_SOLVER_DIR) not in sys.path:
    sys.path.insert(0, str(FEA_SOLVER_DIR))

from plane_stress_cst import run_plane_stress_cst  # type: ignore  # noqa: E402

router = APIRouter(tags=["AI Prediction Center"])

NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions"


class PredictAnalyzeRequest(BaseModel):
    plate_width_mm: float = Field(default=60.0, gt=0)
    plate_height_mm: float = Field(default=120.0, gt=0)
    thickness_mm: float = Field(default=4.0, gt=0)
    hole_diameter_mm: float = Field(default=10.0, gt=0)
    hole_center_x_mm: float = Field(default=30.0)
    hole_center_y_mm: float = Field(default=60.0)
    young_modulus_mpa: float = Field(default=71000.0, gt=0)
    poisson_ratio: float = Field(default=0.33, gt=0, lt=0.5)
    yield_strength_mpa: float = Field(default=276.0, gt=0)
    tensile_load_n: float = Field(default=1000.0, gt=0)
    task_prompt: str = Field(
        default="Predict stress concentration and deformation, verify against FEA, and recommend design improvements."
    )
    model: Optional[str] = None


class PredictAnalyzeResponse(BaseModel):
    ai_model: str
    ai_response: str
    ai_error: Optional[str] = None
    ai_latency_sec: float
    b0_analytical_peak_mpa: float
    yield_utilisation_pct: float
    safety_factor: float
    required_thickness_mm: float
    fea: SampleFEAResponse


@router.post("/predict/analyze", response_model=PredictAnalyzeResponse)
def predict_and_analyze(payload: PredictAnalyzeRequest) -> PredictAnalyzeResponse:
    settings = get_settings()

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

    material_label = _infer_material_label(payload.young_modulus_mpa)
    b0_peak = round(res.analytical_kt * res.nominal_net_stress_mpa, 4)
    yield_util = round((res.peak_von_mises_mpa / payload.yield_strength_mpa) * 100.0, 2)
    safety_factor = round(
        payload.yield_strength_mpa / max(res.peak_von_mises_mpa, 1e-6), 2
    )
    req_thickness = round(
        payload.thickness_mm * (res.peak_von_mises_mpa / payload.yield_strength_mpa), 3
    )

    record_simulation(
        {
            "solver_type": "ai_prediction_plus_cst_fea",
            "material_label": material_label,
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

    model_name = (payload.model or settings.NVIDIA_MODEL).strip()
    ai_response = ""
    ai_error: Optional[str] = None
    t0 = time.perf_counter()

    if not settings.NVIDIA_API_KEY:
        ai_error = "NVIDIA_API_KEY is not configured in .env."
    else:
        system_msg = (
            "You are DeformX AI, a computational mechanics & structural engineering assistant. "
            "You analyze 2D plane-stress rectangular plates with a circular hole under static tensile loading. "
            "Use the exact B0 analytical baseline and solver-verified 2D CST FEA numbers provided below. "
            "Be concise, quantitative, and structured with clear headings."
        )
        context_msg = (
            f"### Current Plate-with-Hole Setup\n"
            f"- Geometry: W = {payload.plate_width_mm} mm, H = {payload.plate_height_mm} mm, "
            f"t = {payload.thickness_mm} mm, Hole Ø = {payload.hole_diameter_mm} mm at "
            f"({payload.hole_center_x_mm}, {payload.hole_center_y_mm}) mm, d/W = {payload.hole_diameter_mm / payload.plate_width_mm:.3f}\n"
            f"- Material: {material_label} (E = {payload.young_modulus_mpa} MPa, nu = {payload.poisson_ratio}, "
            f"Yield = {payload.yield_strength_mpa} MPa)\n"
            f"- Static Tensile Load: F = {payload.tensile_load_n} N\n\n"
            f"### B0 Analytical & Solver-Verified FEA Results\n"
            f"- Nominal Net Stress: {res.nominal_net_stress_mpa} MPa\n"
            f"- B0 Analytical Kt: {res.analytical_kt} -> Peak Stress = {b0_peak} MPa\n"
            f"- FEA Peak von Mises Stress: {res.peak_von_mises_mpa} MPa (Kt = {res.fea_kt}, diff = {res.kt_percent_diff}%)\n"
            f"- FEA Peak Sigma-X: {res.peak_sigma_x_mpa} MPa | Peak Sigma-Y: {res.peak_sigma_y_mpa} MPa\n"
            f"- FEA Max Displacement: {res.max_displacement_mm} mm\n"
            f"- Yield Utilisation: {yield_util}% | Safety Factor: {safety_factor} | "
            f"Required Thickness (100% util): {req_thickness} mm\n\n"
            f"### User Task\n{payload.task_prompt}"
        )

        try:
            resp = httpx.post(
                NVIDIA_CHAT_URL,
                headers={
                    "Authorization": f"Bearer {settings.NVIDIA_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model_name,
                    "messages": [
                        {"role": "system", "content": system_msg},
                        {"role": "user", "content": context_msg},
                    ],
                    "temperature": 0.2,
                    "max_tokens": 900,
                },
                timeout=45.0,
            )
            if resp.status_code >= 400:
                ai_error = f"NVIDIA API returned {resp.status_code}: {resp.text[:300]}"
                # Provide deterministic B0 + FEA engineering summary so the user still gets actionable results
                sf_status = "SAFE (within yield limit)" if safety_factor >= 1.0 else "EXCEEDS YIELD LIMIT"
                ai_response = (
                    f"### Engineering Analysis (B0 Analytical + 2D CST FEA)\n"
                    f"- **Task:** {payload.task_prompt}\n"
                    f"- **Stress Concentration:** d/W = {payload.hole_diameter_mm / payload.plate_width_mm:.3f} → "
                    f"FEA Kt = {res.fea_kt:.3f} vs B0 Analytical Kt = {res.analytical_kt:.3f} ({res.kt_percent_diff}% diff).\n"
                    f"- **Peak Stresses:** von Mises = {res.peak_von_mises_mpa:.2f} MPa, "
                    f"σx = {res.peak_sigma_x_mpa:.2f} MPa, σy = {res.peak_sigma_y_mpa:.2f} MPa "
                    f"(B0 Peak = {b0_peak:.2f} MPa).\n"
                    f"- **Deformation:** Max displacement = {res.max_displacement_mm:.4f} mm.\n"
                    f"- **Safety & Sizing:** Yield utilisation = {yield_util:.1f}%, Safety Factor = {safety_factor}× ({sf_status}). "
                    f"Minimum thickness for 100% utilisation = {req_thickness:.2f} mm "
                    f"(for SF ≥ 2.0, use t ≥ {req_thickness * 2.0:.2f} mm)."
                )
            else:
                data = resp.json()
                ai_response = (
                    data.get("choices", [{}])[0]
                    .get("message", {})
                    .get("content", "")
                    .strip()
                )
                if not ai_response:
                    ai_error = "NVIDIA API returned an empty response."
        except Exception as exc:
            ai_error = f"NVIDIA API request failed: {exc}"

    ai_latency = round(time.perf_counter() - t0, 3)

    fea_payload = SampleFEAResponse(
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

    return PredictAnalyzeResponse(
        ai_model=model_name,
        ai_response=ai_response,
        ai_error=ai_error,
        ai_latency_sec=ai_latency,
        b0_analytical_peak_mpa=b0_peak,
        yield_utilisation_pct=yield_util,
        safety_factor=safety_factor,
        required_thickness_mm=req_thickness,
        fea=fea_payload,
    )
