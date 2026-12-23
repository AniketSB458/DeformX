from typing import Dict, List, Optional
from pydantic import BaseModel


class SolverAvailability(BaseModel):
    gmsh: bool
    calculix_ccx: bool
    fenics: bool


class HealthResponse(BaseModel):
    status: str
    app_name: str
    tagline: str
    version: str
    environment: str
    storage_ready: bool
    solvers: SolverAvailability
    max_concurrent_fea_jobs: int


class DashboardStatsResponse(BaseModel):
    total_simulations: int
    successful_simulations: int
    failed_simulations: int
    available_datasets: int
    research_sources_count: int
    approved_model: Optional[str]
    training_status: str
    data_source: str


class ResearchSourceSummary(BaseModel):
    slug: str
    name: str
    source_provider: str
    original_url: str
    doi_or_identifier: str
    geometry_type: str
    compatibility_class: str
    import_status: str
    notes: str
    reported_fields: List[str]
    missing_or_unverified: List[str]


class GeometryValidationRequest(BaseModel):
    plate_width_mm: float
    plate_height_mm: float
    thickness_mm: float
    hole_diameter_mm: float
    hole_center_x_mm: float
    hole_center_y_mm: float


class GeometryValidationResponse(BaseModel):
    is_valid: bool
    diameter_to_width_ratio: float
    is_in_training_range: bool
    is_out_of_range_eval: bool
    is_central_hole: bool
    errors: List[str]
    warnings: List[str]
