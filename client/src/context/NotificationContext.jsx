import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import api from '../api/client';
import { syncPush } from '../api/push';
import { useToast } from './ToastContext';

const Ctx = createContext(null);
const POLL_MS = 45000;
const BASE_TITLE = document.title;

export function NotificationProvider({ children }) {
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const last = useRef(null);

  const refreshCount = useCallback(async () => {
    try {
      const { data } = await api.get('/notifications/unread-count');
      if (last.current !== null && data.unread > last.current && data.latest && document.visibilityState === 'visible')
        toast(`🔔 ${data.latest.title}`, 'info');
      last.current = data.unread;
      setUnread(data.unread);
    } catch { /* offline: keep last value */ }
  }, [toast]);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const { data } = await api.get('/notifications', { params: { limit: 30 } });
      setItems(data.items); setUnread(data.unread); last.current = data.unread;
    } catch { /* ignore */ } finally { setLoadingList(false); }
  }, []);

  const markRead = useCallback(async (n) => {
    if (n.read) return;
    setItems((xs) => xs.map((x) => (x._id === n._id ? { ...x, read: true } : x)));
    setUnread((u) => { const v = Math.max(0, u - 1); last.current = v; return v; });
    api.patch(`/notifications/${n._id}/read`).catch(() => {});
  }, []);

  const markAllRead = useCallback(async () => {
    setItems((xs) => xs.map((x) => ({ ...x, read: true })));
    setUnread(0); last.current = 0;
    await api.post('/notifications/read-all').catch(() => {});
  }, []);

  useEffect(() => {
    refreshCount();
    syncPush();
    const id = setInterval(() => document.visibilityState === 'visible' && refreshCount(), POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && refreshCount();
    const onSw = (e) => e.data?.type === 'notification' && refreshCount();
    document.addEventListener('visibilitychange', onVis);
    navigator.serviceWorker?.addEventListener('message', onSw);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      navigator.serviceWorker?.removeEventListener('message', onSw);
      document.title = BASE_TITLE;
    };
  }, [refreshCount]);

  useEffect(() => { document.title = unread ? `(${unread}) ${BASE_TITLE}` : BASE_TITLE; }, [unread]);

  return (
    <Ctx.Provider value={{ unread, items, loadingList, loadList, markRead, markAllRead, refreshCount }}>
      {children}
    </Ctx.Provider>
  );
}

export const useNotifications = () => useContext(Ctx);
