import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Cpu, Database, Layers, ShieldCheck, Zap } from "lucide-react";
import { DeformXLogo } from "../components/DeformXLogo";

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#050914] text-slate-100">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/70 bg-[#0A1022]/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <DeformXLogo size={36} />
          <div className="flex items-center gap-3">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#00E5FF] to-blue-600 px-4 py-2 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 hover:opacity-95"
            >
              Open Platform <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden px-6 py-20 lg:py-28">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-mono uppercase tracking-wider text-[#00E5FF]">
              Computational Mechanics + Deep Learning Research
            </span>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-6xl">
              Rapid Stress &amp; Deformation Prediction with{" "}
              <span className="bg-gradient-to-r from-[#00E5FF] via-blue-400 to-violet-400 bg-clip-text text-transparent">
                DeformX
              </span>
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-slate-300">
              An end-to-end engineering research platform combining parametric 2D plane-stress
              Finite Element Analysis (Gmsh + CalculiX/FEniCS), curated external research datasets,
              and physics-aware machine learning (B0 Analytical, M1 XGBoost, M2 PyTorch U-Net).
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-[#00E5FF] px-6 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300"
              >
                Get Started <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/research"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-6 py-3 text-sm font-semibold text-slate-200 hover:border-cyan-500/50"
              >
                Explore Research Sources
              </Link>
            </div>
          </div>

          {/* Core Capabilities */}
          <div className="mt-16 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Layers,
                title: "Automated FEA Pipeline",
                desc: "Parametric 2D rectangular plate with central/off-centre circular hole, refined triangular mesh, and Kirsch/Peterson validation.",
              },
              {
                icon: Database,
                title: "Research Dataset Center",
                desc: "Integrates Mendeley, SimuStruct, and Zenodo with strict compatibility auditing and zero silent dataset merging.",
              },
              {
                icon: Cpu,
                title: "B0 · M1 · M2 Models",
                desc: "Fair benchmarking across analytical baselines, XGBoost peak predictors, and PyTorch U-Net full-field stress/displacement maps.",
              },
              {
                icon: ShieldCheck,
                title: "Reproducible & Verified",
                desc: "1,500-case DoE dataset target, frozen 70/15/15 splits, 5-seed statistical testing, and zero fabricated metrics.",
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="glass-panel rounded-2xl p-6">
                <Icon className="h-6 w-6 text-[#00E5FF]" />
                <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm text-slate-400">{desc}</p>
              </div>
            ))}
          </div>

          {/* Physics Scope Banner */}
          <div className="mt-12 rounded-2xl border border-slate-800 bg-[#0A1022] p-6">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
              <Zap className="h-4 w-4" /> Strict SOW Physics Scope
            </div>
            <div className="mt-3 grid gap-4 text-sm text-slate-300 sm:grid-cols-3">
              <div>
                <span className="text-slate-400">Domain:</span> 2D Plane Stress, Linear Elastic, Static Tension
              </div>
              <div>
                <span className="text-slate-400">Materials:</span> Structural Steel &amp; Aluminium
              </div>
              <div>
                <span className="text-slate-400">Hole Ratio (d/W):</span> 0.10–0.50 Train · 0.50–0.60 OOD Eval
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
