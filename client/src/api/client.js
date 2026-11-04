import axios from 'axios';

// VITE_API_URL is set when the UI is hosted separately (e.g. Netlify -> Render). Empty = same origin.
export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
// Free hosting may need up to ~60s to wake up, so allow 90s
const api = axios.create({ baseURL: `${API_ORIGIN}/api`, timeout: 90000 });

// Tell the UI when requests are slow (server waking up) so users don't think it's broken
let pending = 0;
let slowTimer = null;
const setSlow = (v) => window.dispatchEvent(new CustomEvent('api-slow', { detail: v }));
const started = () => { if (pending++ === 0) slowTimer = setTimeout(() => setSlow(true), 5000); };
const finished = () => { if (--pending <= 0) { pending = 0; clearTimeout(slowTimer); setSlow(false); } };
api.interceptors.request.use((c) => { started(); return c; });
api.interceptors.response.use((r) => { finished(); return r; }, (e) => { finished(); return Promise.reject(e); });

// Wake a sleeping server as early as possible (fire and forget)
export const warmUp = () => fetch(`${API_ORIGIN}/api/health`).catch(() => {});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const status = err.response?.status;
    const url = err.config?.url || '';
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/change-password')) {
      localStorage.removeItem('token');
      if (window.location.pathname !== '/login') window.location.href = '/login?expired=1';
    }
    if (status === 403 && err.response?.data?.code === 'MUST_CHANGE_PASSWORD') window.location.href = '/change-password';
    return Promise.reject(err);
  }
);

export const errMsg = (e) => {
  if (e?.code === 'ECONNABORTED') return 'Request timed out. Please check your internet connection and try again.';
  if (!e?.response && e?.message === 'Network Error') return 'Cannot reach the server. Please check your internet connection.';
  return e?.response?.data?.message || e?.message || 'Something went wrong';
};

// Download a file from an authenticated endpoint
export async function download(url, params, fallbackName) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const name = /filename="([^"]+)"/.exec(res.headers['content-disposition'] || '')?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export default api;
