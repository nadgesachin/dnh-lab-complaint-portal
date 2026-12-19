import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import Modal from '../../components/Modal';
import ExcelTools from '../../components/ExcelTools';
import { useToast } from '../../context/ToastContext';

export default function Components() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');

  const load = () => api.get('/components?all=1').then((r) => setRows(r.data)).catch((e) => toast(errMsg(e), 'error'));
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      if (edit._id) await api.put(`/components/${edit._id}`, edit); else await api.post('/components', edit);
      toast(edit._id ? 'Component updated' : 'Component added');
      setEdit(null); load();
    } catch (e2) { setErr(errMsg(e2)); }
  };
  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.name}?`)) return;
    try { await api.delete(`/components/${c._id}`); toast('Component deleted'); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Lab Components</h1><p className="muted">Equipment types teachers can raise complaints for</p></div>
        <div className="head-actions">
          <ExcelTools exportUrl="/components/export" exportName="lab-components.xlsx" importUrl="/components/import" what="components" onImported={load} />
          <button className="btn btn-primary" onClick={() => { setErr(''); setEdit({ name: '', description: '', isActive: true }); }}><Plus size={18} /> Add Component</button>
        </div>
      </div>
      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Component</th><th>Description</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={4} className="empty">No components yet</td></tr>}
              {rows.map((c) => (
                <tr key={c._id}>
                  <td><b>{c.name}</b></td><td>{c.description || '—'}</td>
                  <td><span className={`badge ${c.isActive ? 'badge-green' : 'badge-gray'}`}>{c.isActive ? 'Active' : 'Inactive'}</span></td>
                  <td className="actions">
                    <button className="icon-btn" aria-label="Edit" onClick={() => { setErr(''); setEdit({ ...c }); }}><Pencil size={17} /></button>
                    <button className="icon-btn danger" aria-label="Delete" onClick={() => remove(c)}><Trash2 size={17} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {edit && (
        <Modal title={edit._id ? 'Edit Component' : 'Add Component'} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={save}>
            {err && <div className="alert alert-error">{err}</div>}
            <label className="field"><span>Name *</span><input required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label className="field"><span>Description</span><input value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
            <label className="field"><span>Status</span>
              <select value={edit.isActive ? '1' : '0'} onChange={(e) => setEdit({ ...edit, isActive: e.target.value === '1' })}>
                <option value="1">Active</option><option value="0">Inactive</option></select></label>
            <div className="form-actions">
              <button type="button" className="btn btn-light" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn btn-primary">Save</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
