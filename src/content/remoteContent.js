// ─── Content the admins can edit without an app update ───────────────────────
// The app ships its own copy of each list (the prophets' stories, their audio links, the quiz
// questions…). GET /v1/content/<kind> returns only what the admins changed on the server
// (api/app/Core/Content.php): edited items, added items and deletion markers. Those rows are
// merged over the bundled copy here. The last answer is kept in localStorage (nq_content_<kind>)
// so the next launch starts with it; any failure (offline, old API, timeout) falls back to that
// copy, or to the bundled list alone. Nothing here ever throws or blocks the UI.
import { useEffect, useMemo, useState } from 'react';
import { API_BASE } from '../apiClient.js';

const KEY = kind => `nq_content_${kind}`;
const FRESH_MS = 5 * 60 * 1000;          // same as the API's Cache-Control
const inflight = new Map();               // kind → Promise
const lastFetch = new Map();              // kind → time of the last good answer (this session)
const subs = new Map();                   // kind → Set(fn)

function clean(x) {
  const items = Array.isArray(x && x.items) ? x.items.filter(r => r && typeof r.id === 'string' && r.id) : [];
  return { rev: x && x.rev != null ? String(x.rev) : '', items };
}

/** The copy kept from the last answer, or { rev: '', items: [] }. */
export function readCachedContent(kind) {
  try { return clean(JSON.parse(localStorage.getItem(KEY(kind)) || 'null')); } catch { return { rev: '', items: [] }; }
}

function writeCache(kind, value) {
  try { localStorage.setItem(KEY(kind), JSON.stringify(value)); } catch {}
}

function notify(kind, value) {
  (subs.get(kind) || new Set()).forEach(fn => { try { fn(value); } catch {} });
}

/** Forget the session copy (after an admin save) so the next load asks the server again. */
export function invalidateContent(kind) {
  lastFetch.delete(kind);
}

/**
 * The admins' rows for a kind → { rev, items }. Never throws: on any error it returns the
 * cached copy (or { items: [] }).
 */
export async function loadRemoteContent(kind, { timeoutMs = 4000, force = false } = {}) {
  const cached = readCachedContent(kind);
  if (!force && Date.now() - (lastFetch.get(kind) || 0) < FRESH_MS) return cached;
  if (inflight.has(kind)) return inflight.get(kind);
  const p = (async () => {
    let timer;
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      timer = setTimeout(() => { try { ctrl && ctrl.abort(); } catch {} }, timeoutMs);
      const res = await fetch(`${API_BASE}/content/${encodeURIComponent(kind)}`, {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!res.ok) return cached;
      const json = await res.json();
      if (!json || json.ok !== true || !json.data) return cached;
      const value = clean(json.data);
      lastFetch.set(kind, Date.now());
      if (value.rev !== cached.rev || value.items.length !== cached.items.length) {
        writeCache(kind, value);
        notify(kind, value);
      }
      return value;
    } catch {
      return cached;
    } finally {
      clearTimeout(timer);
      inflight.delete(kind);
    }
  })();
  inflight.set(kind, p);
  return p;
}

/**
 * Merge the admins' rows over the bundled list:
 *   deleted row → the item is removed; row with a bundled id → its data merged over the bundled
 *   item; new id → appended. Every item gets `_reviewed` (row's flag, else the bundled item's
 *   own `reviewed`, else false) and `_origin` ('bundled' | 'edited' | 'added').
 */
export function mergeContent(bundled, remote, { idKey = 'id' } = {}) {
  const rows = (remote && Array.isArray(remote.items) ? remote.items : Array.isArray(remote) ? remote : []);
  const byId = new Map();
  rows.forEach(r => { if (r && r.id != null) byId.set(String(r.id), r); });
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(bundled) ? bundled : []) {
    const id = String(item[idKey]);
    seen.add(id);
    const row = byId.get(id);
    if (!row) { out.push({ ...item, _reviewed: !!item.reviewed, _origin: 'bundled' }); continue; }
    if (row.deleted) continue;
    const data = row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data : {};
    out.push({ ...item, ...data, [idKey]: item[idKey], _reviewed: !!row.reviewed, _origin: 'edited' });
  }
  for (const row of rows) {
    const id = String(row.id);
    if (seen.has(id) || row.deleted) continue;
    seen.add(id);
    const data = row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data : {};
    out.push({ ...data, [idKey]: row.id, _reviewed: !!row.reviewed, _origin: 'added' });
  }
  return out;
}

/** React: the bundled list at once (with the kept copy merged in), then the server's version. */
export function useRemoteContent(kind, bundled, { idKey = 'id' } = {}) {
  const [remote, setRemote] = useState(() => readCachedContent(kind));
  useEffect(() => {
    let alive = true;
    const fn = v => { if (alive) setRemote(v); };
    if (!subs.has(kind)) subs.set(kind, new Set());
    subs.get(kind).add(fn);
    loadRemoteContent(kind).then(v => { if (alive) setRemote(cur => (cur.rev === v.rev && cur.items.length === v.items.length ? cur : v)); });
    return () => { alive = false; subs.get(kind).delete(fn); };
  }, [kind]);
  // bundled null/undefined = the caller's own list is still loading → null (not an empty list)
  return useMemo(() => (bundled == null ? null : mergeContent(bundled, remote, { idKey })), [bundled, remote, idKey]);
}
