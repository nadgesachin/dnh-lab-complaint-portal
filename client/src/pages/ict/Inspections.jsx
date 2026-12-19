import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Paperclip, FileText, Trash2, Eye } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import Modal from '../../components/Modal';
import ExcelTools from '../../components/ExcelTools';
import Pagination from '../../components/Pagination';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useMeta } from '../../ict/meta';
import { Select, IssueBadge, dmy, todayISO } from '../../ict/ui';
import compressImage from '../../components/compressImage';
import { fmtDateTime } from '../../components/format';

const EMPTY = { school: '', inspectionDate: '', inspectedBy: '', issueCategory: '', deviceCategory: '', quantityAffected: '', description: '', ticketNumber: '',
  actionTaken: '', status: 'Open', vendor: '', resolutionDate: '', remarks: '' };
const FIELDS = Object.keys(EMPTY).filter((k) => k !== 'school');

// Opens a private evidence file (photo/PDF) using the login token
async function openEvidence(inspId, f, toast) {
  const win = window.open('', '_blank');
  try {
    const r = await api.get(`/inspections/${inspId}/evidence/${encodeURIComponent(f.id)}`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    if (win) win.location.href = url; else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { win?.close(); toast(errMsg(e), 'error'); }
}

export default function Inspections() {
  const toast = useToast();
  const { user } = useAuth();
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState({ items: [], total: 0, pages: 1, page: 1 });
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState([]);
  const [q, setQ] = useState(params.get('q') || '');
  const [edit, setEdit] = useState(null);
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const editor = ['admin', 'operator', 'teacher'].includes(user.role);
  const office = user.role !== 'teacher';
  const qs = (() => { const p = new URLSearchParams(params); p.delete('open'); return p.toString(); })();
  const openId = params.get('open');

  const load = useCallback(() => {
    setLoading(true);
    api.get(`/inspections?${qs}`).then((r) => setData(r.data)).catch((e) => toast(errMsg(e), 'error')).finally(() => setLoading(false));
  }, [qs]); // eslint-disable-line
  useEffect(load, [load]);
  useEffect(() => { if (office) api.get('/schools').then((r) => setSchools(r.data)).catch(() => {}); }, [office]);
  useEffect(() => {
    if (!openId) return;
    api.get(`/inspections/${openId}`).then((r) => startEdit(r.data)).catch((e) => toast(errMsg(e), 'error'));
  }, [openId]); // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => q !== (params.get('q') || '') && setP('q', q), 350); return () => clearTimeout(t); }, [q]); // eslint-disable-line

  const setP = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); if (k !== 'page') p.delete('page'); setParams(p, { replace: true }); };
  const startEdit = (i) => { setErr(''); setFiles([]); setEdit(i ? { ...EMPTY, ...i, school: i.school?._id || i.school, quantityAffected: i.quantityAffected ?? '' } : { ...EMPTY, school: params.get('school') || '', inspectionDate: todayISO() }); };
  const close = () => { setEdit(null); if (openId) setP('open', ''); };

  const prepFiles = async (list) => Promise.all([...list].map((f) => (f.type.startsWith('image/') ? compressImage(f) : f)));
  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      let saved;
      if (edit._id) {
        saved = (await api.put(`/inspections/${edit._id}`, Object.fromEntries(FIELDS.map((k) => [k, edit[k]])))).data;
        if (files.length) {
          const fd = new FormData();
          (await prepFiles(files)).forEach((f) => fd.append('evidence', f, f.name));
          saved = (await api.post(`/inspections/${edit._id}/evidence`, fd)).data;
        }
        toast('Inspection updated');
      } else {
        const fd = new FormData();
        for (const k of FIELDS) if (edit[k] !== '' && edit[k] != null) fd.append(k, edit[k]);
        if (edit.school) fd.append('school', edit.school);
        (await prepFiles(files)).forEach((f) => fd.append('evidence', f, f.name));
        saved = (await api.post('/inspections', fd)).data;
        toast(`Inspection ${saved.refNo} recorded`);
      }
      close(); load();
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };
  const removeFile = async (f) => {
    if (!window.confirm(`Remove "${f.name}"?`)) return;
    try { const r = await api.delete(`/inspections/${edit._id}/evidence/${encodeURIComponent(f.id)}`); setEdit({ ...edit, evidence: r.data.evidence }); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
  const del = async () => {
    if (!window.confirm(`Delete inspection ${edit.refNo} and its evidence permanently?`)) return;
    try { await api.delete(`/inspections/${edit._id}`); toast('Inspection deleted'); close(); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  if (!meta) return <div className="page-loading">Loading…</div>;
  const E = meta.enums;
  const ro = !editor || (user.role === 'teacher' && edit?.status === 'Closed' && edit?._id);
  const F = (k, label, props = {}) => (
    <label className="field"><span>{label}</span><input value={edit[k] ?? ''} disabled={ro} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} {...props} /></label>
  );
  const S = (k, label, options, props = {}) => (
    <label className="field"><span>{label}</span><Select value={edit[k]} disabled={ro} onChange={(v) => setEdit({ ...edit, [k]: v })} options={options} {...props} /></label>
  );
  const needsResolution = ['Resolved', 'Closed'].includes(edit?.status);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Inspections & Repairs</h1><p className="muted">Inspection findings, faults, repair follow-up and evidence</p></div>
        <div className="head-actions">
          {user.role !== 'teacher' && <ExcelTools exportUrl="/inspections/export" exportName="inspections.xlsx" exportParams={Object.fromEntries(params)} />}
          {editor && <button className="btn btn-primary" onClick={() => startEdit(null)}><Plus size={18} /> Record Inspection</button>}
        </div>
      </div>

      <div className="card filters-inline ict-filters">
        <div className="search"><Search size={18} /><input placeholder="Search ref, issue, ticket, vendor" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {office && <Select aria-label="School" value={params.get('school') || ''} onChange={(v) => setP('school', v)} options={schools.map((s) => ({ value: s._id, label: s.name }))} placeholder="All schools" />}
        <Select aria-label="Status" value={params.get('status') || ''} onChange={(v) => setP('status', v)} options={E.issueStatus} placeholder="Any status" />
        <Select aria-label="Issue category" value={params.get('issueCategory') || ''} onChange={(v) => setP('issueCategory', v)} options={E.issueCategory} placeholder="All categories" />
        <Select aria-label="Device category" value={params.get('deviceCategory') || ''} onChange={(v) => setP('deviceCategory', v)} options={E.inspDeviceCategory} placeholder="All devices" />
        <label className="date-f"><span>From</span><input type="date" value={params.get('from') || ''} onChange={(e) => setP('from', e.target.value)} /></label>
        <label className="date-f"><span>To</span><input type="date" value={params.get('to') || ''} onChange={(e) => setP('to', e.target.value)} /></label>
      </div>

      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Ref</th>{office && <th>School</th>}<th>Inspection Date</th><th>Issue</th><th>Inspected By</th><th>Status</th><th>Resolved</th><th>Evidence</th></tr></thead>
            <tbody>
              {loading && data.items.length === 0 && <tr><td colSpan={8} className="empty">Loading…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={8} className="empty">No inspections recorded</td></tr>}
              {data.items.map((i) => (
                <tr key={i._id} className="clickable" onClick={() => startEdit(i)}>
                  <td className="mono">{i.refNo}</td>
                  {office && <td>{i.school?.name}</td>}
                  <td className="nowrap">{dmy(i.inspectionDate)}</td>
                  <td className="truncate">{[i.issueCategory, i.deviceCategory].filter(Boolean).join(' · ')}{i.quantityAffected ? ` (${i.quantityAffected})` : ''}<div className="muted small truncate">{i.description}</div></td>
                  <td>{i.inspectedBy}</td>
                  <td><IssueBadge status={i.status} /></td>
                  <td className="nowrap">{i.resolutionDate ? dmy(i.resolutionDate) : '—'}</td>
                  <td>{i.evidence?.length ? <span className="inline-ic"><Paperclip size={14} /> {i.evidence.length}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => setP('page', String(p))} />
      </section>

      {edit && (
        <Modal wide title={edit._id ? `Inspection ${edit.refNo}` : 'Record Inspection'} onClose={close}>
          <form className="form" onSubmit={save}>
            {err && <div className="alert alert-error">{err}</div>}
            {office && !edit._id && (
              <label className="field"><span>School *</span>
                <Select required value={edit.school} onChange={(v) => setEdit({ ...edit, school: v })} options={schools.filter((s) => s.isActive).map((s) => ({ value: s._id, label: `${s.name}${s.udiseCode ? ` (${s.udiseCode})` : ''}` }))} placeholder="Select school" /></label>
            )}
            {edit._id && <p className="muted">{edit.school?.name || schools.find((s) => s._id === edit.school)?.name} · recorded {fmtDateTime(edit.createdAt)}{edit.createdBy?.name ? ` by ${edit.createdBy.name}` : ''}</p>}
            <div className="form-row">{F('inspectionDate', 'Inspection date *', { type: 'date', required: true })}{F('inspectedBy', 'Inspected by (name + designation) *', { required: true, maxLength: 150 })}</div>
            <div className="form-row">{S('issueCategory', 'Issue category', E.issueCategory, { placeholder: 'No issue / select' })}{S('deviceCategory', 'Device category', E.inspDeviceCategory, { placeholder: 'Select (optional)' })}</div>
            <div className="form-row">{F('quantityAffected', 'Quantity affected', { type: 'number', min: 0, step: 1 })}{F('ticketNumber', 'Complaint / ticket number (vendor)')}</div>
            <label className="field"><span>Issue description {edit.issueCategory && '*'}</span>
              <textarea rows={3} maxLength={1000} disabled={ro} value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Symptom and quantity affected, e.g. 3 CPUs not booting" /></label>
            <label className="field"><span>Action taken</span>
              <textarea rows={2} maxLength={1000} disabled={ro} value={edit.actionTaken || ''} onChange={(e) => setEdit({ ...edit, actionTaken: e.target.value })} placeholder="Repair / replacement / follow-up" /></label>
            <div className="form-row">{S('status', 'Issue status *', E.issueStatus, { required: true })}{F('vendor', 'Vendor / agency')}</div>
            <div className="form-row">{F('resolutionDate', `Resolution date${needsResolution ? ' *' : ''}`, { type: 'date', max: todayISO(), required: needsResolution })}{F('remarks', 'Remarks')}</div>

            <div className="field"><span>Evidence (photos / PDF, max 5 files, 5 MB each). Avoid photos showing students.</span>
              {edit.evidence?.length > 0 && (
                <ul className="evidence-list">
                  {edit.evidence.map((f) => (
                    <li key={f.id}>{f.type === 'application/pdf' ? <FileText size={16} /> : <Paperclip size={16} />}<span className="truncate">{f.name}</span>
                      <button type="button" className="icon-btn" aria-label="Open file" onClick={() => openEvidence(edit._id, f, toast)}><Eye size={16} /></button>
                      {!ro && <button type="button" className="icon-btn danger" aria-label="Remove file" onClick={() => removeFile(f)}><Trash2 size={16} /></button>}</li>
                  ))}
                </ul>
              )}
              {!ro && (edit.evidence?.length || 0) < 5 && <input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => { const list = [...e.target.files]; if (list.length + (edit.evidence?.length || 0) > 5) { toast('Maximum 5 files', 'error'); e.target.value = ''; return; } setFiles(list); }} />}
              {files.length > 0 && <p className="muted small">{files.length} file(s) will be uploaded on save</p>}
            </div>

            <div className="form-actions">
              {user.role === 'admin' && edit._id && <button type="button" className="btn btn-danger-light mr-auto" onClick={del}><Trash2 size={16} /> Delete</button>}
              <button type="button" className="btn btn-light" onClick={close}>{ro ? 'Close' : 'Cancel'}</button>
              {!ro && <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
