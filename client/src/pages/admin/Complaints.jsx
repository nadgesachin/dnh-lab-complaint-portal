import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Eye, RotateCcw, ImageIcon, Download, SlidersHorizontal, Layers, X } from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import StatusBadge, { STATUSES } from '../../components/StatusBadge';
import ComplaintDetail from '../../components/ComplaintDetail';
import Pagination from '../../components/Pagination';
import { fmtDateTime, isOverdue } from '../../components/format';

const KEYS = ['q', 'school', 'teacher', 'component', 'status', 'from', 'to', 'request', 'flag'];
const FLAGS = { overdue: 'Overdue', reopened: 'Reopened by school', unassigned: 'Not assigned' };

export default function AdminComplaints() {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page')) || 1;
  const [q, setQ] = useState(filters.q);
  const [data, setData] = useState({ items: [], total: 0, pages: 1, counts: {} });
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [components, setComponents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const activeFilters = ['school', 'teacher', 'component', 'from', 'to'].filter((k) => filters[k]).length;
  const openId = params.get('open');
  const toast = useToast();
  // Bulk update: tick several complaints and change their status in one go
  const [picked, setPicked] = useState(() => new Set());
  const [bulk, setBulk] = useState({ status: 'In Progress', remarks: '' });
  const [bulkBusy, setBulkBusy] = useState(false);
  const togglePick = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOnPage = data.items.length > 0 && data.items.every((c) => picked.has(c._id));
  const togglePage = () => setPicked((s) => {
    const n = new Set(s);
    data.items.forEach((c) => (allOnPage ? n.delete(c._id) : n.add(c._id)));
    return n;
  });
  const applyBulk = async () => {
    if (['Resolved', 'Rejected'].includes(bulk.status) && !bulk.remarks.trim())
      return toast(`Please add remarks before marking complaints ${bulk.status}`, 'error');
    if (!window.confirm(`Set ${picked.size} complaint(s) to "${bulk.status}"? The teachers will be notified.`)) return;
    setBulkBusy(true);
    try {
      const { data: r } = await api.post('/complaints/bulk-status', { ids: [...picked], status: bulk.status, remarks: bulk.remarks.trim() });
      toast(r.updated ? `${r.updated} complaint(s) updated` : 'Nothing to update: they already had this status');
      setPicked(new Set()); setBulk({ status: bulk.status, remarks: '' });
      load();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBulkBusy(false); }
  };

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
        <div><h1>Lab Complaints</h1><p className="muted">Open a complaint to update its status, or tick several to update them together</p></div>
        <button className="btn btn-success" onClick={exportCsv} disabled={exporting}><Download size={18} /> {exporting ? 'Exporting…' : 'Export to Excel (CSV)'}</button>
      </div>

      <div className={`card filters ${showFilters ? 'show' : ''}`}>
        <div className="search"><Search size={18} />
          <input placeholder="Search by complaint / request no., problem or device no." value={q} onChange={(e) => setQ(e.target.value)} />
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
        <label className="date-f"><span>From</span><input type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="date-f"><span>To</span><input type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} /></label>
        <button className="btn btn-light" onClick={() => { setQ(''); setParams({}); }}><RotateCcw size={16} /> Reset</button>
      </div>

      {(() => {
        const cnt = data.counts || {};
        const open = (cnt.Pending || 0) + (cnt['In Progress'] || 0);
        const all = STATUSES.reduce((a, k) => a + (cnt[k] || 0), 0);
        const tabs = [['Open', open], ...STATUSES.map((k) => [k, cnt[k] || 0])];
        return (
          <div className="status-tabs" role="tablist" aria-label="Status">
            {tabs.map(([k, v]) => (
              <button key={k} role="tab" aria-selected={filters.status === k} className={`chip ${filters.status === k ? 'active' : ''} chip-${k.replace(' ', '').toLowerCase()}`}
                onClick={() => set('status', k)}>{k === 'Open' ? 'Open (to do)' : k} <b>{v}</b></button>
            ))}
            <button role="tab" aria-selected={!filters.status} className={`chip ${!filters.status ? 'active' : ''}`} onClick={() => set('status', '')}>All <b>{all}</b></button>
          </div>
        );
      })()}

      {filters.flag && FLAGS[filters.flag] && (
        <div className="card request-filter">
          <SlidersHorizontal size={18} /><span>Showing open complaints: <b>{FLAGS[filters.flag]}</b></span>
          <button className="btn btn-light btn-sm" onClick={() => set('flag', '')}><X size={14} /> Remove</button>
        </div>
      )}

      {filters.request && (
        <div className="card request-filter">
          <Layers size={18} /><span>Showing all devices of complaint <b className="mono">{filters.request}</b></span>
          <button className="btn btn-light btn-sm" onClick={() => setPicked(new Set(data.items.filter((c) => !['Resolved', 'Rejected'].includes(c.status)).map((c) => c._id)))}>Select all open</button>
          <button className="btn btn-light btn-sm" onClick={() => set('request', '')}><X size={14} /> Show all complaints</button>
        </div>
      )}

      {picked.size > 0 && (
        <div className="card bulk-bar" role="region" aria-label="Bulk update">
          <b>{picked.size} selected</b>
          <select value={bulk.status} onChange={(e) => setBulk({ ...bulk, status: e.target.value })} aria-label="New status">
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <input placeholder={['Resolved', 'Rejected'].includes(bulk.status) ? 'Remarks for the teachers (required)' : 'Remarks (optional)'}
            maxLength={1000} value={bulk.remarks} onChange={(e) => setBulk({ ...bulk, remarks: e.target.value })} />
          <button className="btn btn-primary" onClick={applyBulk} disabled={bulkBusy}>{bulkBusy ? 'Updating…' : 'Update status'}</button>
          <button className="btn btn-light" onClick={() => setPicked(new Set())}>Clear</button>
        </div>
      )}

      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th className="check-col"><input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={togglePage} /></th><th>Complaint ID</th><th>School</th><th>Teacher</th><th>Component</th><th>Description</th><th>Date &amp; Time</th><th>Status</th><th /></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={9} className="empty">Loading…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={9} className="empty">No complaints match these filters</td></tr>}
              {!loading && data.items.map((c) => (
                <tr key={c._id} className={`clickable ${picked.has(c._id) ? 'row-picked' : ''}`} onClick={() => setSelected(c)}>
                  <td className="check-col" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`Select ${c.complaintId}`} checked={picked.has(c._id)} onChange={() => togglePick(c._id)} />
                  </td>
                  <td className="mono">{c.complaintId}
                    {c.requestNo && !filters.request && (
                      <button type="button" className="req-link" title="Show all devices of this complaint" onClick={(e) => { e.stopPropagation(); set('request', c.requestNo); }}>{c.requestNo}</button>
                    )}</td>
                  <td>{c.school?.name}</td>
                  <td>{c.teacher?.name}</td>
                  <td>{c.component?.name}{c.systemNumber && <span className="muted"> · {c.systemNumber}</span>}
                    {(c.quantity || 1) > 1 && <span className="qty">×{c.quantity}{c.fixedQty ? ` (${c.fixedQty} fixed)` : ''}</span>}
                    {c.reopenCount > 0 && <span className="badge badge-amber overdue" title="Teacher reported it is still not working">Reopened</span>}</td>
                  <td className="truncate">{c.image && <ImageIcon size={14} className="inline-ic" />}{c.problems?.length ? [c.problems.join(' · '), c.note].filter(Boolean).join(' — ') : c.description}</td>
                  <td className="nowrap">{fmtDateTime(c.createdAt)}</td>
                  <td><StatusBadge status={c.status} />{isOverdue(c) && <span className="badge badge-red overdue" title={`Target date ${c.dueDate}`}>Overdue</span>}</td>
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
