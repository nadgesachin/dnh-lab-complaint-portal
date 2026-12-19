// Friendly names, icons and tap-to-select problems for each kind of lab device.
// Matched by keywords in the admin-managed component name, so a new component still works
// (it simply gets the general problem list). Problems are plain words a teacher can recognise.
import { Monitor, Cpu, Printer, Tv, Projector, BatteryCharging, Wifi, Keyboard, Mouse, Speaker, Webcam, Package } from 'lucide-react';

const COMMON_END = ['Physically broken / damaged', 'Missing / stolen'];

const KINDS = [
  {
    key: 'computer', match: /cpu|computer|desktop|pc\b|laptop/i, label: 'Computer', icon: Cpu, order: 1,
    hint: 'Whole computer, CPU or all-in-one',
    unitHint: 'e.g. PC-3 or "last row, near window"',
    problems: [
      'Does not turn on (no power light)', 'Power light on, but screen blank', 'Screen shows only partly / lines',
      'Restarts or switches off by itself', 'Very slow / hangs', 'Windows not starting / error on screen',
      'Keyboard or mouse not working', 'No sound', 'Internet not working on this PC', 'Virus / pop-ups', ...COMMON_END,
    ],
  },
  {
    key: 'monitor', match: /monitor|screen|display|\blcd\b|\bled\b/i, label: 'Monitor / Screen', icon: Monitor, order: 2,
    hint: 'Only the screen is faulty',
    unitHint: 'e.g. PC-3 monitor',
    problems: ['No display, no light', 'Light on, but nothing on screen', 'Shows only partly / lines / spots', 'Flickering', 'Colours wrong / too dark', 'Cable / connector loose', 'Cracked screen', 'Missing / stolen'],
  },
  {
    key: 'printer', match: /printer|scanner|copier/i, label: 'Printer', icon: Printer, order: 3,
    unitHint: 'e.g. Office printer or "HP near door"',
    problems: ['Does not turn on', 'Paper jam / paper not going in', 'Prints blank or very light', 'Prints lines / smudges', 'Ink / toner finished', 'Computer cannot find printer', 'Error light blinking', 'Making loud noise', ...COMMON_END],
  },
  {
    key: 'tv', match: /\btv\b|smart|interactive|panel|ifp/i, label: 'Smart TV / Panel', icon: Tv, order: 4,
    unitHint: 'e.g. Class 8 Smart TV',
    problems: ['Does not turn on', 'Sound comes, but no picture', 'Picture only partly / lines', 'Touch not working', 'No sound', 'Remote not working', 'Internet / apps not opening', 'Laptop / HDMI not showing', ...COMMON_END],
  },
  {
    key: 'projector', match: /projector/i, label: 'Projector', icon: Projector, order: 5,
    problems: ['Does not turn on', 'Picture dim / blurry', 'Lamp warning / lamp fused', 'Switches off (overheats)', 'Laptop / HDMI not showing', 'Remote not working', ...COMMON_END],
  },
  {
    key: 'ups', match: /ups|battery|inverter|power/i, label: 'UPS / Power', icon: BatteryCharging, order: 6,
    problems: ['No backup when light goes', 'Beeping continuously', 'Does not turn on', 'Battery swollen / leaking', 'Burning smell', ...COMMON_END],
  },
  {
    key: 'internet', match: /internet|router|wifi|wi-fi|network|modem|lan/i, label: 'Internet / Wi-Fi', icon: Wifi, order: 7,
    hint: 'For the whole lab or school',
    unitHint: 'e.g. Lab router',
    problems: ['No internet at all', 'Very slow internet', 'Wi-Fi name not showing', 'Router lights off', 'Works only on some computers', 'Cable cut / damaged'],
  },
  {
    key: 'keyboard', match: /keyboard/i, label: 'Keyboard', icon: Keyboard, order: 8,
    problems: ['Not working at all', 'Some keys not working', 'Keys stuck', ...COMMON_END],
  },
  {
    key: 'mouse', match: /mouse/i, label: 'Mouse', icon: Mouse, order: 9,
    problems: ['Not working at all', 'Pointer jumping / not smooth', 'Click not working', ...COMMON_END],
  },
  {
    key: 'speaker', match: /speaker|audio|sound|mic/i, label: 'Speaker', icon: Speaker, order: 10,
    problems: ['No sound', 'Crackling / noisy sound', 'Very low sound', ...COMMON_END],
  },
  {
    key: 'webcam', match: /webcam|camera/i, label: 'Webcam', icon: Webcam, order: 11,
    problems: ['Not detected', 'Picture blurry / black', ...COMMON_END],
  },
];

const GENERIC = {
  key: 'other', label: null, icon: Package, order: 50,
  problems: ['Does not turn on', 'Works sometimes only', 'Making noise / smell', ...COMMON_END],
};

// Kind for a component name ('Desktop CPU' -> computer). "Other" goes last.
export function deviceKind(name = '') {
  if (/^other/i.test(name)) return { ...GENERIC, order: 99 };
  return KINDS.find((k) => k.match.test(name)) || GENERIC;
}

// Teacher-facing label: friendly name, falling back to the admin's component name
export const deviceLabel = (component) => deviceKind(component?.name).label || component?.name || 'Device';

// Components in the order a teacher expects (Computer, Printer, Smart TV… Other last)
export const sortComponents = (list) =>
  [...list].sort((a, b) => deviceKind(a.name).order - deviceKind(b.name).order || a.name.localeCompare(b.name));

export const DeviceIcon = ({ name, size = 22 }) => {
  const Icon = deviceKind(name).icon || Package;
  return <Icon size={size} aria-hidden="true" />;
};
