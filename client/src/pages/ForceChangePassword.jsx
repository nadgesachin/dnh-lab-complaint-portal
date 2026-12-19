import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth, homeFor } from '../context/AuthContext';
import { errMsg } from '../api/client';

export default function ForceChangePassword() {
  const { user, loading, changePassword, logout } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.mustChangePassword) return <Navigate to={homeFor(user)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (f.next.length < 8) return setErr('New password must be at least 8 characters');
    if (!/[a-z]/i.test(f.next) || !/\d/.test(f.next)) return setErr('New password must contain both letters and numbers');
    if (f.next !== f.confirm) return setErr('New passwords do not match');
    setBusy(true); setErr('');
    try { navigate(homeFor(await changePassword(f.current, f.next)), { replace: true }); }
    catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };

  return (
    <div className="fullpage-msg">
      <form className="card login-card" onSubmit={submit}>
        <ShieldCheck size={40} className="accent" />
        <h2>Set your own password</h2>
        <p className="muted">Welcome, {user.name}. For security, please replace the password given by the admin before continuing.</p>
        {err && <div className="alert alert-error">{err}</div>}
        {[['current', 'Password given by admin'], ['next', 'New password (min 8 characters, letters + numbers)'], ['confirm', 'Confirm new password']].map(([k, l]) => (
          <label key={k} className="field"><span>{l}</span>
            <input type="password" required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
              autoComplete={k === 'current' ? 'current-password' : 'new-password'} /></label>
        ))}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Save & Continue'}</button>
        <button type="button" className="btn btn-light btn-block" onClick={() => { logout(); navigate('/login'); }}>Logout</button>
      </form>
    </div>
  );
}
