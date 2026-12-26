import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ActualSfgPage } from './pages/ActualSfgPage';
import { DashboardPage } from './pages/DashboardPage';
import { FgReceiptPage } from './pages/FgReceiptPage';
import { FgStockPage } from './pages/FgStockPage';
import { JobCardsPage } from './pages/JobCardsPage';
import { JobWorkPage } from './pages/JobWorkPage';
import { KittingPage } from './pages/KittingPage';
import { LabTestPage } from './pages/LabTestPage';
import { MasterPage } from './pages/MasterPage';
import { OrdersPage } from './pages/OrdersPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppLayout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/master" element={<MasterPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/kitting" element={<KittingPage />} />
          <Route path="/job-cards" element={<JobCardsPage />} />
          <Route path="/actual-sfg" element={<ActualSfgPage />} />
          <Route path="/job-work" element={<JobWorkPage />} />
          <Route path="/fg-receipt" element={<FgReceiptPage />} />
          <Route path="/lab-test" element={<LabTestPage />} />
          <Route path="/fg-stock" element={<FgStockPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppLayout>
    </BrowserRouter>
  );
};

export default App;
