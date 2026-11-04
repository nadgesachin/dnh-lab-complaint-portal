import { AlertTriangle } from 'lucide-react';

export default function LoadError({ message, onRetry }) {
  return (
    <div className="card load-error">
      <AlertTriangle size={32} />
      <p>{message || 'Could not load data.'}</p>
      {onRetry && <button className="btn btn-primary" onClick={onRetry}>Try again</button>}
    </div>
  );
}
