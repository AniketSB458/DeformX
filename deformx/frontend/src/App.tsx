import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { AiPredictionCenterPage } from "./pages/AiPredictionCenterPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DatasetCenterPage } from "./pages/DatasetCenterPage";
import { GeometryFeaPage } from "./pages/GeometryFeaPage";
import { LandingPage } from "./pages/LandingPage";
import { MlTrainingPage } from "./pages/MlTrainingPage";
import { ModelComparisonPage } from "./pages/ModelComparisonPage";
import { ModelManagementPage } from "./pages/ModelManagementPage";
import { ReportsPage } from "./pages/ReportsPage";
import { ResearchSourcesPage } from "./pages/ResearchSourcesPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SimulationHistoryPage } from "./pages/SimulationHistoryPage";

const queryClient = new QueryClient();

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />

          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/geometry" element={<GeometryFeaPage mode="geometry" />} />
            <Route path="/fea" element={<GeometryFeaPage mode="fea" />} />
            <Route path="/datasets" element={<DatasetCenterPage />} />
            <Route path="/research" element={<ResearchSourcesPage />} />
            <Route path="/generator" element={<Navigate to="/datasets" replace />} />
            <Route path="/ml-training" element={<MlTrainingPage />} />
            <Route path="/model-comparison" element={<ModelComparisonPage />} />
            <Route path="/predict" element={<AiPredictionCenterPage />} />
            <Route path="/history" element={<SimulationHistoryPage />} />
            <Route path="/models" element={<ModelManagementPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
