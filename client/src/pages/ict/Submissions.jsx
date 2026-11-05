import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Upload, FileDown, CheckCheck, Download } from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useMeta, blocksFor } from '../../ict/meta';
import { Select, SubBadge } from '../../ict/ui';
import { fmtDate } from '../../components/format';

export default function Submissions() {
  const meta = useMeta();
  const toast = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(['year', 'district', 'block', 'status'].map((k) => [k, params.get(k) || '']));
  const [q, setQ] = useState('');
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState('');
  const [imp, setImp] = useState(null);
  const verifier = ['admin', 'operator'].includes(user.role);

  const setF = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); if (k === 'district') p.delete('block'); setParams(p, { replace: true }); setSel([]); };
  const load = () => {
    setError('');
    api.get('/submissions', { params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).then((r) => setD(r.data)).catch((e) => setError(errMsg(e)));
  };
  useEffect(load, [params.toString()]); // eslint-disable-line

  const bulkApprove = async () => {
    if (!window.confirm(`Approve ${sel.length} submitted record(s)? Each one is validated again before approval.`)) return;
    setBusy('approve');
    try {
      const r = await api.post('/submissions/bulk-approve', { schools: sel, year: d.year });
      toast(`${r.data.approved} approved${r.data.failed ? `, ${r.data.failed} could not be approved` : ''}`, r.data.failed ? 'error' : 'success');
      if (r.data.failed) setImp({ bulk: r.data.results.filter((x) => !x.ok) });
      setSel([]); load();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  };
  const runImport = async () => {
    if (!imp.file) return;
    setImp({ ...imp, busy: true, error: '' });
    const fd = new FormData();
    fd.append('file', imp.file);
    fd.append('year', d.year);
    fd.append('submit', imp.submit ? 'true' : 'false');
    try { const r = await api.post('/reports/import', fd, { timeout: 300000 }); setImp({ result: r.data }); load(); }
    catch (e) { setImp({ ...imp, busy: false, error: errMsg(e) }); }
  };
  const dl = async (url, params, name, key) => {
    setBusy(key);
    try { await download(url, params, name); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  };

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d || !meta) return <div className="page-loading">Loading submissions…</div>;
  const ql = q.toLowerCase();
  const rows = d.rows.filter((r) => !q || [r.school.name, r.school.udiseCode, r.school.block].some((v) => v?.toLowerCase().includes(ql)));
  const approvable = rows.filter((r) => r.canVerify).map((r) => String(r.school._id));

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Data Submissions</h1><p className="muted">School ICT data for {d.year}: Draft → Submitted → Approved (or Returned for correction)</p></div>
        <div className="head-actions">
          <button className="btn btn-light" disabled={busy === 'exp'} onClick={() => dl('/reports/template-export', { year: d.year, district: f.district, block: f.block, ...(verifier && { source: 'current' }) }, 'ict-data.xlsx', 'exp')}>
            <Download size={18} /> {busy === 'exp' ? 'Preparing…' : 'Export (template format)'}</button>
          {verifier && <button className="btn btn-primary" onClick={() => setImp({})}><Upload size={18} /> Import Excel</button>}
        </div>
      </div>

      <div className="status-tabs">
        <button className={`chip ${!f.status ? 'active' : ''}`} onClick={() => setF('status', '')}>All <b>{Object.values(d.counts).reduce((a, b) => a + b, 0)}</b></button>
        {meta.enums.submissionStatus.map((s) => (
          <button key={s} className={`chip ${f.status === s ? 'active' : ''}`} onClick={() => setF('status', s)}>{s} <b>{d.counts[s]}</b></button>
        ))}
      </div>

      <section className="card">
        <div className="filters-inline mb">
          <div className="search"><Search size={18} /><input placeholder="Search school, UDISE or block" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select aria-label="Academic year" value={f.year || d.year} onChange={(v) => setF('year', v)} options={meta.years} placeholder="Year" />
          {user.role !== 'operator' && <Select aria-label="District" value={f.district} onChange={(v) => setF('district', v)} options={meta.enums.district} placeholder="All districts" />}
          <Select aria-label="Block" value={f.block} onChange={(v) => setF('block', v)} options={blocksFor(meta, f.district || (user.role === 'operator' ? user.district : ''))} placeholder="All blocks" />
          {verifier && sel.length > 0 && <button className="btn btn-success" disabled={busy === 'approve'} onClick={bulkApprove}><CheckCheck size={18} /> Approve {sel.length} selected</button>}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr>
              {verifier && <th className="check-col"><input type="checkbox" aria-label="Select all submitted" disabled={!approvable.length}
                checked={approvable.length > 0 && approvable.every((id) => sel.includes(id))} onChange={(e) => setSel(e.target.checked ? approvable : [])} /></th>}
              <th>School</th><th>UDISE+</th><th>District / Block</th><th>Status</th><th>Last Saved</th><th>Submitted</th><th>Approved</th><th>Action</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={verifier ? 9 : 8} className="empty">No schools</td></tr>}
              {rows.map((r) => {
                const id = String(r.school._id);
                const action = r.canVerify ? 'Verify' : r.canEdit ? (r.status === 'Not Started' ? 'Start' : 'Continue') : 'View';
                return (
                  <tr key={id} className="clickable" onClick={() => navigate(`/data/${id}?year=${d.year}`)}>
                    {verifier && <td className="check-col" onClick={(e) => e.stopPropagation()}>
                      {r.canVerify && <input type="checkbox" aria-label={`Select ${r.school.name}`} checked={sel.includes(id)} onChange={(e) => setSel(e.target.checked ? [...sel, id] : sel.filter((x) => x !== id))} />}</td>}
                    <td><b>{r.school.name}</b>{r.status === 'Returned' && r.returnComment && <div className="muted small truncate">↩ {r.returnComment}</div>}</td>
                    <td className="mono">{r.school.udiseCode || '—'}</td>
                    <td>{r.school.district || '—'}{r.school.block ? ` / ${r.school.block}` : ''}</td>
                    <td><SubBadge status={r.status} />{r.hasApproved && r.status !== 'Approved' && <div className="muted small">has approved version</div>}</td>
                    <td className="nowrap">{r.updatedAt ? fmtDate(r.updatedAt) : '—'}</td>
                    <td className="nowrap">{r.submittedAt ? fmtDate(r.submittedAt) : '—'}{r.submittedBy && <div className="muted small">{r.submittedBy}</div>}</td>
                    <td className="nowrap">{r.approvedAt ? fmtDate(r.approvedAt) : '—'}</td>
                    <td><span className={`btn btn-sm ${action === 'Verify' ? 'btn-primary' : 'btn-light'}`}>{action}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {imp && (
        <Modal wide title={imp.bulk ? 'Some records were not approved' : 'Import ICT data from Excel'} onClose={() => setImp(null)}>
          {imp.bulk ? (
            <div className="form">
              <div className="table-wrap"><table className="table"><thead><tr><th>School</th><th>Reason</th></tr></thead>
                <tbody>{imp.bulk.map((x) => <tr key={x.school}><td>{x.name || x.school}</td><td>{x.message}</td></tr>)}</tbody></table></div>
              <div className="form-actions"><button className="btn btn-primary" onClick={() => setImp(null)}>OK</button></div>
            </div>
          ) : imp.result ? (
            <div className="form">
              <div className="import-summary">
                {user.role === 'admin' && <div><b>{imp.result.schoolsCreated}</b><span>schools added</span></div>}
                {user.role === 'admin' && <div><b>{imp.result.schoolsUpdated}</b><span>schools updated</span></div>}
                <div><b>{imp.result.drafts}</b><span>drafts saved</span></div>
                <div><b>{imp.result.submitted}</b><span>submitted</span></div>
                <div><b>{imp.result.inspections}</b><span>inspections</span></div>
                <div className={imp.result.skipped ? 'bad' : ''}><b>{imp.result.skipped}</b><span>skipped</span></div>
              </div>
              {imp.result.missingSheets?.length > 0 && <div className="alert alert-info">Sheets not found in the file (ignored): {imp.result.missingSheets.join(', ')}</div>}
              {imp.result.errors.length > 0 && (
                <>
                  <p className="muted small">{imp.result.totalMessages} message(s){imp.result.totalMessages > imp.result.errors.length ? ` (first ${imp.result.errors.length} shown)` : ''}. Drafts with problems can be corrected in the form before submitting.</p>
                  <div className="table-wrap import-errors"><table className="table"><thead><tr><th>Sheet</th><th>Row</th><th>UDISE</th><th>Message</th></tr></thead>
                    <tbody>{imp.result.errors.map((e, i) => <tr key={i}><td>{e.sheet}</td><td>{e.row || '—'}</td><td className="mono">{e.udise || '—'}</td><td>{e.message}</td></tr>)}</tbody></table></div>
                </>
              )}
              <div className="form-actions"><button className="btn btn-primary" onClick={() => setImp(null)}>Done</button></div>
            </div>
          ) : (
            <div className="form">
              <ol className="steps">
                <li>Download the template (same as the department's “School Data Collection Template”, with dropdowns).</li>
                <li>Fill one row per school (UDISE+ code in column A of every sheet). Use Internet / Staff sheets for multiple rows per school.</li>
                <li>Upload it here. Data is saved as a <b>Draft</b> for academic year <b>{d.year}</b>; records already Submitted/Approved are never overwritten.</li>
              </ol>
              <button type="button" className="btn btn-light btn-sm fit" disabled={busy === 'tpl'} onClick={() => dl('/reports/template', {}, 'ICT_Lab_School_Data_Collection_Template.xlsx', 'tpl')}><FileDown size={16} /> Download blank template</button>
              {user.role === 'admin' && <p className="muted small">As UT admin, rows in the “School Master” sheet also add new schools / update the official school master.</p>}
              <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setImp({ ...imp, file: e.target.files[0] })} />
              <label className="declare-check"><input type="checkbox" checked={!!imp.submit} onChange={(e) => setImp({ ...imp, submit: e.target.checked })} />
                <span>Submit for verification the schools whose data passes every check</span></label>
              {imp.error && <div className="alert alert-error">{imp.error}</div>}
              <div className="form-actions">
                <button className="btn btn-light" onClick={() => setImp(null)}>Cancel</button>
                <button className="btn btn-primary" disabled={!imp.file || imp.busy} onClick={runImport}>{imp.busy ? 'Importing… (large files take a minute)' : 'Import'}</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
