import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

// Shown when the API takes > 5s (free hosting waking up after being idle)
export default function SlowBanner() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const on = (e) => setSlow(e.detail);
    window.addEventListener('api-slow', on);
    return () => window.removeEventListener('api-slow', on);
  }, []);
  if (!slow) return null;
  return (
    <div className="slow-banner" role="status">
      <Loader2 size={16} className="spin" />
      <span>Connecting to server… this can take up to a minute the first time. Please wait.</span>
    </div>
  );
}
