import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Play, ShieldCheck, Wrench } from "lucide-react";
import { api } from "../services/api";

export const ModelManagementPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const { data: regData } = useQuery({
    queryKey: ["model-registry"],
    queryFn: api.getModelRegistry,
    refetchInterval: 4000,
  });

  const { data: compData } = useQuery({
    queryKey: ["five-run-comparison"],
    queryFn: api.getFiveRunComparison,
  });

  const handleApprove = async (name: string) => {
    setBusy(true);
    try {
      await api.approveModel(name, "Approved via Model Management");
      await queryClient.invalidateQueries({ queryKey: ["model-registry"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSaveM1 = async () => {
    setBusy(true);
    try {
      await api.trainMlModel({
        dataset_version: "v1_1500",
        model_type: "M1",
        m1_algo: "xgboost",
        seed: 42,
        n_estimators: 250,
        max_depth: 6,
        learning_rate: 0.06,
        m2_epochs: 10,
      });
      await queryClient.invalidateQueries({ queryKey: ["model-registry"] });
    } finally {
      setBusy(false);
    }
  };

  const approved = regData?.registry.approved_model;
  const checkpoints = regData?.checkpoints ?? [];
  const report = compData?.report;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Model Management &amp; Versioning</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage saved M1/M2 checkpoints, review 5-run benchmark readiness, and set the active approved model.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleQuickSaveM1}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" /> Train &amp; Save M1 Checkpoint
        </button>
      </div>

      {/* Active Approved Model */}
      <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          Active Approved Model
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#060B18] p-4">
          <div>
            <div className="font-mono text-lg font-bold text-[#00E5FF]">
              {approved ?? "None approved yet"}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {regData?.registry.approved_at
                ? `Approved at ${new Date(regData.registry.approved_at).toLocaleString()}`
                : "Approve a candidate model below to surface it on the Overview dashboard."}
            </div>
          </div>
          {report && (
            <div className="flex flex-wrap gap-2">
              {(["B0", "M1", "M2"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy}
                  onClick={() => handleApprove(`${m} (${m === "M1" ? report.models.M1.algo : m === "M2" ? "PlateUNet" : "Analytical"})`)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50"
                >
                  Approve {m}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Checkpoints */}
      <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Wrench className="h-4 w-4 text-[#00E5FF]" />
          Saved Checkpoints ({checkpoints.length})
        </div>
        {checkpoints.length === 0 ? (
          <p className="text-xs text-slate-400">
            No `.pkl` or `.pt` checkpoints saved yet. Click <strong>Train &amp; Save M1 Checkpoint</strong> above or train a model in the ML Training Center.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {checkpoints.map((c) => (
              <div
                key={c.name}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060B18] px-4 py-3 font-mono"
              >
                <div>
                  <div className="flex items-center gap-2 text-white">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{c.model_family}</span>
                    <span className="text-[#00E5FF]">{c.name}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {c.size_kb} KB · {new Date(c.modified_at).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleApprove(c.name)}
                  className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-medium text-[#00E5FF] hover:bg-cyan-500/20"
                >
                  {approved === c.name ? "Active" : "Set Active"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
