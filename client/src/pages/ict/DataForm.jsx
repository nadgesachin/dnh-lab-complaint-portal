import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Save, Send, CheckCircle2, Undo2, RotateCcw, Plus, Trash2, Printer, AlertTriangle, Info, ArrowLeft, ClipboardCheck,
} from 'lucide-react';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import Modal from '../../components/Modal';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useMeta, blocksFor } from '../../ict/meta';
import { Select, SubBadge, dmy, todayISO } from '../../ict/ui';
import { fmtDateTime } from '../../components/format';

const SECTIONS = [
  { id: 'school', letter: 'A', title: 'School Identification' },
  { id: 'lab', letter: 'B', title: 'ICT Lab' },
  { id: 'computers', letter: 'C', title: 'Computers' },
  { id: 'devices', letter: 'D', title: 'Smart TV / Interactive Panel' },
  { id: 'internet', letter: 'E', title: 'Internet' },
  { id: 'staff', letter: 'F', title: 'ICT Instructor / Computer Teacher' },
  { id: 'evidence', letter: 'G', title: 'Inspection & Evidence' },
  { id: 'declaration', letter: 'H', title: 'Declaration' },
];
const DECLARATION = 'I hereby certify that the information submitted for this school has been checked against the available physical records and/or physical verification carried out on the date mentioned. The details of ICT Lab, computers, Smart TV/Interactive Panels, internet connectivity and staff availability are true to the best of my knowledge. Any discrepancy or change will be reported to the concerned authority.';

const blankDevice = (category) => ({ category, totalInstalled: '', working: '', notWorking: '', underRepair: '', installationPending: '', make: '', model: '',
  installationYear: '', warrantyEnd: '', touchWorking: category === 'Interactive Flat Panel' ? '' : 'Not Applicable', opsWorking: category === 'Interactive Flat Panel' ? '' : 'Not Applicable', verificationDate: '', remarks: '' });
const blankConn = () => ({ type: '', typeOther: '', provider: '', providerOther: '', status: '', count: '1', speedMbps: '', remarks: '' });
const blankStaff = () => ({ name: '', role: '', employmentStatus: '', engagementType: '', mobile: '', joiningDate: '', classes: [], weeklyPeriods: '', remarks: '' });

function setIn(obj, path, value) {
  const keys = path.split('.');
  const root = Array.isArray(obj) ? [...obj] : { ...obj };
  let cur = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    cur[k] = Array.isArray(cur[k]) ? [...cur[k]] : { ...cur[k] };
    cur = cur[k];
  }
  cur[keys.at(-1)] = value;
  return root;
}

/* ---------- field components (module level so inputs keep focus while typing) ---------- */
const Ctx = createContext(null);
const get = (data, k) => k.split('.').reduce((o, x) => o?.[x], data);
function Err({ k }) {
  const { errMap } = useContext(Ctx);
  return errMap[k] ? <em className="field-err">{errMap[k][0]}</em> : null;
}
function Txt({ k, label, req, type = 'text', ...p }) {
  const { data, set, ro, errMap } = useContext(Ctx);
  return (
    <label className={`field ${errMap[k] ? 'has-err' : ''}`}><span>{label}{req && ' *'}</span>
      <input type={type} value={get(data, k) ?? ''} disabled={ro} onChange={(e) => set(k, e.target.value)} {...p} /><Err k={k} /></label>
  );
}
const Num = (props) => <Txt type="number" min="0" step="1" inputMode="numeric" {...props} />;
const DateF = ({ k, label, req, future }) => <Txt k={k} label={label} req={req} type="date" max={future ? undefined : todayISO()} />;
function Sel({ k, label, options, req, placeholder }) {
  const { data, set, ro, errMap } = useContext(Ctx);
  return (
    <label className={`field ${errMap[k] ? 'has-err' : ''}`}><span>{label}{req && ' *'}</span>
      <Select value={get(data, k)} disabled={ro} onChange={(val) => set(k, val)} options={options} placeholder={placeholder} /><Err k={k} /></label>
  );
}
function Multi({ k, label, options }) {
  const { data, set, ro, errMap } = useContext(Ctx);
  const v = get(data, k) || [];
  return (
    <div className={`field ${errMap[k] ? 'has-err' : ''}`}><span>{label}</span>
      <div className="check-row">
        {options.map((o) => (
          <label key={o} className={`check-chip ${v.includes(o) ? 'on' : ''}`}>
            <input type="checkbox" disabled={ro} checked={v.includes(o)} onChange={(e) => set(k, e.target.checked ? [...v, o] : v.filter((x) => x !== o))} />{o}
          </label>
        ))}
      </div><Err k={k} />
    </div>
  );
}

export default function DataForm() {
  const { schoolId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const meta = useMeta();
  const year = params.get('year') || '';
  const [form, setForm] = useState(null); // server response
  const [data, setData] = useState(null);
  const [errors, setErrors] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [dialog, setDialog] = useState(null); // { kind: 'return'|'reopen'|'approve', text }
  const refs = useRef({});

  const load = () => {
    setLoadErr('');
    api.get(`/submissions/school/${schoolId}`, { params: year ? { year } : {} })
      .then((r) => { setForm(r.data); setData(r.data.data); setErrors(r.data.errors || []); setDirty(false); })
      .catch((e) => setLoadErr(errMsg(e)));
  };
  useEffect(load, [schoolId, year]); // eslint-disable-line

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const errMap = useMemo(() => {
    const m = {};
    for (const e of errors) { const key = e.field.includes('.') ? e.field : `${e.section}.${e.field}`; (m[key] ||= []).push(e.message); }
    return m;
  }, [errors]);
  const secErrors = (id) => errors.filter((e) => e.section === id).length;

  if (loadErr) return <LoadError message={loadErr} onRetry={load} />;
  if (!form || !data || !meta) return <div className="page-loading">Loading school data…</div>;
  const E = meta.enums;
  const ro = !form.canEdit;
  const set = (path, value) => { setData((d) => setIn(d, path, value)); setDirty(true); };

  /* ---------- actions ---------- */
  const goTo = (id) => refs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const yr = form.year;
  const save = async (quiet) => {
    setBusy('save');
    try {
      const r = await api.put(`/submissions/school/${schoolId}`, { data }, { params: { year: yr } });
      setErrors(r.data.errors || []);
      setForm((f) => ({ ...f, status: r.data.status, updatedAt: r.data.updatedAt, updatedBy: user.name }));
      setDirty(false);
      if (!quiet) toast(r.data.errors?.length ? `Draft saved · ${r.data.errors.length} item(s) still to fix before submitting` : 'Draft saved. Everything looks complete — you can submit now.');
      return true;
    } catch (e) { toast(errMsg(e), 'error'); return false; } finally { setBusy(''); }
  };
  const submit = async () => {
    if (!data.declaration.accepted) { toast('Please tick the declaration in Section H first', 'error'); goTo('declaration'); return; }
    if (!(await save(true))) return;
    setBusy('submit');
    try {
      await api.post(`/submissions/school/${schoolId}/submit`, null, { params: { year: yr } });
      toast('Submitted for verification. You will be notified when it is approved or returned.');
      load();
    } catch (e) {
      if (e.response?.status === 422) { setErrors(e.response.data.errors || []); toast(e.response.data.message, 'error'); const first = e.response.data.errors?.[0]; if (first) goTo(first.section); }
      else toast(errMsg(e), 'error');
    } finally { setBusy(''); }
  };
  const act = async (kind, text) => {
    setBusy(kind);
    try {
      const body = kind === 'return' ? { comment: text } : kind === 'reopen' ? { reason: text } : { comment: text };
      const r = await api.post(`/submissions/school/${schoolId}/${kind}`, body, { params: { year: yr } });
      toast(r.data.message);
      setDialog(null);
      load();
    } catch (e) {
      if (e.response?.data?.errors) setErrors(e.response.data.errors);
      toast(errMsg(e), 'error');
    } finally { setBusy(''); }
  };

  const c = data.computers;
  const cSum = [c.working, c.notWorking, c.underRepair, c.unused].reduce((a, v) => a + (Number(v) || 0), 0);
  const cOk = c.total !== '' && c.total != null && cSum === Number(c.total);
  const usedCats = data.devices.map((d) => d.category);
  const derivedStaff = (role) => data.staff.members.some((m) => m.role === role && ['In Position', 'On Leave'].includes(m.employmentStatus) && m.name);
  const isOffice = user.role !== 'teacher';

  return (
    <Ctx.Provider value={{ data, set, ro, errMap }}>
    <div className="page data-form">
      <div className="page-head">
        <div>
          {isOffice && <Link to="/data" className="link small back-link"><ArrowLeft size={14} /> All submissions</Link>}
          <h1>{form.school.name}</h1>
          <p className="muted">UDISE+ {form.school.udiseCode || 'not set'} · {form.school.district || 'District not set'}{form.school.block ? ` / ${form.school.block}` : ''}</p>
        </div>
        <div className="head-actions">
          <Select aria-label="Academic year" value={yr} onChange={(v) => { if (dirty && !window.confirm('You have unsaved changes. Switch year anyway?')) return; setParams({ year: v }); }} options={[...new Set([...meta.years, yr])]} placeholder="Year" />
          <button className="btn btn-light" onClick={() => window.print()}><Printer size={18} /> Print</button>
        </div>
      </div>

      <div className="card status-strip">
        <div><span className="muted small">Status ({yr})</span><div><SubBadge status={form.status} /></div></div>
        {form.updatedAt && <div><span className="muted small">Last saved</span><div>{fmtDateTime(form.updatedAt)}{form.updatedBy ? ` · ${form.updatedBy}` : ''}</div></div>}
        {form.submittedAt && <div><span className="muted small">Submitted</span><div>{fmtDateTime(form.submittedAt)}{form.submittedBy ? ` · ${form.submittedBy}` : ''}</div></div>}
        {form.approvedAt && <div><span className="muted small">Last approved</span><div>{fmtDateTime(form.approvedAt)}{form.approvedBy ? ` · ${form.approvedBy}` : ''}</div></div>}
        {dirty && <div className="unsaved"><AlertTriangle size={16} /> Unsaved changes</div>}
      </div>

      {form.status === 'Returned' && form.returnComment && (
        <div className="alert alert-error"><b>Returned for correction:</b> {form.returnComment}</div>
      )}
      {form.status === 'Submitted' && !form.canVerify && (
        <div className="alert alert-info"><Info size={16} /> Submitted on {fmtDateTime(form.submittedAt)}. The form is read-only while it is being verified.</div>
      )}
      {form.status === 'Draft' && form.hasApproved && (
        <div className="alert alert-info"><Info size={16} /> Re-opened for correction. The dashboard keeps showing the last approved figures until this correction is approved.</div>
      )}
      {form.prefilledFrom && form.status === 'Not Started' && (
        <div className="alert alert-info"><Info size={16} /> Pre-filled from the approved {form.prefilledFrom} data. Please check every section, update what changed and enter fresh verification dates.</div>
      )}

      <div className="section-nav">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" className="chip" onClick={() => goTo(s.id)}>
            <b>{s.letter}</b> {s.title}{secErrors(s.id) > 0 && <span className="chip-err">{secErrors(s.id)}</span>}
          </button>
        ))}
      </div>

      {errors.length > 0 && (form.canSubmit || form.canVerify) && (
        <details className="card error-list">
          <summary><AlertTriangle size={16} /> {errors.length} item(s) to complete or correct before {form.canVerify ? 'approval' : 'submission'}</summary>
          <ul>{errors.slice(0, 60).map((e, i) => <li key={i}><button type="button" className="link-btn" onClick={() => goTo(e.section)}>{SECTIONS.find((s) => s.id === e.section)?.letter}</button> {e.message}</li>)}</ul>
        </details>
      )}

      {/* A */}
      <section className="card form-section" ref={(el) => { refs.current.school = el; }}>
        <h3><span className="sec-letter">A</span> School Identification & Contact</h3>
        <div className="form-grid">
          <label className="field"><span>School name</span><input value={form.school.name} disabled /></label>
          <Txt k="school.udiseCode" label="UDISE+ school code" req inputMode="numeric" maxLength={11} placeholder="11 digits" />
          <Sel k="school.district" label="District" req options={E.district} />
          <label className={`field ${errMap['school.block'] ? 'has-err' : ''}`}><span>Block *</span>
            <Select value={data.school.block} disabled={ro} onChange={(v) => set('school.block', v)} options={blocksFor(meta, data.school.district)} placeholder={data.school.district ? 'Select block' : 'Select district first'} /><Err k="school.block" /></label>
          <Txt k="school.village" label="Village / Locality" />
          <Sel k="school.category" label="School category" req options={E.category} />
          <Sel k="school.management" label="School management" options={E.management} />
          <label className="field"><span>School status</span><input value={form.school.status || 'Active'} disabled /></label>
          <Txt k="school.headName" label="Head of School name" req />
          <Txt k="school.mobile" label="Official mobile number" req inputMode="numeric" maxLength={10} />
          <Txt k="school.email" label="Official email" type="email" />
          <Txt k="school.dataEntryName" label="Data entry contact name" />
          <Txt k="school.dataEntryDesignation" label="Data entry contact designation" />
          <Txt k="school.dataEntryMobile" label="Data entry contact mobile" inputMode="numeric" maxLength={10} />
          <Txt k="school.latitude" label="Latitude (if verified)" inputMode="decimal" />
          <Txt k="school.longitude" label="Longitude (if verified)" inputMode="decimal" />
        </div>
      </section>

      {/* B */}
      <section className="card form-section" ref={(el) => { refs.current.lab = el; }}>
        <h3><span className="sec-letter">B</span> ICT Lab</h3>
        <div className="form-grid">
          <Sel k="lab.available" label="ICT Lab available" req options={E.yesNo} />
          <Sel k="lab.status" label="ICT Lab status" req={data.lab.available === 'Yes'} options={data.lab.available === 'No' ? ['Not Established', 'Establishment in Progress'] : E.labStatus} />
          {data.lab.available !== 'No' && <>
            <Txt k="lab.approvalYear" label="Year of approval" req={data.lab.available === 'Yes'} placeholder="YYYY or Not Known" list="yr-nk" />
            <Txt k="lab.establishmentYear" label="Year of establishment" req={data.lab.available === 'Yes'} placeholder="YYYY or Not Established" list="yr-ne" />
          </>}
          <Sel k="lab.roomAvailable" label="Lab room available" req options={E.yesNo} />
          <Sel k="lab.electricity" label="Electricity" req options={E.electricity} />
          <Sel k="lab.furniture" label="Furniture" options={E.furniture} />
          <DateF k="lab.verificationDate" label="Last physical verification date" req />
          <Txt k="lab.verifiedByName" label="Verified by (name)" />
          <Txt k="lab.verifiedByDesignation" label="Verified by (designation)" />
        </div>
        <Multi k="lab.powerBackup" label="Power backup (select all that apply)" options={E.powerBackup} />
        <datalist id="yr-nk"><option value="Not Known" /></datalist><datalist id="yr-ne"><option value="Not Established" /></datalist>
        {data.lab.available === 'No' && <p className="muted small">No ICT lab: lab-only details are not required. Computers kept elsewhere in the school can still be reported in Section C.</p>}
      </section>

      {/* C */}
      <section className="card form-section" ref={(el) => { refs.current.computers = el; }}>
        <h3><span className="sec-letter">C</span> Computer Inventory & Functionality</h3>
        <p className="muted small">Each computer must be counted in exactly one status: Working + Not Working + Under Repair + Unused = Total.</p>
        <div className="form-grid">
          <Num k="computers.total" label="Total computers available" req />
          <Num k="computers.desktop" label="Desktop computers" />
          <Num k="computers.laptop" label="Laptop computers" />
          <Num k="computers.working" label="Working" req />
          <Num k="computers.notWorking" label="Not working" req />
          <Num k="computers.underRepair" label="Under repair" req />
          <Num k="computers.unused" label="Unused / stored" />
          <DateF k="computers.verificationDate" label="Last computer verification date" req />
          <Txt k="computers.verifiedBy" label="Verified by" />
        </div>
        {c.total !== '' && c.total != null && (
          <div className={`reconcile ${cOk ? 'ok' : 'bad'}`}>
            {cOk ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            Working {Number(c.working) || 0} + Not working {Number(c.notWorking) || 0} + Under repair {Number(c.underRepair) || 0} + Unused {Number(c.unused) || 0} = <b>{cSum}</b> {cOk ? '= Total ✓' : `≠ Total ${c.total}`}
          </div>
        )}
        <Txt k="computers.remarks" label="Remarks" />
      </section>

      {/* D */}
      <section className="card form-section" ref={(el) => { refs.current.devices = el; }}>
        <h3><span className="sec-letter">D</span> Smart TV / Interactive Panel / Projector</h3>
        <p className="muted small">One row per device category. Count only <b>installed</b> devices in Total; devices received but not yet installed go in “Installation pending”.</p>
        {data.devices.length === 0 && <p className="empty">No devices added. If the school has none, leave this section empty.</p>}
        {data.devices.map((d, i) => {
          const sum = (Number(d.working) || 0) + (Number(d.notWorking) || 0) + (Number(d.underRepair) || 0);
          const ok = d.totalInstalled !== '' && d.totalInstalled != null && sum === Number(d.totalInstalled);
          return (
            <div key={i} className="repeat-row">
              <div className="repeat-head"><b>{d.category || `Device ${i + 1}`}</b>
                {!ro && <button type="button" className="icon-btn danger" aria-label="Remove device row" onClick={() => set('devices', data.devices.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}</div>
              <div className="form-grid">
                <Num k={`devices.${i}.totalInstalled`} label="Total installed" req />
                <Num k={`devices.${i}.working`} label="Working" req />
                <Num k={`devices.${i}.notWorking`} label="Not working" req />
                <Num k={`devices.${i}.underRepair`} label="Under repair" req />
                <Num k={`devices.${i}.installationPending`} label="Installation pending" />
                <Txt k={`devices.${i}.make`} label="Make / Brand" />
                <Txt k={`devices.${i}.model`} label="Model" />
                <Txt k={`devices.${i}.installationYear`} label="Installation year" inputMode="numeric" maxLength={4} placeholder="YYYY" />
                <DateF k={`devices.${i}.warrantyEnd`} label="Warranty end date" future />
                {d.category === 'Interactive Flat Panel' && <>
                  <Sel k={`devices.${i}.touchWorking`} label="Touch function working" req options={E.yesNoNA} />
                  <Sel k={`devices.${i}.opsWorking`} label="OPS / Mini PC working" req options={E.yesNoNA} />
                </>}
                <DateF k={`devices.${i}.verificationDate`} label="Last verification date" req />
              </div>
              {d.totalInstalled !== '' && d.totalInstalled != null && <div className={`reconcile ${ok ? 'ok' : 'bad'}`}>{ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />} Working + Not working + Under repair = <b>{sum}</b> {ok ? '= Installed ✓' : `≠ Installed ${d.totalInstalled}`}</div>}
              {Object.entries(errMap).filter(([key]) => key.startsWith(`devices.${i}.`) && key.endsWith('category')).map(([key, m]) => <div key={key} className="field-err">{m[0]}</div>)}
            </div>
          );
        })}
        {!ro && (
          <div className="add-row">
            {E.deviceCategory.filter((cat) => !usedCats.includes(cat)).map((cat) => (
              <button key={cat} type="button" className="btn btn-light btn-sm" onClick={() => set('devices', [...data.devices, blankDevice(cat)])}><Plus size={15} /> {cat}</button>
            ))}
          </div>
        )}
      </section>

      {/* E */}
      <section className="card form-section" ref={(el) => { refs.current.internet = el; }}>
        <h3><span className="sec-letter">E</span> Internet Connectivity</h3>
        <div className="form-grid">
          <label className={`field ${errMap['internet.available'] ? 'has-err' : ''}`}><span>Internet available at school *</span>
            <Select value={data.internet.available} disabled={ro} options={E.yesNo} onChange={(v) => {
              setData((d) => ({ ...d, internet: { ...d.internet, available: v, connections: v === 'Yes' ? (d.internet.connections.length ? d.internet.connections : [blankConn()]) : [] } }));
              setDirty(true);
            }} /><Err k="internet.available" /></label>
          {data.internet.available === 'Yes' && <Sel k="internet.wifi" label="Wi-Fi in ICT lab / classrooms" options={E.yesNo} />}
          <DateF k="internet.verifiedDate" label="Last verified date (test the connection)" req />
        </div>
        {data.internet.available === 'No' && <p className="muted small">Connection type will be recorded as “No Connection”.</p>}
        <Err k="internet.connections" />
        {data.internet.available === 'Yes' && data.internet.connections.map((x, i) => (
          <div key={i} className="repeat-row">
            <div className="repeat-head"><b>Connection {i + 1}</b>
              {!ro && data.internet.connections.length > 1 && <button type="button" className="icon-btn danger" aria-label="Remove connection" onClick={() => set('internet.connections', data.internet.connections.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}</div>
            <div className="form-grid">
              <Sel k={`internet.connections.${i}.type`} label="Connection type" req options={E.connectionType.filter((t) => t !== 'No Connection')} />
              {x.type === 'Other' && <Txt k={`internet.connections.${i}.typeOther`} label="Describe other type" req />}
              <Sel k={`internet.connections.${i}.provider`} label="Service provider" req options={E.isp} />
              {x.provider === 'Other' && <Txt k={`internet.connections.${i}.providerOther`} label="Provider name" />}
              <Sel k={`internet.connections.${i}.status`} label="Status" req options={E.connectionStatus.filter((t) => t !== 'Not Applicable')} />
              <Num k={`internet.connections.${i}.count`} label="Number of connections" />
              <Txt k={`internet.connections.${i}.speedMbps`} label="Plan speed (Mbps, if known)" inputMode="decimal" />
            </div>
          </div>
        ))}
        {!ro && data.internet.available === 'Yes' && <div className="add-row"><button type="button" className="btn btn-light btn-sm" onClick={() => set('internet.connections', [...data.internet.connections, blankConn()])}><Plus size={15} /> Add another connection</button></div>}
      </section>

      {/* F */}
      <section className="card form-section" ref={(el) => { refs.current.staff = el; }}>
        <h3><span className="sec-letter">F</span> ICT Instructor / Computer Teacher</h3>
        <div className="derived">
          <span>ICT Instructor available: <b className={derivedStaff('ICT Instructor') ? 'ok' : 'no'}>{derivedStaff('ICT Instructor') ? 'Yes' : 'No'}</b></span>
          <span>Computer Teacher available: <b className={derivedStaff('Computer Teacher') ? 'ok' : 'no'}>{derivedStaff('Computer Teacher') ? 'Yes' : 'No'}</b></span>
          <span className="muted small">(worked out from the staff rows below)</span>
        </div>
        <div className="form-grid"><DateF k="staff.verifiedDate" label="Staff verification date" req /></div>
        <p className="muted small">One row per person per role. Do not list one person as both ICT Instructor and Computer Teacher unless they really hold both roles. For a vacant post, choose status “Vacant” and leave the name empty.</p>
        <Err k="staff.members" />
        {data.staff.members.map((m, i) => (
          <div key={i} className="repeat-row">
            <div className="repeat-head"><b>{m.name || (m.employmentStatus === 'Vacant' ? `Vacant ${m.role || 'post'}` : `Staff ${i + 1}`)}</b>
              {!ro && <button type="button" className="icon-btn danger" aria-label="Remove staff row" onClick={() => set('staff.members', data.staff.members.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}</div>
            <div className="form-grid">
              <Sel k={`staff.members.${i}.role`} label="Role / designation" req options={E.staffRole} />
              <Sel k={`staff.members.${i}.employmentStatus`} label="Employment status" req options={E.employmentStatus} />
              {m.employmentStatus !== 'Vacant' && <Txt k={`staff.members.${i}.name`} label="Name" req />}
              <Sel k={`staff.members.${i}.engagementType`} label="Engagement type" options={E.engagementType} />
              {m.employmentStatus !== 'Vacant' && <>
                <Txt k={`staff.members.${i}.mobile`} label="Official mobile (optional)" inputMode="numeric" maxLength={10} />
                <DateF k={`staff.members.${i}.joiningDate`} label="Joining date" />
                <Num k={`staff.members.${i}.weeklyPeriods`} label="Weekly ICT periods" />
              </>}
            </div>
            {m.employmentStatus !== 'Vacant' && <Multi k={`staff.members.${i}.classes`} label="Classes covered" options={E.classes} />}
          </div>
        ))}
        {!ro && <div className="add-row"><button type="button" className="btn btn-light btn-sm" onClick={() => set('staff.members', [...data.staff.members, blankStaff()])}><Plus size={15} /> Add staff / vacant post</button></div>}
      </section>

      {/* G */}
      <section className="card form-section" ref={(el) => { refs.current.evidence = el; }}>
        <h3><span className="sec-letter">G</span> Inspection & Evidence</h3>
        <p className="muted">Faults found during inspections, repair follow-up and photographs / documents are recorded under <b>Inspections & Repairs</b>. Avoid photos showing students.</p>
        <Link className="btn btn-light fit" to={`/inspections?school=${schoolId}`}><ClipboardCheck size={17} /> Open inspections for this school</Link>
        <label className="field mt"><span>General remarks</span>
          <textarea rows={3} maxLength={1000} value={data.remarks || ''} disabled={ro} onChange={(e) => set('remarks', e.target.value)} /></label>
      </section>

      {/* H */}
      <section className="card form-section" ref={(el) => { refs.current.declaration = el; }}>
        <h3><span className="sec-letter">H</span> Declaration by Head of School</h3>
        <blockquote className="declaration">{DECLARATION}</blockquote>
        <label className={`declare-check ${errMap['declaration.accepted'] ? 'has-err' : ''}`}>
          <input type="checkbox" disabled={ro} checked={!!data.declaration.accepted} onChange={(e) => set('declaration.accepted', e.target.checked)} />
          <span>I confirm the above declaration</span>
        </label>
        <Err k="declaration.accepted" />
        <div className="form-grid">
          <Txt k="declaration.name" label="Name" req />
          <Txt k="declaration.designation" label="Designation" req />
          <Txt k="declaration.mobile" label="Mobile" req inputMode="numeric" maxLength={10} />
          {data.declaration.date && <label className="field"><span>Submitted on</span><input value={dmy(data.declaration.date)} disabled /></label>}
        </div>
      </section>

      {form.events?.length > 0 && (
        <section className="card">
          <h3>History</h3>
          <ol className="timeline">
            {form.events.map((ev, i) => (
              <li key={i}><div className="tl-head"><b className="cap">{ev.action}</b><span className="muted">{fmtDateTime(ev.at)}</span></div>
                {ev.comment && <div className="tl-text">{ev.comment}</div>}{ev.byName && <div className="muted small">by {ev.byName}</div>}</li>
            ))}
          </ol>
        </section>
      )}

      <div className="action-bar">
        {form.canEdit && <button className="btn btn-light" onClick={() => save(false)} disabled={!!busy}><Save size={18} /> {busy === 'save' ? 'Saving…' : 'Save Draft'}</button>}
        {form.canSubmit && <button className="btn btn-primary" onClick={submit} disabled={!!busy}><Send size={18} /> {busy === 'submit' ? 'Submitting…' : 'Submit for Verification'}</button>}
        {form.canVerify && <>
          <button className="btn btn-danger-light" onClick={() => setDialog({ kind: 'return', text: '' })} disabled={!!busy}><Undo2 size={18} /> Return for Correction</button>
          <button className="btn btn-success" onClick={() => setDialog({ kind: 'approve', text: '' })} disabled={!!busy}><CheckCircle2 size={18} /> Approve</button>
        </>}
        {form.canReopen && <button className="btn btn-light" onClick={() => setDialog({ kind: 'reopen', text: '' })} disabled={!!busy}><RotateCcw size={18} /> Re-open for Correction</button>}
        {!form.canEdit && !form.canVerify && !form.canReopen && <span className="muted small">Read-only</span>}
      </div>

      {dialog && (
        <Modal title={{ return: 'Return for correction', reopen: 'Re-open approved record', approve: 'Approve submission' }[dialog.kind]} onClose={() => setDialog(null)}
          footer={<>
            <button className="btn btn-light" onClick={() => setDialog(null)}>Cancel</button>
            <button className={`btn ${dialog.kind === 'approve' ? 'btn-success' : 'btn-primary'}`} disabled={!!busy || (dialog.kind !== 'approve' && !dialog.text.trim())}
              onClick={() => act(dialog.kind, dialog.text)}>{busy ? 'Please wait…' : { return: 'Return', reopen: 'Re-open', approve: 'Approve' }[dialog.kind]}</button>
          </>}>
          {dialog.kind === 'approve' && <p>Approved figures will appear on the dashboard and reports, and Section A will update the official school master.
            {errors.length > 0 && <b className="text-red"> There are {errors.length} validation problem(s); approval will be refused until they are fixed.</b>}</p>}
          {dialog.kind === 'return' && <p>Tell the school exactly what to correct. They will be notified.</p>}
          {dialog.kind === 'reopen' && <p>The record goes back to Draft for correction. The current approved figures stay on the dashboard until the correction is approved. The reason is saved in the audit log.</p>}
          <label className="field"><span>{dialog.kind === 'approve' ? 'Comment (optional)' : dialog.kind === 'return' ? 'What needs correction *' : 'Reason for correction *'}</span>
            <textarea rows={4} maxLength={1000} value={dialog.text} onChange={(e) => setDialog({ ...dialog, text: e.target.value })} autoFocus /></label>
        </Modal>
      )}
      {!isOffice && form.status === 'Approved' && <p className="muted small center">Need to change approved data? Ask your block/district operator to re-open it.</p>}
      {isOffice && <p className="muted small center"><button className="link-btn" onClick={() => navigate(`/schools/${schoolId}`)}>View school profile →</button></p>}
    </div>
    </Ctx.Provider>
  );
}

