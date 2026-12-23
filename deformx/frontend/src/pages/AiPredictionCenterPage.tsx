import React, { useState } from "react";
import { Cpu, Play, Sparkles, AlertTriangle } from "lucide-react";
import { api, PredictAnalyzeResponse } from "../services/api";
import { Plate3DViewer } from "../visualizations/Plate3DViewer";

const MATERIALS = {
  aluminium: {
    label: "Aluminium Alloy (6061-T6)",
    youngModulusMpa: 71000,
    poissonRatio: 0.33,
    yieldStrengthMpa: 276,
  },
  steel: {
    label: "Structural Steel (ASTM A36)",
    youngModulusMpa: 200000,
    poissonRatio: 0.3,
    yieldStrengthMpa: 250,
  },
};

const QUICK_TASKS = [
  "Predict peak stress and deflection, verify B0 vs FEA accuracy, and assess safety.",
  "Optimize plate thickness to achieve a Safety Factor >= 2.0 under this tensile load.",
  "Analyze stress concentration (Kt) around the circular hole and suggest hole-sizing improvements.",
  "Compare how Structural Steel vs Aluminium 6061-T6 would perform for this exact geometry.",
];

export const AiPredictionCenterPage: React.FC = () => {
  const [plateWidth, setPlateWidth] = useState(60);
  const [plateHeight, setPlateHeight] = useState(120);
  const [thickness, setThickness] = useState(4);
  const [holeDiameter, setHoleDiameter] = useState(10);
  const [holeCenterX, setHoleCenterX] = useState(30);
  const [holeCenterY, setHoleCenterY] = useState(60);
  const [material, setMaterial] = useState<"aluminium" | "steel">("aluminium");
  const [tensileLoadN, setTensileLoadN] = useState(1000);
  const [taskPrompt, setTaskPrompt] = useState(QUICK_TASKS[0]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictAnalyzeResponse | null>(null);

  const handleRun = async () => {
    setLoading(true);
    setError(null);
    try {
      const mat = MATERIALS[material];
      const res = await api.predictAndAnalyze({
        plate_width_mm: plateWidth,
        plate_height_mm: plateHeight,
        thickness_mm: thickness,
        hole_diameter_mm: holeDiameter,
        hole_center_x_mm: holeCenterX,
        hole_center_y_mm: holeCenterY,
        young_modulus_mpa: mat.youngModulusMpa,
        poisson_ratio: mat.poissonRatio,
        yield_strength_mpa: mat.yieldStrengthMpa,
        tensile_load_n: tensileLoadN,
        task_prompt: taskPrompt,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prediction request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white">AI Prediction Center</h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
              <Cpu className="h-3 w-3" /> NVIDIA NIM + 2D CST FEA
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Instant AI engineering analysis backed by B0 Analytical Baseline and solver-verified 2D plane-stress FEA.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleRun}
          className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {loading ? "Running AI + FEA..." : "Predict & Verify"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Parameters & AI Task Prompt */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0A1022] p-5 xl:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Object &amp; Load Parameters
          </h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <NumField label="Width W (mm)" value={plateWidth} onChange={setPlateWidth} />
            <NumField label="Height H (mm)" value={plateHeight} onChange={setPlateHeight} />
            <NumField label="Thickness t (mm)" value={thickness} onChange={setThickness} />
            <NumField label="Hole Ø d (mm)" value={holeDiameter} onChange={setHoleDiameter} />
            <NumField label="Hole X (mm)" value={holeCenterX} onChange={setHoleCenterX} />
            <NumField label="Hole Y (mm)" value={holeCenterY} onChange={setHoleCenterY} />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400">Material</label>
              <select
                value={material}
                onChange={(e) => setMaterial(e.target.value as "aluminium" | "steel")}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-[#00E5FF] focus:outline-none"
              >
                <option value="aluminium">{MATERIALS.aluminium.label}</option>
                <option value="steel">{MATERIALS.steel.label}</option>
              </select>
            </div>
            <NumField label="Tensile Load (N)" value={tensileLoadN} onChange={setTensileLoadN} />
          </div>

          <div className="border-t border-slate-800 pt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-400">
                What would you like DeformX AI to do?
              </label>
              <textarea
                rows={4}
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                placeholder="Ask for stress prediction, thickness optimization, safety factor analysis..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] p-2.5 text-xs text-white placeholder-slate-500 focus:border-[#00E5FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-400">Quick Tasks:</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TASKS.map((qt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setTaskPrompt(qt)}
                    className="rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-left text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-white"
                  >
                    {qt.slice(0, 44)}...
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: AI Response + Verification + 3D/2D Visualizations */}
        <div className="space-y-5 xl:col-span-8">
          {/* AI Engineering Response */}
          <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <Sparkles className="h-4 w-4" />
                NVIDIA AI Engineering Analysis
              </div>
              {result && (
                <span className="font-mono text-[11px] text-slate-400">
                  {result.ai_latency_sec}s
                </span>
              )}
            </div>

            {!result ? (
              <p className="mt-3 text-xs text-slate-400">
                Configure your plate-with-hole parameters and task prompt on the left, then click{" "}
                <strong className="text-white">Predict &amp; Verify</strong> to run instant AI analysis alongside solver-verified FEA.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {result.ai_error && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <p className="font-semibold">NVIDIA API Notice</p>
                      <p className="mt-0.5">{result.ai_error}</p>
                    </div>
                  </div>
                )}
                {result.ai_response && (
                  <div className="whitespace-pre-wrap rounded-xl border border-slate-800/80 bg-[#060B18] p-4 text-xs leading-relaxed text-slate-200">
                    {result.ai_response}
                  </div>
                )}
              </div>
            )}

            {result && (
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <MiniMetric
                  label="B0 Analytical Peak"
                  value={`${result.b0_analytical_peak_mpa.toFixed(2)} MPa`}
                />
                <MiniMetric
                  label="FEA Peak von Mises"
                  value={`${result.fea.peak_von_mises_mpa.toFixed(2)} MPa`}
                  highlight
                />
                <MiniMetric
                  label="Max Deflection"
                  value={`${result.fea.max_displacement_mm.toFixed(4)} mm`}
                />
                <MiniMetric
                  label="Safety Factor"
                  value={`${result.safety_factor}× (${result.yield_utilisation_pct}%)`}
                />
              </div>
            )}
          </div>

          <Plate3DViewer
            plateWidth={plateWidth}
            plateHeight={plateHeight}
            thickness={thickness}
            holeDiameter={holeDiameter}
            holeCenterX={holeCenterX}
            holeCenterY={holeCenterY}
            material={material}
            tensileLoadN={tensileLoadN}
            feaResult={result?.fea ?? null}
            deformationScale={150}
          />
        </div>
      </div>
    </div>
  );
};

const NumField: React.FC<{
  label: string;
  value: number;
  onChange: (val: number) => void;
}> = ({ label, value, onChange }) => (
  <div>
    <label className="block text-slate-400">{label}</label>
    <input
      type="number"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060B18] px-2.5 py-1.5 font-mono text-xs text-white focus:border-[#00E5FF] focus:outline-none"
    />
  </div>
);

const MiniMetric: React.FC<{ label: string; value: string; highlight?: boolean }> = ({
  label,
  value,
  highlight,
}) => (
  <div className="rounded-lg border border-slate-800 bg-[#060B18] p-3">
    <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
    <div
      className={`mt-1 font-mono text-sm font-bold ${
        highlight ? "text-[#00E5FF]" : "text-white"
      }`}
    >
      {value}
    </div>
  </div>
);
