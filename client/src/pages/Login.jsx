import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Lock, Eye, EyeOff, MonitorCheck, Wrench, FileBarChart2, ShieldCheck } from 'lucide-react';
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
      <div className="tricolor-bar" aria-hidden="true" />
      <div className="login-hero">
        <div className="gov-head">
          <Emblem className="emblem-lg" />
          <div>
            <div className="gov-dept">Samagra Shiksha</div>
            <div className="gov-sub">Education Department<br />UT Administration of Dadra &amp; Nagar Haveli and Daman &amp; Diu</div>
          </div>
          <DeptLogo className="login-dept" />
        </div>
        <div className="login-badge"><ShieldCheck size={15} /> Official Government Portal</div>
        <h1>ICT Lab &amp; Smart TV<br />Management Portal</h1>
        <p className="login-lead">Unified monitoring, school data verification, and complaint resolution for government schools across DNH &amp; DD.</p>
        <div className="login-features">
          <div><MonitorCheck size={18} /><span>Verified school-wise ICT labs, computers, Smart TV/IFP &amp; internet inventory</span></div>
          <div><Wrench size={18} /><span>Real-time lab complaints, inspection tracking &amp; repair resolution</span></div>
          <div><FileBarChart2 size={18} /><span>UT, district &amp; block analytics with one-click Excel/PDF reports</span></div>
        </div>
      </div>
      <div className="login-card-wrap">
        <form className="login-card" onSubmit={submit}>
          <div className="login-card-head">
            <span className="login-pill">Authorized Access</span>
            <h2>Sign in to Portal</h2>
            <p className="muted">Enter the credentials provided by the UT Admin.</p>
          </div>
          {error && <div className="alert alert-error">{error}</div>}
          {!error && params.get('expired') && <div className="alert alert-info">Your session has ended. Please log in again.</div>}
          <label className="field"><span>Username</span>
            <div className="input-icon"><User size={18} />
              <input autoFocus required placeholder="Enter username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
            </div>
          </label>
          <label className="field"><span>Password</span>
            <div className="input-icon"><Lock size={18} />
              <input required placeholder="Enter password" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              <button type="button" className="icon-btn eye" onClick={() => setShow(!show)} aria-label="Show password">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
            </div>
          </label>
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</button>
          <div className="login-foot muted small">UT Administration of DNH &amp; DD · Samagra Shiksha</div>
        </form>
      </div>
    </div>
  );
}
