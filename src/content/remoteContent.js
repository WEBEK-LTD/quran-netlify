// ─── Editable content from the server ───────────────────────────────────────
// Content bundled with the site (quiz questions, stories…) can be corrected from the
// admin dashboard. GET /v1/content/{kind} → { kind, rev, items: [{ id, data, deleted, reviewed }] };
// the page merges those rows over its bundled copy. Offline or on any error the
// bundled copy is used as it is, so nothing here ever throws.
import { useEffect, useState } from 'react';
import { api } from '../apiClient';

const memo = {};
const LS = 'nq_content_';

function readCache(kind) {
  try { const v = JSON.parse(localStorage.getItem(LS + kind) || 'null'); return v && Array.isArray(v.items) ? v : null; } catch { return null; }
}
function writeCache(kind, v) {
  try { localStorage.setItem(LS + kind, JSON.stringify(v)); } catch {}
}

/** → { rev, items } (items empty when the server cannot be reached and nothing is cached). */
export function loadRemoteContent(kind) {
  if (!memo[kind]) {
    memo[kind] = api.get(`/content/${encodeURIComponent(kind)}`)
      .then(d => {
        const v = { rev: (d && d.rev) || 0, items: Array.isArray(d && d.items) ? d.items : [] };
        writeCache(kind, v);
        return v;
      })
      .catch(() => { delete memo[kind]; return readCache(kind) || { rev: 0, items: [] }; });
  }
  return memo[kind];
}

/** Forget the in-memory copy (after an admin edit, so the next read is fresh). */
export function invalidateRemoteContent(kind) { delete memo[kind]; }

/**
 * Merge server rows over a bundled list:
 * a deleted row removes the item; a row with a known id replaces the item's fields;
 * a new id is appended. Every item gets `_reviewed` (true only when the server says so).
 */
export function mergeContent(bundled, remote, { idKey = 'id' } = {}) {
  const rows = new Map();
  for (const r of (remote && remote.items) || []) if (r && r.id != null) rows.set(String(r.id), r);
  const out = [];
  const seen = new Set();
  for (const item of bundled || []) {
    const id = String(item[idKey]);
    seen.add(id);
    const r = rows.get(id);
    if (!r) { out.push({ ...item, _reviewed: false }); continue; }
    if (r.deleted) continue;
    out.push({ ...item, ...(r.data || {}), [idKey]: item[idKey], _reviewed: !!r.reviewed });
  }
  for (const [id, r] of rows) {
    if (seen.has(id) || r.deleted || !r.data) continue;
    out.push({ ...r.data, [idKey]: r.data[idKey] ?? id, _reviewed: !!r.reviewed });
  }
  return out;
}

/** React: the bundled list merged with the server's edits (bundled first, then refreshed). */
export function useRemoteContent(kind, bundled, opts) {
  const [list, setList] = useState(() => {
    const cached = readCache(kind);
    return bundled ? mergeContent(bundled, cached, opts) : null;
  });
  useEffect(() => {
    if (!bundled) { setList(null); return undefined; }
    let alive = true;
    setList(mergeContent(bundled, readCache(kind), opts));
    loadRemoteContent(kind).then(remote => { if (alive) setList(mergeContent(bundled, remote, opts)); });
    return () => { alive = false; };
  }, [kind, bundled]); // eslint-disable-line react-hooks/exhaustive-deps
  return list;
}
