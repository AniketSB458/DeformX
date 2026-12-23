from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["app_name"] == "DeformX"
    assert data["tagline"] == "Simulate. Predict. Optimize."
    assert data["max_concurrent_fea_jobs"] == 1
    assert "solvers" in data


def test_dashboard_stats_no_fabricated_metrics() -> None:
    response = client.get("/api/v1/dashboard/stats")
    assert response.status_code == 200
    data = response.json()
    assert data["total_simulations"] >= 0
    assert data["successful_simulations"] + data["failed_simulations"] == data["total_simulations"]
    assert data["research_sources_count"] == 3
    assert data["approved_model"] is None


def test_research_sources_list() -> None:
    response = client.get("/api/v1/research/sources")
    assert response.status_code == 200
    sources = response.json()
    assert len(sources) == 3
    assert all(src["import_status"] == "not_imported" for src in sources)


def test_geometry_validation_in_range() -> None:
    payload = {
        "plate_width_mm": 100.0,
        "plate_height_mm": 200.0,
        "thickness_mm": 5.0,
        "hole_diameter_mm": 30.0,
        "hole_center_x_mm": 50.0,
        "hole_center_y_mm": 100.0,
    }
    response = client.post("/api/v1/geometry/validate", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["is_valid"] is True
    assert data["is_in_training_range"] is True
    assert data["is_central_hole"] is True
    assert data["diameter_to_width_ratio"] == 0.3


def test_sample_fea_simulation_zenodo_reference() -> None:
    payload = {
        "plate_width_mm": 60.0,
        "plate_height_mm": 120.0,
        "thickness_mm": 4.0,
        "hole_diameter_mm": 10.0,
        "hole_center_x_mm": 30.0,
        "hole_center_y_mm": 60.0,
        "young_modulus_mpa": 71000.0,
        "poisson_ratio": 0.33,
        "tensile_load_n": 1000.0,
    }
    response = client.post("/api/v1/fea/sample-simulation", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["node_count"] > 100
    assert data["element_count"] > 100
    assert data["peak_von_mises_mpa"] > data["nominal_net_stress_mpa"]
    assert data["max_displacement_mm"] > 0
    assert len(data["nodal_von_mises_mpa"]) == data["node_count"]
