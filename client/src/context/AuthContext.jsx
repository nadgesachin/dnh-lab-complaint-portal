import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Set when the server could not be reached (sleeping free-tier server, no internet).
  // The saved login is kept, so the user is not thrown out just because the network failed.
  const [offline, setOffline] = useState(false);

  const loadMe = useCallback(() => {
    if (!localStorage.getItem('token')) return setLoading(false);
    setLoading(true); setOffline(false);
    api.get('/auth/me')
      .then((r) => setUser(r.data.user))
      .catch((e) => {
        if (e.response?.status === 401 || e.response?.status === 403) localStorage.removeItem('token');
        else setOffline(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadMe(); }, [loadMe]);

  const login = async (username, password) => {
    const { data } = await api.post('/auth/login', { username, password });
    localStorage.setItem('token', data.token);
    setUser(data.user);
    return data.user;
  };

  const changePassword = async (currentPassword, newPassword) => {
    const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
    localStorage.setItem('token', data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    setOffline(false);
  };

  return <AuthCtx.Provider value={{ user, loading, offline, retry: loadMe, login, logout, changePassword }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
export const homeFor = (u) => (!u ? '/login' : u.mustChangePassword ? '/change-password' : u.role === 'teacher' ? '/teacher' : u.role === 'admin' ? '/home' : '/dashboard');
