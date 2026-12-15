// ─── Admin: edit server-side content ────────────────────────────────────────
// The admin dashboard's view of an editable content kind (e.g. quiz_kids): every row
// saved on the server, with who reviewed it and when. Errors are thrown as ApiError.
import { api } from '../apiClient';
import { invalidateRemoteContent } from './remoteContent';

const base = kind => `/admin/content/${encodeURIComponent(kind)}`;

/** → { kind, rev, items: [{ id, data, deleted, reviewed, reviewed_by?, reviewed_at?, updated_at? }] } */
export function listAdmin(kind) {
  return api.get(base(kind));
}
/** Save (add or edit) an item; reviewed true marks it «تمت المراجعة». */
export async function saveItem(kind, id, data, reviewed) {
  const body = reviewed === undefined ? { data } : { data, reviewed: !!reviewed };
  const r = await api.put(`${base(kind)}/${encodeURIComponent(id)}`, body);
  invalidateRemoteContent(kind);
  return r;
}
/** Hide an item from the site (a bundled item stays in the code; the row marks it deleted). */
export async function deleteItem(kind, id) {
  const r = await api.del(`${base(kind)}/${encodeURIComponent(id)}`);
  invalidateRemoteContent(kind);
  return r;
}
/** Back to the bundled original: drops the server's edits for this id. */
export async function restoreItem(kind, id) {
  const r = await api.post(`${base(kind)}/${encodeURIComponent(id)}/restore`);
  invalidateRemoteContent(kind);
  return r;
}
