import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2, Search, Upload, FileDown, ChevronRight } from 'lucide-react';
import { parseCsv, rowsToSchools, SCHOOL_TEMPLATE } from '../../components/csv';
import api, { errMsg } from '../../api/client';
import Modal from '../../components/Modal';
import ExcelTools from '../../components/ExcelTools';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useMeta, blocksFor } from '../../ict/meta';
import { Select, SubBadge } from '../../ict/ui';

const EMPTY = { name: '', udiseCode: '', district: '', block: '', village: '', category: '', management: '', status: 'Active', principalName: '',
  contactNumber: '', email: '', dataEntryName: '', dataEntryDesignation: '', dataEntryMobile: '', latitude: '', longitude: '' };
const OPERATOR_LOCKED = ['name', 'udiseCode', 'district', 'status'];

export default function Schools() {
  const toast = useToast();
  const { user } = useAuth();
  const meta = useMeta();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [imp, setImp] = useState(null);
  const isAdmin = user.role === 'admin';
  const canEdit = ['admin', 'operator'].includes(user.role);
  // Quick action from the admin home: /schools?new=1 opens the "Add School" form
  useEffect(() => {
    if (params.get('new') !== '1') return;
    setEdit({ ...EMPTY });
    const p = new URLSearchParams(params); p.delete('new'); setParams(p, { replace: true });
  }, []); // eslint-disable-line
  const f = { district: params.get('district') || '', block: params.get('block') || '', category: params.get('category') || '', status: params.get('status') || '' };
  const setF = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); if (k === 'district') p.delete('block'); setParams(p, { replace: true }); };

  const load = () => { setError(''); api.get('/schools', { params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).then((r) => setRows(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(load, [params.toString()]); // eslint-disable-line

  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      if (edit._id) await api.put(`/schools/${edit._id}`, edit); else await api.post('/schools', edit);
      toast(edit._id ? 'School updated' : 'School added');
      setEdit(null); load();
    } catch (e2) { setErr(errMsg(e2)); }
  };
  const remove = async (s) => {
    if (!window.confirm(`Delete ${s.name}? This is only possible for schools with no users, data or complaints.`)) return;
    try { await api.delete(`/schools/${s._id}`); toast('School deleted'); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const readCsv = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { try { setImp({ rows: rowsToSchools(parseCsv(String(reader.result))) }); } catch (e) { setImp({ error: e.message }); } };
    reader.readAsText(file);
  };
  const runImport = async () => {
    setImp({ ...imp, busy: true });
    try { const { data } = await api.post('/schools/bulk', { schools: imp.rows }); setImp({ result: data }); load(); }
    catch (e) { setImp({ ...imp, busy: false, error: errMsg(e) }); }
  };
  const template = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([SCHOOL_TEMPLATE], { type: 'text/csv' })), download: 'schools-template.csv' });
    a.click(); URL.revokeObjectURL(a.href);
  };

  if (error) return <LoadError message={error} onRetry={load} />;
  const ql = q.toLowerCase();
  const list = (rows || []).filter((s) => !q || [s.name, s.udiseCode, s.block, s.village].some((v) => v?.toLowerCase().includes(ql)));
  const locked = (k) => !isAdmin && OPERATOR_LOCKED.includes(k);
  const F = (k, label, props = {}) => (
    <label className="field"><span>{label}</span>
      <input value={edit[k] ?? ''} disabled={locked(k)} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} {...props} /></label>
  );
  const S = (k, label, options, props = {}) => (
    <label className="field"><span>{label}</span>
      <Select value={edit[k]} disabled={locked(k)} onChange={(v) => setEdit({ ...edit, [k]: v, ...(k === 'district' ? { block: '' } : {}) })} options={options} {...props} /></label>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>School Master</h1><p className="muted">{rows ? `${rows.length} schools` : 'Loading…'}{user.role === 'operator' ? ` in ${user.district}${user.block ? ` / ${user.block}` : ''}` : ''}</p></div>
        {isAdmin ? (
          <div className="head-actions">
            <ExcelTools exportUrl="/schools/export" exportName="schools.xlsx" exportParams={Object.fromEntries(Object.entries(f).filter(([, v]) => v))}
              importUrl="/schools/import" what="schools" onImported={load} />
            <button className="btn btn-light" onClick={() => setImp({})}><Upload size={18} /> Quick CSV import</button>
            <button className="btn btn-primary" onClick={() => { setErr(''); setEdit({ ...EMPTY }); }}><Plus size={18} /> Add School</button>
          </div>
        ) : (
          <div className="head-actions"><ExcelTools exportUrl="/schools/export" exportName="schools.xlsx" exportParams={Object.fromEntries(Object.entries(f).filter(([, v]) => v))} /></div>
        )}
      </div>
      <section className="card">
        <div className="filters-inline mb">
          <div className="search"><Search size={18} /><input placeholder="Search name, UDISE, block, village" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {meta && <>
            <Select aria-label="District" value={f.district} onChange={(v) => setF('district', v)} options={meta.enums.district} placeholder="All districts" />
            <Select aria-label="Block" value={f.block} onChange={(v) => setF('block', v)} options={blocksFor(meta, f.district)} placeholder="All blocks" />
            <Select aria-label="Category" value={f.category} onChange={(v) => setF('category', v)} options={meta.enums.category} placeholder="All categories" />
            <Select aria-label="School status" value={f.status} onChange={(v) => setF('status', v)} options={meta.enums.schoolStatus} placeholder="Any status" />
          </>}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>School Name</th><th>UDISE+ Code</th><th>District / Block</th><th>Category</th><th>Head of School</th><th>Status</th><th>ICT Data</th><th>Action</th></tr></thead>
            <tbody>
              {!rows && <tr><td colSpan={8} className="empty">Loading…</td></tr>}
              {rows && list.length === 0 && <tr><td colSpan={8} className="empty">No schools found</td></tr>}
              {list.map((s) => (
                <tr key={s._id} className="clickable" onClick={() => navigate(`/schools/${s._id}`)}>
                  <td><b>{s.name}</b></td>
                  <td className="mono">{s.udiseCode || <span className="badge badge-amber">Missing</span>}</td>
                  <td>{s.district || <span className="muted">—</span>}{s.block ? ` / ${s.block}` : ''}</td>
                  <td>{s.category || '—'}</td>
                  <td>{s.principalName || '—'}{s.contactNumber && <div className="muted small">{s.contactNumber}</div>}</td>
                  <td><span className={`badge ${s.isActive ? 'badge-green' : 'badge-gray'}`}>{s.status || (s.isActive ? 'Active' : 'Inactive')}</span></td>
                  <td><SubBadge status={s.submissionStatus} /></td>
                  <td className="actions" onClick={(e) => e.stopPropagation()}>
                    {canEdit && <button className="icon-btn" aria-label="Edit" onClick={() => { setErr(''); setEdit({ ...EMPTY, ...s, latitude: s.latitude ?? '', longitude: s.longitude ?? '' }); }}><Pencil size={17} /></button>}
                    {isAdmin && <button className="icon-btn danger" aria-label="Delete" onClick={() => remove(s)}><Trash2 size={17} /></button>}
                    {!canEdit && <ChevronRight size={18} className="muted" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {edit && meta && (
        <Modal wide title={edit._id ? 'Edit School' : 'Add School'} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={save}>
            {err && <div className="alert alert-error">{err}</div>}
            {!isAdmin && <p className="muted small">Name, UDISE+ code, district and status are maintained by the UT admin.</p>}
            <div className="form-row">{F('name', 'School name *', { required: true })}{F('udiseCode', 'UDISE+ code (11 digits)', { pattern: '\\d{11}', inputMode: 'numeric', title: '11 digit UDISE+ code' })}</div>
            <div className="form-row">{S('district', 'District', meta.enums.district)}{S('block', 'Block', blocksFor(meta, edit.district), { placeholder: edit.district ? 'Select block' : 'Select district first' })}</div>
            <div className="form-row">{F('village', 'Village / Locality')}{S('category', 'School category', meta.enums.category)}</div>
            <div className="form-row">{S('management', 'School management', meta.enums.management)}{S('status', 'School status', meta.enums.schoolStatus, { placeholder: 'Select', required: true })}</div>
            <div className="form-row">{F('principalName', 'Head of School name')}{F('contactNumber', 'Official mobile', { inputMode: 'numeric', pattern: '[6-9]\\d{9}', title: '10-digit mobile number' })}</div>
            <div className="form-row">{F('email', 'Official email', { type: 'email' })}{F('dataEntryName', 'Data entry contact name')}</div>
            <div className="form-row">{F('dataEntryDesignation', 'Data entry contact designation')}{F('dataEntryMobile', 'Data entry contact mobile', { inputMode: 'numeric', pattern: '[6-9]\\d{9}', title: '10-digit mobile number' })}</div>
            <div className="form-row">{F('latitude', 'Latitude (optional)', { inputMode: 'decimal' })}{F('longitude', 'Longitude (optional)', { inputMode: 'decimal' })}</div>
            <p className="muted small">Merged / Closed schools are excluded from the active totals on the dashboard.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-light" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn btn-primary">Save</button>
            </div>
          </form>
        </Modal>
      )}

      {imp && (
        <Modal title="Import Schools from CSV" onClose={() => setImp(null)}>
          {imp.result ? (
            <div className="form">
              <div className="import-summary">
                <div><b>{imp.result.created}</b><span>added</span></div>
                <div><b>{imp.result.updated}</b><span>updated</span></div>
                <div className={imp.result.failed ? 'bad' : ''}><b>{imp.result.failed}</b><span>failed</span></div>
              </div>
              {imp.result.errors.length > 0 && (
                <div className="table-wrap"><table className="table"><thead><tr><th>Row</th><th>UDISE</th><th>Problem</th></tr></thead>
                  <tbody>{imp.result.errors.map((e) => <tr key={e.row}><td>{e.row}</td><td>{e.udiseCode || '—'}</td><td>{e.message}</td></tr>)}</tbody></table></div>
              )}
              <div className="form-actions"><button className="btn btn-primary" onClick={() => setImp(null)}>Done</button></div>
            </div>
          ) : (
            <div className="form">
              <p className="muted">Quick list import (CSV). Required column: <b>School Name</b>. Optional: UDISE Code, District, Block, Category, Principal Name, Contact Number, Village.
                For the full ICT data use <b>Data Submissions → Import Excel</b> with the department template.</p>
              <button type="button" className="btn btn-light btn-sm fit" onClick={template}><FileDown size={16} /> Download CSV template</button>
              <input type="file" accept=".csv,text/csv" onChange={(e) => readCsv(e.target.files[0])} />
              {imp.error && <div className="alert alert-error">{imp.error}</div>}
              {imp.rows && <div className="alert alert-info">{imp.rows.length} schools found in file. First: <b>{imp.rows[0]?.name}</b></div>}
              <div className="form-actions">
                <button className="btn btn-light" onClick={() => setImp(null)}>Cancel</button>
                <button className="btn btn-primary" disabled={!imp.rows?.length || imp.busy} onClick={runImport}>{imp.busy ? 'Importing…' : `Import ${imp.rows?.length || ''} schools`}</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
