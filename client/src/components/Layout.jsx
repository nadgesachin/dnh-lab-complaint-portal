import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, ClipboardList, School, Users, Cpu, LogOut, Menu, X, FilePlus2, KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NotificationProvider } from '../context/NotificationContext';
import { disablePush } from '../api/push';
import ChangePassword from './ChangePassword';
import NotificationBell from './NotificationBell';
import { Emblem, DeptLogo } from './GovBrand';

// `short` is the label used in the mobile bottom bar
const ADMIN_NAV = [
  { to: '/admin', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/admin/complaints', label: 'Complaints', short: 'Complaints', icon: ClipboardList },
  { to: '/admin/schools', label: 'Schools', short: 'Schools', icon: School },
  { to: '/admin/teachers', label: 'Teachers', short: 'Teachers', icon: Users },
  { to: '/admin/components', label: 'Lab Components', short: 'Components', icon: Cpu },
];
const TEACHER_NAV = [
  { to: '/teacher', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/teacher/new', label: 'New Complaint', short: 'New', icon: FilePlus2, primary: true },
  { to: '/teacher/complaints', label: 'My Complaints', short: 'My Complaints', icon: ClipboardList },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const nav = user.role === 'admin' ? ADMIN_NAV : TEACHER_NAV;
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
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
          <div className="brand">
            <Emblem />
            <div className="brand-text">
              <div className="brand-title">Samagra Shiksha · DNH</div>
              <div className="brand-sub">Education Department · Computer Lab Complaint Portal</div>
            </div>
            <DeptLogo className="topbar-dept" />
          </div>
          <div className="topbar-user">
            <NotificationBell />
            <div className="avatar" title={user.name}>{user.name.charAt(0).toUpperCase()}</div>
            <div className="user-meta">
              <div className="user-name">{user.name}</div>
              <div className="user-role">{user.role === 'admin' ? 'Administrator' : user.school?.name || 'Teacher'}</div>
            </div>
          </div>
        </header>

        <aside className={`sidebar ${open ? 'open' : ''}`} aria-hidden={!open ? undefined : false}>
          <div className="sidebar-user">
            <div className="avatar">{user.name.charAt(0).toUpperCase()}</div>
            <div>
              <div className="user-name">{user.name}</div>
              <div className="user-role">{user.role === 'admin' ? 'Administrator' : user.school?.name || 'Teacher'}</div>
            </div>
          </div>
          <nav>
            {nav.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <Icon size={19} /> <span>{label}</span>
              </NavLink>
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
        <nav className={`bottom-nav cols-${nav.length}`} aria-label="Main">
          {nav.map(({ to, short, icon: Icon, end, primary }) => (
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
