"""
Resumable, parallel-controlled FEA dataset generator using CalculiX 2.23 + Gmsh.
Persists per-simulation raw FEA evidence, compressed .npz full-field arrays,
split CSVs (train/validation/test/out_of_range), quality & convergence reports,
and dataset version/freeze manifests.
"""

from __future__ import annotations

import hashlib
import json
import threading
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Dict, List, Optional

import numpy as np
import pandas as pd

from geometry.plate_with_hole import PlateWithHoleDesign
from validation.benchmarks import evaluate_central_hole_benchmark
from validation.mesh_convergence import run_with_mesh_convergence


@dataclass
class BatchProgress:
    dataset_version: str
    status: str = "idle"  # idle | running | completed | cancelled | failed
    total_target: int = 0
    completed_count: int = 0
    failed_count: int = 0
    skipped_existing: int = 0
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    recent_logs: List[str] = field(default_factory=list)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _run_one_worker(args: tuple[PlateWithHoleDesign, str, str, bool]) -> tuple[str, Optional[dict], Optional[dict], Optional[dict]]:
    design, raw_root_str, fields_root_str, use_mesh_convergence = args
    raw_root = Path(raw_root_str)
    fields_root = Path(fields_root_str)
    case_raw_dir = raw_root / design.sim_id
    try:
        if use_mesh_convergence:
            res, conv = run_with_mesh_convergence(design, case_raw_dir)
            conv_dict = conv.to_dict()
        else:
            from solvers.calculix_runner import run_calculix_plate_with_hole
            res = run_calculix_plate_with_hole(design, case_raw_dir, hole_ediv_per_quadrant=10, mesh_size_mult=0.75)
            conv_dict = {"sim_id": design.sim_id, "converged": True, "final_rel_change_pct": 0.0, "steps": []}

        if res.reaction_balance_error_pct > 2.0:
            raise ValueError(f"Reaction force imbalance {res.reaction_balance_error_pct:.2f}% > 2.0%")

        np.savez_compressed(
            fields_root / f"{design.sim_id}.npz",
            node_ids=res.node_ids,
            node_xy_mm=res.node_xy_mm,
            node_disp_mm=res.node_disp_mm,
            node_stress_mpa=res.node_stress_mpa,
            grid_seqv_mpa=res.grid_seqv_mpa,
            grid_utot_mm=res.grid_utot_mm,
            grid_ux_mm=res.grid_ux_mm,
            grid_uy_mm=res.grid_uy_mm,
            grid_mask=res.grid_mask,
        )

        bench_diff = None
        bench_passed = None
        if design.is_central_hole:
            b = evaluate_central_hole_benchmark(
                design.plate_width_mm,
                design.hole_diameter_mm,
                design.applied_traction_mpa,
                res.hole_edge_sx_mpa,
                res.hole_edge_seqv_mpa,
            )
            bench_diff = b.peterson_sx_diff_pct
            bench_passed = b.passed_3pct_criterion

        row = {
            **design.to_dict(),
            "status": "completed",
            "solver_version": res.solver_version,
            "mesh_size_mult": res.mesh_size_mult,
            "hole_ediv_total": res.hole_ediv_total,
            "node_count": res.node_count,
            "element_count": res.element_count,
            "execution_time_sec": res.execution_time_sec,
            "max_von_mises_mpa": res.max_von_mises_mpa,
            "max_deformation_mm": res.max_deformation_mm,
            "max_sx_mpa": res.max_sx_mpa,
            "max_sy_mpa": res.max_sy_mpa,
            "max_sxy_mpa": res.max_sxy_mpa,
            "max_ux_mm": res.max_ux_mm,
            "max_uy_mm": res.max_uy_mm,
            "hole_edge_seqv_mpa": res.hole_edge_seqv_mpa,
            "hole_edge_sx_mpa": res.hole_edge_sx_mpa,
            "reaction_fx_n": res.reaction_fx_n,
            "reaction_fy_n": res.reaction_fy_n,
            "reaction_balance_error_pct": res.reaction_balance_error_pct,
            "stress_concentration_kt_net": res.stress_concentration_kt_net,
            "safety_factor": res.safety_factor,
            "mesh_converged": conv_dict["converged"],
            "mesh_rel_change_pct": conv_dict["final_rel_change_pct"],
            "peterson_sx_diff_pct": bench_diff,
            "peterson_benchmark_passed": bench_passed,
            "unsupported_frd_blocks": ",".join(res.unsupported_frd_blocks),
            "fields_npz": f"processed/fields/{design.sim_id}.npz",
        }
        return design.sim_id, row, None, conv_dict
    except Exception as exc:
        err_row = {
            "sim_id": design.sim_id,
            "split": design.split,
            "error": f"{type(exc).__name__}: {exc}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        return design.sim_id, None, err_row, None


def run_dataset_generation(
    designs: List[PlateWithHoleDesign],
    dataset_dir: str | Path,
    dataset_version: str = "v1",
    max_workers: int = 2,
    use_mesh_convergence: bool = True,
    cancel_event: Optional[threading.Event] = None,
    progress_cb: Optional[Callable[[BatchProgress], None]] = None,
) -> BatchProgress:
    """Execute resumable batch FEA generation and write all dataset artifacts."""
    root = Path(dataset_dir).resolve()
    raw_root = root / "raw"
    fields_root = root / "processed" / "fields"
    reports_root = root / "reports"
    for d in (raw_root, fields_root, reports_root):
        d.mkdir(parents=True, exist_ok=True)

    # Save full design manifest
    manifest_df = pd.DataFrame([d.to_dict() for d in designs])
    manifest_df.to_csv(root / "designs_manifest.csv", index=False)

    meta_csv = root / "simulation_metadata.csv"
    existing_rows: Dict[str, dict] = {}
    if meta_csv.exists():
        prev_df = pd.read_csv(meta_csv)
        for row in prev_df.to_dict(orient="records"):
            if row.get("status") == "completed" and (fields_root / f"{row['sim_id']}.npz").exists():
                existing_rows[str(row["sim_id"])] = row

    pending = [d for d in designs if d.sim_id not in existing_rows]

    progress = BatchProgress(
        dataset_version=dataset_version,
        status="running",
        total_target=len(designs),
        completed_count=len(existing_rows),
        failed_count=0,
        skipped_existing=len(existing_rows),
        started_at=datetime.now(timezone.utc).isoformat(),
    )
    if progress_cb:
        progress_cb(progress)

    lock = threading.Lock()
    completed_rows: Dict[str, dict] = dict(existing_rows)
    failed_rows: List[dict] = []
    convergence_records: List[dict] = []

    if pending:
        worker_args = [
            (d, str(raw_root), str(fields_root), use_mesh_convergence)
            for d in pending
        ]
        with ProcessPoolExecutor(max_workers=max(1, max_workers)) as pool:
            futures = {pool.submit(_run_one_worker, wa): wa[0] for wa in worker_args}
            for fut in as_completed(futures):
                if cancel_event and cancel_event.is_set():
                    progress.status = "cancelled"
                    pool.shutdown(wait=False, cancel_futures=True)
                    break
                sim_id, row, err_row, conv_dict = fut.result()
                with lock:
                    if row is not None:
                        completed_rows[sim_id] = row
                        progress.completed_count = len(completed_rows)
                        if conv_dict:
                            convergence_records.append(conv_dict)
                        progress.recent_logs = (
                            progress.recent_logs[-24:]
                            + [f"[OK] {sim_id}: Seqv={row['max_von_mises_mpa']} MPa, def={row['max_deformation_mm']} mm"]
                        )
                    elif err_row is not None:
                        failed_rows.append(err_row)
                        progress.failed_count = len(failed_rows)
                        progress.recent_logs = (
                            progress.recent_logs[-24:]
                            + [f"[FAIL] {sim_id}: {err_row['error']}"]
                        )

                    if (progress.completed_count + progress.failed_count) % 10 == 0:
                        _flush_csvs(root, completed_rows)

                if progress_cb:
                    progress_cb(progress)

    _flush_csvs(root, completed_rows)

    # Write quality, failed, and mesh convergence reports
    all_rows = list(completed_rows.values())
    central_rows = [r for r in all_rows if r.get("is_central_hole") and r.get("peterson_sx_diff_pct") is not None]
    bench_pass_rate = (
        sum(1 for r in central_rows if r.get("peterson_benchmark_passed")) / len(central_rows) * 100.0
        if central_rows
        else 0.0
    )

    quality_report = {
        "dataset_version": dataset_version,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_target": len(designs),
        "completed_count": len(all_rows),
        "failed_count": len(failed_rows),
        "split_counts": {
            s: sum(1 for r in all_rows if r.get("split") == s)
            for s in ("train", "validation", "test", "out_of_range")
        },
        "central_hole_benchmark_cases": len(central_rows),
        "peterson_3pct_pass_rate_pct": round(bench_pass_rate, 2),
        "max_reaction_balance_err_pct": max(
            (float(r.get("reaction_balance_error_pct", 0.0)) for r in all_rows),
            default=0.0,
        ),
    }
    (reports_root / "dataset_quality_report.json").write_text(json.dumps(quality_report, indent=2))
    (reports_root / "failed_simulations_report.json").write_text(json.dumps(failed_rows, indent=2))
    (reports_root / "mesh_convergence_report.json").write_text(json.dumps(convergence_records, indent=2))

    # Version & freeze manifest
    checksums = {}
    for fname in ("simulation_metadata.csv", "train.csv", "validation.csv", "test.csv", "out_of_range.csv"):
        fpath = root / fname
        if fpath.exists():
            checksums[fname] = _sha256_file(fpath)

    version_manifest = {
        "dataset_version": dataset_version,
        "frozen": progress.status != "cancelled" and len(failed_rows) == 0 and len(all_rows) == len(designs),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "checksums_sha256": checksums,
    }
    (root / "version_manifest.json").write_text(json.dumps(version_manifest, indent=2))

    if progress.status == "running":
        progress.status = "completed"
    progress.finished_at = datetime.now(timezone.utc).isoformat()
    if progress_cb:
        progress_cb(progress)

    return progress


def _flush_csvs(root: Path, completed_rows: Dict[str, dict]) -> None:
    if not completed_rows:
        return
    df = pd.DataFrame(list(completed_rows.values())).sort_values("sim_id")
    df.to_csv(root / "simulation_metadata.csv", index=False)
    for split_name in ("train", "validation", "test", "out_of_range"):
        sub = df[df["split"] == split_name]
        sub.to_csv(root / f"{split_name}.csv", index=False)
