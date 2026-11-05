import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Printer, FileBarChart2 } from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { IctFilters, Select } from '../../ict/ui';
import { useMeta } from '../../ict/meta';

const FILTER_KEYS = ['year', 'district', 'block', 'category', 'schoolStatus', 'labStatus', 'internetType', 'deviceCategory', 'staff'];
const EXTRA = { 'not-verified': ['months'], inspections: ['status', 'from', 'to'] };
const SHOW = 300; // rows shown on screen; Excel always has everything

export default function Reports() {
  const toast = useToast();
  const { user } = useAuth();
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState([]);
  const [rep, setRep] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = params.get('r') || 'school-summary';
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']));
  const extra = Object.fromEntries((EXTRA[key] || []).map((k) => [k, params.get(k) || '']));
  const query = Object.fromEntries(Object.entries({ ...filters, ...extra }).filter(([, v]) => v));
  const qs = params.toString();

  useEffect(() => { api.get('/reports/catalog').then((r) => setCatalog(r.data)).catch(() => {}); }, []);
  const load = () => {
    setError(''); setLoading(true);
    api.get(`/reports/${key}`, { params: query }).then((r) => setRep(r.data)).catch((e) => setError(errMsg(e))).finally(() => setLoading(false));
  };
  useEffect(load, [qs]); // eslint-disable-line

  const setAll = (f) => setParams(Object.fromEntries(Object.entries({ r: key, ...f, ...extra }).filter(([, v]) => v)), { replace: true });
  const setX = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }); };
  const pick = (r) => { const p = new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, v]) => v))); p.set('r', r); setParams(p); };
  const excel = async () => {
    setBusy(true);
    try { await download(`/reports/${key}`, { ...query, format: 'xlsx' }, `${key}.xlsx`); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  const print = () => {
    if (rep && rep.rows.length > SHOW && !window.confirm(`Only the first ${SHOW} rows are shown on screen. For all ${rep.rows.length} rows use Excel. Print anyway?`)) return;
    api.get(`/reports/${key}`, { params: { ...query, print: '1' } }).catch(() => {}); // logs the export in the audit trail
    window.print();
  };

  const filterText = meta ? [`Academic year ${rep?.year || filters.year || meta.academicYear}`, ...Object.entries(query).filter(([k]) => k !== 'year').map(([k, v]) => `${k}: ${v}`)].join(' · ') : '';

  return (
    <div className="page">
      <div className="page-head no-print">
        <div><h1>Reports</h1><p className="muted">All reports use the filters below; Excel downloads include every row</p></div>
        <div className="head-actions">
          <button className="btn btn-light" onClick={print} disabled={!rep}><Printer size={18} /> Print / PDF</button>
          <button className="btn btn-success" onClick={excel} disabled={busy || !rep}><Download size={18} /> {busy ? 'Preparing…' : 'Excel'}</button>
        </div>
      </div>

      <div className="report-picker no-print">
        {catalog.map((c) => <button key={c.key} className={`chip ${c.key === key ? 'active' : ''}`} onClick={() => pick(c.key)}><FileBarChart2 size={14} /> {c.title}</button>)}
      </div>

      <div className="no-print">
        <IctFilters value={filters} onChange={setAll}>
          {key === 'not-verified' && <Select aria-label="Months" value={extra.months || '6'} onChange={(v) => setX('months', v)} options={[{ value: '3', label: 'Not verified in 3 months' }, { value: '6', label: '6 months' }, { value: '12', label: '12 months' }, { value: '24', label: '24 months' }]} />}
          {key === 'inspections' && meta && <>
            <Select aria-label="Issue status" value={extra.status} onChange={(v) => setX('status', v)} options={meta.enums.issueStatus} placeholder="Any issue status" />
            <label className="date-f"><span>From</span><input type="date" value={extra.from} onChange={(e) => setX('from', e.target.value)} /></label>
            <label className="date-f"><span>To</span><input type="date" value={extra.to} onChange={(e) => setX('to', e.target.value)} /></label>
          </>}
        </IctFilters>
      </div>

      {error ? <LoadError message={error} onRetry={load} /> : (
        <section className="card report-card">
          <div className="print-only print-head">
            <div><b>Samagra Shiksha · Education Department, UT of DNH & DD</b></div>
            <div>ICT Lab Management & Monitoring System</div>
          </div>
          <div className="card-head">
            <div><h3>{rep?.title || 'Loading…'}</h3><p className="muted small">{filterText}</p></div>
            <span className="muted">{loading ? 'Loading…' : rep ? `${rep.rows.length} row${rep.rows.length === 1 ? '' : 's'}` : ''}</span>
          </div>
          {rep && (
            <div className="table-wrap">
              <table className="table report-table">
                <thead><tr>{rep.columns.map((c) => <th key={c.key}>{c.header}</th>)}</tr></thead>
                <tbody>
                  {rep.rows.length === 0 && <tr><td colSpan={rep.columns.length} className="empty">No data for these filters. Only approved submissions are included.</td></tr>}
                  {rep.rows.slice(0, SHOW).map((r, i) => <tr key={i}>{rep.columns.map((c) => <td key={c.key}>{r[c.key] === null || r[c.key] === undefined || r[c.key] === '' ? '—' : String(r[c.key])}</td>)}</tr>)}
                </tbody>
              </table>
            </div>
          )}
          {rep && rep.rows.length > SHOW && <p className="muted small no-print">Showing first {SHOW} of {rep.rows.length} rows. Download Excel for the complete report.</p>}
          <p className="print-only small">Generated {new Date().toLocaleString('en-IN')} by {user.name}</p>
        </section>
      )}
    </div>
  );
}
