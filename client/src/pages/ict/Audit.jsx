import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Search, ChevronDown, ChevronRight } from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import Pagination from '../../components/Pagination';
import { useToast } from '../../context/ToastContext';
import { Select } from '../../ict/ui';
import { fmtDateTime } from '../../components/format';

const ACTION_CLS = { login: 'green', login_failed: 'red', delete: 'red', approve: 'green', return: 'amber', reopen: 'amber', export: 'blue', import: 'blue' };
const show = (v) => (v === null || v === undefined || v === '' ? '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export default function Audit() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ items: [], total: 0, pages: 1, page: 1, actions: [], entities: [] });
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState({});
  const [q, setQ] = useState(params.get('q') || '');
  const [busy, setBusy] = useState(false);
  const qs = params.toString();
  const setP = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); if (k !== 'page') p.delete('page'); setParams(p, { replace: true }); };
  const load = useCallback(() => {
    setLoading(true);
    api.get(`/audit?${qs}`).then((r) => setData(r.data)).catch((e) => toast(errMsg(e), 'error')).finally(() => setLoading(false));
  }, [qs]); // eslint-disable-line
  useEffect(load, [load]);
  useEffect(() => { const t = setTimeout(() => q !== (params.get('q') || '') && setP('q', q), 350); return () => clearTimeout(t); }, [q]); // eslint-disable-line
  const exp = async () => {
    setBusy(true);
    try { await download('/audit/export', Object.fromEntries(params), 'audit-log.xlsx'); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Audit Log</h1><p className="muted">Logins, failed logins, every data change (with old and new values), approvals and exports</p></div>
        <button className="btn btn-success" onClick={exp} disabled={busy}><Download size={18} /> {busy ? 'Preparing…' : 'Export Excel'}</button>
      </div>
      <div className="card filters-inline ict-filters">
        <div className="search"><Search size={18} /><input placeholder="Search summary, user, reason" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select aria-label="Action" value={params.get('action') || ''} onChange={(v) => setP('action', v)} options={data.actions} placeholder="All actions" />
        <Select aria-label="Record type" value={params.get('entity') || ''} onChange={(v) => setP('entity', v)} options={data.entities} placeholder="All records" />
        <label className="date-f"><span>From</span><input type="date" value={params.get('from') || ''} onChange={(e) => setP('from', e.target.value)} /></label>
        <label className="date-f"><span>To</span><input type="date" value={params.get('to') || ''} onChange={(e) => setP('to', e.target.value)} /></label>
      </div>
      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>When</th><th>User</th><th>Action</th><th>Record</th><th>Summary</th><th>IP</th></tr></thead>
            <tbody>
              {loading && data.items.length === 0 && <tr><td colSpan={6} className="empty">Loading…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={6} className="empty">No entries</td></tr>}
              {data.items.map((a) => {
                const has = a.changes?.length > 0 || a.reason;
                return (
                  <tr key={a._id} className={has ? 'clickable' : ''} onClick={() => has && setOpen({ ...open, [a._id]: !open[a._id] })}>
                    <td className="nowrap">{fmtDateTime(a.at)}</td>
                    <td>{a.userName || a.username || '—'}{a.role && <div className="muted small">{a.role}</div>}</td>
                    <td><span className={`badge badge-${ACTION_CLS[a.action] || 'gray'}`}>{a.action.replace('_', ' ')}</span></td>
                    <td>{a.entity || '—'}{a.school?.name && <div className="muted small">{a.school.name}</div>}</td>
                    <td>
                      <span className="inline-ic">{has && (open[a._id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}{a.summary}</span>
                      {open[a._id] && (
                        <div className="audit-detail">
                          {a.reason && <div><b>Reason / comment:</b> {a.reason}</div>}
                          {a.changes?.length > 0 && <table className="changes"><thead><tr><th>Field</th><th>Old</th><th>New</th></tr></thead>
                            <tbody>{a.changes.map((c, i) => <tr key={i}><td className="mono">{c.field}</td><td>{show(c.from)}</td><td>{show(c.to)}</td></tr>)}</tbody></table>}
                        </div>
                      )}
                    </td>
                    <td className="mono small">{a.ip || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => setP('page', String(p))} />
      </section>
    </div>
  );
}
