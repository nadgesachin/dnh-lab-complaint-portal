import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth, homeFor } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import ForceChangePassword from './pages/ForceChangePassword';
import AdminDashboard from './pages/admin/Dashboard';
import AdminComplaints from './pages/admin/Complaints';
import Schools from './pages/admin/Schools';
import Teachers from './pages/admin/Teachers';
import Components from './pages/admin/Components';
import TeacherDashboard from './pages/teacher/Dashboard';
import NewComplaint from './pages/teacher/NewComplaint';
import MyComplaints from './pages/teacher/MyComplaints';

function RequireRole({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (user.role !== role) return <Navigate to={homeFor(user)} replace />;
  return children;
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
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading">Loading…</div>;
  return (
    <Routes>
      <Route path="/" element={<Navigate to={homeFor(user)} replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/change-password" element={<ForceChangePassword />} />
      <Route path="/admin" element={<RequireRole role="admin"><Layout /></RequireRole>}>
        <Route index element={<AdminDashboard />} />
        <Route path="complaints" element={<AdminComplaints />} />
        <Route path="schools" element={<Schools />} />
        <Route path="teachers" element={<Teachers />} />
        <Route path="components" element={<Components />} />
      </Route>
      <Route path="/teacher" element={<RequireRole role="teacher"><Layout /></RequireRole>}>
        <Route index element={<TeacherDashboard />} />
        <Route path="new" element={<NewComplaint />} />
        <Route path="complaints" element={<MyComplaints />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
