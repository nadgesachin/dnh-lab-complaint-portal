import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { CheckCircle2, Plus, Minus, Pencil, Copy, Trash2, Camera, X, AlertTriangle, ChevronDown, Send, Info } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import Modal from '../../components/Modal';
import StatusBadge from '../../components/StatusBadge';
import compressImage from '../../components/compressImage';
import { deviceKind, deviceLabel, sortComponents, DeviceIcon } from '../../components/devices';

// One complaint can list many devices: "5 computers (each with its own problem), 2 printers, 2 Smart TVs".
// Each device gets its own complaint number and status, so a partial repair is visible per device.
const MAX_ITEMS = 30;
const blank = (component) => ({ component: component._id, unit: '', problems: [], note: '', quantity: 1, file: null, preview: '' });
let seq = 0;
const uid = () => `d${Date.now().toString(36)}${(seq++).toString(36)}`;

export default function NewComplaint() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const draftKey = `complaint-draft:${user.id || user._id || user.username}`;
  const [components, setComponents] = useState([]);
  const [items, setItems] = useState([]);
  const [editor, setEditor] = useState(null); // { id|null, draft }
  const [schoolOpen, setSchoolOpen] = useState([]);
  const [showOpen, setShowOpen] = useState(false);
  const [err, setErr] = useState('');
  const [dupes, setDupes] = useState({}); // item id -> existing complaint ID
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [restored, setRestored] = useState(false);
  const loaded = useRef(false);

  const byId = useMemo(() => new Map(components.map((c) => [c._id, c])), [components]);

  useEffect(() => {
    api.get('/components').then((r) => {
      const list = sortComponents(r.data);
      setComponents(list);
      // Bring back a list that was not sent (slow network, app closed). Photos cannot be kept.
      try {
        const saved = JSON.parse(localStorage.getItem(draftKey) || '[]');
        const ok = saved.filter((x) => list.some((c) => c._id === x.component)).map((x) => ({ ...x, id: uid(), file: null, preview: '' }));
        if (ok.length) { setItems(ok); setRestored(true); }
      } catch { /* ignore a broken draft */ }
      loaded.current = true;
    }).catch((e) => setErr(errMsg(e)));
    api.get('/complaints/school-open').then((r) => setSchoolOpen(r.data)).catch(() => {});
  }, []); // eslint-disable-line

  // Keep the unsent list on the phone
  useEffect(() => {
    if (!loaded.current) return;
    const plain = items.map(({ component, unit, problems, note, quantity }) => ({ component, unit, problems, note, quantity }));
    if (plain.length) localStorage.setItem(draftKey, JSON.stringify(plain));
    else localStorage.removeItem(draftKey);
  }, [items, draftKey]);

  const units = items.reduce((a, x) => a + (x.quantity || 1), 0);
  const openAdd = (component) => {
    if (items.length >= MAX_ITEMS) return setErr(`You can send up to ${MAX_ITEMS} devices at a time. Please send this list first.`);
    setErr(''); setEditor({ id: null, key: uid(), draft: blank(component) });
  };
  const saveItem = (draft, again) => {
    if (editor.id) setItems((xs) => xs.map((x) => (x.id === editor.id ? { ...draft, id: x.id } : x)));
    else setItems((xs) => [...xs, { ...draft, id: uid() }]);
    setDupes((d) => { const n = { ...d }; delete n[editor.id]; return n; });
    setRestored(false);
    if (again && items.length + 1 < MAX_ITEMS) setEditor({ id: null, key: uid(), draft: blank(byId.get(draft.component)) });
    else setEditor(null);
  };
  const removeItem = (id) => {
    const x = items.find((i) => i.id === id);
    if (x?.preview) URL.revokeObjectURL(x.preview);
    setItems((xs) => xs.filter((i) => i.id !== id));
    setDupes((d) => { const n = { ...d }; delete n[id]; return n; });
  };
  const copyItem = (x) => {
    if (items.length >= MAX_ITEMS) return;
    setEditor({ id: null, key: uid(), draft: { ...x, unit: '', file: null, preview: '' } });
  };

  const submit = async (force = false) => {
    if (busy || !items.length) return;
    setErr(''); setBusy(true);
    const fd = new FormData();
    fd.append('items', JSON.stringify(items.map(({ component, unit, problems, note, quantity }) => ({ component, unit: unit.trim(), problems, note: note.trim(), quantity }))));
    items.forEach((x, i) => x.file && fd.append(`photo_${i}`, x.file));
    if (force) fd.append('force', 'true');
    try {
      const { data } = await api.post('/complaints/batch', fd);
      items.forEach((x) => x.preview && URL.revokeObjectURL(x.preview));
      localStorage.removeItem(draftKey);
      setItems([]); setDupes({});
      setDone(data);
      window.scrollTo(0, 0);
    } catch (e) {
      const d = e.response?.data;
      if (e.response?.status === 409 && d?.duplicate) {
        const map = {};
        d.duplicates.forEach((x) => { if (items[x.index]) map[items[x.index].id] = x.complaintId; });
        setDupes(map);
        setErr('Some devices are already reported and still open. Remove them, or send anyway if it is a new problem.');
      } else setErr(errMsg(e));
    } finally { setBusy(false); }
  };

  const doneUnits = done ? done.complaints.reduce((a, c) => a + (c.quantity || 1), 0) : 0;
  if (done) return (
    <div className="page">
      <div className="card success-card">
        <CheckCircle2 size={56} />
        <h2>Complaint sent</h2>
        <p>Your complaint number is</p>
        <div className="big-id">{done.requestNo}</div>
        <p className="muted">{doneUnits} device{doneUnits > 1 ? 's' : ''} registered. Each entry below has its own number, so you can see which ones get repaired.</p>
        <ul className="done-list">
          {done.complaints.map((c) => (
            <li key={c._id}>
              <DeviceIcon name={c.component?.name} size={18} />
              <span><b>{deviceLabel(c.component)}</b>{c.systemNumber ? ` · ${c.systemNumber}` : ''}{c.quantity > 1 ? ` ×${c.quantity}` : ''}</span>
              <span className="mono muted">{c.complaintId}</span>
            </li>
          ))}
        </ul>
        <div className="form-actions center">
          <button className="btn btn-light" onClick={() => setDone(null)}>Report more problems</button>
          <button className="btn btn-primary" onClick={() => navigate(`/teacher/complaints?request=${done.requestNo}`)}>Track status</button>
        </div>
      </div>
    </div>
  );

  const dupeCount = Object.keys(dupes).length;

  return (
    <div className="page new-complaint">
      <div className="page-head"><div><h1>Report a Problem</h1><p className="muted">{user.school?.name}</p></div></div>
      {err && <div className="alert alert-error">{err}
        {dupeCount > 0 && (
          <div className="alert-actions">
            <button className="btn btn-light btn-sm" onClick={() => { Object.keys(dupes).forEach(removeItem); setErr(''); }}>Remove {dupeCount} already reported</button>
            <button className="btn btn-light btn-sm" onClick={() => submit(true)} disabled={busy}>Send anyway</button>
          </div>
        )}
      </div>}
      {restored && <div className="alert alert-info"><Info size={16} /> Your unsent list was restored. Photos need to be added again.</div>}

      {schoolOpen.length > 0 && (
        <section className="card open-at-school">
          <button type="button" className="open-toggle" onClick={() => setShowOpen(!showOpen)} aria-expanded={showOpen}>
            <span><b>{schoolOpen.length}</b> device{schoolOpen.length > 1 ? 's' : ''} already reported from your school and still open</span>
            <ChevronDown size={18} className={showOpen ? 'rot' : ''} />
          </button>
          {showOpen && (
            <ul className="mini-list">
              {schoolOpen.map((c) => (
                <li key={c._id}>
                  <DeviceIcon name={c.component?.name} size={16} />
                  <span>{deviceLabel(c.component)}{c.systemNumber ? ` · ${c.systemNumber}` : ''}{c.quantity > 1 ? ` ×${c.quantity}` : ''}</span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
              <li className="muted small">No need to report these again. You can add a comment on them under “My Complaints”.</li>
            </ul>
          )}
        </section>
      )}

      <section className="card">
        <h3 className="step-h"><span className="step-n">1</span> What is not working?</h3>
        <p className="muted small">Tap a device. Add every broken device one by one, each with its own problem.</p>
        <div className="device-grid">
          {components.map((c) => {
            const n = items.filter((x) => x.component === c._id).reduce((a, x) => a + (x.quantity || 1), 0);
            const kind = deviceKind(c.name);
            return (
              <button type="button" key={c._id} className={`device-tile ${n ? 'has' : ''}`} onClick={() => openAdd(c)}>
                <DeviceIcon name={c.name} size={26} />
                <span>{kind.label || c.name}</span>
                {n > 0 && <em className="tile-count">{n}</em>}
              </button>
            );
          })}
          {!components.length && !err && <p className="muted">Loading…</p>}
        </div>
      </section>

      <section className="card">
        <h3 className="step-h"><span className="step-n">2</span> Your list {items.length > 0 && <span className="muted">· {units} device{units > 1 ? 's' : ''}</span>}</h3>
        {items.length === 0 ? (
          <p className="empty">Nothing added yet. Tap a device above.</p>
        ) : (
          <ul className="item-list">
            {items.map((x, i) => {
              const comp = byId.get(x.component);
              return (
                <li key={x.id} className={dupes[x.id] ? 'dupe' : ''}>
                  <div className="item-ic"><DeviceIcon name={comp?.name} /></div>
                  <div className="item-body">
                    <div className="item-title"><b>{i + 1}. {deviceLabel(comp)}</b>{x.unit && <span> · {x.unit}</span>}{x.quantity > 1 && <span className="qty">×{x.quantity}</span>}</div>
                    {x.problems.length > 0 && <div className="item-problems">{x.problems.join(' · ')}</div>}
                    {x.note && <div className="muted small">“{x.note}”</div>}
                    {dupes[x.id] && <div className="dupe-msg"><AlertTriangle size={14} /> Already reported ({dupes[x.id]}) and still open</div>}
                  </div>
                  {x.preview && <img className="item-thumb" src={x.preview} alt="" />}
                  <div className="item-actions">
                    <button type="button" className="icon-btn" aria-label="Edit" onClick={() => setEditor({ id: x.id, key: uid(), draft: x })}><Pencil size={17} /></button>
                    <button type="button" className="icon-btn" aria-label="Add another like this" title="Add another like this" onClick={() => copyItem(x)}><Copy size={17} /></button>
                    <button type="button" className="icon-btn danger" aria-label="Remove" onClick={() => removeItem(x.id)}><Trash2 size={17} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="submit-bar">
        <Link to="/teacher" className="btn btn-light hide-sm">Cancel</Link>
        <button className="btn btn-primary" disabled={busy || !items.length} onClick={() => submit(false)}>
          <Send size={17} /> {busy ? 'Sending…' : items.length ? `Send complaint (${units} device${units > 1 ? 's' : ''})` : 'Send complaint'}
        </button>
      </div>

      {editor && (
        <DeviceEditor key={editor.key} component={byId.get(editor.draft.component)} initial={editor.draft} isNew={!editor.id}
          onSave={saveItem} onClose={() => setEditor(null)} />
      )}
    </div>
  );
}

function DeviceEditor({ component, initial, isNew, onSave, onClose }) {
  const kind = deviceKind(component?.name);
  const label = kind.label || component?.name || 'Device';
  const [d, setD] = useState(initial);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const toggle = (p) => setD((x) => ({ ...x, problems: x.problems.includes(p) ? x.problems.filter((y) => y !== p) : [...x.problems, p] }));
  // Problems saved earlier that are not in today's list (e.g. typed by an older version) stay selectable
  const options = [...kind.problems, ...d.problems.filter((p) => !kind.problems.includes(p))];

  const pickFile = async (raw) => {
    if (!raw) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(raw.type)) return setErr('Please choose a JPG, PNG or WEBP photo');
    if (raw.size > 25 * 1024 * 1024) return setErr('Photo is too large (max 25 MB)');
    setErr('');
    const f = await compressImage(raw);
    if (f.size > 5 * 1024 * 1024) return setErr('Photo is still over 5 MB after compression. Please choose a smaller one.');
    if (d.preview && d.preview !== initial.preview) URL.revokeObjectURL(d.preview);
    setD((x) => ({ ...x, file: f, preview: URL.createObjectURL(f) }));
  };

  const save = (again) => {
    if (!d.problems.length && !d.note.trim()) return setErr('Please tap what is wrong, or write the problem in your words');
    onSave({ ...d, unit: d.unit.trim(), note: d.note.trim() }, again);
  };

  return (
    <Modal title={isNew ? `Add ${label}` : `Edit ${label}`} onClose={onClose}
      footer={(
        <>
          {isNew && <button type="button" className="btn btn-light" onClick={() => save(true)}>Save &amp; add another {label}</button>}
          <button type="button" className="btn btn-primary" onClick={() => save(false)}>{isNew ? 'Add to list' : 'Save'}</button>
        </>
      )}>
      <div className="form device-editor">
        {err && <div className="alert alert-error">{err}</div>}
        <div className="field"><span>What is wrong? <em>Tap all that apply</em></span>
          <div className="problem-chips">
            {options.map((p) => (
              <button type="button" key={p} className={`pchip ${d.problems.includes(p) ? 'on' : ''}`} aria-pressed={d.problems.includes(p)} onClick={() => toggle(p)}>{p}</button>
            ))}
          </div>
        </div>
        <label className="field"><span>Which one? <em>(optional, helps the technician)</em></span>
          <input value={d.unit} maxLength={50} onChange={(e) => set('unit', e.target.value)} placeholder={kind.unitHint || 'e.g. number written on it, or where it is kept'} /></label>
        <label className="field"><span>Anything else? <em>(optional)</em></span>
          <textarea rows={2} maxLength={1000} value={d.note} onChange={(e) => set('note', e.target.value)} placeholder="In your own words, e.g. stopped working after the storm" /></label>
        <div className="field"><span>How many {label.toLowerCase()} have this same problem?</span>
          <div className="stepper">
            <button type="button" className="btn btn-light" aria-label="Less" disabled={d.quantity <= 1} onClick={() => setD((x) => ({ ...x, quantity: Math.max(1, x.quantity - 1) }))}><Minus size={18} /></button>
            <b aria-live="polite">{d.quantity}</b>
            <button type="button" className="btn btn-light" aria-label="More" disabled={d.quantity >= 100} onClick={() => setD((x) => ({ ...x, quantity: Math.min(100, x.quantity + 1) }))}><Plus size={18} /></button>
          </div>
          <small className="muted">Keep 1 if each one has a different problem. Add them separately instead.</small>
        </div>
        <div className="field"><span>Photo <em>(optional)</em></span>
          {d.preview ? (
            <div className="preview">
              <img src={d.preview} alt="Selected" />
              <button type="button" className="icon-btn remove" onClick={() => setD((x) => ({ ...x, file: null, preview: '' }))} aria-label="Remove photo"><X size={18} /></button>
            </div>
          ) : (
            <button type="button" className="btn btn-light photo-btn" onClick={() => fileRef.current?.click()}><Camera size={18} /> Take or choose photo</button>
          )}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ''; }} />
        </div>
      </div>
    </Modal>
  );
}
