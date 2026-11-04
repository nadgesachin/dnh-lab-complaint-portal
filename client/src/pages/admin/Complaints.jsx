import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Eye, RotateCcw, ImageIcon, Download, SlidersHorizontal } from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import StatusBadge, { STATUSES } from '../../components/StatusBadge';
import ComplaintDetail from '../../components/ComplaintDetail';
import Pagination from '../../components/Pagination';
import { fmtDateTime } from '../../components/format';

const KEYS = ['q', 'school', 'teacher', 'component', 'status', 'from', 'to'];

export default function AdminComplaints() {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page')) || 1;
  const [q, setQ] = useState(filters.q);
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [components, setComponents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const activeFilters = ['school', 'teacher', 'component', 'status', 'from', 'to'].filter((k) => filters[k]).length;
  const openId = params.get('open');
  const toast = useToast();

  const exportCsv = async () => {
    setExporting(true);
    try {
      const p = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      await download('/complaints/export', p, 'complaints.csv');
    } catch (e) { toast(errMsg(e), 'error'); } finally { setExporting(false); }
  };

  useEffect(() => {
    api.get('/schools').then((r) => setSchools(r.data)).catch(() => {});
    api.get('/components?all=1').then((r) => setComponents(r.data)).catch(() => {});
  }, []);
  useEffect(() => {
    api.get('/teachers', { params: filters.school ? { school: filters.school } : {} }).then((r) => setTeachers(r.data)).catch(() => {});
  }, [filters.school]);

  const qs = (() => { const p = new URLSearchParams(params); p.delete('open'); return p.toString(); })();
  const load = useCallback(() => {
    setLoading(true);
    api.get(`/complaints?${qs}`).then((r) => setData(r.data)).catch((e) => toast(errMsg(e), 'error')).finally(() => setLoading(false));
  }, [qs]); // eslint-disable-line
  useEffect(load, [load]);

  // Deep link from a notification: /admin/complaints?open=<id>
  useEffect(() => {
    if (!openId) return;
    api.get(`/complaints/${openId}`).then((r) => setSelected(r.data)).catch((e) => toast(errMsg(e), 'error'));
  }, [openId]); // eslint-disable-line
  const closeDetail = () => {
    setSelected(null);
    if (openId) { const p = new URLSearchParams(params); p.delete('open'); setParams(p, { replace: true }); }
  };

  const set = (k, v) => {
    const p = new URLSearchParams(params);
    v ? p.set(k, v) : p.delete(k);
    if (k === 'school') p.delete('teacher');
    if (k !== 'page') p.delete('page');
    setParams(p);
  };
  // debounce text search
  useEffect(() => { const t = setTimeout(() => q !== filters.q && set('q', q), 350); return () => clearTimeout(t); }, [q]); // eslint-disable-line

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>All Complaints</h1><p className="muted">Search, filter and update complaint status</p></div>
        <button className="btn btn-success" onClick={exportCsv} disabled={exporting}><Download size={18} /> {exporting ? 'Exporting…' : 'Export to Excel (CSV)'}</button>
      </div>

      <div className={`card filters ${showFilters ? 'show' : ''}`}>
        <div className="search"><Search size={18} />
          <input placeholder="Search by complaint ID, description or asset no." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button type="button" className={`btn btn-light filter-toggle ${activeFilters ? 'has' : ''}`} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
          <SlidersHorizontal size={16} /> Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>
        <select value={filters.school} onChange={(e) => set('school', e.target.value)} aria-label="School">
          <option value="">All schools</option>
          {schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
        <select value={filters.teacher} onChange={(e) => set('teacher', e.target.value)} aria-label="Teacher">
          <option value="">All teachers</option>
          {teachers.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
        </select>
        <select value={filters.component} onChange={(e) => set('component', e.target.value)} aria-label="Component">
          <option value="">All components</option>
          {components.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
        <select value={filters.status} onChange={(e) => set('status', e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <label className="date-f"><span>From</span><input type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="date-f"><span>To</span><input type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
        <button className="btn btn-light" onClick={() => { setQ(''); setParams({}); }}><RotateCcw size={16} /> Reset</button>
      </div>

      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Complaint ID</th><th>School</th><th>Teacher</th><th>Component</th><th>Description</th><th>Date &amp; Time</th><th>Status</th><th /></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={8} className="empty">Loading…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={8} className="empty">No complaints match these filters</td></tr>}
              {!loading && data.items.map((c) => (
                <tr key={c._id} className="clickable" onClick={() => setSelected(c)}>
                  <td className="mono">{c.complaintId}</td>
                  <td>{c.school?.name}</td>
                  <td>{c.teacher?.name}</td>
                  <td>{c.component?.name}</td>
                  <td className="truncate">{c.image && <ImageIcon size={14} className="inline-ic" />}{c.description}</td>
                  <td className="nowrap">{fmtDateTime(c.createdAt)}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td><button className="icon-btn" aria-label="View"><Eye size={18} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pages={data.pages} total={data.total} onChange={(p) => set('page', String(p))} />
      </section>

      {selected && <ComplaintDetail admin complaint={selected} onClose={closeDetail} onUpdated={load} />}
    </div>
  );
}
