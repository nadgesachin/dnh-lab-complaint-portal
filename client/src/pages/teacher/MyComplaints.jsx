import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import api, { errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import ComplaintDetail from '../../components/ComplaintDetail';
import Pagination from '../../components/Pagination';
import RequestCard from '../../components/RequestCard';

// One card per complaint the teacher sent, listing every device in it with its own status.
export default function MyComplaints() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const request = params.get('request') || '';
  const page = Number(params.get('page')) || 1;
  const openId = params.get('open');
  const [data, setData] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(null);
  const toast = useToast();

  const load = () => {
    setLoading(true);
    api.get('/complaints/requests', { params: { status: status || undefined, request: request || undefined, page } })
      .then((r) => setData(r.data)).catch((e) => toast(errMsg(e), 'error')).finally(() => setLoading(false));
  };
  useEffect(load, [status, request, page]); // eslint-disable-line

  useEffect(() => {
    if (!openId) return;
    api.get(`/complaints/${openId}`).then((r) => setSel(r.data)).catch((e) => toast(errMsg(e), 'error'));
  }, [openId]); // eslint-disable-line
  const closeDetail = () => {
    setSel(null);
    if (openId) { const p = new URLSearchParams(params); p.delete('open'); setParams(p, { replace: true }); }
  };
  // Older links used Resolved / Rejected; both mean "nothing left open"
  const tab = ['Resolved', 'Rejected', 'Closed'].includes(status) ? 'Closed' : status;

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>My Complaints</h1><p className="muted">Every device you reported and what happened to it</p></div>
        <Link to="/teacher/new" className="btn btn-primary"><Plus size={18} /> Report a Problem</Link>
      </div>
      {request ? (
        <div className="chips"><button className="chip active" onClick={() => setParams({})}>{request} <X size={14} /></button></div>
      ) : (
        <div className="chips">
          {[['', 'All'], ['Open', 'Still open'], ['Closed', 'Closed']].map(([s, label]) => (
            <button key={s || 'all'} className={`chip ${tab === s ? 'active' : ''}`} onClick={() => setParams(s ? { status: s } : {})}>{label}</button>
          ))}
        </div>
      )}
      {loading && <div className="card"><p className="empty">Loading…</p></div>}
      {!loading && data.items.length === 0 && <div className="card"><p className="empty">No complaints found</p></div>}
      {!loading && data.items.map((r) => (
        <RequestCard key={r.requestNo || r.complaints[0]?._id} request={r} onOpen={setSel} />
      ))}
      <Pagination page={page} pages={data.pages} total={data.total} onChange={(p) => setParams({ ...(status && { status }), page: p })} />
      {sel && <ComplaintDetail complaint={sel} onClose={closeDetail} onUpdated={load} />}
    </div>
  );
}
