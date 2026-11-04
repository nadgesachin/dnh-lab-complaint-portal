import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Copy } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { fmtDateTime } from '../../components/format';

// Readable temporary password, e.g. 'dnh-k7m4q2xp'
const genPassword = () => 'dnh-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

const EMPTY = { name: '', username: '', password: '', phone: '', email: '', school: '', isActive: true };

export default function Teachers() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [schools, setSchools] = useState([]);
  const [q, setQ] = useState('');
  const [schoolF, setSchoolF] = useState('');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [issued, setIssued] = useState(null);

  const load = () => api.get('/teachers').then((r) => setRows(r.data)).catch((e) => toast(errMsg(e), 'error'));
  useEffect(() => { load(); api.get('/schools').then((r) => setSchools(r.data)).catch(() => {}); }, []); // eslint-disable-line

  const save = async (e) => {
    e.preventDefault(); setErr('');
    const body = { ...edit, school: edit.school?._id || edit.school };
    if (edit._id && !body.password) delete body.password;
    try {
      if (edit._id) await api.put(`/teachers/${edit._id}`, body); else await api.post('/teachers', body);
      toast(edit._id ? 'Teacher updated' : `Login created for ${edit.username}`);
      if (body.password) setIssued({ name: edit.name, username: edit.username.toLowerCase(), password: body.password });
      setEdit(null); load();
    } catch (e2) { setErr(errMsg(e2)); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete teacher ${t.name}?`)) return;
    try { await api.delete(`/teachers/${t._id}`); toast('Teacher deleted'); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  const ql = q.toLowerCase();
  const list = rows.filter((t) => (!schoolF || t.school?._id === schoolF) &&
    (!q || [t.name, t.username, t.phone].some((v) => v?.toLowerCase().includes(ql))));
  const F = (k, label, props = {}) => (
    <label className="field"><span>{label}</span>
      <input value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} {...props} /></label>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Teacher Management</h1><p className="muted">Create logins and assign teachers to schools</p></div>
        <button className="btn btn-primary" onClick={() => { setErr(''); setEdit({ ...EMPTY, password: genPassword() }); }}><Plus size={18} /> Add Teacher</button>
      </div>
      <section className="card">
        <div className="filters-inline mb">
          <div className="search"><Search size={18} /><input placeholder="Search by name, username or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select value={schoolF} onChange={(e) => setSchoolF(e.target.value)} aria-label="Filter by school">
            <option value="">All schools</option>
            {schools.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Username</th><th>School</th><th>Phone</th><th>Last Login</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={7} className="empty">No teachers found</td></tr>}
              {list.map((t) => (
                <tr key={t._id}>
                  <td><b>{t.name}</b></td><td className="mono">{t.username}</td><td>{t.school?.name || '—'}</td><td>{t.phone || '—'}</td>
                  <td className="nowrap">{t.lastLoginAt ? fmtDateTime(t.lastLoginAt) : <span className="muted">Never</span>}</td>
                  <td><span className={`badge ${t.isActive ? 'badge-green' : 'badge-gray'}`}>{t.isActive ? 'Active' : 'Disabled'}</span></td>
                  <td className="actions">
                    <button className="icon-btn" aria-label="Edit" onClick={() => { setErr(''); setEdit({ ...t, password: '', school: t.school?._id || '' }); }}><Pencil size={17} /></button>
                    <button className="icon-btn danger" aria-label="Delete" onClick={() => remove(t)}><Trash2 size={17} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {edit && (
        <Modal title={edit._id ? 'Edit Teacher' : 'Add Teacher'} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={save}>
            {err && <div className="alert alert-error">{err}</div>}
            <div className="form-row">{F('name', 'Full name *', { required: true })}
              <label className="field"><span>School *</span>
                <select required value={edit.school} onChange={(e) => setEdit({ ...edit, school: e.target.value })}>
                  <option value="">Select school</option>
                  {schools.filter((s) => s.isActive || s._id === edit.school).map((s) => <option key={s._id} value={s._id}>{s.name}{s.udiseCode ? ` (${s.udiseCode})` : ''}</option>)}
                </select></label>
            </div>
            <div className="form-row">{F('username', 'Login username *', { required: true, autoComplete: 'off' })}
              <label className="field"><span>{edit._id ? 'Reset password (leave blank to keep)' : 'Temporary password *'}</span>
                <div className="input-btn">
                  <input type="text" value={edit.password || ''} required={!edit._id} minLength={8} autoComplete="new-password" onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
                  <button type="button" className="btn btn-light btn-sm" onClick={() => setEdit({ ...edit, password: genPassword() })}>Generate</button>
                </div></label></div>
            <div className="form-row">{F('phone', 'Phone')}{F('email', 'Email', { type: 'email' })}</div>
            <label className="field"><span>Account status</span>
              <select value={edit.isActive ? '1' : '0'} onChange={(e) => setEdit({ ...edit, isActive: e.target.value === '1' })}>
                <option value="1">Active</option><option value="0">Disabled</option></select></label>
            <p className="muted small">The teacher will be asked to set their own password at first login.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-light" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn btn-primary">Save</button>
            </div>
          </form>
        </Modal>
      )}

      {issued && (
        <Modal title="Share these login details" onClose={() => setIssued(null)}
          footer={<button className="btn btn-primary" onClick={() => setIssued(null)}>Done</button>}>
          <p>Give these details to <b>{issued.name}</b>. This password is shown only once.</p>
          <div className="cred-box">
            <div>Portal: <b>{window.location.origin}</b></div>
            <div>Username: <b className="mono">{issued.username}</b></div>
            <div>Password: <b className="mono">{issued.password}</b></div>
          </div>
          <button className="btn btn-light" onClick={() => {
            navigator.clipboard?.writeText(`DNH Computer Lab Complaint Portal\n${window.location.origin}\nUsername: ${issued.username}\nPassword: ${issued.password}\n(You will be asked to set your own password at first login)`)
              .then(() => toast('Copied — paste it in WhatsApp/SMS'));
          }}><Copy size={16} /> Copy message</button>
        </Modal>
      )}
    </div>
  );
}
