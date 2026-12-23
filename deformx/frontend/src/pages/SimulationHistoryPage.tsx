import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Download,
  ExternalLink,
  History,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { api, SimulationHistoryItem } from "../services/api";

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export const SimulationHistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [materialFilter, setMaterialFilter] = useState<"all" | "steel" | "aluminium">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    data: records = [],
    isLoading,
    isFetching,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ["fea-history"],
    queryFn: api.getSimulationHistory,
    refetchInterval: 3000,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((item) => {
      if (
        materialFilter === "steel" &&
        !item.material_label.toLowerCase().includes("steel")
      ) {
        return false;
      }
      if (
        materialFilter === "aluminium" &&
        !item.material_label.toLowerCase().includes("aluminium")
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.material_label.toLowerCase().includes(q) ||
        `${item.plate_width_mm}x${item.plate_height_mm}`.includes(q) ||
        String(item.tensile_load_n).includes(q)
      );
    });
  }, [records, search, materialFilter]);

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteSimulationHistoryItem(id);
      await queryClient.invalidateQueries({ queryKey: ["fea-history"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAll = async () => {
    await api.clearSimulationHistory();
    await queryClient.invalidateQueries({ queryKey: ["fea-history"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  const exportCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      "id",
      "created_at",
      "material_label",
      "plate_width_mm",
      "plate_height_mm",
      "thickness_mm",
      "hole_diameter_mm",
      "hole_center_x_mm",
      "hole_center_y_mm",
      "d_over_w",
      "tensile_load_n",
      "peak_von_mises_mpa",
      "peak_sigma_x_mpa",
      "peak_sigma_y_mpa",
      "max_displacement_mm",
      "fea_kt",
      "analytical_kt",
      "execution_time_sec",
    ];
    const rows = filtered.map((r) =>
      headers.map((h) => JSON.stringify((r as unknown as Record<string, unknown>)[h] ?? "")).join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `deformx-simulation-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openInFea = (item: SimulationHistoryItem) => {
    navigate("/fea", { state: { preset: item } });
  };

  const latest = records[0];
  const avgSolveTime =
    records.length > 0
      ? records.reduce((acc, r) => acc + r.execution_time_sec, 0) / records.length
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white">Simulation History</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              Live Sync (3s)
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Real-time log of all executed 2D plane-stress FEA runs stored in local simulation storage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin text-[#00E5FF]" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5 text-[#00E5FF]" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={records.length === 0}
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All
          </button>
        </div>
      </div>

      {/* Live Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
          <div className="text-xs font-medium text-slate-400">Total Recorded Runs</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white">{records.length}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            Last synced {dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString() : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
          <div className="text-xs font-medium text-slate-400">Latest Peak von Mises</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#00E5FF]">
            {latest ? `${latest.peak_von_mises_mpa.toFixed(2)} MPa` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {latest ? `${latest.material_label} · ${formatRelativeTime(latest.created_at)}` : "No runs yet"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-4">
          <div className="text-xs font-medium text-slate-400">Average Solve Time</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-400">
            {records.length > 0 ? `${avgSolveTime.toFixed(3)} s` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Python 2D Plane-Stress CST</div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A1022] p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by run ID, material, load (N), or WxH..."
            className="w-full rounded-lg border border-slate-800 bg-[#060B18] py-1.5 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-[#00E5FF] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {(["all", "aluminium", "steel"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setMaterialFilter(f)}
              className={`rounded-lg px-3 py-1.5 font-medium capitalize transition ${
                materialFilter === f
                  ? "bg-cyan-500/15 text-[#00E5FF] border border-cyan-500/30"
                  : "bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* History Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0A1022] shadow-xl">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
            <Activity className="h-4 w-4 animate-spin text-[#00E5FF]" />
            Loading real-time simulation history...
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <History className="h-10 w-10 text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-slate-200">
              No simulation runs recorded yet
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Run a simulation in the 3D FEA Simulation workspace and it will appear here automatically in real time.
            </p>
            <button
              type="button"
              onClick={() => navigate("/fea")}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#00E5FF] px-4 py-2 text-xs font-bold text-slate-950 hover:opacity-90"
            >
              Go to FEA Simulation
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#060B18] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Run / Time</th>
                  <th className="px-4 py-3">Geometry (mm)</th>
                  <th className="px-4 py-3">Material &amp; Load</th>
                  <th className="px-4 py-3">Peak von Mises</th>
                  <th className="px-4 py-3">Max Deflection</th>
                  <th className="px-4 py-3">Kt (FEA / B0)</th>
                  <th className="px-4 py-3">Solve</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/40">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-white">#{item.id}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatRelativeTime(item.created_at)} ·{" "}
                        {new Date(item.created_at).toLocaleTimeString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      <div>
                        {item.plate_width_mm} × {item.plate_height_mm} × {item.thickness_mm}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Ø {item.hole_diameter_mm} mm · d/W = {item.d_over_w.toFixed(3)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-200">{item.material_label}</div>
                      <div className="font-mono text-[11px] text-[#00E5FF]">
                        {item.tensile_load_n.toLocaleString()} N
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-amber-400">
                      {item.peak_von_mises_mpa.toFixed(2)} MPa
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {item.max_displacement_mm.toFixed(4)} mm
                    </td>
                    <td className="px-4 py-3 font-mono text-emerald-400">
                      {item.fea_kt.toFixed(2)} / {item.analytical_kt.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {item.execution_time_sec.toFixed(3)} s
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openInFea(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-[#00E5FF] hover:bg-cyan-500/20"
                        >
                          <ExternalLink className="h-3 w-3" /> Open
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleDelete(item.id)}
                          className="rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:border-red-500/40 hover:text-red-400 disabled:opacity-40"
                          title="Delete record"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
