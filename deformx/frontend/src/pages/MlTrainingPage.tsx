import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cpu, Play, CheckCircle2, AlertTriangle } from "lucide-react";
import { api } from "../services/api";

export const MlTrainingPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [datasetVersion, setDatasetVersion] = useState("v1_1500");
  const [modelType, setModelType] = useState<"B0" | "M1" | "M2">("M1");
  const [m1Algo, setM1Algo] = useState<"xgboost" | "random_forest" | "mlp">("xgboost");
  const [seed, setSeed] = useState(42);
  const [nEstimators, setNEstimators] = useState(250);
  const [maxDepth, setMaxDepth] = useState(6);
  const [learningRate, setLearningRate] = useState(0.06);
  const [m2Epochs, setM2Epochs] = useState(20);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets"],
    queryFn: api.listDatasets,
  });

  const { data: mlStatus } = useQuery({
    queryKey: ["ml-status"],
    queryFn: api.getMlStatus,
    refetchInterval: 2500,
  });

  const { data: savedComparison } = useQuery({
    queryKey: ["five-run-comparison"],
    queryFn: api.getFiveRunComparison,
  });

  const handleTrain = async () => {
    setErrMsg(null);
    try {
      await api.trainMlModel({
        dataset_version: datasetVersion,
        model_type: modelType,
        m1_algo: m1Algo,
        seed,
        n_estimators: nEstimators,
        max_depth: maxDepth,
        learning_rate: learningRate,
        m2_epochs: m2Epochs,
      });
      await queryClient.invalidateQueries({ queryKey: ["ml-status"] });
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Training start failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">ML Training Center (B0 · M1 · M2)</h1>
          <p className="mt-1 text-sm text-slate-400">
            Train and evaluate B0 Analytical Baseline, M1 Classical ML, and M2 PyTorch U-Net CNN on frozen design splits.
          </p>
        </div>
        <button
          type="button"
          disabled={mlStatus?.status === "running"}
          onClick={handleTrain}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {mlStatus?.status === "running" ? "Training..." : `Run ${modelType} Training`}
        </button>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {errMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Config */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0A1022] p-5 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Model &amp; Hyperparameters
          </h2>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-400">Dataset Version</label>
              <select
                value={datasetVersion}
                onChange={(e) => setDatasetVersion(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 font-mono text-white"
              >
                {datasets.length === 0 ? (
                  <option value="v1_1500">v1_1500</option>
                ) : (
                  datasets.map((d) => (
                    <option key={d.version} value={d.version}>
                      {d.version} ({d.split_counts.train}/{d.split_counts.validation}/{d.split_counts.test})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-slate-400">Model Family</label>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {(["B0", "M1", "M2"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModelType(m)}
                    className={`rounded-lg border py-2 font-mono text-xs font-semibold ${
                      modelType === m
                        ? "border-[#00E5FF] bg-cyan-500/15 text-[#00E5FF]"
                        : "border-slate-700 bg-slate-900 text-slate-400"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-slate-400">Random Seed</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-1.5 font-mono text-white"
              />
            </div>

            {modelType === "M1" && (
              <>
                <div>
                  <label className="block text-slate-400">M1 Algorithm</label>
                  <select
                    value={m1Algo}
                    onChange={(e) => setM1Algo(e.target.value as "xgboost" | "random_forest" | "mlp")}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-2 text-white"
                  >
                    <option value="xgboost">XGBoost Regressor</option>
                    <option value="random_forest">Random Forest Regressor</option>
                    <option value="mlp">MLP Neural Network</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-400">Trees</label>
                    <input
                      type="number"
                      value={nEstimators}
                      onChange={(e) => setNEstimators(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2 py-1.5 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400">Depth</label>
                    <input
                      type="number"
                      value={maxDepth}
                      onChange={(e) => setMaxDepth(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2 py-1.5 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400">LR</label>
                    <input
                      type="number"
                      step="0.01"
                      value={learningRate}
                      onChange={(e) => setLearningRate(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2 py-1.5 font-mono text-white"
                    />
                  </div>
                </div>
              </>
            )}

            {modelType === "M2" && (
              <div>
                <label className="block text-slate-400">U-Net Epochs</label>
                <input
                  type="number"
                  value={m2Epochs}
                  onChange={(e) => setM2Epochs(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-3 py-1.5 font-mono text-white"
                />
              </div>
            )}
          </div>
        </div>

        {/* Status, Metrics & Losses */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0A1022] p-5 lg:col-span-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cpu className="h-4 w-4 text-[#00E5FF]" />
              Training &amp; Test Split Evaluation
            </div>
            <span className="font-mono text-xs text-slate-400">
              Status: <strong className="text-white">{mlStatus?.status ?? "idle"}</strong>
            </span>
          </div>

          {mlStatus?.error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              <AlertTriangle className="h-4 w-4" /> {mlStatus.error}
            </div>
          )}

          {!mlStatus?.metrics && savedComparison?.report && (
            <div className="rounded-xl border border-slate-800 bg-[#060B18] p-4 text-xs">
              <div className="mb-2 font-semibold text-slate-300">
                Latest Evaluated 5-Run Metrics ({modelType}) on Frozen Test Split ({savedComparison.report.test_count} cases)
              </div>
              <div className="grid gap-3 sm:grid-cols-3 font-mono">
                <div>
                  <span className="text-slate-400">Peak Stress MAPE:</span>{" "}
                  <span className="text-white">
                    {savedComparison.report.models[modelType].summary.peak_stress_mape_pct?.mean}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Stress ≤ 5%:</span>{" "}
                  <span className="text-[#00E5FF]">
                    {savedComparison.report.models[modelType].summary.peak_stress_within_5pct?.mean}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Deflection ≤ 5%:</span>{" "}
                  <span className="text-emerald-400">
                    {savedComparison.report.models[modelType].summary.max_def_within_5pct?.mean}%
                  </span>
                </div>
              </div>
            </div>
          )}

          {mlStatus?.metrics && (
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <MetricBox label="Peak Stress MAPE" value={`${mlStatus.metrics.peak_stress_mape_pct}%`} />
              <MetricBox label="Stress Within 5%" value={`${mlStatus.metrics.peak_stress_within_5pct}%`} accent />
              <MetricBox label="Max Deflection MAPE" value={`${mlStatus.metrics.max_def_mape_pct}%`} />
              <MetricBox label="Deflection Within 5%" value={`${mlStatus.metrics.max_def_within_5pct}%`} accent />
              <MetricBox label="Both Within 5%" value={`${mlStatus.metrics.both_within_5pct}%`} />
              <MetricBox
                label="Underprediction (Stress)"
                value={`${mlStatus.metrics.underprediction_stress_pct}%`}
              />
            </div>
          )}

          {mlStatus && mlStatus.train_losses.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#060B18] p-4">
              <div className="mb-2 text-xs font-semibold text-slate-300">
                U-Net Training vs Validation Loss ({mlStatus.train_losses.length} epochs)
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-400 max-h-40 overflow-y-auto">
                {mlStatus.train_losses.map((tl, i) => (
                  <div key={i} className="flex justify-between border-b border-slate-800/50 py-1">
                    <span>Epoch {i + 1}</span>
                    <span className="text-[#00E5FF]">
                      tr={tl.toFixed(5)} · va={(mlStatus.val_losses[i] ?? 0).toFixed(5)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Checkpoints */}
          <div className="border-t border-slate-800 pt-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Saved Model Checkpoints
            </h3>
            {!mlStatus?.checkpoints?.length ? (
              <p className="text-xs text-slate-500">No checkpoints saved yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {mlStatus.checkpoints.map((c) => (
                  <div
                    key={c.name}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#060B18] px-3 py-2 font-mono"
                  >
                    <span className="inline-flex items-center gap-2 text-white">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      {c.model_family} · {c.name}
                    </span>
                    <span className="text-slate-400">{c.size_kb} KB</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const MetricBox: React.FC<{ label: string; value: string; accent?: boolean }> = ({
  label,
  value,
  accent,
}) => (
  <div className="rounded-xl border border-slate-800 bg-[#060B18] p-3">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className={`mt-1 font-mono text-lg font-bold ${accent ? "text-[#00E5FF]" : "text-white"}`}>
      {value}
    </div>
  </div>
);
