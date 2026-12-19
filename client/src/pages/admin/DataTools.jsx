import { useState } from 'react';
import { Link } from 'react-router-dom';
import { School, Users, Database, ClipboardCheck, ClipboardList, Cpu, History, FileDown, FileUp } from 'lucide-react';
import { download, errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import ExcelTools from '../../components/ExcelTools';

// One place where the UT admin can export (and, where it makes sense, import) the data of every module.
// Every export is recorded in the audit log.
export default function DataTools() {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const dl = async (key, url, params, name) => {
    setBusy(key);
    try { await download(url, params, name); toast('File downloaded'); } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(''); }
  };
  const Btn = ({ k, url, params, name, children }) => (
    <button className="btn btn-light" disabled={busy === k} onClick={() => dl(k, url, params, name)}><FileDown size={18} /> {busy === k ? 'Preparing…' : children}</button>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Data Import / Export</h1>
          <p className="muted">Download any module as Excel. To bulk-update, export first, edit the file in Excel and import it back. Imports never delete anything.</p></div>
      </div>
      <div className="alert alert-info">This is official government data. Keep downloaded files on office computers only and delete copies you no longer need. Every export is recorded in the Audit Log.</div>

      <div className="data-hub mt">
        <section className="card">
          <h3><School size={20} /> Schools</h3>
          <p className="muted small">School master: UDISE, district/block, category, head of school, contacts.</p>
          <div className="head-actions"><ExcelTools exportUrl="/schools/export" exportName="schools.xlsx" importUrl="/schools/import" what="schools" /></div>
        </section>

        <section className="card">
          <h3><Users size={20} /> Users &amp; logins</h3>
          <p className="muted small">All logins with role and school. Passwords are never exported; new users get a temporary password.</p>
          <div className="head-actions"><ExcelTools exportUrl="/users/export" exportName="users.xlsx" importUrl="/users/import" what="users" /></div>
        </section>

        <section className="card">
          <h3><Database size={20} /> School ICT data (Sections A–H)</h3>
          <p className="muted small">The department's 8-sheet template. Imports are saved as Drafts and never overwrite submitted or approved records.</p>
          <div className="head-actions">
            <Btn k="ict-approved" url="/reports/template-export" params={{}} name="ict-data-approved.xlsx">Approved data</Btn>
            <Btn k="ict-current" url="/reports/template-export" params={{ source: 'current' }} name="ict-data-latest.xlsx">Latest (incl. drafts)</Btn>
            <Btn k="ict-blank" url="/reports/template" params={{}} name="ICT_Lab_School_Data_Collection_Template.xlsx">Blank template</Btn>
            <Link className="btn btn-light" to="/data"><FileUp size={18} /> Import (Data Submissions)</Link>
          </div>
        </section>

        <section className="card">
          <h3><ClipboardCheck size={20} /> Inspections &amp; repairs</h3>
          <p className="muted small">Every inspection with issue, status, vendor and resolution date. New inspections can also be imported through the ICT data template.</p>
          <div className="head-actions"><ExcelTools exportUrl="/inspections/export" exportName="inspections.xlsx" /></div>
        </section>

        <section className="card">
          <h3><ClipboardList size={20} /> Lab complaints</h3>
          <p className="muted small">All complaints with school, teacher, component, status and admin remarks (opens in Excel). Use filters on the Complaints page for a smaller file.</p>
          <div className="head-actions"><Btn k="complaints" url="/complaints/export" params={{}} name="complaints.csv">Export (CSV)</Btn></div>
        </section>

        <section className="card">
          <h3><Cpu size={20} /> Lab components</h3>
          <p className="muted small">Equipment types teachers can choose when they register a complaint.</p>
          <div className="head-actions"><ExcelTools exportUrl="/components/export" exportName="lab-components.xlsx" importUrl="/components/import" what="components" /></div>
        </section>

        <section className="card">
          <h3><History size={20} /> Audit log</h3>
          <p className="muted small">Logins, failed logins, every data change (old and new value), approvals and exports.</p>
          <div className="head-actions"><Btn k="audit" url="/audit/export" params={{}} name="audit-log.xlsx">Export</Btn></div>
        </section>
      </div>
    </div>
  );
}
