import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, ClipboardList, Clock, Wrench, CheckCircle2, XCircle } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useAuth } from '../../context/AuthContext';
import StatusBadge from '../../components/StatusBadge';
import ComplaintDetail from '../../components/ComplaintDetail';
import { fmtDateTime } from '../../components/format';

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api.get('/dashboard').then((r) => setD(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(load, []);
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading…</div>;

  const cards = [
    { label: 'My Complaints', value: d.complaints, icon: ClipboardList, tone: 'sky' },
    { label: 'Pending', value: d.status.Pending, icon: Clock, tone: 'amber' },
    { label: 'In Progress', value: d.status['In Progress'], icon: Wrench, tone: 'blue' },
    { label: 'Resolved', value: d.status.Resolved, icon: CheckCircle2, tone: 'green' },
    { label: 'Rejected', value: d.status.Rejected, icon: XCircle, tone: 'red' },
  ];

  return (
    <div className="page">
      <div className="welcome card">
        <div>
          <h1>Namaste, {user.name.split(' ')[0]} 👋</h1>
          <p className="muted">{user.school?.name}{user.school?.udiseCode ? ` · UDISE ${user.school.udiseCode}` : ''}</p>
          <p>Is something not working in your computer lab? Register a complaint and track it here.</p>
        </div>
        <Link to="/teacher/new" className="btn btn-primary btn-lg"><FilePlus2 size={20} /> Register New Complaint</Link>
      </div>

      <div className="stat-grid">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <Link key={label} to={label === 'My Complaints' ? '/teacher/complaints' : `/teacher/complaints?status=${encodeURIComponent(label)}`} className={`stat stat-${tone}`}>
            <div className="stat-icon"><Icon size={26} /></div>
            <div><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>
          </Link>
        ))}
      </div>

      <section className="card">
        <div className="card-head"><h3>Recent Complaints</h3><Link to="/teacher/complaints" className="link">View all →</Link></div>
        {d.recent.length === 0 ? (
          <p className="empty">You haven't registered any complaints yet.</p>
        ) : (
          <ul className="complaint-list">
            {d.recent.map((c) => (
              <li key={c._id} onClick={() => api.get(`/complaints/${c._id}`).then((r) => setSel(r.data)).catch(() => {})}>
                <div>
                  <div className="cl-top"><span className="mono">{c.complaintId}</span> · <b>{c.component?.name}</b></div>
                  <div className="muted small">{fmtDateTime(c.createdAt)}</div>
                  <div className="truncate">{c.description}</div>
                </div>
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {sel && <ComplaintDetail complaint={sel} onClose={() => setSel(null)} />}
    </div>
  );
}
