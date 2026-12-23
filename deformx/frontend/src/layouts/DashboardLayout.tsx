import React, { useState } from "react";
import { NavLink, Outlet, Link } from "react-router-dom";
import {
  Activity,
  BookOpen,
  Boxes,
  Cpu,
  Database,
  FileBarChart2,
  GitCompare,
  History,
  LayoutDashboard,
  Menu,
  PlayCircle,
  Settings,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { DeformXLogo } from "../components/DeformXLogo";

const navItems = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/geometry", label: "Geometry Generator", icon: Boxes },
  { to: "/fea", label: "FEA Simulation", icon: PlayCircle },
  { to: "/datasets", label: "Dataset Center & Generator", icon: Database },
  { to: "/research", label: "Research Knowledge", icon: BookOpen },
  { to: "/ml-training", label: "ML Training Center", icon: Cpu },
  { to: "/model-comparison", label: "Model Comparison", icon: GitCompare },
  { to: "/predict", label: "AI Prediction Center", icon: Sparkles },
  { to: "/history", label: "Simulation History", icon: History },
  { to: "/models", label: "Model Management", icon: Wrench },
  { to: "/reports", label: "Research Reports", icon: FileBarChart2 },
  { to: "/settings", label: "Settings", icon: Settings },
];

export const DashboardLayout: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="mb-6 flex items-center justify-between px-2">
          <Link to="/" onClick={() => setMobileOpen(false)}>
            <DeformXLogo size={32} />
          </Link>
          <button
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-cyan-500/15 text-[#00E5FF] border border-cyan-500/30"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="mt-6 border-t border-slate-800 pt-4 text-[11px] text-slate-500 px-2">
        Local Research Mode
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#050914] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 bg-[#0A1022] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 bg-[#0A1022] border-r border-slate-800">{sidebarContent}</div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 items-center justify-between border-b border-slate-800/80 bg-[#0A1022]/80 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
              2D Plane-Stress Plate-with-Hole Research Platform
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Activity className="h-3.5 w-3.5 text-[#00E5FF]" />
            <span>SOW Phase 1 Active</span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
