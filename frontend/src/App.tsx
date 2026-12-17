import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { FaultDetailPage } from './pages/FaultDetailPage';
import { FaultListPage } from './pages/FaultListPage';
import { ReportFaultPage } from './pages/ReportFaultPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/faults" replace />} />
        <Route path="/faults" element={<FaultListPage />} />
        <Route path="/faults/new" element={<ReportFaultPage />} />
        <Route path="/faults/:id" element={<FaultDetailPage />} />
        <Route path="*" element={<p className="state">Page not found.</p>} />
      </Route>
    </Routes>
  );
}
