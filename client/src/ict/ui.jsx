// Small shared building blocks for the ICT Lab pages.
import { useEffect, useRef } from 'react';
import { useMeta, blocksFor } from './meta';

export const SUB_CLS = { 'Not Started': 'gray', Draft: 'amber', Submitted: 'blue', Returned: 'red', Approved: 'green' };
export const ISSUE_CLS = { Open: 'amber', 'In Progress': 'blue', Resolved: 'green', Closed: 'gray', 'Not Applicable': 'gray' };
export const ROLE_LABEL = { admin: 'UT Super Admin', operator: 'District/Block Operator', teacher: 'School User', viewer: 'Viewer / Senior Officer', auditor: 'Auditor' };

export const SubBadge = ({ status }) => <span className={`badge badge-${SUB_CLS[status] || 'gray'}`}>{status}</span>;
export const IssueBadge = ({ status }) => <span className={`badge badge-${ISSUE_CLS[status] || 'gray'}`}>{status}</span>;

// YYYY-MM-DD -> DD-MM-YYYY (as used on government forms)
export const dmy = (d) => {
  if (!d) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d.split('-').reverse().join('-');
  const x = new Date(d);
  return isNaN(x) ? d : x.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }).replace(/\//g, '-');
};
export const todayISO = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const num = (v) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('en-IN'));

export function Select({ value, onChange, options, placeholder = 'Select', disabled, ...rest }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} {...rest}>
      <option value="">{placeholder}</option>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}

// Filter bar shared by the dashboard and reports. `fields` picks which filters to show.
const ALL = ['year', 'district', 'block', 'category', 'schoolStatus', 'labStatus', 'internetType', 'deviceCategory', 'staff'];
export function IctFilters({ value, onChange, fields = ALL, children }) {
  const meta = useMeta();
  if (!meta) return null;
  const e = meta.enums;
  const set = (k, v) => onChange({ ...value, [k]: v, ...(k === 'district' ? { block: '' } : {}) });
  const F = {
    year: <Select key="year" aria-label="Academic year" value={value.year || meta.academicYear} onChange={(v) => set('year', v)} options={meta.years} placeholder="Academic year" />,
    district: <Select key="district" aria-label="District" value={value.district} onChange={(v) => set('district', v)} options={e.district} placeholder="All districts" />,
    block: <Select key="block" aria-label="Block" value={value.block} onChange={(v) => set('block', v)} options={blocksFor(meta, value.district)} placeholder="All blocks" />,
    category: <Select key="category" aria-label="School category" value={value.category} onChange={(v) => set('category', v)} options={e.category} placeholder="All categories" />,
    schoolStatus: <Select key="schoolStatus" aria-label="School status" value={value.schoolStatus} onChange={(v) => set('schoolStatus', v)}
      options={[{ value: 'all', label: 'All statuses' }, ...e.schoolStatus]} placeholder="Active schools" />,
    labStatus: <Select key="labStatus" aria-label="ICT lab status" value={value.labStatus} onChange={(v) => set('labStatus', v)} options={[...e.labStatus, { value: 'No Lab', label: 'No ICT Lab' }]} placeholder="Any lab status" />,
    internetType: <Select key="internetType" aria-label="Internet type" value={value.internetType} onChange={(v) => set('internetType', v)} options={e.connectionType} placeholder="Any internet type" />,
    deviceCategory: <Select key="deviceCategory" aria-label="Device category" value={value.deviceCategory} onChange={(v) => set('deviceCategory', v)} options={e.deviceCategory} placeholder="All devices" />,
    deviceBrand: <Select key="deviceBrand" aria-label="Smart TV brand" value={value.deviceBrand} onChange={(v) => set('deviceBrand', v)} options={meta.deviceBrands || []} placeholder="All Smart TV brands" />,
    staff: <Select key="staff" aria-label="Staff availability" value={value.staff} onChange={(v) => set('staff', v)}
      options={['ICT Instructor Samagra Shiksha', 'Computer Instructor Outsource', 'Part Time Computer Instructor', 'Computer Teacher']} placeholder="Any staff" />,
  };
  const active = fields.filter((k) => k !== 'year' && value[k]).length;
  return (
    <div className="card ict-filters">
      {fields.map((k) => F[k])}
      {active > 0 && <button className="btn btn-light btn-sm" onClick={() => onChange({ year: value.year })}>Clear ({active})</button>}
      {children}
    </div>
  );
}

// Lazy Chart.js wrapper (only bar + doughnut are registered to keep the bundle small)
let chartLib = null;
const getChart = async () => {
  if (!chartLib) chartLib = (await import('./chart.js')).default;
  return chartLib;
};
export function ChartBox({ type, data, options, height = 240, label }) {
  const ref = useRef(null);
  useEffect(() => {
    let chart, dead = false;
    getChart().then((Chart) => {
      if (dead || !ref.current) return;
      chart = new Chart(ref.current, { type, data, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, ...options } });
    });
    return () => { dead = true; chart?.destroy(); };
  }, [type, JSON.stringify(data), JSON.stringify(options)]); // eslint-disable-line
  return <div className="chart-box" style={{ height }}><canvas ref={ref} role="img" aria-label={label} /></div>;
}

export const PALETTE = { green: '#16a34a', red: '#dc2626', amber: '#d97706', blue: '#1d5bd8', gray: '#94a3b8', navy: '#0b2a5b', violet: '#7c3aed', sky: '#0284c7', teal: '#0d9488' };
