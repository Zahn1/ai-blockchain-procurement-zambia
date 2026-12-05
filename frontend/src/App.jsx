import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import SignIn from './pages/SignIn.jsx';
import Landing from './pages/Landing.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Tenders from './pages/Tenders.jsx';
import PublishTender from './pages/PublishTender.jsx';
import TenderDetail from './pages/TenderDetail.jsx';
import Bids from './pages/Bids.jsx';
import SubmitBid from './pages/SubmitBid.jsx';
import Evaluation from './pages/Evaluation.jsx';
import EvaluationTender from './pages/EvaluationTender.jsx';
import Contracts from './pages/Contracts.jsx';
import ContractDetail from './pages/ContractDetail.jsx';
import Oversight from './pages/Oversight.jsx';
import ProcurementHistory from './pages/ProcurementHistory.jsx';
import Reports from './pages/Reports.jsx';
import AdminUsers from './pages/AdminUsers.jsx';
import AdminBidders from './pages/AdminBidders.jsx';
import AuditLog from './pages/AuditLog.jsx';
import PublicPortal from './pages/PublicPortal.jsx';
import Register from './pages/Register.jsx';
import PublicShell from './components/PublicShell.jsx';
import NotFound from './pages/NotFound.jsx';
import Account from './pages/Account.jsx';
import { PrivacyNotice, TermsOfUse } from './pages/Policies.jsx';
import { PacraStandIn, StandInsHome, ZraStandIn } from './pages/StandIns.jsx';
import { NAV } from './nav.js';

// The page for each sidebar section
const PAGES = { '/tenders': Tenders, '/bids': Bids, '/evaluation': Evaluation, '/contracts': Contracts,
  '/oversight': Oversight, '/oversight/history': ProcurementHistory, '/reports': Reports,
  '/admin/users': AdminUsers, '/admin/bidders': AdminBidders, '/admin/audit': AuditLog, '/public': PublicPortal };

export default function App() {
  const { user, loading, notice } = useAuth();
  if (loading) return <Spinner label="Signing you in…" />;
  // A temporary password from the administrator must be changed before anything else (audit U2)
  if (user?.mustChangePassword) {
    return <PublicShell><div className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><Account forced /></div></PublicShell>;
  }
  return (
    <Routes>
      {/* Open to everyone (3.5.2 registration, 3.5.9 public portal) */}
      <Route path="/register" element={<Register />} />
      <Route path="/privacy" element={<PrivacyNotice />} />
      <Route path="/terms" element={<TermsOfUse />} />
      {/* Demonstration site for the PACRA and ZRA stand-ins that registration is checked against (3.5.2) */}
      <Route path="/stand-ins" element={<StandInsHome />} />
      <Route path="/stand-ins/pacra" element={<PacraStandIn />} />
      <Route path="/stand-ins/zra" element={<ZraStandIn />} />
      {!user && <Route path="/public" element={<PublicShell width="max-w-7xl"><div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"><PublicPortal /></div></PublicShell>} />}
      {!user ? (
        <>
          {/* After signing out or a session ending, the sign-in page with its message; otherwise the landing page */}
          <Route index element={notice ? <SignIn /> : <Landing />} />
          <Route path="*" element={<SignIn />} />
        </>
      ) : (
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          {NAV.filter((n) => n.to !== '/' && n.roles.includes(user.role)).map(({ to }) => {
            const Page = PAGES[to];
            return <Route key={to} path={to} element={<Page />} />;
          })}
          <Route path="/tender" element={<TenderDetail />} />
          <Route path="/account" element={<Account />} />
          <Route path="/sign-in" element={<Navigate to="/" replace />} />
          {user.role === 'OFFICER' && <Route path="/tenders/new" element={<PublishTender />} />}
          {user.role === 'SUPPLIER' && <Route path="/bids/new" element={<SubmitBid />} />}
          {['OFFICER', 'COMMITTEE'].includes(user.role) && <Route path="/evaluation/tender" element={<EvaluationTender />} />}
          {['OFFICER', 'INSPECTOR'].includes(user.role) && <Route path="/contracts/detail" element={<ContractDetail />} />}
          <Route path="*" element={<NotFound />} />
        </Route>
      )}
    </Routes>
  );
}
