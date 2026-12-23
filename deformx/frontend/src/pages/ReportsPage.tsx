import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileBarChart2 } from "lucide-react";
import { api } from "../services/api";

export const ReportsPage: React.FC = () => {
  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets"],
    queryFn: api.listDatasets,
  });

  const { data: compData } = useQuery({
    queryKey: ["five-run-comparison"],
    queryFn: api.getFiveRunComparison,
  });

  const ds = datasets.find((d) => d.version === "v1_1500") ?? datasets[0];
  const report = compData?.report;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Research &amp; Validation Reports</h1>
        <p className="mt-1 text-sm text-slate-400">
          Inspect and download dataset quality, mesh convergence, failed simulation logs, and 5-run ML evaluation reports.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Dataset & Mesh Convergence Report */}
        <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FileBarChart2 className="h-4 w-4 text-[#00E5FF]" />
            FEA Dataset &amp; Mesh Convergence ({ds?.version ?? "No dataset"})
          </div>

          {!ds ? (
            <p className="text-xs text-slate-400">No dataset generated yet.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                  <div className="text-slate-400">Completed / Target</div>
                  <div className="mt-1 text-lg font-bold text-white">
                    {ds.completed_count} / {ds.total_target}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                  <div className="text-slate-400">Peterson ≤ 3% Pass</div>
                  <div className="mt-1 text-lg font-bold text-emerald-400">
                    {String(ds.quality_report?.peterson_3pct_pass_rate_pct ?? "—")}%
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                  <div className="text-slate-400">Mesh Convergence</div>
                  <div className="mt-1 text-lg font-bold text-[#00E5FF]">
                    {ds.convergence_summary.convergence_rate_pct}%
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                  <div className="text-slate-400">Failed Cases</div>
                  <div className="mt-1 text-lg font-bold text-red-400">{ds.failed_count}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 text-xs">
                {(["quality_report", "convergence_report", "failed_report", "all"] as const).map((t) => (
                  <a
                    key={t}
                    href={api.datasetExportUrl(ds.version, t)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:border-cyan-500/50"
                  >
                    <Download className="h-3.5 w-3.5 text-[#00E5FF]" /> {t}
                  </a>
                ))}
              </div>
            </>
          )}
        </div>

        {/* 5-Run ML Evaluation Report */}
        <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FileBarChart2 className="h-4 w-4 text-amber-400" />
            5-Run ML Evaluation Report (B0 · M1 · M2)
          </div>

          {!report ? (
            <p className="text-xs text-slate-400">
              No 5-run comparison report generated yet. Run it from Model Comparison &amp; 5-Run Evaluation.
            </p>
          ) : (
            <>
              <div className="space-y-2 text-xs font-mono">
                {(["B0", "M1", "M2"] as const).map((m) => (
                  <div
                    key={m}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#060B18] px-3 py-2"
                  >
                    <span className="font-bold text-[#00E5FF]">{m}</span>
                    <span className="text-slate-200">
                      Stress MAPE: {report.models[m].summary.peak_stress_mape_pct?.mean}% ·
                      ≤5%: {report.models[m].summary.peak_stress_within_5pct?.mean}%
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 text-xs">
                <a
                  href={api.comparisonExportUrl("csv")}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:border-cyan-500/50"
                >
                  <Download className="h-3.5 w-3.5 text-[#00E5FF]" /> Download CSV
                </a>
                <a
                  href={api.comparisonExportUrl("json")}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:border-cyan-500/50"
                >
                  <Download className="h-3.5 w-3.5 text-[#00E5FF]" /> Download JSON
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
