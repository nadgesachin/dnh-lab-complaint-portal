import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Save, Cpu } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import LoadError from '../../components/LoadError';
import { useToast } from '../../context/ToastContext';
import { useMeta, loadMeta } from '../../ict/meta';
import { Select } from '../../ict/ui';

export default function Masters() {
  const toast = useToast();
  const meta = useMeta();
  const [blocks, setBlocks] = useState(null);
  const [error, setError] = useState('');
  const [nb, setNb] = useState({ district: '', name: '' });
  const [year, setYear] = useState('');
  const [names, setNames] = useState({});

  const load = () => { setError(''); api.get('/masters/blocks').then((r) => setBlocks(r.data)).catch((e) => setError(errMsg(e))); };
  useEffect(load, []);
  useEffect(() => { if (meta) setYear(meta.academicYear); }, [meta]);
  const refresh = () => { load(); loadMeta(true).catch(() => {}); };

  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/masters/blocks', nb); toast(`Block ${nb.name} added`); setNb({ district: nb.district, name: '' }); refresh(); } catch (e2) { toast(errMsg(e2), 'error'); }
  };
  const update = async (b, body, msg) => {
    try { await api.put(`/masters/blocks/${b._id}`, body); toast(msg); setNames((n) => ({ ...n, [b._id]: undefined })); refresh(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const remove = async (b) => {
    if (!window.confirm(`Delete block ${b.name}?`)) return;
    try { await api.delete(`/masters/blocks/${b._id}`); toast('Block deleted'); refresh(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const saveYear = async () => {
    if (!window.confirm(`Set the current academic year to ${year}? New data entry will be for ${year}; earlier years stay available in reports.`)) return;
    try { await api.put('/masters/academic-year', { academicYear: year }); toast(`Academic year set to ${year}`); loadMeta(true).catch(() => {}); } catch (e) { toast(errMsg(e), 'error'); }
  };

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!blocks || !meta) return <div className="page-loading">Loading…</div>;
  const y = new Date().getFullYear();
  const yearOptions = [...new Set([meta.academicYear, ...[y - 2, y - 1, y, y + 1].map((s) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`)])].sort();

  return (
    <div className="page">
      <div className="page-head"><div><h1>Masters</h1><p className="muted">Dropdown lists used by every form and report</p></div></div>
      <div className="grid-2">
        <section className="card">
          <h3>Current Academic Year</h3>
          <p className="muted small">School data is collected per academic year. When a new year starts, schools begin from their last approved data.</p>
          <div className="filters-inline">
            <Select value={year} onChange={setYear} options={yearOptions} placeholder="Select" />
            <button className="btn btn-primary" disabled={!year || year === meta.academicYear} onClick={saveYear}><Save size={16} /> Save</button>
          </div>
        </section>
        <section className="card">
          <h3>Districts</h3>
          <p>{meta.enums.district.join(' · ')}</p>
          <p className="muted small">Fixed as per the UT administration. Lab complaint components are managed separately:</p>
          <Link className="btn btn-light btn-sm fit" to="/admin/components"><Cpu size={15} /> Lab Components</Link>
        </section>
      </div>
      <section className="card">
        <h3>Blocks</h3>
        <form className="filters-inline mb" onSubmit={add}>
          <Select required aria-label="District" value={nb.district} onChange={(v) => setNb({ ...nb, district: v })} options={meta.enums.district} placeholder="District" />
          <input required placeholder="New block name" value={nb.name} maxLength={100} onChange={(e) => setNb({ ...nb, name: e.target.value })} />
          <button className="btn btn-primary"><Plus size={16} /> Add block</button>
        </form>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>District</th><th>Block</th><th className="right">Schools</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {blocks.map((b) => (
                <tr key={b._id}>
                  <td>{b.district}</td>
                  <td><div className="input-btn"><input value={names[b._id] ?? b.name} onChange={(e) => setNames({ ...names, [b._id]: e.target.value })} aria-label="Block name" />
                    {names[b._id] !== undefined && names[b._id] !== b.name && <button className="btn btn-primary btn-sm" onClick={() => update(b, { name: names[b._id] }, 'Block renamed (schools and operators updated)')}>Rename</button>}</div></td>
                  <td className="right">{b.schoolCount}</td>
                  <td><span className={`badge ${b.isActive ? 'badge-green' : 'badge-gray'}`}>{b.isActive ? 'Active' : 'Inactive'}</span></td>
                  <td className="actions">
                    <button className="btn btn-light btn-sm" onClick={() => update(b, { isActive: !b.isActive }, b.isActive ? 'Block deactivated' : 'Block activated')}>{b.isActive ? 'Deactivate' : 'Activate'}</button>
                    {b.schoolCount === 0 && <button className="btn btn-danger-light btn-sm" onClick={() => remove(b)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
