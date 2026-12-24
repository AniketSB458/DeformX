import React, { useEffect, useMemo, useRef, useState } from "react";
import { SampleFEAResponse } from "../services/api";

export type FieldKey = "deflection" | "sigma_x" | "sigma_y" | "von_mises";
export type CutAxis = "horizontal" | "vertical";

export interface FeaContourPanelProps {
  plateWidth: number;
  plateHeight: number;
  thickness: number;
  holeDiameter: number;
  holeCenterX: number;
  holeCenterY: number;
  yieldStrengthMpa: number;
  feaResult: SampleFEAResponse;
}

const FIELD_META: Record<
  FieldKey,
  { tab: string; title: string; unit: string; decimals: number }
> = {
  deflection: {
    tab: "DEFLECTION",
    title: "DISPLACEMENT MAGNITUDE (MM)",
    unit: "mm",
    decimals: 4,
  },
  sigma_x: {
    tab: "ΣX STRESS",
    title: "ΣX TENSILE STRESS (MPA)",
    unit: "MPa",
    decimals: 2,
  },
  sigma_y: {
    tab: "ΣY STRESS",
    title: "ΣY TRANSVERSE STRESS (MPA)",
    unit: "MPa",
    decimals: 2,
  },
  von_mises: {
    tab: "VON MISES",
    title: "VON MISES STRESS (MPA)",
    unit: "MPa",
    decimals: 2,
  },
};

function jetRgb(t: number): [number, number, number] {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.25) {
    return [0, Math.round(c * 4 * 255), 255];
  }
  if (c < 0.5) {
    return [0, 255, Math.round((1 - (c - 0.25) * 4) * 255)];
  }
  if (c < 0.75) {
    return [Math.round((c - 0.5) * 4 * 255), 255, 0];
  }
  return [255, Math.round((1 - (c - 0.75) * 4) * 255), 0];
}

function jetCss(t: number): string {
  const [r, g, b] = jetRgb(t);
  return `rgb(${r}, ${g}, ${b})`;
}

function barycentricInterpolate(
  px: number,
  py: number,
  nodes: number[][],
  triangles: number[][],
  values: number[]
): number | null {
  for (let e = 0; e < triangles.length; e++) {
    const [i, j, k] = triangles[e];
    const [x0, y0] = nodes[i];
    const [x1, y1] = nodes[j];
    const [x2, y2] = nodes[k];

    const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(denom) < 1e-12) continue;

    const w0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom;
    const w1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom;
    const w2 = 1 - w0 - w1;

    if (w0 >= -1e-4 && w1 >= -1e-4 && w2 >= -1e-4) {
      return w0 * values[i] + w1 * values[j] + w2 * values[k];
    }
  }
  return null;
}

export const FeaContourPanel: React.FC<FeaContourPanelProps> = ({
  plateWidth,
  plateHeight,
  thickness,
  holeDiameter,
  holeCenterX,
  holeCenterY,
  yieldStrengthMpa,
  feaResult,
}) => {
  const [activeField, setActiveField] = useState<FieldKey>("von_mises");
  const [cutAxis, setCutAxis] = useState<CutAxis>("vertical");
  const [hoverProbe, setHoverProbe] = useState<{
    x: number;
    y: number;
    val: number;
  } | null>(null);

  const heatmapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const dispMagValues = useMemo(
    () =>
      feaResult.nodal_ux_mm.map((ux, idx) =>
        Math.hypot(ux, feaResult.nodal_uy_mm[idx] ?? 0)
      ),
    [feaResult]
  );

  const fieldValues = useMemo(() => {
    switch (activeField) {
      case "deflection":
        return dispMagValues;
      case "sigma_x":
        return feaResult.nodal_sigma_x_mpa;
      case "sigma_y":
        return feaResult.nodal_sigma_y_mpa;
      case "von_mises":
      default:
        return feaResult.nodal_von_mises_mpa;
    }
  }, [activeField, dispMagValues, feaResult]);

  const stats = useMemo(() => {
    let minVal = Infinity;
    let maxVal = -Infinity;
    let maxAbsVal = -Infinity;
    let govIdx = 0;

    for (let i = 0; i < fieldValues.length; i++) {
      const v = fieldValues[i];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
      const absV = Math.abs(v);
      if (absV > maxAbsVal) {
        maxAbsVal = absV;
        govIdx = i;
      }
    }
    if (!Number.isFinite(minVal)) {
      minVal = 0;
      maxVal = 1;
    }
    if (Math.abs(maxVal - minVal) < 1e-9) {
      maxVal = minVal + 1e-6;
    }
    const [govX, govY] = feaResult.nodes_xy[govIdx] ?? [plateWidth / 2, plateHeight / 2];

    let maxDispIdx = 0;
    let maxDispVal = -1;
    for (let i = 0; i < dispMagValues.length; i++) {
      if (dispMagValues[i] > maxDispVal) {
        maxDispVal = dispMagValues[i];
        maxDispIdx = i;
      }
    }
    const [dispX, dispY] = feaResult.nodes_xy[maxDispIdx] ?? [plateWidth, plateHeight / 2];

    return {
      minVal,
      maxVal,
      govX,
      govY,
      govVal: fieldValues[govIdx] ?? 0,
      dispX,
      dispY,
    };
  }, [fieldValues, dispMagValues, feaResult.nodes_xy, plateWidth, plateHeight]);

  // Render 2D Contour Heatmap
  useEffect(() => {
    const canvas = heatmapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#060B18";
    ctx.fillRect(0, 0, W, H);

    const padL = 44;
    const padR = 20;
    const padT = 18;
    const padB = 30;
    const availW = W - padL - padR;
    const availH = H - padT - padB;

    const scale = Math.min(availW / plateWidth, availH / plateHeight);
    const drawW = plateWidth * scale;
    const drawH = plateHeight * scale;
    const ox = padL + (availW - drawW) / 2;
    const oy = padT + (availH - drawH) / 2;

    const toPx = (x: number, y: number): [number, number] => [
      ox + x * scale,
      oy + (plateHeight - y) * scale,
    ];

    const img = ctx.createImageData(W, H);
    const data = img.data;
    // Fill background #060B18
    for (let p = 0; p < data.length; p += 4) {
      data[p] = 6;
      data[p + 1] = 11;
      data[p + 2] = 24;
      data[p + 3] = 255;
    }

    const span = stats.maxVal - stats.minVal;
    const nodes = feaResult.nodes_xy;
    const tris = feaResult.triangles;

    for (let e = 0; e < tris.length; e++) {
      const [i, j, k] = tris[e];
      const [x0, y0] = toPx(nodes[i][0], nodes[i][1]);
      const [x1, y1] = toPx(nodes[j][0], nodes[j][1]);
      const [x2, y2] = toPx(nodes[k][0], nodes[k][1]);

      const v0 = fieldValues[i];
      const v1 = fieldValues[j];
      const v2 = fieldValues[k];

      const minPx = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxPx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minPy = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxPy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));

      const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(denom) < 1e-9) continue;

      for (let py = minPy; py <= maxPy; py++) {
        for (let px = minPx; px <= maxPx; px++) {
          const w0 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / denom;
          const w1 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / denom;
          const w2 = 1 - w0 - w1;
          if (w0 >= -0.01 && w1 >= -0.01 && w2 >= -0.01) {
            const val = w0 * v0 + w1 * v1 + w2 * v2;
            const t = (val - stats.minVal) / span;
            const [r, g, b] = jetRgb(t);
            const idx = (py * W + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Plate border
    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 1.25;
    ctx.strokeRect(ox, oy, drawW, drawH);

    // Circular hole outline
    const [hcx, hcy] = toPx(holeCenterX, holeCenterY);
    const holeRpx = (holeDiameter / 2) * scale;
    ctx.beginPath();
    ctx.arc(hcx, hcy, holeRpx, 0, Math.PI * 2);
    ctx.fillStyle = "#060B18";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Dashed centreline crosshairs through hole center
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle =
      cutAxis === "horizontal" ? "rgba(245, 158, 11, 0.65)" : "rgba(226, 232, 240, 0.35)";
    ctx.lineWidth = cutAxis === "horizontal" ? 1.3 : 1;
    ctx.beginPath();
    ctx.moveTo(ox, hcy);
    ctx.lineTo(ox + drawW, hcy);
    ctx.stroke();

    ctx.strokeStyle =
      cutAxis === "vertical" ? "rgba(245, 158, 11, 0.65)" : "rgba(226, 232, 240, 0.35)";
    ctx.lineWidth = cutAxis === "vertical" ? 1.3 : 1;
    ctx.beginPath();
    ctx.moveTo(hcx, oy);
    ctx.lineTo(hcx, oy + drawH);
    ctx.stroke();
    ctx.restore();

    // Governing location orange ring
    const [gx, gy] = toPx(stats.govX, stats.govY);
    ctx.beginPath();
    ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(gx, gy, 2, 0, Math.PI * 2);
    ctx.fillStyle = "#f59e0b";
    ctx.fill();

    // Dimension labels
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`W = ${plateWidth} mm`, ox + 6, oy + drawH + 16);

    ctx.save();
    ctx.translate(ox - 12, oy + drawH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(`H = ${plateHeight} mm`, 0, 0);
    ctx.restore();
  }, [
    feaResult,
    fieldValues,
    stats,
    plateWidth,
    plateHeight,
    holeDiameter,
    holeCenterX,
    holeCenterY,
    cutAxis,
  ]);

  // Sample & Render Cross-Section Profile (Centreline)
  const profileSamples = useMemo(() => {
    const count = 120;
    const totalLen = cutAxis === "horizontal" ? plateWidth : plateHeight;
    const r = holeDiameter / 2;
    const pts: Array<{ s: number; val: number | null }> = [];

    for (let i = 0; i <= count; i++) {
      const s = (i / count) * totalLen;
      const x = cutAxis === "horizontal" ? s : holeCenterX;
      const y = cutAxis === "horizontal" ? holeCenterY : s;

      const dist = Math.hypot(x - holeCenterX, y - holeCenterY);
      if (dist <= r + 0.05) {
        pts.push({ s, val: null });
        continue;
      }

      const val = barycentricInterpolate(
        x,
        y,
        feaResult.nodes_xy,
        feaResult.triangles,
        fieldValues
      );
      pts.push({ s, val });
    }
    return { pts, totalLen };
  }, [
    cutAxis,
    plateWidth,
    plateHeight,
    holeDiameter,
    holeCenterX,
    holeCenterY,
    feaResult,
    fieldValues,
  ]);

  useEffect(() => {
    const canvas = profileCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#060B18";
    ctx.fillRect(0, 0, W, H);

    const padL = 52;
    const padR = 20;
    const padT = 22;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    // Subtle gridlines
    ctx.strokeStyle = "rgba(51, 65, 85, 0.4)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = padT + (g / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    const { pts, totalLen } = profileSamples;
    const span = stats.maxVal - stats.minVal;

    // Shaded hole region on profile
    const holeCenter = cutAxis === "horizontal" ? holeCenterX : holeCenterY;
    const holeStart = Math.max(0, holeCenter - holeDiameter / 2);
    const holeEnd = Math.min(totalLen, holeCenter + holeDiameter / 2);
    const hx0 = padL + (holeStart / totalLen) * plotW;
    const hx1 = padL + (holeEnd / totalLen) * plotW;
    ctx.fillStyle = "rgba(245, 158, 11, 0.08)";
    ctx.fillRect(hx0, padT, hx1 - hx0, plotH);
    ctx.fillStyle = "rgba(245, 158, 11, 0.7)";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText("HOLE", (hx0 + hx1) / 2, padT + 12);

    // Draw jet-colored segments
    ctx.lineWidth = 2.4;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a.val === null || b.val === null) continue;

      const x0 = padL + (a.s / totalLen) * plotW;
      const x1 = padL + (b.s / totalLen) * plotW;
      const y0 = padT + plotH - ((a.val - stats.minVal) / span) * plotH;
      const y1 = padT + plotH - ((b.val - stats.minVal) / span) * plotH;

      const midVal = 0.5 * (a.val + b.val);
      const t = (midVal - stats.minVal) / span;
      ctx.strokeStyle = jetCss(t);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // Labels
    const meta = FIELD_META[activeField];
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "right";
    ctx.fillText(stats.maxVal.toFixed(meta.decimals), padL - 6, padT + 8);
    ctx.fillText(stats.minVal.toFixed(meta.decimals), padL - 6, padT + plotH);

    ctx.textAlign = "left";
    ctx.fillText("0", padL, padT + plotH + 16);
    ctx.textAlign = "right";
    ctx.fillText(
      `${cutAxis === "horizontal" ? "W" : "H"}=${totalLen}mm`,
      padL + plotW,
      padT + plotH + 16
    );
  }, [profileSamples, stats, activeField, cutAxis, holeCenterX, holeCenterY, holeDiameter]);

  const handleHeatmapMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = heatmapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const padL = 44;
    const padR = 20;
    const padT = 18;
    const padB = 30;
    const availW = canvas.width - padL - padR;
    const availH = canvas.height - padT - padB;
    const scale = Math.min(availW / plateWidth, availH / plateHeight);
    const drawW = plateWidth * scale;
    const drawH = plateHeight * scale;
    const ox = padL + (availW - drawW) / 2;
    const oy = padT + (availH - drawH) / 2;

    const x = (px - ox) / scale;
    const y = plateHeight - (py - oy) / scale;

    if (x < 0 || x > plateWidth || y < 0 || y > plateHeight) {
      setHoverProbe(null);
      return;
    }
    if (Math.hypot(x - holeCenterX, y - holeCenterY) <= holeDiameter / 2) {
      setHoverProbe(null);
      return;
    }

    const val = barycentricInterpolate(
      x,
      y,
      feaResult.nodes_xy,
      feaResult.triangles,
      fieldValues
    );
    if (val !== null) {
      setHoverProbe({ x, y, val });
    } else {
      setHoverProbe(null);
    }
  };

  const meta = FIELD_META[activeField];
  const safetyFactorSetting = 2;
  const allowableStressMpa = yieldStrengthMpa / safetyFactorSetting;
  const yieldUtilisationPct = (feaResult.peak_von_mises_mpa / yieldStrengthMpa) * 100;
  const requiredThicknessMm = thickness * (feaResult.peak_von_mises_mpa / yieldStrengthMpa);
  const isElasticValid = feaResult.peak_von_mises_mpa <= allowableStressMpa;

  return (
    <div className="space-y-6">
      {/* VISUALISATION PANEL */}
      <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-xs font-semibold tracking-widest text-amber-400">
            VISUALISATION
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(FIELD_META) as FieldKey[]).map((key) => {
              const active = activeField === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveField(key)}
                  className={`rounded-md border px-3 py-1.5 font-mono text-[11px] tracking-wider transition ${
                    active
                      ? "border-amber-400 bg-amber-500/15 text-amber-300"
                      : "border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                  }`}
                >
                  {FIELD_META[key].tab}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-12">
          {/* Left: 2D Contour Heatmap */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] tracking-wider text-slate-400">
                {meta.title}
              </span>
              {hoverProbe && (
                <span className="font-mono text-[11px] text-[#00E5FF]">
                  ({hoverProbe.x.toFixed(1)}, {hoverProbe.y.toFixed(1)}) mm:{" "}
                  {hoverProbe.val.toFixed(meta.decimals)} {meta.unit}
                </span>
              )}
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060B18]">
              <canvas
                ref={heatmapCanvasRef}
                width={480}
                height={320}
                onMouseMove={handleHeatmapMouseMove}
                onMouseLeave={() => setHoverProbe(null)}
                className="block h-auto w-full cursor-crosshair"
              />
            </div>

            {/* Calibrated Colorbar */}
            <div className="flex items-center gap-3 pt-1 font-mono text-[11px] text-slate-400">
              <span>{stats.minVal.toFixed(meta.decimals)}</span>
              <div
                className="h-2.5 flex-1 rounded-sm"
                style={{
                  background:
                    "linear-gradient(to right, rgb(0,0,255), rgb(0,255,255), rgb(0,255,0), rgb(255,255,0), rgb(255,0,0))",
                }}
              />
              <span>
                {stats.maxVal.toFixed(meta.decimals)} {meta.unit}
              </span>
            </div>
          </div>

          {/* Right: Cross-Section Profile (Centreline) */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] tracking-wider text-slate-400">
                CROSS-SECTION PROFILE (CENTRELINE)
              </span>
              <div className="inline-flex rounded-md border border-slate-700 bg-slate-900/70 p-0.5 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setCutAxis("vertical")}
                  className={`rounded px-2 py-0.5 ${
                    cutAxis === "vertical"
                      ? "bg-amber-500/20 text-amber-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Net-Section (x={holeCenterX})
                </button>
                <button
                  type="button"
                  onClick={() => setCutAxis("horizontal")}
                  className={`rounded px-2 py-0.5 ${
                    cutAxis === "horizontal"
                      ? "bg-amber-500/20 text-amber-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Axial (y={holeCenterY})
                </button>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060B18]">
              <canvas
                ref={profileCanvasRef}
                width={480}
                height={320}
                className="block h-auto w-full"
              />
            </div>
          </div>
        </div>

        {/* How to read callout */}
        <div className="mt-4 rounded-r-lg border-l-2 border-amber-400 bg-slate-900/60 px-4 py-3 text-xs text-slate-300">
          <strong className="text-white">How to read:</strong> Colour runs blue (minimum) to red
          (maximum of the selected quantity). The orange ring marks the governing peak location (
          <span className="font-mono text-amber-300">
            {stats.govX.toFixed(1)}, {stats.govY.toFixed(1)}
          </span>{" "}
          mm). The profile is taken along the{" "}
          {cutAxis === "vertical"
            ? `vertical net-section centreline (x = ${holeCenterX} mm)`
            : `horizontal axial centreline (y = ${holeCenterY} mm)`}
          , breaking across the circular hole.
        </div>
      </div>

      {/* RESULTS GRID */}
      <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-5 shadow-xl">
        <span className="font-mono text-xs font-semibold tracking-widest text-amber-400">
          RESULTS
        </span>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <ResultCard
            label="MAX DEFLECTION"
            value={feaResult.max_displacement_mm.toFixed(4)}
            unit="mm"
            sub={`at (${stats.dispX.toFixed(1)}, ${stats.dispY.toFixed(1)}) mm`}
          />
          <ResultCard
            label="ΣX TENSILE STRESS"
            value={feaResult.peak_sigma_x_mpa.toFixed(2)}
            unit="MPa"
            sub="peak axial stress"
          />
          <ResultCard
            label="ΣY TRANSVERSE STRESS"
            value={feaResult.peak_sigma_y_mpa.toFixed(2)}
            unit="MPa"
            sub="peak transverse stress"
          />
          <ResultCard
            label="MAX VON MISES STRESS"
            value={feaResult.peak_von_mises_mpa.toFixed(2)}
            unit="MPa"
            sub={`Kt = ${feaResult.fea_kt.toFixed(3)} (B0: ${feaResult.analytical_kt.toFixed(3)})`}
          />
          <ResultCard
            label="YIELD UTILISATION"
            value={yieldUtilisationPct.toFixed(1)}
            unit="%"
            sub={`design factor 1 (σy = ${yieldStrengthMpa} MPa)`}
          />
          <ResultCard
            label="REQUIRED THICKNESS"
            value={requiredThicknessMm.toFixed(2)}
            unit="mm"
            sub="for 100% utilisation at this load"
          />
        </div>

        <div
          className={`mt-4 rounded-r-lg border-l-2 px-4 py-3 text-xs ${
            isElasticValid
              ? "border-amber-400 bg-slate-900/60 text-slate-200"
              : "border-red-500 bg-red-950/30 text-red-200"
          }`}
        >
          {isElasticValid ? (
            <>
              <strong className="text-white">Allowable stress check passed (SF = 2):</strong> peak von Mises
              stress ({feaResult.peak_von_mises_mpa.toFixed(2)} MPa) is within allowable stress (
              {allowableStressMpa.toFixed(1)} MPa = σy / 2).
            </>
          ) : (
            <>
              <strong className="text-red-300">Allowable stress warning (SF = 2):</strong> peak von Mises stress (
              {feaResult.peak_von_mises_mpa.toFixed(2)} MPa) exceeds allowable stress (
              {allowableStressMpa.toFixed(1)} MPa = σy / 2). Increase thickness or reduce tensile load.
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface ResultCardProps {
  label: string;
  value: string;
  unit: string;
  sub: string;
}

const ResultCard: React.FC<ResultCardProps> = ({ label, value, unit, sub }) => (
  <div className="rounded-xl border border-slate-800 bg-[#060B18] p-4">
    <div className="font-mono text-[10px] tracking-widest text-slate-400">{label}</div>
    <div className="mt-1.5 flex items-baseline gap-1.5">
      <span className="font-mono text-2xl font-bold text-amber-400">{value}</span>
      <span className="font-mono text-xs font-semibold text-slate-300">{unit}</span>
    </div>
    <div className="mt-1 text-[11px] text-slate-500">{sub}</div>
  </div>
);
