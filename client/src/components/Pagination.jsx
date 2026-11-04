export default function Pagination({ page, pages, total, onChange }) {
  if (pages <= 1) return <div className="pager"><span>{total} record{total === 1 ? '' : 's'}</span></div>;
  return (
    <div className="pager">
      <span>{total} records · page {page} of {pages}</span>
      <div>
        <button className="btn btn-light btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
        <button className="btn btn-light btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
      </div>
    </div>
  );
}
