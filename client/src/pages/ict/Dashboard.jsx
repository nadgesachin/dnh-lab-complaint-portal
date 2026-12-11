import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  School, MonitorCheck, MonitorX, Construction, Cpu, Activity, Tv, Wifi, UserCheck, Users, Wrench, CalendarClock, Download,
} from 'lucide-react';
import api, { download, errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { useMeta } from '../../ict/meta';
import { IctFilters, ChartBox, PALETTE, num, SubBadge } from '../../ict/ui';
import { fmtDateTime } from '../../components/format';

const KEYS = ['year', 'district', 'block', 'category', 'schoolStatus', 'labStatus', 'internetType', 'deviceCategory', 'deviceBrand', 'staff'];

export default function IctDashboard() {
  const meta = useMeta();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']));
  const view = params.get('view') || 'lab';
  const qs = params.toString();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    setError('');
    const q = new URLSearchParams(params);
    if (view === 'smart-tv') q.set('deviceCategory', 'Smart TV');
    else if (view === 'lab') q.delete('deviceCategory');
    api.get(`/reports/dashboard?${q}`).then((r) => setD(r.data)).catch((e) => setError(errMsg(e)));
  };
  useEffect(load, [qs]); // eslint-disable-line
  // Preserve the selected dashboard while filters are changed or cleared.
  const setFilters = (f) => {
    const next = new URLSearchParams();
    if (view !== 'lab') next.set('view', view);
    for (const [key, value] of Object.entries(f)) if (value) next.set(key, value);
    if (view === 'smart-tv') next.set('deviceCategory', 'Smart TV');
    setParams(next);
  };
  const setView = (next) => { const nextParams = new URLSearchParams(params); nextParams.set('view', next); if (next === 'smart-tv') { nextParams.set('deviceCategory', 'Smart TV'); } else { nextParams.delete('deviceCategory'); nextParams.delete('deviceBrand'); } setParams(nextParams); };

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!d || !meta) return <div className="page-loading">Loading dashboard…</div>;
  const k = d.kpis;
  const link = (path, extra = {}) => `${path}?${new URLSearchParams(Object.fromEntries(Object.entries({ ...filters, ...extra }).filter(([, v]) => v)))}`;

  const cards = [
    { label: 'Total Active Schools', value: k.schools, icon: School, tone: 'indigo', to: link('/schools') },
    { label: 'Schools with ICT Lab', value: k.withLab, icon: MonitorCheck, tone: 'green', to: link('/reports', { r: 'school-summary' }) },
    { label: 'Schools without ICT Lab', value: k.withoutLab, icon: MonitorX, tone: 'red', to: link('/reports', { r: 'school-summary', labStatus: 'No Lab' }) },
    { label: 'Lab Establishment in Progress', value: k.labInProgress, icon: Construction, tone: 'amber', to: link('/reports', { r: 'school-summary', labStatus: 'Establishment in Progress' }) },
    { label: 'Total Computers', value: k.computers.total, icon: Cpu, tone: 'sky', to: link('/reports', { r: 'computers' }) },
    { label: 'Computer Functionality', value: k.computers.functionalityPct == null ? '—' : `${k.computers.functionalityPct}%`, sub: `${num(k.computers.working)} working · ${num(k.computers.notWorking)} not working`, icon: Activity, tone: 'blue', to: link('/reports', { r: 'computers' }) },
    { label: 'Smart TV Installed', value: k.devices['Smart TV']?.installed || 0, sub: `${k.devices['Smart TV']?.working || 0} working · ${k.devices['Smart TV']?.notWorking || 0} not working`, icon: Tv, tone: 'violet', to: link('/reports', { r: 'devices', deviceCategory: 'Smart TV' }) },
    { label: 'Interactive Flat Panels', value: k.devices['Interactive Flat Panel']?.installed || 0, sub: `${k.devices['Interactive Flat Panel']?.working || 0} working · ${k.devices['Interactive Flat Panel']?.notWorking || 0} not working`, icon: MonitorCheck, tone: 'blue', to: link('/reports', { r: 'devices', deviceCategory: 'Interactive Flat Panel' }) },
    { label: 'Projectors Installed', value: k.devices.Projector?.installed || 0, sub: `${k.devices.Projector?.working || 0} working · ${k.devices.Projector?.notWorking || 0} not working`, icon: Tv, tone: 'sky', to: link('/reports', { r: 'devices', deviceCategory: 'Projector' }) },
    { label: 'Internet Connected Schools', value: k.internetConnected, icon: Wifi, tone: 'green', to: link('/reports', { r: 'internet' }) },
    { label: 'Schools with ICT Instructor', value: k.ictInstructor, icon: UserCheck, tone: 'indigo', to: link('/reports', { r: 'staff', staff: 'ICT Instructor Samagra Shiksha' }) },
    { label: 'Schools with Computer Teacher', value: k.computerTeacher, icon: Users, tone: 'violet', to: link('/reports', { r: 'staff', staff: 'Computer Teacher' }) },
    { label: 'Pending Repairs', value: d.pending.inspections + d.pending.complaints, sub: `${d.pending.inspections} inspection issues · ${d.pending.complaints} complaints`, icon: Wrench, tone: 'amber', to: link('/reports', { r: 'pending-repairs' }) },
    { label: 'Not Verified in 6 Months', value: k.freshness.notVerified6, icon: CalendarClock, tone: 'red', to: link('/reports', { r: 'not-verified' }) },
  ];

  const devCats = meta.enums.deviceCategory.filter((c) => (view === 'smart-tv' ? c === 'Smart TV' : view === 'other' ? c !== 'Smart TV' : false) && (k.devices[c]?.installed || k.devices[c]?.pending));
  const inetTypes = Object.entries(k.internetByType).sort((a, b) => b[1] - a[1]);
  const exportAll = async () => {
    setBusy(true);
    try { await download('/reports/school-summary', { ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), format: 'xlsx' }, 'school-summary.xlsx'); }
    catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{view === 'smart-tv' ? 'Smart TV Dashboard' : view === 'other' ? 'Other Devices Dashboard' : 'Lab Dashboard'}</h1>
          <p className="muted">Academic year {d.filters.year} · figures from <b>approved</b> school submissions only</p>
        </div>
        <button className="btn btn-success" onClick={exportAll} disabled={busy}><Download size={18} /> {busy ? 'Preparing…' : 'Export Excel'}</button>
      </div>

      <div className="dashboard-tabs card">
        <button className={`chip ${view === 'lab' ? 'active' : ''}`} onClick={() => setView('lab')}>Lab Dashboard</button>
        <button className={`chip ${view === 'smart-tv' ? 'active' : ''}`} onClick={() => setView('smart-tv')}>Smart TV Dashboard</button>
        <button className={`chip ${view === 'other' ? 'active' : ''}`} onClick={() => setView('other')}>Other Dashboard</button>
      </div>
      <IctFilters value={filters} onChange={setFilters} fields={view === 'lab' ? ['year', 'district', 'block', 'category', 'schoolStatus', 'labStatus', 'internetType', 'staff'] : view === 'smart-tv' ? ['year', 'district', 'block', 'category', 'schoolStatus', 'deviceBrand'] : ['year', 'district', 'block', 'category', 'schoolStatus', 'deviceCategory']} />

      <div className="freshness card">
        <div><span className="muted">Data coverage</span><b>{k.reported} of {k.schools} schools approved ({k.freshness.approvedPct}%)</b>
          <div className="bar"><div style={{ width: `${k.freshness.approvedPct}%` }} /></div></div>
        <div><span className="muted">Last approval</span><b>{k.freshness.lastApprovedAt ? fmtDateTime(k.freshness.lastApprovedAt) : 'None yet'}</b></div>
        <div className="fresh-status">
          {meta.enums.submissionStatus.map((s) => (
            <Link key={s} to={link('/data', { status: s })} className="fresh-chip"><SubBadge status={s} /><b>{k.submission[s]}</b></Link>
          ))}
        </div>
      </div>

      <div className="stat-grid">
        {cards.filter((card) => view === 'lab' ? !['Smart TV Installed', 'Interactive Flat Panels', 'Projectors Installed'].includes(card.label) : view === 'smart-tv' ? card.label === 'Smart TV Installed' : ['Interactive Flat Panels', 'Projectors Installed'].includes(card.label)).map(({ label, value, sub, icon: Icon, tone, to }) => (
          <Link key={label} to={to} className={`stat stat-${tone}`}>
            <div className="stat-icon"><Icon size={24} /></div>
            <div><div className="stat-label">{label}</div><div className="stat-value">{typeof value === 'number' ? num(value) : value}</div>{sub && <div className="stat-sub">{sub}</div>}</div>
          </Link>
        ))}
      </div>

      {k.reported === 0 ? (
        <section className="card empty-state">
          <h3>No approved data yet for {d.filters.year}</h3>
          <p className="muted">Charts appear once schools submit their ICT data and it is approved. Track progress under <Link className="link" to="/data">Data Submissions</Link>.</p>
        </section>
      ) : (
        <div className="grid-2">
          {view === 'lab' && <section className="card">
            <h3>Computer Status</h3>
            <ChartBox type="doughnut" label="Computer status" data={{
              labels: ['Working', 'Not Working', 'Under Repair', 'Unused / Stored'],
              datasets: [{ data: [k.computers.working, k.computers.notWorking, k.computers.underRepair, k.computers.unused], backgroundColor: [PALETTE.green, PALETTE.red, PALETTE.amber, PALETTE.gray] }],
            }} options={{ plugins: { legend: { position: 'bottom' } }, cutout: '62%' }} />
          </section>}
          {view === 'lab' && <section className="card">
            <h3>ICT Lab Status</h3>
            <ChartBox type="bar" label="ICT lab status" data={{
              labels: meta.enums.labStatus,
              datasets: [{ label: 'Schools', data: meta.enums.labStatus.map((s) => k.labStatus[s]), backgroundColor: [PALETTE.green, PALETTE.teal, PALETTE.red, PALETTE.amber, PALETTE.gray], borderRadius: 6 }],
            }} options={{ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { precision: 0 } } } }} />
          </section>}
          {view !== 'lab' && <section className="card">
            <h3>{view === 'smart-tv' ? 'Smart TV status' : 'Other device status'}</h3>
            {devCats.length === 0 ? <p className="empty">No devices reported</p> : (
              <ChartBox type="bar" label="Devices by status" data={{
                labels: devCats,
                datasets: [
                  { label: 'Working', data: devCats.map((c) => k.devices[c].working), backgroundColor: PALETTE.green, borderRadius: 4 },
                  { label: 'Not Working', data: devCats.map((c) => k.devices[c].notWorking), backgroundColor: PALETTE.red, borderRadius: 4 },
                  { label: 'Under Repair', data: devCats.map((c) => k.devices[c].underRepair), backgroundColor: PALETTE.amber, borderRadius: 4 },
                  { label: 'Installation Pending', data: devCats.map((c) => k.devices[c].pending), backgroundColor: PALETTE.gray, borderRadius: 4 },
                ],
              }} options={{ plugins: { legend: { position: 'bottom' } }, scales: { x: { stacked: true }, y: { stacked: true, ticks: { precision: 0 } } } }} />
            )}
          </section>}
          {view === 'lab' && <section className="card">
            <h3>Schools by Internet Type</h3>
            <ChartBox type="bar" label="Internet types" data={{
              labels: inetTypes.map(([t]) => t),
              datasets: [{ label: 'Schools', data: inetTypes.map(([, v]) => v), backgroundColor: inetTypes.map(([t]) => (t === 'No Connection' ? PALETTE.red : PALETTE.sky)), borderRadius: 6 }],
            }} options={{ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { precision: 0 } } } }} />
            <p className="muted small">A school with several connection types is counted under each type.</p>
          </section>}
        </div>
      )}

      {view === 'lab' && <section className="card">
        <div className="card-head"><h3>District-wise Summary</h3><Link className="link" to={link('/reports', { r: 'district-summary' })}>Full report →</Link></div>
        <GeoTable rows={d.byDistrict} label="District" />
      </section>}
      {view === 'lab' && <section className="card">
        <div className="card-head"><h3>Block-wise Summary</h3><Link className="link" to={link('/reports', { r: 'block-summary' })}>Full report →</Link></div>
        <GeoTable rows={d.byBlock} label="District / Block" />
      </section>}
      {view === 'lab' && <section className="card">
        <h3>Data Submission Status by Block</h3>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>District / Block</th>{meta.enums.submissionStatus.map((s) => <th key={s} className="right">{s}</th>)}</tr></thead>
            <tbody>
              {d.submissionByGeo.length === 0 && <tr><td colSpan={6} className="empty">No schools</td></tr>}
              {d.submissionByGeo.map((r) => <tr key={r.key}><td><b>{r.key}</b></td>{meta.enums.submissionStatus.map((s) => <td key={s} className="right">{r[s]}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      </section>}
    </div>
  );
}

function GeoTable({ rows, label }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>{label}</th><th className="right">Schools</th><th className="right">Approved</th><th className="right">With Lab</th><th className="right">Computers</th>
          <th className="right">Working</th><th className="right">Functionality</th><th className="right">Internet</th><th className="right">ICT Instructor</th><th className="right">Comp. Teacher</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={10} className="empty">No schools</td></tr>}
          {rows.map((r) => (
            <tr key={r.key}><td><b>{r.key}</b></td><td className="right">{r.schools}</td><td className="right">{r.approved}</td><td className="right">{r.withLab}</td>
              <td className="right">{num(r.computers)}</td><td className="right">{num(r.working)}</td><td className="right">{r.functionalityPct == null ? '—' : `${r.functionalityPct}%`}</td>
              <td className="right">{r.internetConnected}</td><td className="right">{r.ictInstructor}</td><td className="right">{r.computerTeacher}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
