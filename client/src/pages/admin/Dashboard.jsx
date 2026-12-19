import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { School, Users, ClipboardList, Clock, Wrench, CheckCircle2, XCircle, Megaphone } from 'lucide-react';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import StatusBadge from '../../components/StatusBadge';
import { fmtDateTime } from '../../components/format';

export default function AdminDashboard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [announce, setAnnounce] = useState(false);
  const load = () => { setError(''); api.get('/dashboard').then((r) => setD(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(load, []);
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading dashboard…</div>;

  const cards = [
    { label: 'Total Schools', value: d.schools, icon: School, tone: 'indigo', to: '/schools' },
    { label: 'School Users', value: d.teachers, icon: Users, tone: 'violet', to: '/users' },
    { label: 'Total Complaints', value: d.complaints, icon: ClipboardList, tone: 'sky', to: '/admin/complaints' },
    { label: 'Pending', value: d.status.Pending, icon: Clock, tone: 'amber', to: '/admin/complaints?status=Pending' },
    { label: 'In Progress', value: d.status['In Progress'], icon: Wrench, tone: 'blue', to: '/admin/complaints?status=In%20Progress' },
    { label: 'Resolved', value: d.status.Resolved, icon: CheckCircle2, tone: 'green', to: '/admin/complaints?status=Resolved' },
    { label: 'Rejected', value: d.status.Rejected, icon: XCircle, tone: 'red', to: '/admin/complaints?status=Rejected' },
  ];
  const maxComp = Math.max(1, ...d.byComponent.map((x) => x.n));
  const resolvedPct = d.complaints ? Math.round((d.status.Resolved / d.complaints) * 100) : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Complaint Overview</h1><p className="muted">Computer lab complaints raised by schools</p></div>
        <button className="btn btn-primary" onClick={() => setAnnounce(true)}><Megaphone size={18} /> Send announcement</button>
      </div>
      {announce && <AnnouncementModal onClose={() => setAnnounce(false)} />}

      <div className="stat-grid">
        {cards.map(({ label, value, icon: Icon, tone, to }) => (
          <Link key={label} to={to} className={`stat stat-${tone}`}>
            <div className="stat-icon"><Icon size={26} /></div>
            <div><div className="stat-label">{label}</div><div className="stat-value">{value.toLocaleString('en-IN')}</div></div>
          </Link>
        ))}
      </div>

      <div className="grid-3">
        <section className="card">
          <h3>Resolution Rate</h3>
          <div className="donut" style={{ '--pct': resolvedPct }}>
            <div><strong>{resolvedPct}%</strong><span>resolved</span></div>
          </div>
          <ul className="legend">
            {Object.entries(d.status).map(([k, v]) => <li key={k}><StatusBadge status={k} /><span>{v}</span></li>)}
          </ul>
        </section>
        <section className="card">
          <h3>Complaints by Component</h3>
          {d.byComponent.length === 0 ? <p className="empty">No complaints yet</p> : (
            <ul className="bars">
              {d.byComponent.map((x) => (
                <li key={x._id}><span>{x.name}</span>
                  <div className="bar"><div style={{ width: `${(x.n / maxComp) * 100}%` }} /></div><b>{x.n}</b></li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h3>Schools with Most Open Complaints</h3>
          {d.topSchools.length === 0 ? <p className="empty">No open complaints 🎉</p> : (
            <ol className="rank">
              {d.topSchools.map((s) => (
                <li key={s._id}><Link to={`/admin/complaints?school=${s._id}`}>{s.name}</Link><b>{s.n}</b></li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h3>Recent Complaints</h3><Link to="/admin/complaints" className="link">View all →</Link></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>ID</th><th>School</th><th>Teacher</th><th>Component</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              {d.recent.length === 0 && <tr><td colSpan={6} className="empty">No complaints yet</td></tr>}
              {d.recent.map((c) => (
                <tr key={c._id}>
                  <td className="mono">{c.complaintId}</td><td>{c.school?.name}</td><td>{c.teacher?.name}</td>
                  <td>{c.component?.name}</td><td>{fmtDateTime(c.createdAt)}</td><td><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// Message to every active school user (in-app bell + phone/desktop push where enabled)
export function AnnouncementModal({ onClose }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!message.trim()) return toast('Please write the message', 'error');
    if (!window.confirm('Send this announcement to all school users?')) return;
    setBusy(true);
    try {
      const { data } = await api.post('/notifications/broadcast', { title: title.trim(), message: message.trim() });
      toast(`Announcement sent to ${data.sent} school user(s)`);
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal title="Send announcement to schools" onClose={onClose}
      footer={<><button className="btn btn-light" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Send'}</button></>}>
      <div className="form">
        <label className="field"><span>Title</span>
          <input maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="DNH ICT Announcement" /></label>
        <label className="field"><span>Message *</span>
          <textarea rows={5} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)}
            placeholder="e.g. Please submit the ICT lab data for 2026-27 by 31 December." />
          <small className="muted right">{message.length}/500</small></label>
      </div>
    </Modal>
  );
}
