import { useRef, useState } from 'react';
import { FileDown, FileUp, KeyRound } from 'lucide-react';
import api, { download, errMsg } from '../api/client';
import Modal from './Modal';
import { useToast } from '../context/ToastContext';

/**
 * "Export Excel" / "Import Excel" buttons used on every admin module.
 * Export and import share the same columns: export first, edit the file in Excel, then import it back.
 *  exportUrl/exportName: GET endpoint + suggested file name
 *  importUrl (optional): POST endpoint that accepts { file } and returns { created, updated, failed, errors, credentials? }
 */
export default function ExcelTools({ exportUrl, exportName, exportParams, importUrl, what = 'records', onImported }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const fileRef = useRef(null);

  const doExport = async () => {
    setBusy('export');
    try { await download(exportUrl, exportParams, exportName); toast('Excel file downloaded'); }
    catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  };

  const doImport = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return toast('Please choose the Excel file (.xlsx)', 'error');
    if (!/\.xlsx$/i.test(file.name)) return toast('Only .xlsx Excel files can be imported', 'error');
    setBusy('import');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post(importUrl, fd, { timeout: 300000 });
      setResult(data);
      onImported?.();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  };

  // New logins come back with a one-time temporary password: let the admin save them, never stored by the browser
  const saveCredentials = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = 'Username,Name,Role,Temporary Password\r\n' +
      result.credentials.map((c) => [c.username, c.name, c.role, c.password].map(esc).join(',')).join('\r\n');
    const href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href, download: 'new-logins.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const close = () => { setOpen(false); setResult(null); };

  return (
    <>
      <button className="btn btn-light" onClick={doExport} disabled={!!busy}><FileDown size={18} /> {busy === 'export' ? 'Exporting…' : 'Export Excel'}</button>
      {importUrl && <button className="btn btn-light" onClick={() => setOpen(true)}><FileUp size={18} /> Import Excel</button>}
      {open && (
        <Modal title={`Import ${what} from Excel`} onClose={close}
          footer={result ? <button className="btn btn-primary" onClick={close}>Done</button> : (
            <><button className="btn btn-light" onClick={close}>Cancel</button>
              <button className="btn btn-primary" onClick={doImport} disabled={busy === 'import'}>{busy === 'import' ? 'Importing…' : 'Import'}</button></>)}>
          {!result ? (
            <div className="form">
              <ol className="steps-list">
                <li>Click <b>Export Excel</b> to download the current list (this is also the template).</li>
                <li>Edit rows or add new rows in Excel. Do not change the column headings in row 1.</li>
                <li>Save as <b>.xlsx</b> and choose the file below.</li>
              </ol>
              <label className="field"><span>Excel file (.xlsx)</span>
                <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" /></label>
              <p className="muted small">Existing {what} are updated, new rows are added. Nothing is deleted by an import.</p>
            </div>
          ) : (
            <div className="import-summary">
              <div className="chips">
                <span className="badge badge-green">{result.created} added</span>
                <span className="badge badge-blue">{result.updated} updated</span>
                <span className={`badge ${result.failed ? 'badge-red' : 'badge-gray'}`}>{result.failed} failed</span>
              </div>
              {result.credentials?.length > 0 && (
                <div className="alert alert-info mt">
                  <p><KeyRound size={16} className="inline-ic" /> {result.credentials.length} new login(s) were created with temporary passwords.
                    Download them now: they are shown only once. Share each password privately with that person.</p>
                  <button className="btn btn-primary btn-sm" onClick={saveCredentials}>Download login details (CSV)</button>
                </div>
              )}
              {result.errors?.length > 0 && (
                <div className="table-wrap import-errors mt"><table className="table">
                  <thead><tr><th>Row</th><th>Problem</th></tr></thead>
                  <tbody>{result.errors.map((e, i) => <tr key={i}><td>{e.row}</td><td>{e.message}</td></tr>)}</tbody>
                </table></div>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
