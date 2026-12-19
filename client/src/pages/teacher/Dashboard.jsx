import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, Clock, CheckCircle2, XCircle, MonitorCheck, School, Tv } from 'lucide-react';
import { SubBadge } from '../../ict/ui';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useAuth } from '../../context/AuthContext';
import ComplaintDetail from '../../components/ComplaintDetail';
import RequestCard from '../../components/RequestCard';

export default function TeacherDashboard() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(null);
  const [error, setError] = useState('');
  const [ict, setIct] = useState(null);
  const [recent, setRecent] = useState([]);
  const [lab, setLab] = useState(undefined);
  const sid = user.school?.id;
  const load = () => {
    setError('');
    api.get('/dashboard').then((r) => setD(r.data)).catch((e) => setError(errMsg(e)));
    api.get('/complaints/requests', { params: { limit: 3 } }).then((r) => setRecent(r.data.items)).catch(() => {});
    api.get('/lab-status/mine').then((r) => setLab(r.data.entry)).catch(() => {});
    if (sid) api.get(`/submissions/school/${sid}`).then((r) => setIct(r.data)).catch(() => {});
  };
  useEffect(load, []); // eslint-disable-line
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading…</div>;

  // Kept to three simple numbers: what is still open, what got fixed, what was turned down
  const summary = [
    { label: 'Open', value: d.status.Pending + d.status['In Progress'], icon: Clock, tone: 'amber', to: '/teacher/complaints?status=Open' },
    { label: 'Repaired', value: d.status.Resolved, icon: CheckCircle2, tone: 'green', to: '/teacher/complaints?status=Closed' },
    { label: 'Rejected', value: d.status.Rejected, icon: XCircle, tone: 'red', to: '/teacher/complaints?status=Closed' },
  ];

  return (
    <div className="page">
      <div className="welcome card">
        <div>
          <h1>Namaste, {user.name.split(' ')[0]} 👋</h1>
          <p className="muted">{user.school?.name}{user.school?.udiseCode ? ` · UDISE ${user.school.udiseCode}` : ''}</p>
          <p>Computers, printers or Smart TVs not working? Report all of them in one complaint and track each one here.</p>
        </div>
        <Link to="/teacher/new" className="btn btn-primary btn-lg"><FilePlus2 size={20} /> Report a Problem</Link>
      </div>

      {lab !== undefined && (
        <section className={`card ict-card ${lab ? 'ict-approved' : 'ict-not-started'}`}>
          <div className="ict-card-icon"><Tv size={28} /></div>
          <div className="ict-card-body">
            <h3>Lab Status: Computers &amp; Smart TV</h3>
            <p className="muted">{lab ? 'Submitted. You can update it if anything changes.' : 'Please fill how many computers and Smart TVs are working in your school.'}</p>
          </div>
          <div className="ict-card-actions">
            <Link to="/teacher/lab-status" className="btn btn-primary">{lab ? 'View / Edit' : 'Fill now'}</Link>
          </div>
        </section>
      )}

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

      {d.complaints > 0 && (
        <div className="summary-strip" aria-label="My complaints summary">
          {summary.map(({ label, value, icon: Icon, tone, to }) => (
            <Link key={label} to={to} className={`summary-item tone-${tone}`}>
              <Icon size={20} /><b>{value}</b><span>{label}</span>
            </Link>
          ))}
        </div>
      )}

      <div className="card-head plain"><h3>Recent Complaints</h3><Link to="/teacher/complaints" className="link">View all →</Link></div>
      {recent.length === 0 ? (
        <section className="card"><p className="empty">You haven't reported any problem yet.</p></section>
      ) : recent.map((r) => (
        <RequestCard key={r.requestNo || r.complaints[0]?._id} request={r} compact onOpen={(c) => api.get(`/complaints/${c._id}`).then((x) => setSel(x.data)).catch(() => setSel(c))} />
      ))}
      {sel && <ComplaintDetail complaint={sel} onClose={() => setSel(null)} onUpdated={load} />}
    </div>
  );
}
