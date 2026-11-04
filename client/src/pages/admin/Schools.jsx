import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Upload, FileDown } from 'lucide-react';
import { parseCsv, rowsToSchools, SCHOOL_TEMPLATE } from '../../components/csv';
import api, { errMsg } from '../../api/client';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';

const EMPTY = { name: '', udiseCode: '', block: '', address: '', principalName: '', contactNumber: '', isActive: true };

export default function Schools() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [imp, setImp] = useState(null); // { rows, error, result, busy }

  const load = () => api.get('/schools').then((r) => setRows(r.data)).catch((e) => toast(errMsg(e), 'error'));
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      if (edit._id) await api.put(`/schools/${edit._id}`, edit); else await api.post('/schools', edit);
      toast(edit._id ? 'School updated' : 'School added');
      setEdit(null); load();
    } catch (e2) { setErr(errMsg(e2)); }
  };
  const remove = async (s) => {
    if (!window.confirm(`Delete ${s.name}?`)) return;
    try { await api.delete(`/schools/${s._id}`); toast('School deleted'); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  const readCsv = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { setImp({ rows: rowsToSchools(parseCsv(String(reader.result))) }); }
      catch (e) { setImp({ error: e.message }); }
    };
    reader.readAsText(file);
  };
  const runImport = async () => {
    setImp({ ...imp, busy: true });
    try {
      const { data } = await api.post('/schools/bulk', { schools: imp.rows });
      setImp({ result: data }); load();
    } catch (e) { setImp({ ...imp, busy: false, error: errMsg(e) }); }
  };
  const template = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([SCHOOL_TEMPLATE], { type: 'text/csv' })), download: 'schools-template.csv' });
    a.click(); URL.revokeObjectURL(a.href);
  };

  const ql = q.toLowerCase();
  const list = rows.filter((s) => !q || [s.name, s.udiseCode, s.block].some((v) => v?.toLowerCase().includes(ql)));
  const F = (k, label, props = {}) => (
    <label className="field"><span>{label}</span>
      <input value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} {...props} /></label>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>School Management</h1><p className="muted">{rows.length} schools registered</p></div>
        <div className="head-actions">
          <button className="btn btn-light" onClick={() => setImp({})}><Upload size={18} /> Import CSV</button>
          <button className="btn btn-primary" onClick={() => { setErr(''); setEdit({ ...EMPTY }); }}><Plus size={18} /> Add School</button>
        </div>
      </div>
      <section className="card">
        <div className="search mb"><Search size={18} /><input placeholder="Search by name, UDISE code or block" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>School Name</th><th>UDISE Code</th><th>Block</th><th>Principal</th><th>Teachers</th><th>Complaints</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={8} className="empty">No schools found</td></tr>}
              {list.map((s) => (
                <tr key={s._id}>
                  <td><b>{s.name}</b></td><td className="mono">{s.udiseCode || <span className="muted">Not added</span>}</td><td>{s.block || '—'}</td>
                  <td>{s.principalName || '—'}</td><td>{s.teacherCount}</td><td>{s.complaintCount}</td>
                  <td><span className={`badge ${s.isActive ? 'badge-green' : 'badge-gray'}`}>{s.isActive ? 'Active' : 'Inactive'}</span></td>
                  <td className="actions">
                    <button className="icon-btn" aria-label="Edit" onClick={() => { setErr(''); setEdit({ ...s }); }}><Pencil size={17} /></button>
                    <button className="icon-btn danger" aria-label="Delete" onClick={() => remove(s)}><Trash2 size={17} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {edit && (
        <Modal title={edit._id ? 'Edit School' : 'Add School'} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={save}>
            {err && <div className="alert alert-error">{err}</div>}
            <div className="form-row">{F('name', 'School name *', { required: true })}{F('udiseCode', 'UDISE code (11 digits, optional)', { pattern: '\\d{11}', inputMode: 'numeric', title: '11 digit UDISE code' })}</div>
            <div className="form-row">{F('block', 'Block')}{F('principalName', 'Principal name')}</div>
            <div className="form-row">{F('contactNumber', 'Contact number')}
              <label className="field"><span>Status</span>
                <select value={edit.isActive ? '1' : '0'} onChange={(e) => setEdit({ ...edit, isActive: e.target.value === '1' })}>
                  <option value="1">Active</option><option value="0">Inactive</option></select></label>
            </div>
            {F('address', 'Address')}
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
              <p className="muted">Upload a CSV (save from Excel as “CSV UTF-8”). Required column: <b>School Name</b>. Optional: UDISE Code, Block, Principal Name, Contact Number, Address. Existing schools (same UDISE code, or same name when UDISE is blank) are updated.</p>
              <button type="button" className="btn btn-light btn-sm fit" onClick={template}><FileDown size={16} /> Download template</button>
              <input type="file" accept=".csv,text/csv" onChange={(e) => readCsv(e.target.files[0])} />
              {imp.error && <div className="alert alert-error">{imp.error}</div>}
              {imp.rows && <div className="alert alert-info">{imp.rows.length} schools found in file. First: <b>{imp.rows[0]?.name}</b>{imp.rows[0]?.udiseCode ? ` (${imp.rows[0].udiseCode})` : ""}</div>}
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
