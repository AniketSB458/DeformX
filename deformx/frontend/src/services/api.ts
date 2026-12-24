const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string) || "http://localhost:8000/api/v1";

export interface HealthResponse {
  status: string;
  app_name: string;
  tagline: string;
  version: string;
  environment: string;
  storage_ready: boolean;
  solvers: {
    gmsh: boolean;
    calculix_ccx: boolean;
    fenics: boolean;
  };
  max_concurrent_fea_jobs: number;
}

export interface DashboardStatsResponse {
  total_simulations: number;
  successful_simulations: number;
  failed_simulations: number;
  available_datasets: number;
  research_sources_count: number;
  approved_model: string | null;
  training_status: string;
  data_source: string;
}

export interface ResearchSourceSummary {
  slug: string;
  name: string;
  source_provider: string;
  original_url: string;
  doi_or_identifier: string;
  geometry_type: string;
  compatibility_class: string;
  import_status: string;
  notes: string;
  reported_fields: string[];
  missing_or_unverified: string[];
}

export interface GeometryValidationRequest {
  plate_width_mm: number;
  plate_height_mm: number;
  thickness_mm: number;
  hole_diameter_mm: number;
  hole_center_x_mm: number;
  hole_center_y_mm: number;
}

export interface GeometryValidationResponse {
  is_valid: boolean;
  diameter_to_width_ratio: number;
  is_in_training_range: boolean;
  is_out_of_range_eval: boolean;
  is_central_hole: boolean;
  errors: string[];
  warnings: string[];
}

export interface SampleFEARequest {
  plate_width_mm: number;
  plate_height_mm: number;
  thickness_mm: number;
  hole_diameter_mm: number;
  hole_center_x_mm: number;
  hole_center_y_mm: number;
  young_modulus_mpa: number;
  poisson_ratio: number;
  tensile_load_n: number;
}

export interface SampleFEAResponse {
  solver_type: string;
  nodes_xy: number[][];
  triangles: number[][];
  nodal_von_mises_mpa: number[];
  nodal_sigma_x_mpa: number[];
  nodal_sigma_y_mpa: number[];
  nodal_ux_mm: number[];
  nodal_uy_mm: number[];
  peak_von_mises_mpa: number;
  peak_sigma_x_mpa: number;
  peak_sigma_y_mpa: number;
  nominal_net_stress_mpa: number;
  fea_kt: number;
  analytical_kt: number;
  kt_percent_diff: number;
  max_displacement_mm: number;
  node_count: number;
  element_count: number;
  execution_time_sec: number;
}

export interface PredictAnalyzeRequest extends SampleFEARequest {
  yield_strength_mpa: number;
  task_prompt: string;
  model?: string;
}

export interface PredictAnalyzeResponse {
  ai_model: string;
  ai_response: string;
  ai_error: string | null;
  ai_latency_sec: number;
  b0_analytical_peak_mpa: number;
  yield_utilisation_pct: number;
  safety_factor: number;
  required_thickness_mm: number;
  fea: SampleFEAResponse;
}

export interface SimulationHistoryItem {
  id: string;
  created_at: string;
  status: string;
  solver_type: string;
  material_label: string;
  plate_width_mm: number;
  plate_height_mm: number;
  thickness_mm: number;
  hole_diameter_mm: number;
  hole_center_x_mm: number;
  hole_center_y_mm: number;
  d_over_w: number;
  young_modulus_mpa: number;
  poisson_ratio: number;
  tensile_load_n: number;
  peak_von_mises_mpa: number;
  peak_sigma_x_mpa: number;
  peak_sigma_y_mpa: number;
  nominal_net_stress_mpa: number;
  fea_kt: number;
  analytical_kt: number;
  kt_percent_diff: number;
  max_displacement_mm: number;
  node_count: number;
  element_count: number;
  execution_time_sec: number;
}

export interface PredictAnalyzeRequest extends SampleFEARequest {
  yield_strength_mpa: number;
  task_prompt: string;
  model?: string;
}

export interface PredictAnalyzeResponse {
  ai_model: string;
  ai_response: string;
  ai_error: string | null;
  ai_latency_sec: number;
  b0_analytical_peak_mpa: number;
  yield_utilisation_pct: number;
  safety_factor: number;
  required_thickness_mm: number;
  fea: SampleFEAResponse;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, init);
  if (!res.ok) {
    throw new Error(`API ${path} failed with status ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface DatasetInfo {
  version: string;
  status: string;
  frozen: boolean;
  total_target: number;
  completed_count: number;
  pending_count: number;
  failed_count: number;
  split_counts: {
    train: number;
    validation: number;
    test: number;
    out_of_range: number;
  };
  material_counts: {
    steel: number;
    aluminium: number;
  };
  quality_report: Record<string, unknown>;
  failed_report: Array<Record<string, unknown>>;
  convergence_summary: {
    recorded_cases: number;
    converged_cases: number;
    convergence_rate_pct: number;
  };
  recent_logs: string[];
  recent_rows: Array<Record<string, unknown>>;
  checksums_sha256: Record<string, string>;
}

export interface MlStatusResponse {
  status: string;
  model: string | null;
  dataset_version: string | null;
  metrics: Record<string, unknown> | null;
  train_losses: number[];
  val_losses: number[];
  checkpoint_path: string | null;
  error: string | null;
  checkpoints: Array<{
    name: string;
    model_family: string;
    size_kb: number;
    modified_at: string;
  }>;
}

export interface ComparisonResponse {
  job: {
    status: string;
    dataset_version: string | null;
    error: string | null;
  };
  report: {
    test_count: number;
    seeds: number[];
    fea_avg_time_ms: number;
    models: {
      B0: { summary: Record<string, { mean: number; std: number }>; notes: string };
      M1: { algo: string; summary: Record<string, { mean: number; std: number }> };
      M2: {
        epochs: number;
        summary: Record<string, { mean: number; std: number }>;
        learning_curves: Array<{ seed: number; train_losses: number[]; val_losses: number[] }>;
      };
    };
    sample_size_learning_curve?: Array<{
      train_cases: number;
      peak_stress_mape_pct: number;
      peak_stress_within_5pct: number;
      max_def_mape_pct: number;
      max_def_within_5pct: number;
    }>;
    statistical_test_m2_vs_m1: {
      paired_t_stat: number;
      paired_t_pvalue: number;
      wilcoxon_stat: number;
      wilcoxon_pvalue: number;
      m1_mean_case_error_pct: number;
      m2_mean_case_error_pct: number;
    };
    out_of_range: {
      count?: number;
      B0?: Record<string, number>;
      M1?: Record<string, { mean: number; std: number }>;
      M2?: Record<string, { mean: number; std: number }>;
    };
  } | null;
}

export interface ModelRegistryResponse {
  registry: {
    approved_model: string | null;
    approved_at: string | null;
    notes: string;
  };
  checkpoints: Array<{
    name: string;
    model_family: string;
    size_kb: number;
    modified_at: string;
    path: string;
  }>;
}

export interface DatasetCaseSummary {
  sim_id: string;
  split: string;
  material: "steel" | "aluminium";
  plate_length_mm: number;
  plate_width_mm: number;
  thickness_mm: number;
  hole_diameter_mm: number;
  hole_center_x_mm: number;
  hole_center_y_mm: number;
  d_over_w: number;
  applied_traction_mpa: number;
  applied_force_n: number;
  max_von_mises_mpa: number;
  max_deformation_mm: number;
  stress_concentration_kt_net: number;
}

export interface SinglePredictResponse {
  b0_stress_mpa: number;
  b0_disp_mm: number;
  m1_stress_mpa: number | null;
  m1_disp_mm: number | null;
  m1_model: string | null;
}

export const api = {
  getHealth: () => fetchJson<HealthResponse>("/health"),
  getDashboardStats: () => fetchJson<DashboardStatsResponse>("/dashboard/stats"),
  getResearchSources: () => fetchJson<ResearchSourceSummary[]>("/research/sources"),
  validateGeometry: (payload: GeometryValidationRequest) =>
    fetchJson<GeometryValidationResponse>("/geometry/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  runSampleFEA: (payload: SampleFEARequest) =>
    fetchJson<SampleFEAResponse>("/fea/sample-simulation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getSimulationHistory: () => fetchJson<SimulationHistoryItem[]>("/fea/history"),
  deleteSimulationHistoryItem: (id: string) =>
    fetchJson<{ deleted: boolean; id: string }>(`/fea/history/${id}`, {
      method: "DELETE",
    }),
  clearSimulationHistory: () =>
    fetchJson<{ cleared: number }>("/fea/history", {
      method: "DELETE",
    }),
  predictAndAnalyze: (payload: PredictAnalyzeRequest) =>
    fetchJson<PredictAnalyzeResponse>("/predict/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  listDatasets: () => fetchJson<DatasetInfo[]>("/datasets"),
  getDatasetStatus: (version: string) => fetchJson<DatasetInfo>(`/datasets/${version}/status`),
  generateDataset: (payload: {
    version: string;
    in_range_count: number;
    out_of_range_count: number;
    max_workers: number;
    use_mesh_convergence: boolean;
    seed: number;
  }) =>
    fetchJson<{ started: boolean; version: string; total_target: number }>("/datasets/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cancelDataset: (version: string) =>
    fetchJson<{ cancelled: boolean }>(`/datasets/${version}/cancel`, { method: "POST" }),
  freezeDataset: (version: string, frozen: boolean) =>
    fetchJson<{ version: string; frozen: boolean }>(`/datasets/${version}/freeze?frozen=${frozen}`, {
      method: "POST",
    }),
  datasetExportUrl: (version: string, target: string) =>
    `${API_BASE_URL}/datasets/${version}/export/${target}`,
  getMlStatus: () => fetchJson<MlStatusResponse>("/ml/status"),
  trainMlModel: (payload: {
    dataset_version: string;
    model_type: "B0" | "M1" | "M2";
    m1_algo: "xgboost" | "random_forest" | "mlp";
    seed: number;
    n_estimators: number;
    max_depth: number;
    learning_rate: number;
    m2_epochs: number;
  }) =>
    fetchJson<{ started: boolean }>("/ml/train", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getFiveRunComparison: () => fetchJson<ComparisonResponse>("/ml/comparison"),
  startFiveRunComparison: (payload: {
    dataset_version: string;
    m1_algo: "xgboost" | "random_forest" | "mlp";
    m2_epochs: number;
  }) =>
    fetchJson<{ started: boolean }>("/ml/compare-5run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  comparisonExportUrl: (fmt: "csv" | "json") =>
    `${API_BASE_URL}/ml/comparison/export/${fmt}`,
  getModelRegistry: () => fetchJson<ModelRegistryResponse>("/ml/registry"),
  approveModel: (modelName: string, notes = "") =>
    fetchJson<{ approved_model: string; approved_at: string }>(
      `/ml/approve?model_name=${encodeURIComponent(modelName)}&notes=${encodeURIComponent(notes)}`,
      { method: "POST" }
    ),
  getRawSimulationFiles: (version: string, simId: string) =>
    fetchJson<{
      sim_id: string;
      raw_dir: string;
      raw_files: string[];
      processed_npz_exists: boolean;
    }>(`/datasets/${version}/raw/${simId}`),
  listDatasetCases: (version: string, split?: string, limit = 100) =>
    fetchJson<DatasetCaseSummary[]>(
      `/datasets/${version}/cases?limit=${limit}${split ? `&split=${encodeURIComponent(split)}` : ""}`
    ),
  predictSingleDesign: (payload: {
    plate_length_mm: number;
    plate_width_mm: number;
    thickness_mm: number;
    hole_diameter_mm: number;
    hole_center_x_mm: number;
    hole_center_y_mm: number;
    applied_traction_mpa: number;
    young_modulus_mpa: number;
    poisson_ratio: number;
    is_central_hole: boolean;
  }) =>
    fetchJson<SinglePredictResponse>("/ml/predict-single", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
