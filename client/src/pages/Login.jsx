import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Lock, Eye, EyeOff } from 'lucide-react';
import { Emblem, DeptLogo } from '../components/GovBrand';
import { useAuth, homeFor } from '../context/AuthContext';
import { errMsg } from '../api/client';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const u = await login(username, password);
      navigate(homeFor(u), { replace: true });
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="gov-head">
          <Emblem className="emblem-lg" />
          <div>
            <div className="gov-dept">Samagra Shiksha</div>
            <div className="gov-sub">Education Department<br />UT Administration of Dadra &amp; Nagar Haveli and Daman &amp; Diu</div>
          </div>
          <DeptLogo className="login-dept" />
        </div>
        <h1>ICT Lab Management<br />&amp; Monitoring System</h1>
        <ul>
          <li>Verified school-wise record of ICT labs, computers, Smart TV/IFP, internet and staff</li>
          <li>Inspections, repair tracking and lab complaints in one place</li>
          <li>UT, district and block dashboards with Excel/PDF reports</li>
        </ul>
      </div>
      <div className="login-card-wrap">
        <form className="login-card" onSubmit={submit}>
          <h2>Sign in</h2>
          <p className="muted">Use the credentials provided by the admin.</p>
          {error && <div className="alert alert-error">{error}</div>}
          {!error && params.get('expired') && <div className="alert alert-info">Your session has ended. Please log in again.</div>}
          <label className="field"><span>Username</span>
            <div className="input-icon"><User size={18} />
              <input autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
            </div>
          </label>
          <label className="field"><span>Password</span>
            <div className="input-icon"><Lock size={18} />
              <input required type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              <button type="button" className="icon-btn eye" onClick={() => setShow(!show)} aria-label="Show password">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
          </label>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Login'}</button>
        </form>
      </div>
    </div>
  );
}
