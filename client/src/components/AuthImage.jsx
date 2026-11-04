import { useEffect, useState } from 'react';
import api from '../api/client';

// Complaint photos are private, so they are fetched with the login token instead of a public URL.
// `version` changes when the photo is replaced, so the browser doesn't show a cached old image
export default function AuthImage({ complaintId, version, alt }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url;
    setSrc(''); setFailed(false);
    api.get(`/complaints/${complaintId}/image`, { responseType: 'blob', params: version ? { v: version } : undefined })
      .then((r) => { url = URL.createObjectURL(r.data); setSrc(url); })
      .catch(() => setFailed(true));
    return () => url && URL.revokeObjectURL(url);
  }, [complaintId, version]);
  if (failed) return <p className="muted small">Image could not be loaded.</p>;
  if (!src) return <div className="img-skeleton" />;
  return <a href={src} target="_blank" rel="noreferrer" className="detail-img"><img src={src} alt={alt} /></a>;
}
