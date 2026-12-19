import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Monitor, Tv, CheckCircle2 } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { fmtDate } from '../../components/format';

const EMPTY = { computersTotal: '', computersWorking: '', computersIssues: '', tvTotal: '', tvWorking: '', tvIssues: '', extraComponents: '', remark: '' };
const n = (v) => (v === '' || v == null ? 0 : Number(v));
const bad = (v) => v !== '' && (!/^\d+$/.test(String(v)) || Number(v) > 10000);

// Teacher: lab status of computers + Smart TVs for own school. "Not working" = total - working (auto).
export default function LabStatusForm() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const load = () => {
    setError('');
    api.get('/lab-status/mine').then((r) => {
      setD(r.data);
      if (r.data.entry) setF(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, r.data.entry[k] ?? ''])));
    }).catch((e) => setError(errMsg(e)));
  };
  useEffect(load, []);
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading…</div>;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cNot = n(f.computersTotal) - n(f.computersWorking);
  const tNot = n(f.tvTotal) - n(f.tvWorking);

  const check = () => {
    if (['computersTotal', 'computersWorking', 'tvTotal', 'tvWorking'].some((k) => bad(f[k]))) return 'Please enter whole numbers only (0 or more)';
    if (f.computersTotal === '' || f.tvTotal === '') return 'Please enter the total number of computers and Smart TVs (write 0 if none)';
    if (cNot < 0) return 'Working computers cannot be more than the total computers';
    if (tNot < 0) return 'Working Smart TVs cannot be more than the total Smart TVs';
    if (cNot > 0 && !f.computersIssues.trim()) return 'Please write the issues in the computers that are not working';
    if (tNot > 0 && !f.tvIssues.trim()) return 'Please write the issues in the Smart TVs that are not working';
    return '';
  };
  const submit = async (e) => {
    e.preventDefault();
    const msg = check();
    setFormErr(msg);
    if (msg) return;
    setSaving(true);
    try {
      const body = { ...f, computersTotal: n(f.computersTotal), computersWorking: n(f.computersWorking), computersNotWorking: cNot,
        tvTotal: n(f.tvTotal), tvWorking: n(f.tvWorking), tvNotWorking: tNot,
        computersIssues: cNot > 0 ? f.computersIssues : '', tvIssues: tNot > 0 ? f.tvIssues : '' };
      const r = await api.put('/lab-status/mine', body);
      setD({ ...d, entry: r.data.entry });
      toast(d.entry ? 'Lab status updated' : 'Lab status submitted. Thank you!', 'success');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) { setFormErr(errMsg(err)); } finally { setSaving(false); }
  };

  const num = (k, label) => (
    <label className="field"><span>{label} *</span>
      <input type="number" inputMode="numeric" min="0" step="1" value={f[k]} onChange={set(k)} placeholder="0" /></label>
  );

  return (
    <div className="page">
      <div className="page-head"><div><h1>Lab Status: Computers &amp; Smart TV</h1>
        <p className="muted">Fill the current number of computers and Smart TVs in your school. You can edit it later.</p></div></div>

      {d.entry && (
        <div className="alert alert-success"><CheckCircle2 size={18} /> Submitted. Last updated {fmtDate(d.entry.updatedAt)}{d.entry.updatedBy ? ` by ${d.entry.updatedBy}` : ''}. You can change it below and save again.</div>
      )}

      <form className="form" onSubmit={submit} noValidate>
        <section className="card form">
          <div className="form-row">
            <label className="field"><span>UDISE Code</span><input value={d.school.udiseCode || '—'} disabled /></label>
            <label className="field"><span>School Name</span><input value={d.school.name} disabled /></label>
          </div>
        </section>

        <section className="card form">
          <h3 className="inline-ic"><Monitor size={20} /> Computers</h3>
          <div className="form-row">
            {num('computersTotal', 'No. of Computers')}
            {num('computersWorking', 'No. of Computers working')}
          </div>
          <p className={`small ${cNot < 0 ? 'text-danger' : 'muted'}`}>No. of Computers not working: <b>{cNot < 0 ? 'check numbers' : cNot}</b></p>
          {cNot > 0 && (
            <label className="field"><span>Issues in not working computers *</span>
              <textarea rows={3} maxLength={1000} value={f.computersIssues} onChange={set('computersIssues')} placeholder="e.g. 2 not starting (SMPS), 1 monitor broken" /></label>
          )}
        </section>

        <section className="card form">
          <h3 className="inline-ic"><Tv size={20} /> Smart TV</h3>
          <div className="form-row">
            {num('tvTotal', 'No. of Smart TV')}
            {num('tvWorking', 'No. of Smart TV working')}
          </div>
          <p className={`small ${tNot < 0 ? 'text-danger' : 'muted'}`}>No. of Smart TV not working: <b>{tNot < 0 ? 'check numbers' : tNot}</b></p>
          {tNot > 0 && (
            <label className="field"><span>Issues in not working Smart TVs *</span>
              <textarea rows={3} maxLength={1000} value={f.tvIssues} onChange={set('tvIssues')} placeholder="e.g. no display, remote missing" /></label>
          )}
        </section>

        <section className="card form">
          <label className="field"><span>Extra Components <em>(optional)</em></span>
            <textarea rows={2} maxLength={1000} value={f.extraComponents} onChange={set('extraComponents')} placeholder="e.g. 1 printer, 2 UPS, 1 projector" /></label>
          <label className="field"><span>Remark <em>(optional)</em></span>
            <textarea rows={2} maxLength={1000} value={f.remark} onChange={set('remark')} /></label>
        </section>

        {formErr && <div className="alert alert-error">{formErr}</div>}
        <div className="form-actions">
          <Link to="/teacher" className="btn btn-light">Back</Link>
          <button className="btn btn-primary btn-lg" disabled={saving}>{saving ? 'Saving…' : d.entry ? 'Update' : 'Submit'}</button>
        </div>
      </form>
    </div>
  );
}
