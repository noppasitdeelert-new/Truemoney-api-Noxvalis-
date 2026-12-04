import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/Login';
import OverviewPage from './pages/Overview';
import SlipReaderPage from './pages/SlipReader';
import SlipVerificationPage from './pages/SlipVerification';
import StatementReaderPage from './pages/StatementReader';
import TransactionsPage from './pages/Transactions';
import ReceivingAccountsPage from './pages/ReceivingAccounts';
import ApiManagementPage from './pages/ApiManagement';
import ApiDocsPage from './pages/ApiDocs';
import SettingsPage from './pages/Settings';

function Booting() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="flex items-center gap-3 text-sm text-muted">
        <Loader2 className="h-5 w-5 animate-spin text-violet" />
        กำลังเริ่มระบบ VEXIS…
      </div>
    </div>
  );
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return <Booting />;

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route element={<Layout />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/slips" element={<SlipReaderPage />} />
        <Route path="/verification" element={<SlipVerificationPage />} />
        <Route path="/statements" element={<StatementReaderPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/accounts" element={<ReceivingAccountsPage />} />
        <Route path="/api-management" element={<ApiManagementPage />} />
        <Route path="/api-docs" element={<ApiDocsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
