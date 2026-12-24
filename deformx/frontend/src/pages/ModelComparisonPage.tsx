import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, GitCompare, Play } from "lucide-react";
import { api } from "../services/api";

export const ModelComparisonPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [datasetVersion, setDatasetVersion] = useState("v1_1500");
  const [m1Algo, setM1Algo] = useState<"xgboost" | "random_forest" | "mlp">("xgboost");
  const [m2Epochs, setM2Epochs] = useState(20);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets"],
    queryFn: api.listDatasets,
  });

  const { data } = useQuery({
    queryKey: ["five-run-comparison"],
    queryFn: api.getFiveRunComparison,
    refetchInterval: 3000,
  });

  const handleRun = async () => {
    setErrMsg(null);
    try {
      await api.startFiveRunComparison({
        dataset_version: datasetVersion,
        m1_algo: m1Algo,
        m2_epochs: m2Epochs,
      });
      await queryClient.invalidateQueries({ queryKey: ["five-run-comparison"] });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to start 5-run evaluation");
    }
  };

  const report = data?.report;
  const job = data?.job;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Model Comparison &amp; 5-Run Evaluation</h1>
          <p className="mt-1 text-sm text-slate-400">
            Controlled 5-seed evaluation (mean ± std) of B0, M1, and M2 on the same frozen test dataset with statistical testing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={datasetVersion}
            onChange={(e) => setDatasetVersion(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
          >
            {datasets.length === 0 ? (
              <option value="v1_1500">v1_1500</option>
            ) : (
              datasets.map((d) => (
                <option key={d.version} value={d.version}>
                  {d.version}
                </option>
              ))
            )}
          </select>
          <select
            value={m1Algo}
            onChange={(e) => setM1Algo(e.target.value as "xgboost" | "random_forest" | "mlp")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            <option value="xgboost">M1: XGBoost</option>
            <option value="random_forest">M1: Random Forest</option>
            <option value="mlp">M1: MLP</option>
          </select>
          <input
            type="number"
            min={5}
            max={100}
            value={m2Epochs}
            onChange={(e) => setM2Epochs(Number(e.target.value))}
            className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 font-mono text-xs text-white"
            title="M2 Epochs"
          />
          <button
            type="button"
            disabled={job?.status === "running"}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {job?.status === "running" ? "Evaluating 5 Seeds..." : "Run 5-Seed Evaluation"}
          </button>
        </div>
      </div>

      {(errMsg || job?.error) && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errMsg || job?.error}
        </div>
      )}

      {!report ? (
        <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-10 text-center text-sm text-slate-400">
          <GitCompare className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-2">Select a generated dataset and click <strong className="text-white">Run 5-Seed Evaluation</strong>.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A1022] px-4 py-3 text-xs">
            <div className="text-slate-300">
              Test Cases: <strong className="font-mono text-white">{report.test_count}</strong> ·
              Seeds: <strong className="font-mono text-[#00E5FF]">{report.seeds.join(", ")}</strong> ·
              FEA Avg Solve: <strong className="font-mono text-amber-400">{report.fea_avg_time_ms} ms</strong>
            </div>
            <div className="flex gap-2">
              <a
                href={api.comparisonExportUrl("csv")}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-500/50"
              >
                <Download className="h-3 w-3 text-[#00E5FF]" /> Export CSV
              </a>
              <a
                href={api.comparisonExportUrl("json")}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-cyan-500/50"
              >
                <Download className="h-3 w-3 text-[#00E5FF]" /> Export JSON
              </a>
            </div>
          </div>

          {/* 5-Run Summary Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0A1022] p-5">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-300">
              5-Run Mean ± Std Comparison (Frozen Test Split)
            </h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 font-mono text-[11px] text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Peak Stress MAPE</th>
                  <th className="py-2 pr-3">Stress ≤ 5%</th>
                  <th className="py-2 pr-3">Deflection MAPE</th>
                  <th className="py-2 pr-3">Deflection ≤ 5%</th>
                  <th className="py-2 pr-3">Underpred (Stress)</th>
                  <th className="py-2 pr-3">Speedup vs FEA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {(["B0", "M1", "M2"] as const).map((m) => {
                  const s = report.models[m].summary;
                  return (
                    <tr key={m}>
                      <td className="py-2.5 pr-3 font-bold text-[#00E5FF]">{m}</td>
                      <td className="py-2.5 pr-3 text-white">
                        {s.peak_stress_mape_pct?.mean}% ± {s.peak_stress_mape_pct?.std}
                      </td>
                      <td className="py-2.5 pr-3 text-emerald-400">
                        {s.peak_stress_within_5pct?.mean}% ± {s.peak_stress_within_5pct?.std}
                      </td>
                      <td className="py-2.5 pr-3 text-white">
                        {s.max_def_mape_pct?.mean}% ± {s.max_def_mape_pct?.std}
                      </td>
                      <td className="py-2.5 pr-3 text-emerald-400">
                        {s.max_def_within_5pct?.mean}% ± {s.max_def_within_5pct?.std}
                      </td>
                      <td className="py-2.5 pr-3 text-amber-300">
                        {s.underprediction_stress_pct?.mean}%
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {s.speedup_vs_fea?.mean}×
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Statistical Test + M2 Hole-Region Metrics */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-5 text-xs">
              <div className="font-semibold uppercase tracking-wider text-slate-400">
                Statistical Test (M2 U-Net vs M1 Classical)
              </div>
              <div className="mt-3 space-y-1.5 font-mono text-slate-200">
                <div>
                  M1 Mean Case Error: {report.statistical_test_m2_vs_m1.m1_mean_case_error_pct}% ·
                  M2 Mean Case Error: {report.statistical_test_m2_vs_m1.m2_mean_case_error_pct}%
                </div>
                <div>
                  Paired t-test: t = {report.statistical_test_m2_vs_m1.paired_t_stat}, p ={" "}
                  {report.statistical_test_m2_vs_m1.paired_t_pvalue.toExponential(3)}
                </div>
                <div>
                  Wilcoxon signed-rank: W = {report.statistical_test_m2_vs_m1.wilcoxon_stat}, p ={" "}
                  {report.statistical_test_m2_vs_m1.wilcoxon_pvalue.toExponential(3)}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-5 text-xs">
              <div className="font-semibold uppercase tracking-wider text-slate-400">
                M2 Full-Field &amp; Hole-Region Stress Error
              </div>
              <div className="mt-3 space-y-1.5 font-mono text-slate-200">
                <div>
                  Global Stress Map MAE:{" "}
                  {report.models.M2.summary.map_stress_mae_mpa?.mean} ±{" "}
                  {report.models.M2.summary.map_stress_mae_mpa?.std} MPa
                </div>
                <div>
                  Hole-Region Stress MAE:{" "}
                  {report.models.M2.summary.hole_region_stress_mae_mpa?.mean} ±{" "}
                  {report.models.M2.summary.hole_region_stress_mae_mpa?.std} MPa
                </div>
              </div>
            </div>
          </div>

          {/* Out-of-Range (d/W 0.50 - 0.60) Table */}
          {report.out_of_range && report.out_of_range.count ? (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0A1022] p-5">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-amber-400">
                Out-of-Range Evaluation ({report.out_of_range.count} designs · d/W 0.50–0.60)
              </h2>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 font-mono text-[11px] text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Model</th>
                    <th className="py-2 pr-3">Peak Stress MAPE</th>
                    <th className="py-2 pr-3">Stress ≤ 5%</th>
                    <th className="py-2 pr-3">Deflection MAPE</th>
                    <th className="py-2 pr-3">Deflection ≤ 5%</th>
                    <th className="py-2 pr-3">Underpred (Stress)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {report.out_of_range.B0 && (
                    <tr>
                      <td className="py-2 pr-3 font-bold text-[#00E5FF]">B0</td>
                      <td className="py-2 pr-3 text-white">{report.out_of_range.B0.peak_stress_mape_pct}%</td>
                      <td className="py-2 pr-3 text-emerald-400">{report.out_of_range.B0.peak_stress_within_5pct}%</td>
                      <td className="py-2 pr-3 text-white">{report.out_of_range.B0.max_def_mape_pct}%</td>
                      <td className="py-2 pr-3 text-emerald-400">{report.out_of_range.B0.max_def_within_5pct}%</td>
                      <td className="py-2 pr-3 text-amber-300">{report.out_of_range.B0.underprediction_stress_pct}%</td>
                    </tr>
                  )}
                  {(["M1", "M2"] as const).map((m) => {
                    const s = report.out_of_range[m];
                    if (!s) return null;
                    return (
                      <tr key={m}>
                        <td className="py-2 pr-3 font-bold text-[#00E5FF]">{m}</td>
                        <td className="py-2 pr-3 text-white">
                          {s.peak_stress_mape_pct?.mean}% ± {s.peak_stress_mape_pct?.std}
                        </td>
                        <td className="py-2 pr-3 text-emerald-400">
                          {s.peak_stress_within_5pct?.mean}% ± {s.peak_stress_within_5pct?.std}
                        </td>
                        <td className="py-2 pr-3 text-white">
                          {s.max_def_mape_pct?.mean}% ± {s.max_def_mape_pct?.std}
                        </td>
                        <td className="py-2 pr-3 text-emerald-400">
                          {s.max_def_within_5pct?.mean}% ± {s.max_def_within_5pct?.std}
                        </td>
                        <td className="py-2 pr-3 text-amber-300">{s.underprediction_stress_pct?.mean}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* Sample-Size Learning Curve */}
          {report.sample_size_learning_curve && report.sample_size_learning_curve.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0A1022] p-5 text-xs">
              <h2 className="mb-3 font-semibold uppercase tracking-wider text-slate-300">
                Sample-Size Learning Curve (How Many FEA Cases Are Needed — M1)
              </h2>
              <table className="w-full text-left font-mono">
                <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Training FEA Cases</th>
                    <th className="py-2 pr-3">Peak Stress MAPE</th>
                    <th className="py-2 pr-3">Stress ≤ 5%</th>
                    <th className="py-2 pr-3">Deflection MAPE</th>
                    <th className="py-2 pr-3">Deflection ≤ 5%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {report.sample_size_learning_curve.map((pt) => (
                    <tr key={pt.train_cases}>
                      <td className="py-2 pr-3 text-[#00E5FF] font-bold">{pt.train_cases}</td>
                      <td className="py-2 pr-3 text-white">{pt.peak_stress_mape_pct}%</td>
                      <td className="py-2 pr-3 text-emerald-400">{pt.peak_stress_within_5pct}%</td>
                      <td className="py-2 pr-3 text-white">{pt.max_def_mape_pct}%</td>
                      <td className="py-2 pr-3 text-emerald-400">{pt.max_def_within_5pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* M2 Learning Curves Across 5 Seeds */}
          {report.models.M2.learning_curves?.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 text-xs">
              <h2 className="mb-3 font-semibold uppercase tracking-wider text-slate-300">
                M2 U-Net Learning Curves (Train / Val Loss Across 5 Seeds)
              </h2>
              <div className="grid gap-3 sm:grid-cols-5 font-mono">
                {report.models.M2.learning_curves.map((lc) => (
                  <div key={lc.seed} className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
                    <div className="text-[#00E5FF] font-semibold">Seed {lc.seed}</div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Epoch 1: {lc.val_losses[0]?.toFixed(5)}
                    </div>
                    <div className="text-[11px] text-emerald-400">
                      Final: {lc.val_losses[lc.val_losses.length - 1]?.toFixed(5)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
