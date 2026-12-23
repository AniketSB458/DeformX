import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Database,
  Download,
  Lock,
  Play,
  RefreshCw,
  Square,
  Unlock,
} from "lucide-react";
import { api, DatasetInfo } from "../services/api";

export const DatasetCenterPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedVersion, setSelectedVersion] = useState<string>("v1_1500");
  const [newVersion, setNewVersion] = useState("v1_1500");
  const [inRangeCount, setInRangeCount] = useState(1500);
  const [oorCount, setOorCount] = useState(100);
  const [workers, setWorkers] = useState(2);
  const [seed, setSeed] = useState(42);
  const [useConvergence, setUseConvergence] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [inspectedSim, setInspectedSim] = useState<{
    sim_id: string;
    raw_dir: string;
    raw_files: string[];
    processed_npz_exists: boolean;
  } | null>(null);

  const { data: datasets = [], refetch } = useQuery({
    queryKey: ["datasets"],
    queryFn: api.listDatasets,
    refetchInterval: 4000,
  });

  useEffect(() => {
    if (datasets.length > 0 && !datasets.some((d) => d.version === selectedVersion)) {
      setSelectedVersion(datasets[0].version);
    }
  }, [datasets, selectedVersion]);

  const active: DatasetInfo | undefined = datasets.find((d) => d.version === selectedVersion);

  const handleStart = async () => {
    setActionError(null);
    try {
      await api.generateDataset({
        version: newVersion,
        in_range_count: inRangeCount,
        out_of_range_count: oorCount,
        max_workers: workers,
        use_mesh_convergence: useConvergence,
        seed,
      });
      setSelectedVersion(newVersion);
      await queryClient.invalidateQueries({ queryKey: ["datasets"] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to start generation.");
    }
  };

  const handleCancel = async () => {
    if (!active) return;
    await api.cancelDataset(active.version);
    await queryClient.invalidateQueries({ queryKey: ["datasets"] });
  };

  const handleToggleFreeze = async () => {
    if (!active) return;
    await api.freezeDataset(active.version, !active.frozen);
    await queryClient.invalidateQueries({ queryKey: ["datasets"] });
  };

  const pct =
    active && active.total_target > 0
      ? Math.min(100, Math.round((active.completed_count / active.total_target) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Dataset Center &amp; Generator</h1>
          <p className="mt-1 text-sm text-slate-400">
            CalculiX 2.23 + Gmsh 5.0.0-git batch FEA dataset generation (1,500 in-range 70/15/15 + separate d/W 0.50–0.60 out-of-range).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedVersion}
            onChange={(e) => setSelectedVersion(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
          >
            {datasets.length === 0 ? (
              <option value="v1_1500">v1_1500 (not generated)</option>
            ) : (
              datasets.map((d) => (
                <option key={d.version} value={d.version}>
                  {d.version} ({d.completed_count}/{d.total_target})
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {actionError}
        </div>
      )}

      {/* Generator Config + Live Progress */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0A1022] p-5 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Batch Simulation Configuration
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400">Dataset Version</label>
              <input
                type="text"
                value={newVersion}
                onChange={(e) => setNewVersion(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400">LHS Seed</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400">In-Range Designs</label>
              <input
                type="number"
                value={inRangeCount}
                onChange={(e) => setInRangeCount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400">Out-of-Range (0.5–0.6)</label>
              <input
                type="number"
                value={oorCount}
                onChange={(e) => setOorCount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400">Parallel Workers</label>
              <input
                type="number"
                min={1}
                max={4}
                value={workers}
                onChange={(e) => setWorkers(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={useConvergence}
                  onChange={(e) => setUseConvergence(e.target.checked)}
                  className="accent-[#00E5FF]"
                />
                Mesh Convergence (&lt;1%)
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={handleStart}
              disabled={active?.status === "running"}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> Start / Resume Batch
            </button>
            {active?.status === "running" && (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300"
              >
                <Square className="h-3.5 w-3.5" /> Cancel
              </button>
            )}
          </div>
        </div>

        {/* Status & Splits */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0A1022] p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#00E5FF]" />
              <span className="text-sm font-semibold text-white">
                {active ? `Dataset: ${active.version}` : "No Dataset Selected"}
              </span>
              {active?.frozen && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                  <Lock className="h-3 w-3" /> Frozen
                </span>
              )}
            </div>
            {active && (
              <button
                type="button"
                onClick={handleToggleFreeze}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-amber-500/40"
              >
                {active.frozen ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {active.frozen ? "Unfreeze" : "Freeze Version"}
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <StatTile label="Target Designs" value={active?.total_target ?? 1500} />
            <StatTile label="Completed" value={active?.completed_count ?? 0} accent="text-[#00E5FF]" />
            <StatTile label="Pending" value={active?.pending_count ?? 0} />
            <StatTile label="Failed" value={active?.failed_count ?? 0} accent="text-red-400" />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs text-slate-400">
              <span>Batch Progress ({active?.status ?? "idle"})</span>
              <span className="font-mono text-white">{pct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-[#00E5FF] to-blue-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <SplitTile label="Train (70%)" count={active?.split_counts.train ?? 0} target={1050} />
            <SplitTile label="Validation (15%)" count={active?.split_counts.validation ?? 0} target={225} />
            <SplitTile label="Test (15%)" count={active?.split_counts.test ?? 0} target={225} />
            <SplitTile label="Out-of-Range (0.5–0.6)" count={active?.split_counts.out_of_range ?? 0} target={100} />
          </div>

          {active && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-slate-300">
                <span>
                  Steel: <strong className="font-mono text-white">{active.material_counts.steel}</strong>
                </span>
                <span>
                  Aluminium: <strong className="font-mono text-white">{active.material_counts.aluminium}</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Mesh Convergence: {active.convergence_summary.convergence_rate_pct}%
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["all", "train", "validation", "test", "out_of_range", "quality_report", "convergence_report"] as const).map(
                  (t) => (
                    <a
                      key={t}
                      href={api.datasetExportUrl(active.version, t)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-500/50"
                    >
                      <Download className="h-3 w-3 text-[#00E5FF]" /> {t}
                    </a>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Completed Simulations */}
      {active && active.recent_rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0A1022] p-5">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-300">
            Latest Completed FEA Cases ({active.version})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 font-mono text-[11px] text-slate-400">
                <tr>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Split</th>
                  <th className="py-2 pr-3">Material</th>
                  <th className="py-2 pr-3">L × W × t (mm)</th>
                  <th className="py-2 pr-3">d/W</th>
                  <th className="py-2 pr-3">Max Seqv (MPa)</th>
                  <th className="py-2 pr-3">Max Def (mm)</th>
                  <th className="py-2 pr-3">Rx Bal Err</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {active.recent_rows.map((r, i) => (
                  <tr key={String(r.sim_id ?? i)}>
                    <td className="py-2 pr-3 text-white">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const info = await api.getRawSimulationFiles(active.version, String(r.sim_id));
                            setInspectedSim(info);
                          } catch {
                            setInspectedSim(null);
                          }
                        }}
                        className="underline decoration-cyan-500/50 hover:text-[#00E5FF]"
                      >
                        {String(r.sim_id)}
                      </button>
                    </td>
                    <td className="py-2 pr-3 text-cyan-300">{String(r.split)}</td>
                    <td className="py-2 pr-3 text-slate-300">{String(r.material)}</td>
                    <td className="py-2 pr-3 text-slate-300">
                      {String(r.plate_length_mm)}×{String(r.plate_width_mm)}×{String(r.thickness_mm)}
                    </td>
                    <td className="py-2 pr-3 text-slate-300">{Number(r.d_over_w).toFixed(3)}</td>
                    <td className="py-2 pr-3 text-amber-400">{Number(r.max_von_mises_mpa).toFixed(2)}</td>
                    <td className="py-2 pr-3 text-slate-200">{Number(r.max_deformation_mm).toFixed(4)}</td>
                    <td className="py-2 pr-3 text-emerald-400">{Number(r.reaction_balance_error_pct).toFixed(4)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {active && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 text-xs">
            <h2 className="mb-3 font-semibold uppercase tracking-wider text-slate-300">
              Dataset Quality &amp; Benchmark Validation
            </h2>
            <div className="grid grid-cols-2 gap-3 font-mono">
              <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                <div className="text-slate-400">Peterson ≤ 3% Pass Rate</div>
                <div className="mt-1 text-lg font-bold text-emerald-400">
                  {String(active.quality_report?.peterson_3pct_pass_rate_pct ?? "—")}%
                </div>
                <div className="text-[11px] text-slate-500">
                  {String(active.quality_report?.central_hole_benchmark_cases ?? 0)} central-hole cases
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                <div className="text-slate-400">Max Rx Force Imbalance</div>
                <div className="mt-1 text-lg font-bold text-[#00E5FF]">
                  {String(active.quality_report?.max_reaction_balance_err_pct ?? "—")}%
                </div>
                <div className="text-[11px] text-slate-500">Threshold: &lt; 2.0%</div>
              </div>
            </div>

            {inspectedSim && (
              <div className="mt-4 rounded-xl border border-cyan-500/30 bg-[#060B18] p-3">
                <div className="font-mono font-semibold text-[#00E5FF]">
                  Raw FEA Evidence: {inspectedSim.sim_id}
                </div>
                <div className="mt-1 text-[11px] text-slate-400 break-all">{inspectedSim.raw_dir}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {inspectedSim.raw_files.map((f) => (
                    <span key={f} className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                      {f}
                    </span>
                  ))}
                  {inspectedSim.processed_npz_exists && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                      {inspectedSim.sim_id}.npz
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 text-xs">
            <h2 className="mb-3 font-semibold uppercase tracking-wider text-slate-300">
              Failed Simulations ({active.failed_count})
            </h2>
            {active.failed_report.length === 0 ? (
              <p className="text-slate-400">No failed simulations recorded.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto font-mono">
                {active.failed_report.map((f, idx) => (
                  <div key={idx} className="rounded-lg border border-red-500/20 bg-red-950/20 p-2.5">
                    <div className="flex justify-between text-red-300">
                      <strong>{String(f.sim_id)}</strong>
                      <span>{String(f.split)}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">{String(f.error)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const StatTile: React.FC<{ label: string; value: number; accent?: string }> = ({
  label,
  value,
  accent = "text-white",
}) => (
  <div className="rounded-xl border border-slate-800 bg-[#060B18] p-3">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className={`mt-1 font-mono text-xl font-bold ${accent}`}>{value.toLocaleString()}</div>
  </div>
);

const SplitTile: React.FC<{ label: string; count: number; target: number }> = ({
  label,
  count,
  target,
}) => (
  <div className="rounded-xl border border-slate-800 bg-[#060B18] p-3">
    <div className="text-slate-400">{label}</div>
    <div className="mt-1 font-mono text-sm font-bold text-white">
      {count.toLocaleString()} <span className="text-[11px] font-normal text-slate-500">/ {target}</span>
    </div>
  </div>
);
