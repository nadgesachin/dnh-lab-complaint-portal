import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, ClipboardList, Clock, Wrench, CheckCircle2, XCircle, MonitorCheck, School } from 'lucide-react';
import { SubBadge } from '../../ict/ui';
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
  const [ict, setIct] = useState(null);
  const sid = user.school?.id;
  const load = () => {
    setError('');
    api.get('/dashboard').then((r) => setD(r.data)).catch((e) => setError(errMsg(e)));
    if (sid) api.get(`/submissions/school/${sid}`).then((r) => setIct(r.data)).catch(() => {});
  };
  useEffect(load, []); // eslint-disable-line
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

      {ict && (
        <section className={`card ict-card ict-${ict.status.replace(' ', '-').toLowerCase()}`}>
          <div className="ict-card-icon"><MonitorCheck size={28} /></div>
          <div className="ict-card-body">
            <h3>School ICT Data {ict.year} <SubBadge status={ict.status} /></h3>
            <p className="muted">{{
              'Not Started': 'Please fill your school\'s ICT lab, computers, Smart TV/IFP, internet and staff details.',
              Draft: `Draft saved${ict.errors?.length ? ` · ${ict.errors.length} item(s) still to complete` : ' · ready to submit'}.`,
              Returned: `Returned for correction: ${ict.returnComment || ''}`,
              Submitted: 'Submitted. Waiting for verification by your block/district officer.',
              Approved: 'Approved. Update it again if anything changes (ask your operator to re-open).',
            }[ict.status]}</p>
          </div>
          <div className="ict-card-actions">
            <Link to={`/data/${sid}`} className="btn btn-primary">{ict.canEdit ? (ict.status === 'Not Started' ? 'Start' : 'Continue') : 'View'}</Link>
            <Link to={`/schools/${sid}`} className="btn btn-light"><School size={16} /> Profile</Link>
          </div>
        </section>
      )}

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
