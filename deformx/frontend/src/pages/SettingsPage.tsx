import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";

export const SettingsPage: React.FC = () => {
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: api.getHealth,
    retry: 1,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">System Settings &amp; Diagnostics</h1>
        <p className="mt-1 text-sm text-slate-400">
          Real-time status of FastAPI backend, local storage, and FEA solvers.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-400">Backend API Health</dt>
            <dd className="mt-1 font-mono text-white">{health?.status ?? "Unreachable"}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Storage Directory</dt>
            <dd className="mt-1 font-mono text-white">
              {health?.storage_ready ? "Ready" : "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Gmsh / CalculiX / FEniCS</dt>
            <dd className="mt-1 font-mono text-white">
              {health
                ? `${health.solvers.gmsh ? "gmsh✓" : "gmsh✗"} · ${health.solvers.calculix_ccx ? "ccx✓" : "ccx✗"} · ${health.solvers.fenics ? "fenics✓" : "fenics✗"}`
                : "Unknown"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Concurrency Limit (8 GB RAM Safe)</dt>
            <dd className="mt-1 font-mono text-white">
              {health?.max_concurrent_fea_jobs ?? 1} job at a time
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
};
