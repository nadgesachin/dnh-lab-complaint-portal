import { ImageIcon, MessageSquare, ChevronRight } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { fmtDateTime } from './format';
import { deviceLabel, DeviceIcon } from './devices';

// One teacher submission ("complaint") with all its devices and how many are fixed.
export default function RequestCard({ request: r, onOpen, compact }) {
  const list = r.complaints || [];
  const s = r.summary || {};
  // Count real units: an entry "Printer ×2" is two devices; partly fixed entries count what is fixed
  const units = list.reduce((a, c) => a + (c.quantity || 1), 0);
  const fixed = list.reduce((a, c) => a + (c.status === 'Resolved' ? (c.quantity || 1) : Math.min(c.fixedQty || 0, c.quantity || 1)), 0);
  const rejected = list.filter((c) => c.status === 'Rejected').reduce((a, c) => a + (c.quantity || 1), 0);
  const pct = units ? Math.round((fixed / units) * 100) : 0;
  const head = r.requestNo || list[0]?.complaintId;
  return (
    <section className={`card request-card ${compact ? 'compact' : ''}`}>
      <div className="rq-head">
        <div>
          <div className="rq-title"><span className="mono">{head}</span>
            {units > 1 && <span className="muted"> · {units} devices</span>}</div>
          <div className="muted small">{fmtDateTime(r.createdAt)}</div>
        </div>
        <div className="rq-state">
          {s.open > 0
            ? <span className="badge badge-amber">{s.open} open</span>
            : <span className="badge badge-green">All closed</span>}
        </div>
      </div>
      {units > 1 && (
        <div className="rq-progress" aria-label={`${fixed} of ${units} repaired`}>
          <div className="bar"><i style={{ width: `${pct}%` }} /></div>
          <small className="muted">{fixed} of {units} repaired{rejected ? ` · ${rejected} rejected` : ''}{s.inProgress ? ` · ${s.inProgress} being worked on` : ''}</small>
        </div>
      )}
      <ul className="rq-devices">
        {list.map((c) => (
          <li key={c._id} className="clickable" onClick={() => onOpen(c)}>
            <div className="item-ic"><DeviceIcon name={c.component?.name} size={18} /></div>
            <div className="rq-body">
              <div><b>{deviceLabel(c.component)}</b>{c.systemNumber && <span> · {c.systemNumber}</span>}
                {(c.quantity || 1) > 1 && <span className="qty">×{c.quantity}{c.fixedQty ? ` (${c.fixedQty} fixed)` : ''}</span>}</div>
              <div className="truncate muted small">
                {c.image && <ImageIcon size={13} className="inline-ic" />}
                {c.comments?.length > 0 && <MessageSquare size={13} className="inline-ic" />}
                {c.problems?.length ? c.problems.join(' · ') : c.description}
              </div>
              {c.remarks && ['Resolved', 'Rejected'].includes(c.status) && <div className="rq-remark small truncate">Admin: {c.remarks}</div>}
            </div>
            <StatusBadge status={c.status} />
            <ChevronRight size={16} className="muted rq-go" />
          </li>
        ))}
      </ul>
    </section>
  );
}
