import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StudioLayout } from './components/StudioLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminPage } from './pages/AdminPage';
import { AssetsPage } from './pages/AssetsPage';
import { BomPage } from './pages/BomPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ChecklistPage } from './pages/ChecklistPage';
import { DashboardPage } from './pages/DashboardPage';
import { DataHealthPage } from './pages/DataHealthPage';
import { ExportPage } from './pages/ExportPage';
import { ImportPage } from './pages/ImportPage';
import { InstallPage } from './pages/InstallPage';
import { LocationsPage } from './pages/LocationsPage';
import { LoginPage } from './pages/LoginPage';
import { MigrationPage } from './pages/MigrationPage';
import { PartsPage } from './pages/PartsPage';
import { PendingPage } from './pages/PendingPage';
import { PrintPage } from './pages/PrintPage';
import { ScanPage } from './pages/ScanPage';
import { StalePage } from './pages/StalePage';
import { StockFlowPage } from './pages/StockFlowPage';

const AppRoutes: React.FC = () => {
  const { loading, installed, context } = useAuth();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text2)' }}>
        正在连接后端服务...
      </div>
    );
  }

  if (installed === false) {
    return (
      <Routes>
        <Route path="/install" element={<InstallPage />} />
        <Route path="*" element={<Navigate to="/install" replace />} />
      </Routes>
    );
  }

  if (!context) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (context.migration_pending) {
    return (
      <StudioLayout>
        <Routes>
          <Route path="/migration" element={<MigrationPage />} />
          <Route path="*" element={<Navigate to="/migration" replace />} />
        </Routes>
      </StudioLayout>
    );
  }

  if (context.user.must_change_pw) {
    return (
      <StudioLayout>
        <Routes>
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="*" element={<Navigate to="/change-password" replace />} />
        </Routes>
      </StudioLayout>
    );
  }

  return (
    <StudioLayout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/parts" element={<PartsPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/locations" element={<LocationsPage />} />
        <Route path="/scan" element={<ScanPage />} />
        <Route path="/stock" element={<StockFlowPage />} />
        <Route path="/stale" element={<StalePage />} />
        <Route path="/checklist" element={<ChecklistPage />} />
        <Route path="/bom" element={<BomPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/export" element={<ExportPage />} />
        <Route path="/assets" element={<AssetsPage />} />
        <Route path="/data-health" element={<DataHealthPage />} />
        <Route path="/pending" element={<PendingPage />} />
        <Route path="/print" element={<PrintPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/migration" element={<MigrationPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </StudioLayout>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
