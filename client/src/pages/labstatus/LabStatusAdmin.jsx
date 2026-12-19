import { useEffect, useState } from 'react';
import { Search, Download, Monitor, Tv, CheckCircle2, Clock } from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { fmtDate } from '../../components/format';

const DISTRICTS = ['DNH', 'DAMAN', 'Diu'];

// Office: who has filled the lab status survey, who is pending, totals and Excel export.
export default function LabStatusAdmin() {
  const toast = useToast();
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const [district, setDistrict] = useState('');
  const [q, setQ] = useState('');
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const params = { ...(status && { status }), ...(district && { district }) };
  const load = () => {
    setError('');
    api.get('/lab-status', { params }).then((r) => setD(r.data)).catch((e) => setError(errMsg(e)));
  };
  useEffect(load, [status, district]); // eslint-disable-line
  const exp = async () => {
    setBusy(true);
    try { await download('/lab-status/export', params, 'lab_status.xlsx'); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading…</div>;
  const ql = q.toLowerCase();
  const rows = d.rows.filter((r) => !q || [r.school.name, r.school.udiseCode, r.school.block].some((v) => v?.toLowerCase().includes(ql)));
  const t = d.totals;

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Lab Status: Computers &amp; Smart TV</h1><p className="muted">Filled by each school. Pending = school has not submitted yet.</p></div>
        <div className="head-actions"><button className="btn btn-primary" disabled={busy} onClick={exp}><Download size={18} /> {busy ? 'Preparing…' : 'Export Excel'}</button></div>
      </div>

      <div className="stat-grid mb">
        <div className="stat stat-green"><div className="stat-icon"><CheckCircle2 /></div><div><div className="stat-label">Submitted</div><div className="stat-value">{d.counts.submitted} / {d.counts.all}</div></div></div>
        <div className="stat stat-amber"><div className="stat-icon"><Clock /></div><div><div className="stat-label">Pending</div><div className="stat-value">{d.counts.pending}</div></div></div>
        <div className="stat stat-blue"><div className="stat-icon"><Monitor /></div><div><div className="stat-label">Computers working</div><div className="stat-value">{t.computersWorking} / {t.computersTotal}</div></div></div>
        <div className="stat stat-violet"><div className="stat-icon"><Tv /></div><div><div className="stat-label">Smart TV working</div><div className="stat-value">{t.tvWorking} / {t.tvTotal}</div></div></div>
      </div>

      <div className="status-tabs">
        {[['', 'All', d.counts.all], ['submitted', 'Submitted', d.counts.submitted], ['pending', 'Pending', d.counts.pending]].map(([v, l, c]) => (
          <button key={l} className={`chip ${status === v ? 'active' : ''}`} onClick={() => setStatus(v)}>{l} <b>{c}</b></button>
        ))}
      </div>

      <section className="card">
        <div className="filters-inline mb">
          <div className="search"><Search size={18} /><input placeholder="Search school, UDISE or block" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {user.role !== 'operator' && (
            <select aria-label="District" value={district} onChange={(e) => setDistrict(e.target.value)}>
              <option value="">All districts</option>{DISTRICTS.map((x) => <option key={x}>{x}</option>)}
            </select>
          )}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr>
              <th>#</th><th>UDISE</th><th>School</th><th>Computers (total / working / not)</th><th>Computer issues</th>
              <th>Smart TV (total / working / not)</th><th>TV issues</th><th>Extra Components</th><th>Remark</th><th>Updated</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={10} className="empty">No schools</td></tr>}
              {rows.map((r, i) => {
                const e = r.entry;
                return (
                  <tr key={r.school._id}>
                    <td>{i + 1}</td>
                    <td className="mono">{r.school.udiseCode || '—'}</td>
                    <td><b>{r.school.name}</b><div className="muted small">{r.school.district}{r.school.block ? ` / ${r.school.block}` : ''}</div></td>
                    {e ? (<>
                      <td className="nowrap">{e.computersTotal} / {e.computersWorking} / <b className={e.computersNotWorking ? 'text-danger' : ''}>{e.computersNotWorking}</b></td>
                      <td className="ls-cell-issue">{e.computersIssues || '—'}</td>
                      <td className="nowrap">{e.tvTotal} / {e.tvWorking} / <b className={e.tvNotWorking ? 'text-danger' : ''}>{e.tvNotWorking}</b></td>
                      <td className="ls-cell-issue">{e.tvIssues || '—'}</td>
                      <td className="ls-cell-issue">{e.extraComponents || '—'}</td>
                      <td className="ls-cell-issue">{e.remark || '—'}</td>
                      <td className="nowrap">{fmtDate(e.updatedAt)}{e.updatedBy && <div className="muted small">{e.updatedBy}</div>}</td>
                    </>) : <td colSpan={7}><span className="badge badge-amber">Pending</span></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
