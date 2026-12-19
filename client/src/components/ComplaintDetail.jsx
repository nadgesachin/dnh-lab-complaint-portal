import { useEffect, useRef, useState } from 'react';
import { Trash2, ImagePlus, RefreshCw, Send, RotateCcw, Layers } from 'lucide-react';
import { deviceLabel, DeviceIcon } from './devices';
import Modal from './Modal';
import StatusBadge, { STATUSES } from './StatusBadge';
import AuthImage from './AuthImage';
import { fmtDateTime, isOverdue } from './format';
import api, { errMsg } from '../api/client';
import { useToast } from '../context/ToastContext';
import compressImage from './compressImage';

// Wrapper: lets the user jump between devices of the same request without closing the dialog
export default function ComplaintDetail(props) {
  const [cur, setCur] = useState(props.complaint);
  useEffect(() => setCur(props.complaint), [props.complaint]);
  return <Detail key={cur._id} {...props} complaint={cur} onSwitch={setCur} />;
}

// One-tap remark text for the most common updates (the admin can still edit it)
const QUICK_REMARKS = {
  'In Progress': ['Technician will visit the school.', 'Spare part ordered.', 'Forwarded to vendor under warranty.'],
  Resolved: ['Technician visited and fixed the problem.', 'Faulty part replaced.', 'Fixed over phone guidance.'],
  Rejected: ['Duplicate complaint.', 'Device is working on inspection.', 'Not covered under the lab scheme.'],
};

function Detail({ complaint, onClose, onUpdated, admin, onSwitch }) {
  const toast = useToast();
  const [c, setC] = useState(complaint); // local copy so photo changes show immediately
  // Other devices sent in the same complaint (request)
  const [siblings, setSiblings] = useState([]);
  useEffect(() => {
    if (!c.requestNo) return;
    api.get('/complaints', { params: { request: c.requestNo, limit: 100 } })
      .then((r) => setSiblings(r.data.items.sort((a, b) => a.complaintId.localeCompare(b.complaintId)))).catch(() => {});
  }, [c.requestNo]);
  const others = siblings.filter((x) => x._id !== c._id);
  const openOthers = others.filter((x) => x.status !== 'Resolved' && x.status !== 'Rejected');
  const [applyAll, setApplyAll] = useState(false);
  const [fixedQty, setFixedQty] = useState(c.fixedQty || 0);
  const qty = c.quantity || 1;
  // Teacher: "still not working" after it was marked Resolved
  const [reopening, setReopening] = useState(false);
  const [reason, setReason] = useState('');
  const reopen = async () => {
    if (!reason.trim()) return toast('Please tell what is still not working', 'error');
    setBusy(true);
    try {
      const { data } = await api.post(`/complaints/${c._id}/reopen`, { reason: reason.trim() });
      setC(data); onUpdated?.(data); setReopening(false); setReason('');
      toast('Complaint reopened. The admin has been informed.');
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef(null);
  // Teachers can change the photo only while Pending; admins can remove it any time
  const canDeletePhoto = admin || c.status === 'Pending';
  const canUploadPhoto = !admin && c.status === 'Pending';

  const applyUpdate = (data, msg) => { setC(data); onUpdated?.(data); toast(msg); };

  const deletePhoto = async () => {
    if (!window.confirm('Delete this photo permanently? This cannot be undone.')) return;
    setPhotoBusy(true);
    try { applyUpdate((await api.delete(`/complaints/${c._id}/image`)).data, 'Photo deleted'); }
    catch (e) { toast(errMsg(e), 'error'); } finally { setPhotoBusy(false); }
  };

  const uploadPhoto = async (raw) => {
    if (!raw) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(raw.type)) return toast('Please choose a JPG, PNG or WEBP image', 'error');
    setPhotoBusy(true);
    try {
      const file = await compressImage(raw);
      if (file.size > 5 * 1024 * 1024) throw new Error('Image is still over 5 MB after compression. Please choose a smaller photo.');
      const fd = new FormData();
      fd.append('image', file);
      applyUpdate((await api.put(`/complaints/${c._id}/image`, fd)).data, c.image ? 'Photo replaced' : 'Photo added');
    } catch (e) { toast(errMsg(e), 'error'); } finally { setPhotoBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  const [status, setStatus] = useState(c.status);
  const [remarks, setRemarks] = useState(c.remarks || '');
  const [assignedTo, setAssignedTo] = useState(c.assignedTo || '');
  const [dueDate, setDueDate] = useState(c.dueDate || '');
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (['Resolved', 'Rejected'].includes(status) && !remarks.trim())
      return toast(`Please add remarks before marking it ${status}`, 'error');
    setBusy(true);
    try {
      const { data } = await api.patch(`/complaints/${c._id}/status`, { status, remarks, assignedTo, dueDate, ...(qty > 1 && { fixedQty: status === 'Resolved' && fixedQty === (c.fixedQty || 0) ? qty : fixedQty }) });
      let msg = `Complaint ${data.complaintId} updated`;
      if (applyAll && openOthers.length) {
        const { data: b } = await api.post('/complaints/bulk-status', { ids: openOthers.map((x) => x._id), status, remarks: remarks.trim(), assignedTo });
        msg = `${b.updated + 1} devices updated`;
      }
      toast(msg);
      setC(data);
      onUpdated?.(data);
      onClose();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  const addComment = async (e) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    setCommentBusy(true);
    try {
      const { data } = await api.post(`/complaints/${c._id}/comments`, { text });
      setC(data);
      onUpdated?.(data);
      setCommentText('');
      toast('Comment added');
    } catch (err) { toast(errMsg(err), 'error'); } finally { setCommentBusy(false); }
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
            <dt>Device</dt><dd className="dev-line"><DeviceIcon name={c.component?.name} size={17} /> {admin ? c.component?.name : deviceLabel(c.component)}
              {qty > 1 && <span className="qty">×{qty}</span>}</dd>
            {c.systemNumber && <><dt>Which one</dt><dd>{c.systemNumber}</dd></>}
            {qty > 1 && <><dt>Units fixed</dt><dd><b>{c.fixedQty || 0}</b> of {qty}</dd></>}
            {c.requestNo && <><dt>Complaint No.</dt><dd className="mono">{c.requestNo}{siblings.length > 1 && <span className="muted"> · {siblings.length} entries</span>}</dd></>}
            <dt>Registered</dt><dd>{fmtDateTime(c.createdAt)}</dd>
            {c.assignedTo && <><dt>Assigned To</dt><dd>{c.assignedTo}</dd></>}
            {c.dueDate && <><dt>Target Due Date</dt><dd>{c.dueDate}{isOverdue(c) && <span className="badge badge-red overdue">Overdue</span>}</dd></>}
            {c.problems?.length > 0 ? (
              <><dt>Problem</dt><dd><div className="problem-chips static">{c.problems.map((p) => <span key={p} className="pchip on">{p}</span>)}</div>
                {c.note && <div className="pre mt-xs">{c.note}</div>}</dd></>
            ) : <><dt>Description</dt><dd className="pre">{c.description}</dd></>}
            {c.reopenCount > 0 && <><dt>Reopened</dt><dd><span className="badge badge-amber">{c.reopenCount} time{c.reopenCount > 1 ? 's' : ''}</span></dd></>}
            {!admin && c.remarks && <><dt>Admin Remarks</dt><dd className="pre">{c.remarks}</dd></>}
          </dl>
          {c.image && <AuthImage complaintId={c._id} version={c.image} alt="Faulty equipment" />}
          {(c.image ? canDeletePhoto || canUploadPhoto : canUploadPhoto) && (
            <div className="photo-actions">
              {canUploadPhoto && (
                <button type="button" className="btn btn-light btn-sm" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
                  {c.image ? <><RefreshCw size={15} /> Change photo</> : <><ImagePlus size={15} /> Add photo</>}
                </button>
              )}
              {c.image && canDeletePhoto && (
                <button type="button" className="btn btn-danger-light btn-sm" disabled={photoBusy} onClick={deletePhoto}>
                  <Trash2 size={15} /> Delete photo
                </button>
              )}
              {photoBusy && <span className="muted small">Please wait…</span>}
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => uploadPhoto(e.target.files[0])} />
            </div>
          )}
          {!admin && c.status !== 'Pending' && c.image && <p className="muted small">The photo can no longer be changed because the admin has started working on this complaint.</p>}
          {!admin && c.status === 'Resolved' && (
            <div className="reopen-box">
              {!reopening ? (
                <button type="button" className="btn btn-light btn-sm" onClick={() => setReopening(true)}><RotateCcw size={15} /> Still not working? Reopen</button>
              ) : (
                <>
                  <label className="field"><span>What is still not working?</span>
                    <textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Screen went blank again after two days" autoFocus /></label>
                  <div className="photo-actions">
                    <button type="button" className="btn btn-light btn-sm" onClick={() => { setReopening(false); setReason(''); }}>Cancel</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={reopen} disabled={busy}>Reopen complaint</button>
                  </div>
                </>
              )}
            </div>
          )}
          {others.length > 0 && (
            <div className="sibling-box">
              <h4><Layers size={16} /> Other devices in this complaint</h4>
              <ul className="mini-list">
                {others.map((x) => (
                  <li key={x._id} className="clickable" onClick={() => onSwitch(x)}>
                    <DeviceIcon name={x.component?.name} size={16} />
                    <span>{deviceLabel(x.component)}{x.systemNumber ? ` · ${x.systemNumber}` : ''}{(x.quantity || 1) > 1 ? ` ×${x.quantity}` : ''}
                      <small className="muted mono"> {x.complaintId}</small></span>
                    <StatusBadge status={x.status} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div>
          {admin && (
            <div className="panel-soft">
              <h4>Update Status</h4>
              <div className="field"><span>Status</span>
                <div className="seg" role="radiogroup" aria-label="Status">
                  {STATUSES.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={status === s}
                      className={`seg-btn seg-${s.replace(' ', '').toLowerCase()} ${status === s ? 'on' : ''}`} onClick={() => setStatus(s)}>{s}</button>
                  ))}
                </div>
              </div>
              <div className="form-row">
                <label className="field"><span>Assign Officer / Vendor</span>
                  <input value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} placeholder="e.g. NIC / Vendor Tech" />
                </label>
                <label className="field"><span>Target Due Date</span>
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </label>
              </div>
              {qty > 1 && (
                <label className="field"><span>Units fixed (out of {qty})</span>
                  <input type="number" min={0} max={qty} value={status === 'Resolved' && fixedQty === (c.fixedQty || 0) ? qty : fixedQty}
                    onChange={(e) => setFixedQty(Math.max(0, Math.min(qty, parseInt(e.target.value, 10) || 0)))} />
                </label>
              )}
              <label className="field"><span>Resolution remarks {['Resolved', 'Rejected'].includes(status) && '*'}</span>
                <textarea rows={3} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Technician visited, replaced SMPS." />
              </label>
              {(QUICK_REMARKS[status] || []).length > 0 && (
                <div className="quick-remarks" aria-label="Quick remarks">
                  {QUICK_REMARKS[status].map((t) => (
                    <button key={t} type="button" className="chip chip-sm" onClick={() => setRemarks(remarks.trim() ? `${remarks.trim()} ${t}` : t)}>+ {t}</button>
                  ))}
                </div>
              )}
              {openOthers.length > 0 && (
                <label className="check-line">
                  <input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} />
                  <span>Also set the other {openOthers.length} open device{openOthers.length > 1 ? 's' : ''} of {c.requestNo} to “{status}”</span>
                </label>
              )}
            </div>
          )}
          <h4 className="mt">Comments ({(c.comments || []).length})</h4>
          <div className="comment-box">
            {(c.comments || []).length === 0 ? <p className="muted small">No comments yet.</p> : (
              <ul className="comment-list">
                {c.comments.map((cm, idx) => (
                  <li key={idx}>
                    <div className="cm-head"><b>{cm.byName || 'User'}</b><span className="badge badge-gray">{cm.role || cm.byRole}</span><span className="muted small">{fmtDateTime(cm.at)}</span></div>
                    <div className="cm-text">{cm.text}</div>
                  </li>
                ))}
              </ul>
            )}
            <form className="input-btn" onSubmit={addComment}>
              <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Write a reply or update…" maxLength={1000} />
              <button className="btn btn-light btn-sm" disabled={commentBusy || !commentText.trim()}><Send size={14} /> Send</button>
            </form>
          </div>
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
