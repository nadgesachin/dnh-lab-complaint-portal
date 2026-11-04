import { useState } from 'react';
import Modal from './Modal';
import StatusBadge, { STATUSES } from './StatusBadge';
import AuthImage from './AuthImage';
import { fmtDateTime } from './format';
import api, { errMsg } from '../api/client';
import { useToast } from '../context/ToastContext';

export default function ComplaintDetail({ complaint: c, onClose, onUpdated, admin }) {
  const toast = useToast();
  const [status, setStatus] = useState(c.status);
  const [remarks, setRemarks] = useState(c.remarks || '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (['Resolved', 'Rejected'].includes(status) && !remarks.trim())
      return toast(`Please add remarks before marking it ${status}`, 'error');
    setBusy(true);
    try {
      const { data } = await api.patch(`/complaints/${c._id}/status`, { status, remarks });
      toast(`Complaint ${data.complaintId} updated`);
      onUpdated?.(data);
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <Modal wide title={`Complaint ${c.complaintId}`} onClose={onClose}
      footer={admin && (
        <>
          <button className="btn btn-light" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Update'}</button>
        </>
      )}>
      <div className="detail-grid">
        <div>
          <dl className="dl">
            <dt>Status</dt><dd><StatusBadge status={c.status} /></dd>
            <dt>School</dt><dd>{c.school?.name}{c.school?.udiseCode && <span className="muted"> ({c.school.udiseCode})</span>}</dd>
            <dt>Teacher</dt><dd>{c.teacher?.name}{c.teacher?.phone ? <span className="muted"> · {c.teacher.phone}</span> : null}</dd>
            <dt>Component</dt><dd>{c.component?.name}</dd>
            {c.systemNumber && <><dt>System / Asset No.</dt><dd>{c.systemNumber}</dd></>}
            <dt>Registered</dt><dd>{fmtDateTime(c.createdAt)}</dd>
            <dt>Description</dt><dd className="pre">{c.description}</dd>
            {!admin && c.remarks && <><dt>Admin Remarks</dt><dd className="pre">{c.remarks}</dd></>}
          </dl>
          {c.image && <AuthImage complaintId={c._id} alt="Faulty equipment" />}
        </div>
        <div>
          {admin && (
            <div className="panel-soft">
              <h4>Update Status</h4>
              <label className="field"><span>Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  {STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <label className="field"><span>Resolution remarks {['Resolved', 'Rejected'].includes(status) && '*'}</span>
                <textarea rows={4} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Technician visited, replaced SMPS." />
              </label>
            </div>
          )}
          <h4 className="mt">Timeline</h4>
          <ol className="timeline">
            {[...(c.history || [])].reverse().map((h, i) => (
              <li key={i}>
                <div className="tl-head"><StatusBadge status={h.status} /><span className="muted">{fmtDateTime(h.at)}</span></div>
                {h.remarks && <div className="tl-text">{h.remarks}</div>}
                {h.by && <div className="muted small">by {h.by.name}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  );
}
