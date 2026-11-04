import { useEffect, useState } from 'react';
import api from '../api/client';

// Complaint photos are private, so they are fetched with the login token instead of a public URL.
export default function AuthImage({ complaintId, alt }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url;
    api.get(`/complaints/${complaintId}/image`, { responseType: 'blob' })
      .then((r) => { url = URL.createObjectURL(r.data); setSrc(url); })
      .catch(() => setFailed(true));
    return () => url && URL.revokeObjectURL(url);
  }, [complaintId]);
  if (failed) return <p className="muted small">Image could not be loaded.</p>;
  if (!src) return <div className="img-skeleton" />;
  return <a href={src} target="_blank" rel="noreferrer" className="detail-img"><img src={src} alt={alt} /></a>;
}
