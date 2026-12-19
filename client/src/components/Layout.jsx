import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, ClipboardList, School, Users, Cpu, LogOut, Menu, X, FilePlus2, KeyRound, Database, ClipboardCheck,
  FileBarChart2, Settings2, History, MonitorCheck, PieChart, FileSpreadsheet, Inbox, Tv,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NotificationProvider } from '../context/NotificationContext';
import { disablePush } from '../api/push';
import ChangePassword from './ChangePassword';
import NotificationBell from './NotificationBell';
import { Emblem, DeptLogo } from './GovBrand';
import { ROLE_LABEL } from '../ict/ui';

// Sidebar items per role. `short` = label in the mobile bottom bar; `bottom` marks the (max 5) bottom-bar items.
const I = {
  home: { to: '/home', label: "Today's Work", short: 'Home', icon: Inbox },
  quotes: { to: '/cctv', label: 'CCTV Quotations', short: 'Quotes', icon: FilePlus2 },
  dash: { to: '/dashboard', label: 'ICT Dashboard', short: 'Dashboard', icon: LayoutDashboard },
  schools: { to: '/schools', label: 'Schools', short: 'Schools', icon: School },
  data: { to: '/data', label: 'School ICT Data', short: 'Data', icon: Database },
  insp: { to: '/inspections', label: 'Inspections & Repairs', short: 'Repairs', icon: ClipboardCheck },
  reports: { to: '/reports', label: 'Reports', short: 'Reports', icon: FileBarChart2 },
  complaints: { to: '/admin/complaints', label: 'Lab Complaints', short: 'Complaints', icon: ClipboardList },
  compOverview: { to: '/admin', label: 'Complaint Overview', short: 'Overview', icon: PieChart, end: true },
  components: { to: '/admin/components', label: 'Lab Components', short: 'Components', icon: Cpu },
  users: { to: '/users', label: 'Users & Roles', short: 'Users', icon: Users },
  masters: { to: '/masters', label: 'Masters', short: 'Masters', icon: Settings2 },
  audit: { to: '/audit', label: 'Audit Log', short: 'Audit', icon: History },
  labStatus: { to: '/lab-status', label: 'Lab Status (PC & TV)', short: 'Lab Status', icon: Tv },
  dataTools: { to: '/data-tools', label: 'Import / Export', short: 'Excel', icon: FileSpreadsheet },
};
const NAV = {
  // Admin: daily work on top, dashboards in the middle, rarely used settings at the bottom
  admin: [
    { items: [I.home, I.labStatus, I.complaints, I.data, I.insp, I.schools] },
    { title: 'Dashboards & Reports', items: [I.dash, I.compOverview, I.reports] },
    { title: 'Settings', items: [I.users, I.components, I.dataTools, I.masters, I.audit] },
  ],
  operator: [{ title: 'ICT Lab & Smart TV', items: [I.labStatus, I.dash, I.schools, I.data, I.insp, I.reports] }],
  viewer: [{ title: 'ICT Lab & Smart TV', items: [I.labStatus, I.dash, I.schools, I.data, I.insp, I.reports] }],
  auditor: [{ title: 'ICT Lab & Smart TV', items: [I.labStatus, I.dash, I.schools, I.data, I.insp, I.reports, I.audit] }],
};
const BOTTOM = {
  admin: [I.home, I.labStatus, I.complaints, I.data, I.schools],
  operator: [I.dash, I.schools, I.data, I.insp, I.reports],
  viewer: [I.dash, I.schools, I.data, I.insp, I.reports],
  auditor: [I.dash, I.data, I.insp, I.reports, I.audit],
};
function teacherNav(user) {
  const sid = user.school?.id;
  const home = { to: '/teacher', label: 'Home', short: 'Home', icon: LayoutDashboard, end: true };
  const data = { to: `/data/${sid}`, label: 'School ICT Data', short: 'ICT Data', icon: MonitorCheck };
  const insp = { to: '/inspections', label: 'Inspections & Repairs', short: 'Repairs', icon: ClipboardCheck };
  const add = { to: '/teacher/new', label: 'New Complaint', short: 'New', icon: FilePlus2, primary: true };
  const lab = { to: '/teacher/lab-status', label: 'Lab Status (PC & TV)', short: 'Lab Status', icon: Tv };
  const mine = { to: '/teacher/complaints', label: 'My Complaints', short: 'Complaints', icon: ClipboardList };
  return { groups: [{ items: [home, lab, data, insp] }, { title: 'Lab Complaints', items: [add, mine] }], bottom: [home, lab, add, mine, data] };
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const { groups, bottom } = user.role === 'teacher' ? teacherNav(user) : { groups: NAV[user.role] || [], bottom: BOTTOM[user.role] || [] };
  const roleText = user.role === 'teacher' ? user.school?.name || 'School User'
    : user.role === 'operator' ? `Operator · ${user.district}${user.block ? ` / ${user.block}` : ''}` : ROLE_LABEL[user.role];
  const mainRef = useRef(null);

  // Mobile card layout for tables: copy each column header into its cells' data-label,
  // so CSS can show "Label: value" rows. Works for every table without per-page markup.
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const label = () => el.querySelectorAll('table.table').forEach((t) => {
      const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => {
        if (td.colSpan > 1) return;
        if (td.getAttribute('data-label') !== heads[i]) td.setAttribute('data-label', heads[i] || '');
      }));
    });
    label();
    const mo = new MutationObserver(label);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    document.body.classList.toggle('no-scroll', open);
    return () => document.body.classList.remove('no-scroll');
  }, [open]);

  const doLogout = async () => {
    await disablePush();
    logout();
    navigate('/login');
  };

  return (
    <NotificationProvider>
      <div className="shell">
        <div className="tricolor-bar" aria-hidden="true" />
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
          <div className="brand">
            <Emblem />
            <div className="brand-text">
              <div className="brand-title">Samagra Shiksha · DNH</div>
              <div className="brand-sub">Education Department · ICT Lab Management & Monitoring</div>
            </div>
            <DeptLogo className="topbar-dept" />
          </div>
          <div className="topbar-user">
            <NotificationBell />
            <div className="avatar" title={user.name}>{user.name.charAt(0).toUpperCase()}</div>
            <div className="user-meta">
              <div className="user-name">{user.name}</div>
              <div className="user-role">{roleText}</div>
            </div>
          </div>
        </header>

        <aside className={`sidebar ${open ? 'open' : ''}`} aria-hidden={!open ? undefined : false}>
          <div className="sidebar-user">
            <div className="avatar">{user.name.charAt(0).toUpperCase()}</div>
            <div>
              <div className="user-name">{user.name}</div>
              <div className="user-role">{roleText}</div>
            </div>
          </div>
          <nav>
            {groups.map((g, gi) => (
              <div key={gi} className="nav-group">
                {g.title && <div className="nav-title">{g.title}</div>}
                {g.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink key={to} to={to} end={end ?? (to === '/teacher')} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                    <Icon size={19} /> <span>{label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-foot">
            <button className="nav-item" onClick={() => { setPwOpen(true); setOpen(false); }}><KeyRound size={19} /> <span>Change Password</span></button>
            <button className="nav-item" onClick={doLogout}><LogOut size={19} /> <span>Logout</span></button>
          </div>
        </aside>
        {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}

        <main className="content" ref={mainRef}><Outlet /></main>

        {/* Mobile bottom navigation */}
        <nav className={`bottom-nav cols-${bottom.length}`} aria-label="Main">
          {bottom.map(({ to, short, icon: Icon, end, primary }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `bn-item ${isActive ? 'active' : ''} ${primary ? 'bn-primary' : ''}`}>
              <span className="bn-icon"><Icon size={primary ? 24 : 21} /></span>
              <span className="bn-label">{short}</span>
            </NavLink>
          ))}
        </nav>

        {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
      </div>
    </NotificationProvider>
  );
}
