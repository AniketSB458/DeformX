import React from "react";
import { Wrench } from "lucide-react";

interface ModulePlaceholderPageProps {
  title: string;
  phase: string;
  description: string;
}

export const ModulePlaceholderPage: React.FC<ModulePlaceholderPageProps> = ({
  title,
  phase,
  description,
}) => {
  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0A1022] p-8">
      <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/10 px-3 py-1 text-xs font-mono text-[#00E5FF]">
        <Wrench className="h-3.5 w-3.5" /> {phase}
      </div>
      <h1 className="mt-4 text-2xl font-bold text-white">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-400">{description}</p>
    </div>
  );
};
