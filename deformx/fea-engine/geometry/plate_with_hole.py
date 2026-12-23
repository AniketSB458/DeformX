"""
Parametric 2D plate-with-circular-hole design definition and geometric validation.

Material properties are standard handbook engineering values (ASTM A36 Structural
Steel and 6061-T6 Aluminium) documented as simulation assumptions, not
experimentally measured coupon values.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Dict, List, Literal, Tuple

MaterialName = Literal["steel", "aluminium"]


@dataclass(frozen=True)
class MaterialProperties:
    name: MaterialName
    label: str
    young_modulus_mpa: float
    poisson_ratio: float
    yield_strength_mpa: float
    density_kg_m3: float


MATERIALS: Dict[MaterialName, MaterialProperties] = {
    "steel": MaterialProperties(
        name="steel",
        label="Structural Steel (ASTM A36 assumed)",
        young_modulus_mpa=200000.0,
        poisson_ratio=0.30,
        yield_strength_mpa=250.0,
        density_kg_m3=7850.0,
    ),
    "aluminium": MaterialProperties(
        name="aluminium",
        label="Aluminium Alloy (6061-T6 assumed)",
        young_modulus_mpa=71000.0,
        poisson_ratio=0.33,
        yield_strength_mpa=276.0,
        density_kg_m3=2700.0,
    ),
}


@dataclass
class PlateWithHoleDesign:
    sim_id: str
    material: MaterialName
    plate_length_mm: float
    plate_width_mm: float
    thickness_mm: float
    hole_diameter_mm: float
    hole_center_x_mm: float
    hole_center_y_mm: float
    applied_traction_mpa: float
    split: Literal["train", "validation", "test", "out_of_range"]
    is_central_hole: bool

    @property
    def d_over_w(self) -> float:
        return self.hole_diameter_mm / self.plate_width_mm

    @property
    def l_over_w(self) -> float:
        return self.plate_length_mm / self.plate_width_mm

    @property
    def applied_force_n(self) -> float:
        return self.applied_traction_mpa * self.plate_width_mm * self.thickness_mm

    def to_dict(self) -> dict:
        d = asdict(self)
        d["d_over_w"] = round(self.d_over_w, 6)
        d["l_over_w"] = round(self.l_over_w, 4)
        d["applied_force_n"] = round(self.applied_force_n, 4)
        mat = MATERIALS[self.material]
        d["young_modulus_mpa"] = mat.young_modulus_mpa
        d["poisson_ratio"] = mat.poisson_ratio
        d["yield_strength_mpa"] = mat.yield_strength_mpa
        return d


def validate_design_constraints(
    design: PlateWithHoleDesign,
    min_edge_clearance_mm: float = 4.0,
    min_l_over_w: float = 1.5,
) -> Tuple[bool, List[str]]:
    """Verify geometric validity, hole containment, and adequate edge clearance."""
    errors: List[str] = []
    if design.plate_length_mm <= 0 or design.plate_width_mm <= 0 or design.thickness_mm <= 0:
        errors.append("Plate dimensions and thickness must be positive.")
    if design.hole_diameter_mm <= 0:
        errors.append("Hole diameter must be positive.")
    if design.applied_traction_mpa <= 0:
        errors.append("Applied tensile traction must be positive.")
    if design.l_over_w < min_l_over_w:
        errors.append(f"L/W ({design.l_over_w:.2f}) < {min_l_over_w}.")

    r = design.hole_diameter_mm / 2.0
    if design.hole_center_x_mm - r < min_edge_clearance_mm:
        errors.append("Hole too close to left edge (x=0).")
    if design.plate_length_mm - (design.hole_center_x_mm + r) < min_edge_clearance_mm:
        errors.append("Hole too close to right edge (x=L).")
    if design.hole_center_y_mm - r < min_edge_clearance_mm:
        errors.append("Hole too close to bottom edge (y=0).")
    if design.plate_width_mm - (design.hole_center_y_mm + r) < min_edge_clearance_mm:
        errors.append("Hole too close to top edge (y=W).")

    return len(errors) == 0, errors
