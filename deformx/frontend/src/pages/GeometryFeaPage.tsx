import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Crosshair,
  Play,
  RotateCcw,
} from "lucide-react";
import { Plate3DViewer } from "../visualizations/Plate3DViewer";
import { FeaContourPanel } from "../visualizations/FeaContourPanel";
import { api, GeometryValidationResponse, SampleFEAResponse, SimulationHistoryItem } from "../services/api";

const MATERIALS = {
  steel: {
    label: "Structural Steel (ASTM A36)",
    youngModulusMpa: 200000,
    poissonRatio: 0.3,
    yieldStrengthMpa: 250,
  },
  aluminium: {
    label: "Aluminium Alloy (6061-T6 / Zenodo)",
    youngModulusMpa: 71000,
    poissonRatio: 0.33,
    yieldStrengthMpa: 276,
  },
};

export const GeometryFeaPage: React.FC<{ mode?: "geometry" | "fea" }> = ({ mode = "geometry" }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const navState = location.state as {
    preset?: SimulationHistoryItem;
    feaResult?: SampleFEAResponse;
    params?: {
      plateWidth: number;
      plateHeight: number;
      thickness: number;
      holeDiameter: number;
      holeCenterX: number;
      holeCenterY: number;
      material: "steel" | "aluminium";
      tensileLoadN: number;
    };
  } | null;
  const preset = navState?.preset;
  const navParams = navState?.params;

  const [plateWidth, setPlateWidth] = useState(navParams?.plateWidth ?? preset?.plate_width_mm ?? 60);
  const [plateHeight, setPlateHeight] = useState(navParams?.plateHeight ?? preset?.plate_height_mm ?? 120);
  const [thickness, setThickness] = useState(navParams?.thickness ?? preset?.thickness_mm ?? 4);
  const [holeDiameter, setHoleDiameter] = useState(navParams?.holeDiameter ?? preset?.hole_diameter_mm ?? 10);
  const [holeCenterX, setHoleCenterX] = useState(navParams?.holeCenterX ?? preset?.hole_center_x_mm ?? 30);
  const [holeCenterY, setHoleCenterY] = useState(navParams?.holeCenterY ?? preset?.hole_center_y_mm ?? 60);
  const [material, setMaterial] = useState<"steel" | "aluminium">(
    navParams?.material ?? (preset && preset.young_modulus_mpa > 150000 ? "steel" : "aluminium")
  );
  const [tensileLoadN, setTensileLoadN] = useState(navParams?.tensileLoadN ?? preset?.tensile_load_n ?? 1000);

  const [validation, setValidation] = useState<GeometryValidationResponse | null>(null);
  const [feaResult, setFeaResult] = useState<SampleFEAResponse | null>(navState?.feaResult ?? null);
  const [feaLoading, setFeaLoading] = useState(false);
  const [feaError, setFeaError] = useState<string | null>(null);
  const [deformationScale, setDeformationScale] = useState(150);

  useEffect(() => {
    if (mode === "fea" && navState?.feaResult) {
      setFeaResult(navState.feaResult);
    }
    if (navState?.params) {
      setPlateWidth(navState.params.plateWidth);
      setPlateHeight(navState.params.plateHeight);
      setThickness(navState.params.thickness);
      setHoleDiameter(navState.params.holeDiameter);
      setHoleCenterX(navState.params.holeCenterX);
      setHoleCenterY(navState.params.holeCenterY);
      setMaterial(navState.params.material);
      setTensileLoadN(navState.params.tensileLoadN);
    }
  }, [mode, navState]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .validateGeometry({
          plate_width_mm: plateWidth,
          plate_height_mm: plateHeight,
          thickness_mm: thickness,
          hole_diameter_mm: holeDiameter,
          hole_center_x_mm: holeCenterX,
          hole_center_y_mm: holeCenterY,
        })
        .then(setValidation)
        .catch(() => setValidation(null));
    }, 150);
    return () => clearTimeout(timer);
  }, [plateWidth, plateHeight, thickness, holeDiameter, holeCenterX, holeCenterY]);

  const loadZenodoReference = () => {
    setPlateWidth(60);
    setPlateHeight(120);
    setThickness(4);
    setHoleDiameter(10);
    setHoleCenterX(30);
    setHoleCenterY(60);
    setMaterial("aluminium");
    setTensileLoadN(1000);
    setFeaResult(null);
  };

  const centerHole = () => {
    setHoleCenterX(Number((plateWidth / 2).toFixed(1)));
    setHoleCenterY(Number((plateHeight / 2).toFixed(1)));
    setFeaResult(null);
  };

  const resetDefaults = () => {
    loadZenodoReference();
  };

  const handleRunSampleFEA = async () => {
    setFeaLoading(true);
    setFeaError(null);
    try {
      const mat = MATERIALS[material];
      const res = await api.runSampleFEA({
        plate_width_mm: plateWidth,
        plate_height_mm: plateHeight,
        thickness_mm: thickness,
        hole_diameter_mm: holeDiameter,
        hole_center_x_mm: holeCenterX,
        hole_center_y_mm: holeCenterY,
        young_modulus_mpa: mat.youngModulusMpa,
        poisson_ratio: mat.poissonRatio,
        tensile_load_n: tensileLoadN,
      });
      if (mode === "geometry") {
        navigate("/fea", {
          state: {
            feaResult: res,
            params: {
              plateWidth,
              plateHeight,
              thickness,
              holeDiameter,
              holeCenterX,
              holeCenterY,
              material,
              tensileLoadN,
            },
          },
        });
      } else {
        setFeaResult(res);
      }
    } catch (err) {
      setFeaError(err instanceof Error ? err.message : "Sample FEA failed.");
    } finally {
      setFeaLoading(false);
    }
  };

  const dOverW = plateWidth > 0 ? holeDiameter / plateWidth : 0;
  const netAreaMm2 = Math.max(1e-6, (plateWidth - holeDiameter) * thickness);
  const nominalNetStressMpa = tensileLoadN / netAreaMm2;
  const ktFiniteWidth =
    3.0 - 3.14 * dOverW + 3.667 * Math.pow(dOverW, 2) - 1.527 * Math.pow(dOverW, 3);
  const analyticalPeakStressMpa = ktFiniteWidth * nominalNetStressMpa;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === "fea" ? "3D FEA Simulation Workspace" : "3D Parametric Geometry Generator"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Defaulted to Zenodo 7023016 reference object (60 mm plate, 10 mm central hole, 1,000 N).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadZenodoReference}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/20"
          >
            <BookOpen className="h-3.5 w-3.5" /> Zenodo 7023016 Preset
          </button>
          <button
            type="button"
            onClick={centerHole}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50"
          >
            <Crosshair className="h-3.5 w-3.5 text-[#00E5FF]" /> Center Hole
          </button>
          <button
            type="button"
            onClick={resetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button
            type="button"
            disabled={feaLoading || (validation !== null && !validation.is_valid)}
            onClick={handleRunSampleFEA}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {feaLoading ? "Solving FEA..." : "Run Sample FEA"}
          </button>
        </div>
      </div>

      {feaError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {feaError}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0A1022] p-5 xl:col-span-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Plate &amp; Hole Parameters
          </h2>

          <SliderInput label="Plate Width (W)" unit="mm" value={plateWidth} min={40} max={250} step={5} onChange={(v) => { setPlateWidth(v); setFeaResult(null); }} />
          <SliderInput label="Plate Height (H)" unit="mm" value={plateHeight} min={60} max={400} step={5} onChange={(v) => { setPlateHeight(v); setFeaResult(null); }} />
          <SliderInput label="Thickness (t)" unit="mm" value={thickness} min={1} max={25} step={0.5} onChange={(v) => { setThickness(v); setFeaResult(null); }} />
          <SliderInput label="Hole Diameter (d)" unit="mm" value={holeDiameter} min={5} max={150} step={1} onChange={(v) => { setHoleDiameter(v); setFeaResult(null); }} />
          <SliderInput label="Hole Center X" unit="mm" value={holeCenterX} min={5} max={Math.max(10, plateWidth - 5)} step={1} onChange={(v) => { setHoleCenterX(v); setFeaResult(null); }} />
          <SliderInput label="Hole Center Y" unit="mm" value={holeCenterY} min={5} max={Math.max(10, plateHeight - 5)} step={1} onChange={(v) => { setHoleCenterY(v); setFeaResult(null); }} />

          <div className="border-t border-slate-800 pt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400">Material</label>
              <select
                value={material}
                onChange={(e) => { setMaterial(e.target.value as "steel" | "aluminium"); setFeaResult(null); }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-[#00E5FF] focus:outline-none"
              >
                <option value="aluminium">{MATERIALS.aluminium.label}</option>
                <option value="steel">{MATERIALS.steel.label}</option>
              </select>
            </div>

            <SliderInput label="Applied Tensile Load (F)" unit="N" value={tensileLoadN} min={500} max={50000} step={500} onChange={(v) => { setTensileLoadN(v); setFeaResult(null); }} />

            {feaResult && (
              <SliderInput label="3D Deformation Scale" unit="×" value={deformationScale} min={0} max={500} step={25} onChange={setDeformationScale} />
            )}
          </div>
        </div>

        <div className="space-y-5 xl:col-span-8">
          <Plate3DViewer
            plateWidth={plateWidth}
            plateHeight={plateHeight}
            thickness={thickness}
            holeDiameter={holeDiameter}
            holeCenterX={holeCenterX}
            holeCenterY={holeCenterY}
            material={material}
            tensileLoadN={tensileLoadN}
            feaResult={feaResult}
            deformationScale={deformationScale}
          />

          {mode === "fea" && feaResult && (
            <FeaContourPanel
              plateWidth={plateWidth}
              plateHeight={plateHeight}
              thickness={thickness}
              holeDiameter={holeDiameter}
              holeCenterX={holeCenterX}
              holeCenterY={holeCenterY}
              yieldStrengthMpa={MATERIALS[material].yieldStrengthMpa}
              feaResult={feaResult}
            />
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {feaResult ? "2D Plane-Stress FEA Output" : "SOW Geometry Validation"}
                </span>
                {validation?.is_valid ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Valid Geometry
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400">
                    <AlertTriangle className="h-4 w-4" /> Check Constraints
                  </span>
                )}
              </div>

              {feaResult ? (
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400">FEA Peak von Mises</span>
                    <p className="font-mono text-base font-bold text-[#00E5FF]">
                      {feaResult.peak_von_mises_mpa.toFixed(2)} MPa
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Max Displacement</span>
                    <p className="font-mono text-base font-bold text-white">
                      {feaResult.max_displacement_mm.toFixed(5)} mm
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">FEA Kt vs Analytical</span>
                    <p className="font-mono text-sm text-emerald-400">
                      {feaResult.fea_kt.toFixed(3)} vs {feaResult.analytical_kt.toFixed(3)} ({feaResult.kt_percent_diff}% diff)
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Mesh &amp; Solve Time</span>
                    <p className="font-mono text-xs text-slate-300">
                      {feaResult.node_count} nodes · {feaResult.element_count} tris · {feaResult.execution_time_sec}s
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 space-y-1.5 text-xs text-slate-300">
                  <div>
                    d/W Ratio: <span className="font-mono text-[#00E5FF]">{dOverW.toFixed(3)}</span>{" "}
                    {validation?.is_in_training_range && "(Training Range 0.10–0.50)"}
                    {validation?.is_out_of_range_eval && "(Out-of-Range 0.50–0.60)"}
                  </div>
                  <div>
                    Configuration:{" "}
                    <span className="font-mono text-white">
                      {validation?.is_central_hole ? "Central Hole" : "Off-Centre Hole"}
                    </span>
                  </div>
                  {validation?.errors.map((err) => (
                    <p key={err} className="text-red-400">• {err}</p>
                  ))}
                  {validation?.warnings.map((warn) => (
                    <p key={warn} className="text-amber-300">• {warn}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0A1022] p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Calculator className="h-4 w-4 text-[#00E5FF]" />
                B0 Analytical &amp; Zenodo 7023016 Reference
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400">Nominal Net Stress</span>
                  <p className="font-mono text-base font-bold text-white">
                    {nominalNetStressMpa.toFixed(2)} MPa
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">B0 Peak (Kt={ktFiniteWidth.toFixed(2)})</span>
                  <p className="font-mono text-base font-bold text-[#00E5FF]">
                    {analyticalPeakStressMpa.toFixed(2)} MPa
                  </p>
                </div>
                <div className="col-span-2 rounded-lg bg-slate-900/70 p-2.5 text-[11px] text-slate-300">
                  <strong>Zenodo 7023016 (Al, W=60, D=10, t=4, F=1000 N):</strong> ANSYS Peak ={" "}
                  <span className="font-mono text-white">12.539 MPa</span> · Kt ={" "}
                  <span className="font-mono text-white">2.508</span> · Max Def. ={" "}
                  <span className="font-mono text-white">0.04468 mm</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SliderInputProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}

const SliderInput: React.FC<SliderInputProps> = ({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}) => (
  <div>
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-slate-300">{label}</span>
      <span className="font-mono text-[#00E5FF]">
        {value} {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="mt-1.5 w-full accent-[#00E5FF]"
    />
  </div>
);
