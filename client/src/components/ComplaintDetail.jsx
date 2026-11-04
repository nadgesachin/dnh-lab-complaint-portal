import { useRef, useState } from 'react';
import { Trash2, ImagePlus, RefreshCw } from 'lucide-react';
import Modal from './Modal';
import StatusBadge, { STATUSES } from './StatusBadge';
import AuthImage from './AuthImage';
import { fmtDateTime } from './format';
import api, { errMsg } from '../api/client';
import { useToast } from '../context/ToastContext';
import compressImage from './compressImage';

export default function ComplaintDetail({ complaint, onClose, onUpdated, admin }) {
  const toast = useToast();
  const [c, setC] = useState(complaint); // local copy so photo changes show immediately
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
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (['Resolved', 'Rejected'].includes(status) && !remarks.trim())
      return toast(`Please add remarks before marking it ${status}`, 'error');
    setBusy(true);
    try {
      const { data } = await api.patch(`/complaints/${c._id}/status`, { status, remarks });
      toast(`Complaint ${data.complaintId} updated`);
      setC(data);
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
