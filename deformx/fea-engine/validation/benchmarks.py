"""
Handbook stress concentration benchmarks for a 2D flat plate with a central circular hole
under uniform uniaxial tension.

References:
- Kirsch (1898): Infinite-plate limit, Kt_gross = 3.0.
- Peterson's Stress Concentration Factors, 3rd ed. (Howland finite-width polynomial):
    Ktn = 3.000 - 3.140*(d/W) + 3.667*(d/W)^2 - 1.527*(d/W)^3
  where sigma_max = Ktn * sigma_net, and sigma_net = F / ((W - d) * t).
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class BenchmarkComparison:
    d_over_w: float
    sigma_gross_mpa: float
    sigma_net_mpa: float
    kirsch_kt_gross: float
    kirsch_peak_stress_mpa: float
    peterson_ktn_net: float
    peterson_peak_stress_mpa: float
    fea_peak_sx_mpa: float
    fea_peak_von_mises_mpa: float
    fea_ktn_net: float
    peterson_sx_diff_pct: float
    peterson_vm_diff_pct: float
    passed_3pct_criterion: bool
    notes: str


def kirsch_infinite_plate_kt() -> float:
    """Theoretical infinite-plate stress concentration factor (gross stress basis)."""
    return 3.0


def peterson_finite_width_ktn(d_over_w: float) -> float:
    """Peterson 3rd ed. / Howland finite-width Kt based on net cross-section stress."""
    r = float(d_over_w)
    return 3.000 - 3.140 * r + 3.667 * (r ** 2) - 1.527 * (r ** 3)


def evaluate_central_hole_benchmark(
    plate_width_mm: float,
    hole_diameter_mm: float,
    applied_traction_mpa: float,
    fea_peak_sx_mpa: float,
    fea_peak_von_mises_mpa: float,
) -> BenchmarkComparison:
    """Compare central-hole FEA peak stress against Kirsch and Peterson benchmarks."""
    d_over_w = hole_diameter_mm / plate_width_mm
    sigma_gross = applied_traction_mpa
    sigma_net = applied_traction_mpa * plate_width_mm / max(1e-9, plate_width_mm - hole_diameter_mm)

    kirsch_kt = kirsch_infinite_plate_kt()
    kirsch_peak = kirsch_kt * sigma_gross

    peterson_ktn = peterson_finite_width_ktn(d_over_w)
    peterson_peak = peterson_ktn * sigma_net

    fea_ktn = fea_peak_sx_mpa / max(1e-9, sigma_net)
    sx_diff_pct = abs(fea_peak_sx_mpa - peterson_peak) / max(1e-9, peterson_peak) * 100.0
    vm_diff_pct = abs(fea_peak_von_mises_mpa - peterson_peak) / max(1e-9, peterson_peak) * 100.0

    passed = sx_diff_pct <= 3.0
    notes = (
        f"Peterson finite-width Ktn={peterson_ktn:.3f} (sigma_peak={peterson_peak:.3f} MPa); "
        f"Kirsch infinite-plate limit={kirsch_peak:.3f} MPa (valid only as d/W -> 0)."
    )

    return BenchmarkComparison(
        d_over_w=round(d_over_w, 6),
        sigma_gross_mpa=round(sigma_gross, 4),
        sigma_net_mpa=round(sigma_net, 4),
        kirsch_kt_gross=kirsch_kt,
        kirsch_peak_stress_mpa=round(kirsch_peak, 4),
        peterson_ktn_net=round(peterson_ktn, 4),
        peterson_peak_stress_mpa=round(peterson_peak, 4),
        fea_peak_sx_mpa=round(fea_peak_sx_mpa, 4),
        fea_peak_von_mises_mpa=round(fea_peak_von_mises_mpa, 4),
        fea_ktn_net=round(fea_ktn, 4),
        peterson_sx_diff_pct=round(sx_diff_pct, 3),
        peterson_vm_diff_pct=round(vm_diff_pct, 3),
        passed_3pct_criterion=passed,
        notes=notes,
    )
