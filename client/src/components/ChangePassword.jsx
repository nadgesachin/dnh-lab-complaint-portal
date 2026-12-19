import { useState } from 'react';
import Modal from './Modal';
import { errMsg } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function ChangePassword({ onClose }) {
  const toast = useToast();
  const { changePassword } = useAuth();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword.length < 8) return setErr('New password must be at least 8 characters');
    if (!/[a-z]/i.test(f.newPassword) || !/\d/.test(f.newPassword)) return setErr('New password must contain both letters and numbers');
    if (f.newPassword !== f.confirm) return setErr('New passwords do not match');
    setBusy(true); setErr('');
    try {
      await changePassword(f.currentPassword, f.newPassword);
      toast('Password changed');
      onClose();
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };

  return (
    <Modal title="Change Password" onClose={onClose}>
      <form onSubmit={submit} className="form">
        {err && <div className="alert alert-error">{err}</div>}
        {[['currentPassword', 'Current password'], ['newPassword', 'New password (min 8 characters, letters + numbers)'], ['confirm', 'Confirm new password']].map(([k, l]) => (
          <label key={k} className="field"><span>{l}</span>
            <input type="password" required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          </label>
        ))}
        <div className="form-actions">
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Update Password'}</button>
        </div>
      </form>
    </Modal>
  );
}
