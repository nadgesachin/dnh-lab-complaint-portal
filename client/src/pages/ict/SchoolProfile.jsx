import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer, Database, ClipboardCheck, MapPin, Phone, Mail, User } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useAuth } from '../../context/AuthContext';
import { useMeta } from '../../ict/meta';
import { SubBadge, IssueBadge, Select, dmy, num } from '../../ict/ui';
import { fmtDateTime } from '../../components/format';

const Row = ({ label, children }) => <><dt>{label}</dt><dd>{children === '' || children == null ? '—' : children}</dd></>;

export default function SchoolProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const year = params.get('year') || '';
  const load = () => { setError(''); api.get(`/schools/${id}`, { params: year ? { year } : {} }).then((r) => setD(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(load, [id, year]); // eslint-disable-line

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d) return <div className="page-loading">Loading school profile…</div>;
  const s = d.school, a = d.approved?.data, dv = d.approved?.derived;
  const c = a?.computers;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          {user.role !== 'teacher' && <Link to="/schools" className="link small back-link no-print"><ArrowLeft size={14} /> All schools</Link>}
          <h1>{s.name}</h1>
          <p className="muted">UDISE+ {s.udiseCode || 'not set'} · {s.district || '—'}{s.block ? ` / ${s.block}` : ''} · {s.category || 'Category not set'} · <span className={`badge ${s.isActive ? 'badge-green' : 'badge-gray'}`}>{s.status}</span></p>
        </div>
        <div className="head-actions no-print">
          {meta && <Select aria-label="Academic year" value={d.year} onChange={(v) => setParams({ year: v })} options={[...new Set([...meta.years, d.year])]} />}
          <Link className="btn btn-primary" to={`/data/${s._id}?year=${d.year}`}><Database size={18} /> ICT Data ({d.year})</Link>
          <button className="btn btn-light" onClick={() => window.print()}><Printer size={18} /> Print</button>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <h3>School Details</h3>
          <dl className="dl">
            <Row label="Head of School"><span className="inline-ic"><User size={14} /> {s.principalName || '—'}</span></Row>
            <Row label="Official mobile">{s.contactNumber && <span className="inline-ic"><Phone size={14} /> <a className="link" href={`tel:${s.contactNumber}`}>{s.contactNumber}</a></span>}</Row>
            <Row label="Official email">{s.email && <span className="inline-ic"><Mail size={14} /> {s.email}</span>}</Row>
            <Row label="Village / Locality">{s.village || s.address}</Row>
            <Row label="Management">{s.management}</Row>
            <Row label="Data entry contact">{[s.dataEntryName, s.dataEntryDesignation, s.dataEntryMobile].filter(Boolean).join(' · ')}</Row>
            {s.latitude != null && <Row label="Location"><a className="link inline-ic" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${s.latitude},${s.longitude}`}><MapPin size={14} /> {s.latitude}, {s.longitude}</a></Row>}
          </dl>
        </section>
        <section className="card">
          <h3>Data Status ({d.year})</h3>
          <dl className="dl">
            <Row label="Submission"><SubBadge status={d.submission.status} /></Row>
            <Row label="Submitted">{d.submission.submittedAt && fmtDateTime(d.submission.submittedAt)}</Row>
            <Row label="Approved">{d.submission.approvedAt && `${fmtDateTime(d.submission.approvedAt)}${d.submission.approvedBy?.name ? ` · ${d.submission.approvedBy.name}` : ''}`}</Row>
            <Row label="Last physical verification">{d.submission.verifiedOn && dmy(d.submission.verifiedOn)}</Row>
            <Row label="Open repair issues">{d.openInspections}</Row>
            <Row label="Lab complaints">{Object.entries(d.complaints).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'None'}</Row>
          </dl>
          {d.users?.length > 0 && <p className="muted small">School logins: {d.users.map((u) => `${u.name} (${u.username}${u.isActive ? '' : ', disabled'})`).join(', ')}</p>}
        </section>
      </div>

      {!a ? (
        <section className="card empty-state"><h3>No approved ICT data yet</h3><p className="muted">Approved data appears here after the school submits and the verifier approves it.</p></section>
      ) : (
        <>
          {d.approved.year !== d.year && <div className="alert alert-info">No approved data for {d.year} yet — showing the last approved data from <b>{d.approved.year}</b>.</div>}
          <div className="grid-2">
            <section className="card">
              <h3>ICT Lab</h3>
              <dl className="dl">
                <Row label="ICT Lab available">{a.lab.available}</Row><Row label="Lab status">{a.lab.status}</Row>
                <Row label="Approval / establishment">{[a.lab.approvalYear, a.lab.establishmentYear].filter(Boolean).join(' / ')}</Row>
                <Row label="Lab room">{a.lab.roomAvailable}</Row><Row label="Electricity">{a.lab.electricity}</Row>
                <Row label="Power backup">{a.lab.powerBackup.join(', ')}</Row><Row label="Furniture">{a.lab.furniture}</Row>
                <Row label="Verified on">{dmy(a.lab.verificationDate)}{a.lab.verifiedByName ? ` · ${a.lab.verifiedByName}` : ''}</Row>
              </dl>
            </section>
            <section className="card">
              <h3>Computers</h3>
              <div className="mini-stats">
                <div><b>{num(c.total)}</b><span>Total</span></div><div className="ok"><b>{num(c.working)}</b><span>Working</span></div>
                <div className="bad"><b>{num(c.notWorking)}</b><span>Not working</span></div><div className="warn"><b>{num(c.underRepair)}</b><span>Under repair</span></div>
                <div><b>{num(c.unused)}</b><span>Unused</span></div>
              </div>
              <p className="muted small">Desktop {num(c.desktop)} · Laptop {num(c.laptop)} · Functionality {c.total ? `${Math.round((c.working / c.total) * 1000) / 10}%` : '—'} · verified {dmy(c.verificationDate)}</p>
            </section>
            {['Smart TV', 'Interactive Flat Panel', 'Projector'].map((category) => {
              const rows = a.devices.filter((x) => x.category === category);
              return <section className="card" key={category}><h3>{category}</h3>{rows.length === 0 ? <p className="empty">None reported</p> : (
                <div className="table-wrap"><table className="table"><thead><tr><th className="right">Installed</th><th className="right">Working</th><th className="right">Not working</th><th className="right">Repair</th><th className="right">Pending</th><th>Make / Model</th></tr></thead>
                  <tbody>{rows.map((x, i) => <tr key={i}><td className="right">{num(x.totalInstalled)}</td><td className="right">{num(x.working)}</td><td className="right">{num(x.notWorking)}</td><td className="right">{num(x.underRepair)}</td><td className="right">{num(x.installationPending)}</td><td>{[x.make, x.model].filter(Boolean).join(' ') || '—'}</td></tr>)}</tbody></table></div>
              )}</section>;
            })}
            <section className="card">
              <h3>Internet</h3>
              <p>Internet: <b>{dv.internetConnected ? 'Connected' : a.internet.available === 'Yes' ? 'Available (not working)' : 'Not available'}</b> · Wi-Fi: {a.internet.wifi || '—'} · verified {dmy(a.internet.verifiedDate)}</p>
              {a.internet.connections.length > 0 && (
                <div className="table-wrap"><table className="table"><thead><tr><th>Type</th><th>Provider</th><th>Status</th><th className="right">Speed</th></tr></thead>
                  <tbody>{a.internet.connections.map((x, i) => <tr key={i}><td>{x.type}{x.typeOther ? ` (${x.typeOther})` : ''}</td><td>{x.provider}{x.providerOther ? ` (${x.providerOther})` : ''}</td><td>{x.status}</td><td className="right">{x.speedMbps ? `${x.speedMbps} Mbps` : '—'}</td></tr>)}</tbody></table></div>
              )}
            </section>
          </div>
          <section className="card">
            <h3>ICT Instructor / Computer Teacher</h3>
            <p>ICT Instructor: <b>{dv.ictInstructorAvailable}</b> · Computer Teacher: <b>{dv.computerTeacherAvailable}</b> · verified {dmy(a.staff.verifiedDate)}</p>
            {a.staff.members.length > 0 && (
              <div className="table-wrap"><table className="table"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Engagement</th><th>Classes</th><th>Joined</th></tr></thead>
                <tbody>{a.staff.members.map((m, i) => <tr key={i}><td>{m.name || '—'}</td><td>{m.role}</td><td>{m.employmentStatus}</td><td>{m.engagementType || '—'}</td><td>{m.classes.join(', ') || '—'}</td><td>{dmy(m.joiningDate)}</td></tr>)}</tbody></table></div>
            )}
          </section>
        </>
      )}

      <section className="card">
        <div className="card-head"><h3>Recent Inspections</h3><Link className="link no-print" to={`/inspections?school=${s._id}`}><ClipboardCheck size={14} /> All inspections →</Link></div>
        <div className="table-wrap"><table className="table"><thead><tr><th>Ref</th><th>Date</th><th>Issue</th><th>Status</th><th>Resolved</th></tr></thead>
          <tbody>
            {d.inspections.length === 0 && <tr><td colSpan={5} className="empty">No inspections recorded</td></tr>}
            {d.inspections.map((i) => <tr key={i._id}><td className="mono"><Link className="link" to={`/inspections?open=${i._id}`}>{i.refNo}</Link></td><td>{dmy(i.inspectionDate)}</td>
              <td>{[i.issueCategory, i.description].filter(Boolean).join(' — ') || '—'}</td><td><IssueBadge status={i.status} /></td><td>{dmy(i.resolutionDate)}</td></tr>)}
          </tbody></table></div>
      </section>
    </div>
  );
}
