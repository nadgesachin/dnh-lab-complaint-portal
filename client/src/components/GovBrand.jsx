// Government branding: State Emblem of India (public domain artwork; its use is governed by the
// State Emblem of India (Prohibition of Improper Use) Act, 2005 - for official government portals only).
// An optional department logo (e.g. Samagra Shiksha) can be shown by placing the official file in
// client/public/ and building with VITE_DEPT_LOGO=/samagra-logo.png
const DEPT_LOGO = import.meta.env.VITE_DEPT_LOGO || '';

export function Emblem({ dark = false, className = '' }) {
  return <img src={dark ? '/emblem-dark.png' : '/emblem-white.png'} alt="Emblem of India" className={`emblem ${className}`} />;
}

export function DeptLogo({ className = '' }) {
  if (!DEPT_LOGO) return null;
  return <img src={DEPT_LOGO} alt="Samagra Shiksha" className={`dept-logo ${className}`} onError={(e) => { e.currentTarget.style.display = 'none'; }} />;
}
