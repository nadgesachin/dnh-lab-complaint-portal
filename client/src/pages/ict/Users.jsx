import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Pencil, Trash2, Search, Copy } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import Modal from '../../components/Modal';
import ExcelTools from '../../components/ExcelTools';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { fmtDateTime } from '../../components/format';
import { useMeta, blocksFor } from '../../ict/meta';
import { Select, ROLE_LABEL } from '../../ict/ui';

// Readable temporary password, e.g. 'dnh-k7m4q2xp'
const genPassword = () => 'dnh-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const EMPTY = { name: '', username: '', password: '', role: 'teacher', designation: '', phone: '', email: '', school: '', district: '', block: '', isActive: true };
const ROLE_HELP = {
  admin: 'Full access: users, masters, all schools, approvals, exports and audit log.',
  operator: 'Enters/updates data for schools in the assigned district (and block), submits, and verifies submissions made by schools.',
  teacher: 'Enters own school\'s ICT data, inspections and lab complaints.',
  viewer: 'Read-only: dashboard, school profiles and reports.',
  auditor: 'Read-only: records, inspections, evidence and the full change history (audit log).',
};

export default function Users() {
  const toast = useToast();
  const { user: me } = useAuth();
  const meta = useMeta();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [schools, setSchools] = useState([]);
  const [q, setQ] = useState('');
  const [roleF, setRoleF] = useState('');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const [issued, setIssued] = useState(null);

  const [params, setParams] = useSearchParams();
  // Quick action from the admin home: /users?new=1 opens the "Add User" form
  useEffect(() => {
    if (params.get('new') !== '1') return;
    setEdit({ ...EMPTY, password: genPassword() });
    const p = new URLSearchParams(params); p.delete('new'); setParams(p, { replace: true });
  }, []); // eslint-disable-line
  const load = () => { setError(''); api.get('/users').then((r) => setRows(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(() => { load(); api.get('/schools').then((r) => setSchools(r.data)).catch(() => {}); }, []);

  const save = async (e) => {
    e.preventDefault(); setErr('');
    const body = { ...edit, school: edit.school?._id || edit.school || undefined };
    if (edit._id && !body.password) delete body.password;
    try {
      if (edit._id) await api.put(`/users/${edit._id}`, body); else await api.post('/users', body);
      toast(edit._id ? 'User updated' : `Login created for ${edit.username}`);
      if (body.password) setIssued({ name: edit.name, username: edit.username.toLowerCase(), password: body.password });
      setEdit(null); load();
    } catch (e2) { setErr(errMsg(e2)); }
  };
  const remove = async (u) => {
    if (!window.confirm(`Delete login ${u.username} (${u.name})?`)) return;
    try { await api.delete(`/users/${u._id}`); toast('User deleted'); load(); } catch (e) { toast(errMsg(e), 'error'); }
  };

  if (error) return <LoadError message={error} onRetry={load} />;
  const ql = q.toLowerCase();
  const list = (rows || []).filter((u) => (!roleF || u.role === roleF) && (!q || [u.name, u.username, u.phone, u.school?.name].some((v) => v?.toLowerCase().includes(ql))));
  const counts = (rows || []).reduce((m, u) => ({ ...m, [u.role]: (m[u.role] || 0) + 1 }), {});
  const F = (k, label, props = {}) => (
    <label className="field"><span>{label}</span><input value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} {...props} /></label>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Users & Roles</h1><p className="muted">Create logins and control who can see and change what</p></div>
        <div className="head-actions">
          <ExcelTools exportUrl="/users/export" exportName="users.xlsx" importUrl="/users/import" what="users" onImported={load} />
          <button className="btn btn-primary" onClick={() => { setErr(''); setEdit({ ...EMPTY, password: genPassword() }); }}><Plus size={18} /> Add User</button>
        </div>
      </div>
      <div className="status-tabs">
        <button className={`chip ${!roleF ? 'active' : ''}`} onClick={() => setRoleF('')}>All <b>{rows?.length || 0}</b></button>
        {Object.keys(ROLE_LABEL).map((r) => <button key={r} className={`chip ${roleF === r ? 'active' : ''}`} onClick={() => setRoleF(r)}>{ROLE_LABEL[r]} <b>{counts[r] || 0}</b></button>)}
      </div>
      <section className="card">
        <div className="search mb"><Search size={18} /><input placeholder="Search name, username, phone or school" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>School / Area</th><th>Phone</th><th>Last Login</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {!rows && <tr><td colSpan={8} className="empty">Loading…</td></tr>}
              {rows && list.length === 0 && <tr><td colSpan={8} className="empty">No users found</td></tr>}
              {list.map((u) => (
                <tr key={u._id}>
                  <td><b>{u.name}</b>{u.designation && <div className="muted small">{u.designation}</div>}</td>
                  <td className="mono">{u.username}</td>
                  <td>{ROLE_LABEL[u.role]}</td>
                  <td>{u.role === 'teacher' ? u.school?.name || '—' : u.role === 'operator' ? `${u.district || '—'}${u.block ? ` / ${u.block}` : ' (all blocks)'}` : 'All schools'}</td>
                  <td>{u.phone || '—'}</td>
                  <td className="nowrap">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : <span className="muted">Never</span>}</td>
                  <td><span className={`badge ${u.isActive ? 'badge-green' : 'badge-gray'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                  <td className="actions">
                    <button className="icon-btn" aria-label="Edit" onClick={() => { setErr(''); setEdit({ ...EMPTY, ...u, password: '', school: u.school?._id || '', district: u.district || '', block: u.block || '' }); }}><Pencil size={17} /></button>
                    {String(u._id) !== String(me.id) && <button className="icon-btn danger" aria-label="Delete" onClick={() => remove(u)}><Trash2 size={17} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {edit && meta && (
        <Modal title={edit._id ? 'Edit User' : 'Add User'} onClose={() => setEdit(null)}>
          <form className="form" onSubmit={save}>
            {err && <div className="alert alert-error">{err}</div>}
            <label className="field"><span>Role *</span>
              <Select required value={edit.role} onChange={(v) => setEdit({ ...edit, role: v })} options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} disabled={String(edit._id) === String(me.id)} /></label>
            <p className="muted small">{ROLE_HELP[edit.role]}</p>
            <div className="form-row">{F('name', 'Full name *', { required: true })}{F('designation', 'Designation')}</div>
            {edit.role === 'teacher' && (
              <label className="field"><span>School *</span>
                <Select required value={edit.school} onChange={(v) => setEdit({ ...edit, school: v })} placeholder="Select school"
                  options={schools.filter((s) => s.isActive || s._id === edit.school).map((s) => ({ value: s._id, label: `${s.name}${s.udiseCode ? ` (${s.udiseCode})` : ''}` }))} /></label>
            )}
            {edit.role === 'operator' && (
              <div className="form-row">
                <label className="field"><span>District *</span><Select required value={edit.district} onChange={(v) => setEdit({ ...edit, district: v, block: '' })} options={meta.enums.district} /></label>
                <label className="field"><span>Block (empty = whole district)</span><Select value={edit.block} onChange={(v) => setEdit({ ...edit, block: v })} options={blocksFor(meta, edit.district)} placeholder="All blocks" /></label>
              </div>
            )}
            <div className="form-row">{F('username', 'Login username *', { required: true, autoComplete: 'off' })}
              <label className="field"><span>{edit._id ? 'Reset password (leave blank to keep)' : 'Temporary password *'}</span>
                <div className="input-btn">
                  <input type="text" value={edit.password || ''} required={!edit._id} minLength={8} autoComplete="new-password" onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
                  <button type="button" className="btn btn-light btn-sm" onClick={() => setEdit({ ...edit, password: genPassword() })}>Generate</button>
                </div></label></div>
            <div className="form-row">{F('phone', 'Mobile', { inputMode: 'numeric', pattern: '[6-9]\\d{9}', title: '10-digit mobile number' })}{F('email', 'Email', { type: 'email' })}</div>
            {String(edit._id) !== String(me.id) && (
              <label className="field"><span>Account status</span>
                <select value={edit.isActive ? '1' : '0'} onChange={(e) => setEdit({ ...edit, isActive: e.target.value === '1' })}>
                  <option value="1">Active</option><option value="0">Disabled</option></select></label>
            )}
            <p className="muted small">The user will be asked to set their own password at first login.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-light" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn btn-primary">Save</button>
            </div>
          </form>
        </Modal>
      )}

      {issued && (
        <Modal title="Share these login details" onClose={() => setIssued(null)} footer={<button className="btn btn-primary" onClick={() => setIssued(null)}>Done</button>}>
          <p>Give these details to <b>{issued.name}</b>. This password is shown only once.</p>
          <div className="cred-box">
            <div>Portal: <b>{window.location.origin}</b></div>
            <div>Username: <b className="mono">{issued.username}</b></div>
            <div>Password: <b className="mono">{issued.password}</b></div>
          </div>
          <button className="btn btn-light" onClick={() => {
            navigator.clipboard?.writeText(`DNH ICT Lab Portal\n${window.location.origin}\nUsername: ${issued.username}\nPassword: ${issued.password}\n(You will be asked to set your own password at first login)`)
              .then(() => toast('Copied — paste it in WhatsApp/SMS'));
          }}><Copy size={16} /> Copy message</button>
        </Modal>
      )}
    </div>
  );
}
