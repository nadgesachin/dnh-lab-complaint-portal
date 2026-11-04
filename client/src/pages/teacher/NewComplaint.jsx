import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, X, CheckCircle2 } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import compressImage from '../../components/compressImage';

export default function NewComplaint() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [components, setComponents] = useState([]);
  const [component, setComponent] = useState('');
  const [systemNumber, setSystemNumber] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => { api.get('/components').then((r) => setComponents(r.data)).catch((e) => setErr(errMsg(e))); }, []);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pickFile = async (raw) => {
    if (!raw) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(raw.type)) return setErr('Please choose a JPG, PNG or WEBP image');
    if (raw.size > 25 * 1024 * 1024) return setErr('Image is too large (max 25 MB)');
    setErr('');
    const f = await compressImage(raw);
    if (f.size > 5 * 1024 * 1024) return setErr('Image is still over 5 MB after compression. Please choose a smaller photo.');
    setFile(f); setPreview(URL.createObjectURL(f));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!description.trim()) return setErr('Please describe the problem');
    setErr(''); setBusy(true);
    const fd = new FormData();
    fd.append('component', component);
    fd.append('systemNumber', systemNumber);
    fd.append('description', description.trim());
    if (file) fd.append('image', file);
    try {
      const { data } = await api.post('/complaints', fd);
      setDone(data);
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };

  if (done) return (
    <div className="page">
      <div className="card success-card">
        <CheckCircle2 size={56} />
        <h2>Complaint registered</h2>
        <p>Your complaint ID is</p>
        <div className="big-id">{done.complaintId}</div>
        <p className="muted">Keep this ID for reference. You can track the status under “My Complaints”.</p>
        <div className="form-actions center">
          <button className="btn btn-light" onClick={() => { setDone(null); setComponent(''); setSystemNumber(''); setDescription(''); setFile(null); setPreview(''); }}>Register another</button>
          <button className="btn btn-primary" onClick={() => navigate('/teacher/complaints')}>View My Complaints</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="page">
      <div className="page-head"><div><h1>Register New Complaint</h1><p className="muted">{user.school?.name}</p></div></div>
      <form className="card form narrow" onSubmit={submit}>
        {err && <div className="alert alert-error">{err}</div>}
        <label className="field"><span>Faulty component *</span>
          <select required value={component} onChange={(e) => setComponent(e.target.value)}>
            <option value="">Select the equipment</option>
            {components.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select></label>
        <label className="field"><span>System / asset number <em>(optional)</em></span>
          <input value={systemNumber} onChange={(e) => setSystemNumber(e.target.value)} placeholder="e.g. PC-07 or serial number" /></label>
        <label className="field"><span>Describe the problem *</span>
          <textarea required rows={5} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Computer does not start, power light is off since Monday." />
          <small className="muted right">{description.length}/1000</small></label>

        <div className="field"><span>Photo of the faulty equipment <em>(optional)</em></span>
          {preview ? (
            <div className="preview">
              <img src={preview} alt="Selected" />
              <button type="button" className="icon-btn remove" onClick={() => { setFile(null); setPreview(''); }} aria-label="Remove image"><X size={18} /></button>
            </div>
          ) : (
            <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files[0]); }}>
              <Upload size={26} />
              <span><b>Tap to upload</b> or drag an image here</span>
              <small className="muted">JPG, PNG or WEBP · large photos are compressed automatically</small>
              <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(e) => pickFile(e.target.files[0])} />
            </label>
          )}
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-light" onClick={() => navigate('/teacher')}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit Complaint'}</button>
        </div>
      </form>
    </div>
  );
}
