"""
Mesh convergence study runner for 2D plate-with-hole CalculiX simulations.
Refines the mesh around the circular hole until the relative change in peak
hole-edge stress is below 1.0%, preserving convergence history.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path
from typing import List, Tuple

from geometry.plate_with_hole import PlateWithHoleDesign
from solvers.calculix_runner import CalculixRunResult, run_calculix_plate_with_hole


@dataclass
class MeshConvergenceStep:
    step: int
    hole_ediv_total: int
    mesh_size_mult: float
    node_count: int
    element_count: int
    hole_edge_seqv_mpa: float
    hole_edge_sx_mpa: float
    rel_change_pct: float | None
    execution_time_sec: float


@dataclass
class MeshConvergenceReport:
    sim_id: str
    converged: bool
    final_rel_change_pct: float
    steps: List[MeshConvergenceStep]

    def to_dict(self) -> dict:
        return {
            "sim_id": self.sim_id,
            "converged": self.converged,
            "final_rel_change_pct": self.final_rel_change_pct,
            "steps": [asdict(s) for s in self.steps],
        }


DEFAULT_REFINEMENT_LEVELS: List[Tuple[int, float]] = [
    (6, 1.0),    # 24 elements around hole
    (10, 0.75),  # 40 elements around hole
    (14, 0.55),  # 56 elements around hole
]


def run_with_mesh_convergence(
    design: PlateWithHoleDesign,
    case_dir: str | Path,
    rel_tol_pct: float = 1.0,
    levels: List[Tuple[int, float]] = DEFAULT_REFINEMENT_LEVELS,
) -> Tuple[CalculixRunResult, MeshConvergenceReport]:
    """Run progressive hole-refinement mesh convergence until relative change < rel_tol_pct."""
    case_path = Path(case_dir).resolve()
    steps: List[MeshConvergenceStep] = []
    prev_stress: float | None = None
    final_res: CalculixRunResult | None = None
    converged = False
    last_diff = 100.0

    for idx, (ediv_q, mult) in enumerate(levels, start=1):
        step_dir = case_path if idx == len(levels) else case_path / f"mesh_step_{idx}"
        res = run_calculix_plate_with_hole(
            design=design,
            work_dir=step_dir,
            hole_ediv_per_quadrant=ediv_q,
            mesh_size_mult=mult,
        )
        final_res = res

        rel_diff: float | None = None
        if prev_stress is not None and prev_stress > 0:
            rel_diff = abs(res.hole_edge_seqv_mpa - prev_stress) / prev_stress * 100.0
            last_diff = rel_diff

        steps.append(
            MeshConvergenceStep(
                step=idx,
                hole_ediv_total=res.hole_ediv_total,
                mesh_size_mult=mult,
                node_count=res.node_count,
                element_count=res.element_count,
                hole_edge_seqv_mpa=res.hole_edge_seqv_mpa,
                hole_edge_sx_mpa=res.hole_edge_sx_mpa,
                rel_change_pct=round(rel_diff, 4) if rel_diff is not None else None,
                execution_time_sec=res.execution_time_sec,
            )
        )
        prev_stress = res.hole_edge_seqv_mpa

        if rel_diff is not None and rel_diff < rel_tol_pct:
            converged = True
            # Copy or keep final converged files in case_path if stopped early
            if step_dir != case_path:
                case_path.mkdir(parents=True, exist_ok=True)
                for ext in (".inp", ".frd", ".dat", ".msh", ".geo"):
                    src = step_dir / f"{design.sim_id.lower()}{ext}"
                    if src.exists():
                        (case_path / src.name).write_bytes(src.read_bytes())
                final_res.raw_dir = str(case_path)
            break

    assert final_res is not None
    return final_res, MeshConvergenceReport(
        sim_id=design.sim_id,
        converged=converged,
        final_rel_change_pct=round(last_diff, 4),
        steps=steps,
    )
