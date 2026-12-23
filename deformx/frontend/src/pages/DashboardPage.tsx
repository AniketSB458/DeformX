import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Cpu, Database, Server, XCircle } from "lucide-react";
import { api } from "../services/api";

export const DashboardPage: React.FC = () => {
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: api.getHealth,
    retry: 1,
  });

  const statsQuery = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: api.getDashboardStats,
    retry: 1,
  });

  const health = healthQuery.data;
  const stats = statsQuery.data;

  const statCards = [
    { label: "Total Simulations", value: stats ? String(stats.total_simulations) : "—" },
    { label: "Successful FEA", value: stats ? String(stats.successful_simulations) : "—" },
    { label: "Failed FEA", value: stats ? String(stats.failed_simulations) : "—" },
    { label: "Imported Datasets", value: stats ? String(stats.available_datasets) : "—" },
    { label: "Research Sources", value: stats ? String(stats.research_sources_count) : "3" },
    { label: "Approved ML Model", value: stats?.approved_model ?? "None yet" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Platform Overview</h1>
        <p className="mt-1 text-sm text-slate-400">
          Live system telemetry and database metrics. DeformX never displays fabricated simulation
          numbers.
        </p>
      </div>

      {/* Live Backend Connection Banner */}
      {healthQuery.isError && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">Backend API not reachable</p>
            <p className="mt-1 text-xs text-amber-300/90">
              Start FastAPI with <code>uvicorn app.main:app --reload --port 8000</code> inside{" "}
              <code>deformx/backend</code>.
            </p>
          </div>
        </div>
      )}

      {/* Real Database Counts */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {statCards.map((card) => (
          <div key={card.label} className="rounded-xl border border-slate-800 bg-[#0A1022] p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold font-mono text-white">{card.value}</p>
            <p className="mt-1 text-[11px] text-slate-500">
              Source: {stats?.data_source ?? "awaiting backend"}
            </p>
          </div>
        ))}
      </div>

      {/* Environment & Solver Readiness */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Server className="h-4 w-4 text-[#00E5FF]" />
            Backend &amp; Storage Status
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <StatusRow label="FastAPI Backend" ok={Boolean(health?.status === "ok")} />
            <StatusRow label="Local Storage Directory" ok={Boolean(health?.storage_ready)} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Cpu className="h-4 w-4 text-[#00E5FF]" />
            FEA Solver Availability (macOS 8 GB RAM)
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <StatusRow label="Gmsh Mesher" ok={Boolean(health?.solvers.gmsh)} />
            <StatusRow label="CalculiX (ccx)" ok={Boolean(health?.solvers.calculix_ccx)} />
            <StatusRow label="FEniCS / DOLFINx" ok={Boolean(health?.solvers.fenics)} />
            <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5" /> Max Concurrent FEA Jobs
              </span>
              <span className="font-mono text-white">
                {health?.max_concurrent_fea_jobs ?? 1}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const StatusRow: React.FC<{ label: string; ok: boolean }> = ({ label, ok }) => (
  <div className="flex items-center justify-between rounded-lg bg-slate-900/70 px-3 py-2">
    <span className="text-slate-300">{label}</span>
    {ok ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
        <CheckCircle2 className="h-4 w-4" /> Ready
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
        <XCircle className="h-4 w-4 text-slate-500" /> Not Configured / Not Installed
      </span>
    )}
  </div>
);
