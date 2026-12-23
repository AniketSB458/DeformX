import React from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileWarning } from "lucide-react";
import { api } from "../services/api";

export const ResearchSourcesPage: React.FC = () => {
  const { data: sources, isLoading, isError } = useQuery({
    queryKey: ["research-sources"],
    queryFn: api.getResearchSources,
    retry: 1,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Research Knowledge Center</h1>
        <p className="mt-1 text-sm text-slate-400">
          Preconfigured SOW external research sources. Actual file downloads, inspection, and
          compatibility reports will be executed in Phase 5.
        </p>
      </div>

      {isLoading && <p className="text-sm text-slate-400">Loading research sources...</p>}
      {isError && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          <FileWarning className="h-5 w-5 text-amber-400" />
          <span>Unable to reach backend `/api/v1/research/sources`. Start the FastAPI server.</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {sources?.map((src) => (
          <div
            key={src.slug}
            className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0A1022] p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-cyan-500/10 px-2.5 py-0.5 text-xs font-mono text-[#00E5FF]">
                  {src.source_provider}
                </span>
                <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
                  {src.import_status}
                </span>
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">{src.name}</h2>
              <p className="mt-2 text-sm text-slate-400">{src.notes}</p>

              <div className="mt-4 space-y-2 text-xs">
                <div>
                  <span className="text-slate-500">Geometry:</span>{" "}
                  <span className="font-mono text-slate-200">{src.geometry_type}</span>
                </div>
                <div>
                  <span className="text-slate-500">Compatibility:</span>{" "}
                  <span className="font-mono text-amber-300">{src.compatibility_class}</span>
                </div>
              </div>
            </div>

            <a
              href={src.original_url}
              target="_blank"
              rel="noreferrer"
              className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-[#00E5FF] hover:underline"
            >
              Open Original Source <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        ))}
      </div>
    </div>
  );
};
