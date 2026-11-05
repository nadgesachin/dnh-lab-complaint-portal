import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCheck, X, Smartphone } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { pushStatus, enablePush } from '../api/push';
import { timeAgo } from './format';

const PUSH_HINT = {
  default: { text: 'Get alerts on this phone/computer even when the portal is closed.', action: 'Turn on alerts' },
  denied: { text: 'Alerts are blocked. Allow notifications for this site in your browser settings.' },
  'ios-install': { text: 'On iPhone: tap Share → “Add to Home Screen”, open the app from there, then turn on alerts.' },
};

export default function NotificationBell() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { unread, items, loadingList, loadList, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const [push, setPush] = useState(null);
  const [turningOn, setTurningOn] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    loadList();
    pushStatus().then(setPush).catch(() => setPush('unsupported'));
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open, loadList]);

  const go = (n) => {
    markRead(n);
    setOpen(false);
    if (n.link) navigate(n.link);
    else if (n.complaint) navigate(`/${user.role === 'admin' ? 'admin' : 'teacher'}/complaints?open=${n.complaint}`);
  };

  const turnOn = async () => {
    setTurningOn(true);
    try {
      const s = await enablePush();
      setPush(s);
      if (s === 'on') toast('Alerts turned on for this device');
    } catch (e) {
      console.warn('Enabling push failed:', e);
      toast(e?.message === 'timeout' ? 'Taking too long — check your internet and try again' : 'Could not turn on alerts on this browser', 'error');
    } finally { setTurningOn(false); }
  };

  const hint = PUSH_HINT[push];

  return (
    <div className="bell-wrap" ref={ref}>
      <button className="bell-btn" onClick={() => setOpen(!open)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
        {unread ? <BellRing size={22} /> : <Bell size={22} />}
        {unread > 0 && <span className="bell-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <h3>Notifications</h3>
            <div className="notif-head-actions">
              {unread > 0 && <button className="link-btn" onClick={markAllRead}><CheckCheck size={16} /> Mark all read</button>}
              <button className="icon-btn notif-close" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
          </div>
          {hint && (
            <div className="notif-push">
              <Smartphone size={20} />
              <div><p>{hint.text}</p>{hint.action && <button className="btn btn-primary btn-sm" onClick={turnOn} disabled={turningOn}>{turningOn ? 'Turning on… (can take a few seconds)' : hint.action}</button>}</div>
            </div>
          )}
          <ul className="notif-list">
            {loadingList && items.length === 0 && <li className="notif-empty">Loading…</li>}
            {!loadingList && items.length === 0 && <li className="notif-empty">No notifications yet</li>}
            {items.map((n) => (
              <li key={n._id} className={n.read ? '' : 'unread'}>
                <button onClick={() => go(n)}>
                  <span className={`notif-dot ${n.type === 'complaint_created' ? 'dot-new' : 'dot-status'}`} />
                  <span className="notif-body">
                    <b>{n.title}</b>
                    {n.message && <span className="notif-msg">{n.message}</span>}
                    <span className="notif-time">{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
