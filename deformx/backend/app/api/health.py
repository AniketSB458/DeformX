import shutil
from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.system import DashboardStatsResponse, HealthResponse, SolverAvailability
from app.services.sim_history import list_simulation_history

router = APIRouter(tags=["System & Health"])


def _check_solvers() -> SolverAvailability:
    fenics_available = False
    try:
        import dolfinx  # type: ignore  # noqa: F401
        fenics_available = True
    except Exception:
        fenics_available = False

    return SolverAvailability(
        gmsh=shutil.which("gmsh") is not None,
        calculix_ccx=shutil.which("ccx") is not None,
        fenics=fenics_available,
    )


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    settings = get_settings()
    storage_ready = settings.storage_path.exists()
    return HealthResponse(
        status="ok",
        app_name=settings.APP_NAME,
        tagline=settings.APP_TAGLINE,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        storage_ready=storage_ready,
        solvers=_check_solvers(),
        max_concurrent_fea_jobs=settings.MAX_CONCURRENT_FEA_JOBS,
    )


@router.get("/dashboard/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats() -> DashboardStatsResponse:
    """Return actual local storage counts without fabricated metrics."""
    history = list_simulation_history()
    successful = sum(1 for item in history if item.get("status") == "completed")
    failed = len(history) - successful
    return DashboardStatsResponse(
        total_simulations=len(history),
        successful_simulations=successful,
        failed_simulations=failed,
        available_datasets=0,
        research_sources_count=3,
        approved_model=None,
        training_status="not_started",
        data_source="local_storage",
    )
