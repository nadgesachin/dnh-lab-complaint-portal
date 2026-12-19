import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Inbox, Wrench, AlarmClock, RotateCcw, UserX, CheckCircle2, ClipboardCheck, FileClock, Undo2, CircleDashed,
  Megaphone, UserPlus, School, FileSpreadsheet, FileBarChart2, ArrowRight, PartyPopper,
} from 'lucide-react';
import api, { errMsg } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import LoadError from '../../components/LoadError';
import StatusBadge from '../../components/StatusBadge';
import { timeAgo, isOverdue } from '../../components/format';
import { AnnouncementModal } from './Dashboard';

const n = (v) => (v || 0).toLocaleString('en-IN');
const greet = () => {
  const h = Number(new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

// Admin landing page: "what needs my attention today", each tile opens the exact filtered list.
export default function AdminHome() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [announce, setAnnounce] = useState(false);
  const load = () => { setError(''); api.get('/dashboard/work').then((r) => setD(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(load, []);
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading your work…</div>;
  const c = d.complaints, s = d.submissions;

  const todo = [
    { label: 'New complaints', hint: 'Not yet picked up', value: c.pending, icon: Inbox, tone: 'amber', to: '/admin/complaints?status=Pending' },
    { label: 'Data to approve', hint: `ICT data ${d.year}`, value: s.Submitted, icon: ClipboardCheck, tone: 'violet', to: `/data?status=Submitted&year=${d.year}` },
    { label: 'Overdue repairs', hint: 'Past target date', value: c.overdue, icon: AlarmClock, tone: 'red', to: '/admin/complaints?flag=overdue' },
    { label: 'Reopened by school', hint: 'Still not working', value: c.reopened, icon: RotateCcw, tone: 'red', to: '/admin/complaints?flag=reopened' },
    { label: 'Not assigned', hint: 'Open, no officer/vendor', value: c.unassigned, icon: UserX, tone: 'sky', to: '/admin/complaints?flag=unassigned' },
    { label: 'Under repair', hint: 'In progress', value: c.inProgress, icon: Wrench, tone: 'blue', to: '/admin/complaints?status=In%20Progress' },
  ];
  const nothingToDo = !c.pending && !s.Submitted && !c.overdue && !c.reopened;
  const pct = s.schools ? Math.round((s.Approved / s.schools) * 100) : 0;

  return (
    <div className="page">
      <div className="hero">
        <div>
          <p className="hero-kicker">{greet()}, {user.name.split(' ')[0]}</p>
          <h1>Today’s work</h1>
          <p className="hero-sub">
            {nothingToDo ? 'Nothing is waiting for you right now.' : 'Tap any box to open exactly those items.'}
            {' '}{n(c.newWeek)} new complaint(s) and {n(c.resolvedWeek)} resolved in the last 7 days.
          </p>
        </div>
        <div className="hero-actions">
          <button className="btn btn-on-dark" onClick={() => setAnnounce(true)}><Megaphone size={17} /> Announcement</button>
        </div>
      </div>
      {announce && <AnnouncementModal onClose={() => setAnnounce(false)} />}

      <div className="todo-grid">
        {todo.map(({ label, hint, value, icon: Icon, tone, to }) => (
          <Link key={label} to={to} className={`todo todo-${tone} ${value ? '' : 'todo-zero'}`}>
            <span className="todo-icon"><Icon size={20} /></span>
            <span className="todo-text"><b>{label}</b><small>{hint}</small></span>
            <span className="todo-num">{n(value)}</span>
          </Link>
        ))}
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Oldest open complaints</h3><Link to="/admin/complaints?status=Open" className="link">All open →</Link></div>
          {c.oldest.length === 0 ? <p className="empty"><PartyPopper size={18} className="inline-ic" /> No open complaints</p> : (
            <ul className="work-list">
              {c.oldest.map((x) => (
                <li key={x._id}>
                  <Link to={`/admin/complaints?open=${x._id}`}>
                    <div className="wl-main">
                      <b>{x.school?.name || '—'}</b>
                      <span className="muted small">{x.component?.name}{x.systemNumber ? ` · ${x.systemNumber}` : ''}{(x.quantity || 1) > 1 ? ` ×${x.quantity}` : ''} · <span className="mono">{x.complaintId}</span></span>
                    </div>
                    <div className="wl-side">
                      <StatusBadge status={x.status} />
                      {isOverdue(x) && <span className="badge badge-red">Overdue</span>}
                      {x.reopenCount > 0 && <span className="badge badge-amber">Reopened</span>}
                      <span className="muted small">{timeAgo(x.createdAt)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3>ICT data {d.year}</h3><Link to={`/data?year=${d.year}`} className="link">Open →</Link></div>
          <div className="progress-line" aria-label={`${pct}% schools approved`}>
            <div style={{ width: `${pct}%` }} />
          </div>
          <p className="muted small">{n(s.Approved)} of {n(s.schools)} active schools approved ({pct}%)</p>
          <div className="mini-stats">
            <Link to={`/data?status=Submitted&year=${d.year}`}><FileClock size={16} /><span>Waiting approval</span><b>{n(s.Submitted)}</b></Link>
            <Link to={`/data?status=Returned&year=${d.year}`}><Undo2 size={16} /><span>Returned to school</span><b>{n(s.Returned)}</b></Link>
            <Link to={`/data?status=Draft&year=${d.year}`}><CircleDashed size={16} /><span>Draft</span><b>{n(s.Draft)}</b></Link>
            <Link to={`/data?status=Not%20Started&year=${d.year}`}><CircleDashed size={16} /><span>Not started</span><b>{n(s.notStarted)}</b></Link>
            <Link to="/inspections?status=Open"><Wrench size={16} /><span>Open inspection issues</span><b>{n(d.inspections.open)}</b></Link>
            <Link to={`/data?status=Approved&year=${d.year}`}><CheckCircle2 size={16} /><span>Approved</span><b>{n(s.Approved)}</b></Link>
          </div>
          {s.awaiting.length > 0 && (
            <>
              <h4 className="mt">Waiting longest for approval</h4>
              <ul className="work-list compact">
                {s.awaiting.map((x) => (
                  <li key={x._id}><Link to={`/data/${x.school?._id}?year=${d.year}`}>
                    <div className="wl-main"><b>{x.school?.name}</b></div>
                    <div className="wl-side"><span className="muted small">submitted {timeAgo(x.submittedAt)}</span><ArrowRight size={15} /></div>
                  </Link></li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="card">
        <h3>Quick actions</h3>
        <div className="quick-actions">
          <Link to="/users?new=1" className="qa"><UserPlus size={20} /><span>Add school user</span></Link>
          <Link to="/schools?new=1" className="qa"><School size={20} /><span>Add school</span></Link>
          <Link to="/reports" className="qa"><FileBarChart2 size={20} /><span>Reports</span></Link>
          <Link to="/data-tools" className="qa"><FileSpreadsheet size={20} /><span>Import / Export Excel</span></Link>
        </div>
      </section>
    </div>
  );
}
