// Dropdown masters (enums, blocks, academic year) fetched once and shared by every page.
import { useEffect, useState } from 'react';
import api from '../api/client';

let cache = null;
let inflight = null;
const listeners = new Set();

export function loadMeta(force = false) {
  if (cache && !force) return Promise.resolve(cache);
  if (!inflight || force) {
    inflight = api.get('/masters/meta').then((r) => { cache = r.data; listeners.forEach((l) => l(cache)); return cache; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

export function useMeta() {
  const [meta, setMeta] = useState(cache);
  useEffect(() => {
    listeners.add(setMeta);
    if (!cache) loadMeta().catch(() => {});
    return () => listeners.delete(setMeta);
  }, []);
  return meta;
}

export const blocksFor = (meta, district) => (meta?.blocks || []).filter((b) => !district || b.district === district).map((b) => b.name);
