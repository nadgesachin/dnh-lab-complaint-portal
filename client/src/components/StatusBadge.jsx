const CLS = { Pending: 'amber', 'In Progress': 'blue', Resolved: 'green', Rejected: 'red' };
export const STATUSES = ['Pending', 'In Progress', 'Resolved', 'Rejected'];
export default function StatusBadge({ status }) {
  return <span className={`badge badge-${CLS[status] || 'gray'}`}>{status}</span>;
}
