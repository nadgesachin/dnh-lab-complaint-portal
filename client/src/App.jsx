import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth, homeFor } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import ForceChangePassword from './pages/ForceChangePassword';
import TeacherDashboard from './pages/teacher/Dashboard';
import NewComplaint from './pages/teacher/NewComplaint';
import MyComplaints from './pages/teacher/MyComplaints';
import LabStatusForm from './pages/labstatus/LabStatusForm';

// Office pages are loaded on demand so school users on phones download less
const AdminHome = lazy(() => import('./pages/admin/Home'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const AdminComplaints = lazy(() => import('./pages/admin/Complaints'));
const Components = lazy(() => import('./pages/admin/Components'));
const IctDashboard = lazy(() => import('./pages/ict/Dashboard'));
const Schools = lazy(() => import('./pages/ict/Schools'));
const SchoolProfile = lazy(() => import('./pages/ict/SchoolProfile'));
const Submissions = lazy(() => import('./pages/ict/Submissions'));
const DataForm = lazy(() => import('./pages/ict/DataForm'));
const Inspections = lazy(() => import('./pages/ict/Inspections'));
const Reports = lazy(() => import('./pages/ict/Reports'));
const Users = lazy(() => import('./pages/ict/Users'));
const Masters = lazy(() => import('./pages/ict/Masters'));
const Audit = lazy(() => import('./pages/ict/Audit'));
const CCTVQuote = lazy(() => import('./pages/cctv/CCTVQuote'));
const DataTools = lazy(() => import('./pages/admin/DataTools'));
const LabStatusAdmin = lazy(() => import('./pages/labstatus/LabStatusAdmin'));

const OFFICE = ['admin', 'operator', 'viewer', 'auditor'];
const ALL = [...OFFICE, 'teacher'];

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return children;
}
// Pages also check permissions on the server; this only keeps people out of screens they cannot use
function Only({ roles, children }) {
  const { user } = useAuth();
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return <Suspense fallback={<div className="page-loading">Loading…</div>}>{children}</Suspense>;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="fullpage-msg">
      <h2>Page not found</h2>
      <p className="muted">The page you are looking for does not exist.</p>
      <Link className="btn btn-primary" to={homeFor(user)}>Go to home</Link>
    </div>
  );
}

export default function App() {
  const { user, loading, offline, retry, logout } = useAuth();
  if (loading) return <div className="page-loading">Loading…</div>;
  if (offline && !user) return (
    <div className="fullpage-msg">
      <h2>Cannot reach the server</h2>
      <p className="muted">Please check your internet connection. The server may also be starting up, which can take up to a minute.</p>
      <button className="btn btn-primary" onClick={retry}>Try again</button>
      <button className="btn btn-light mt" onClick={logout}>Log in with a different account</button>
    </div>
  );
  const r = (roles, el) => <Only roles={roles}>{el}</Only>;
  return (
    <Routes>
      <Route path="/" element={<Navigate to={homeFor(user)} replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/change-password" element={<ForceChangePassword />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route path="/cctv" element={<Suspense fallback={<div className="page-loading">Loading…</div>}><CCTVQuote /></Suspense>} />
        <Route path="/dashboard" element={r(OFFICE, <IctDashboard />)} />
        <Route path="/schools" element={r(OFFICE, <Schools />)} />
        <Route path="/schools/:id" element={r(ALL, <SchoolProfile />)} />
        <Route path="/data" element={r(OFFICE, <Submissions />)} />
        <Route path="/data/:schoolId" element={r(ALL, <DataForm />)} />
        <Route path="/inspections" element={r(ALL, <Inspections />)} />
        <Route path="/reports" element={r(OFFICE, <Reports />)} />
        <Route path="/users" element={r(['admin'], <Users />)} />
        <Route path="/masters" element={r(['admin'], <Masters />)} />
        <Route path="/audit" element={r(['admin', 'auditor'], <Audit />)} />
        <Route path="/data-tools" element={r(['admin'], <DataTools />)} />
        <Route path="/home" element={r(['admin'], <AdminHome />)} />
        <Route path="/admin" element={r(['admin'], <AdminDashboard />)} />
        <Route path="/admin/complaints" element={r(['admin'], <AdminComplaints />)} />
        <Route path="/admin/components" element={r(['admin'], <Components />)} />
        <Route path="/admin/schools" element={<Navigate to="/schools" replace />} />
        <Route path="/admin/teachers" element={<Navigate to="/users" replace />} />
        <Route path="/teacher" element={r(['teacher'], <TeacherDashboard />)} />
        <Route path="/teacher/new" element={r(['teacher'], <NewComplaint />)} />
        <Route path="/teacher/lab-status" element={r(['teacher'], <LabStatusForm />)} />
        <Route path="/lab-status" element={r(OFFICE, <LabStatusAdmin />)} />
        <Route path="/teacher/complaints" element={r(['teacher'], <MyComplaints />)} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
