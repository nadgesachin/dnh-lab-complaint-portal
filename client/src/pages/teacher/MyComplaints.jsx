import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, ImageIcon } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import StatusBadge, { STATUSES } from '../../components/StatusBadge';
import ComplaintDetail from '../../components/ComplaintDetail';
import Pagination from '../../components/Pagination';
import { fmtDateTime } from '../../components/format';

export default function MyComplaints() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const page = Number(params.get('page')) || 1;
  const openId = params.get('open');
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(null);
  const toast = useToast();

  useEffect(() => {
    setLoading(true);
    api.get('/complaints', { params: { status: status || undefined, page } })
      .then((r) => setData(r.data)).catch((e) => toast(errMsg(e), 'error')).finally(() => setLoading(false));
  }, [status, page]); // eslint-disable-line

  useEffect(() => {
    if (!openId) return;
    api.get(`/complaints/${openId}`).then((r) => setSel(r.data)).catch((e) => toast(errMsg(e), 'error'));
  }, [openId]); // eslint-disable-line
  const closeDetail = () => {
    setSel(null);
    if (openId) { const p = new URLSearchParams(params); p.delete('open'); setParams(p, { replace: true }); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>My Complaints</h1><p className="muted">Track the status of complaints you registered</p></div>
        <Link to="/teacher/new" className="btn btn-primary"><Plus size={18} /> New Complaint</Link>
      </div>
      <div className="chips">
        {['', ...STATUSES].map((s) => (
          <button key={s || 'all'} className={`chip ${status === s ? 'active' : ''}`} onClick={() => setParams(s ? { status: s } : {})}>{s || 'All'}</button>
        ))}
      </div>
      <section className="card">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Complaint ID</th><th>Component</th><th>Description</th><th>Date &amp; Time</th><th>Status</th><th>Admin Remarks</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="empty">Loading…</td></tr>}
              {!loading && data.items.length === 0 && <tr><td colSpan={6} className="empty">No complaints found</td></tr>}
              {!loading && data.items.map((c) => (
                <tr key={c._id} className="clickable" onClick={() => setSel(c)}>
                  <td className="mono">{c.complaintId}</td><td>{c.component?.name}</td>
                  <td className="truncate">{c.image && <ImageIcon size={14} className="inline-ic" />}{c.description}</td>
                  <td className="nowrap">{fmtDateTime(c.createdAt)}</td><td><StatusBadge status={c.status} /></td>
                  <td className="truncate">{c.remarks || <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pages={data.pages} total={data.total} onChange={(p) => setParams({ ...(status && { status }), page: p })} />
      </section>
      {sel && <ComplaintDetail complaint={sel} onClose={closeDetail}
        onUpdated={(u) => setData((d) => ({ ...d, items: d.items.map((x) => (x._id === u._id ? u : x)) }))} />}
    </div>
  );
}
