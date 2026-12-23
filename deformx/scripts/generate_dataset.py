"""CLI runner for resumable DeformX FEA dataset generation (1,500 in-range + OOR)."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

FEA_ENGINE_DIR = Path(__file__).resolve().parents[1] / "fea-engine"
if str(FEA_ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(FEA_ENGINE_DIR))

from simulation_pipeline.dataset_builder import run_dataset_generation
from simulation_pipeline.sampler import SamplerConfig, generate_design_manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate DeformX FEA dataset")
    parser.add_argument("--version", default="v1_1500")
    parser.add_argument("--in-range", type=int, default=1500)
    parser.add_argument("--oor", type=int, default=100)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    os.environ.setdefault("MPLCONFIGDIR", "/tmp/mplconfig")
    storage_dir = Path(__file__).resolve().parents[1] / "storage" / "datasets" / args.version

    cfg = SamplerConfig(
        seed=args.seed,
        total_in_range=args.in_range,
        out_of_range_count=args.oor,
    )
    in_range, oor = generate_design_manifest(cfg)
    all_designs = in_range + oor

    print(
        f"Starting dataset generation '{args.version}': "
        f"{len(in_range)} in-range + {len(oor)} OOR = {len(all_designs)} total (workers={args.workers})",
        flush=True,
    )

    def _on_progress(p):
        done = p.completed_count + p.failed_count
        if done % 25 == 0 or p.status in ("completed", "cancelled"):
            print(
                f"[{p.status}] completed={p.completed_count}/{p.total_target} "
                f"failed={p.failed_count} skipped={p.skipped_existing}",
                flush=True,
            )

    progress = run_dataset_generation(
        designs=all_designs,
        dataset_dir=storage_dir,
        dataset_version=args.version,
        max_workers=args.workers,
        use_mesh_convergence=True,
        progress_cb=_on_progress,
    )
    print(f"Finished: {progress.status} ({progress.completed_count}/{progress.total_target})")
    return 0 if progress.failed_count == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
