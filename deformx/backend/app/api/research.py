from typing import List
from fastapi import APIRouter

from app.schemas.system import (
    GeometryValidationRequest,
    GeometryValidationResponse,
    ResearchSourceSummary,
)

router = APIRouter(tags=["Research & Geometry"])


PRECONFIGURED_RESEARCH_SOURCES: List[ResearchSourceSummary] = [
    ResearchSourceSummary(
        slug="mendeley-open-hole-plate",
        name="Open-Hole Plate Full-Field FEA Dataset",
        source_provider="Mendeley Data",
        original_url="https://data.mendeley.com/datasets/p5tknb3tkm/1",
        doi_or_identifier="10.17632/p5tknb3tkm.2",
        geometry_type="open_hole_plate_tensile",
        compatibility_class="unverified",
        import_status="not_imported",
        notes="Reported 54,013 FE nodes at 8 kN, 16 kN, 24 kN with Abaqus INP and Excel files.",
        reported_fields=["node_coordinates", "von_mises_stress", "24_strain_rosettes"],
        missing_or_unverified=["full_field_displacement_fields", "actual_file_download"],
    ),
    ResearchSourceSummary(
        slug="simustruct-plate-dataset",
        name="SimuStruct Structural Plate Dataset",
        source_provider="Inductiva / SimuStruct",
        original_url="https://inductiva.ai/blog/article/simustruct-dataset",
        doi_or_identifier="simustruct",
        geometry_type="rectangular_plate_six_circular_holes",
        compatibility_class="unverified",
        import_status="not_imported",
        notes="Contains six-hole plate geometry (~1,000 cases). Must NOT be merged into single-hole SOW training split.",
        reported_fields=["geometry_csv", "mesh_connectivity", "nodal_von_mises_stress"],
        missing_or_unverified=["displacement_labels", "actual_file_download"],
    ),
    ResearchSourceSummary(
        slug="zenodo-central-hole-fea",
        name="Plate with Central Hole — FEA Study",
        source_provider="Zenodo",
        original_url="https://zenodo.org/records/7023016",
        doi_or_identifier="10.5281/jgsr.2022.7023016",
        geometry_type="central_hole_plate_tensile",
        compatibility_class="unverified",
        import_status="not_imported",
        notes="Research PDF (~330.7 KB) comparing aluminium & titanium across 4 thicknesses at 1,000 N.",
        reported_fields=["research_pdf_findings", "stress_concentration_factors"],
        missing_or_unverified=["nodal_numerical_files", "actual_file_download"],
    ),
]


@router.get("/research/sources", response_model=List[ResearchSourceSummary])
def list_research_sources() -> List[ResearchSourceSummary]:
    return PRECONFIGURED_RESEARCH_SOURCES


@router.post("/geometry/validate", response_model=GeometryValidationResponse)
def validate_plate_geometry(payload: GeometryValidationRequest) -> GeometryValidationResponse:
    errors: List[str] = []
    warnings: List[str] = []

    if payload.plate_width_mm <= 0 or payload.plate_height_mm <= 0 or payload.thickness_mm <= 0:
        errors.append("Plate width, height, and thickness must be strictly positive.")
    if payload.hole_diameter_mm <= 0:
        errors.append("Hole diameter must be strictly positive.")

    radius = payload.hole_diameter_mm / 2.0
    min_edge_clearance = 2.0  # mm minimum ligament clearance for valid meshing

    if payload.hole_center_x_mm - radius < min_edge_clearance:
        errors.append("Hole is too close to or intersects the left plate edge (X).")
    if payload.hole_center_x_mm + radius > payload.plate_width_mm - min_edge_clearance:
        errors.append("Hole is too close to or intersects the right plate edge (X).")
    if payload.hole_center_y_mm - radius < min_edge_clearance:
        errors.append("Hole is too close to or intersects the bottom plate edge (Y).")
    if payload.hole_center_y_mm + radius > payload.plate_height_mm - min_edge_clearance:
        errors.append("Hole is too close to or intersects the top plate edge (Y).")

    ratio = payload.hole_diameter_mm / payload.plate_width_mm if payload.plate_width_mm > 0 else 0.0
    in_training = 0.10 <= ratio <= 0.50
    in_ood = 0.50 < ratio <= 0.60

    if not in_training and not in_ood:
        warnings.append(
            f"d/W ratio ({ratio:.3f}) is outside both SOW training [0.10, 0.50] and out-of-range eval (0.50, 0.60]."
        )
    elif in_ood:
        warnings.append(
            f"d/W ratio ({ratio:.3f}) is in the SOW out-of-range evaluation band (0.50, 0.60]."
        )

    is_central = (
        abs(payload.hole_center_x_mm - payload.plate_width_mm / 2.0) < 1e-6
        and abs(payload.hole_center_y_mm - payload.plate_height_mm / 2.0) < 1e-6
    )

    return GeometryValidationResponse(
        is_valid=len(errors) == 0,
        diameter_to_width_ratio=round(ratio, 4),
        is_in_training_range=in_training,
        is_out_of_range_eval=in_ood,
        is_central_hole=is_central,
        errors=errors,
        warnings=warnings,
    )
