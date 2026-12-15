// Admin calls for the editable content (GET/PUT/DELETE /v1/admin/content/<kind>…, api/app/Core/Content.php).
// Each returns the response `data` or throws ApiError (Arabic message, safe to show).
import { api } from '../apiClient.js';
import { invalidateContent, loadRemoteContent } from './remoteContent.js';

const seg = v => encodeURIComponent(String(v));

/** → { kind, items: [{ id, data, deleted, reviewed, reviewed_by, reviewed_at, updated_by, updated_at }] } */
export const listAdmin = (kind) => api.get(`/admin/content/${seg(kind)}`);

// After a change the public copy is fetched again, so the admin's own pages show it at once.
const refresh = (kind) => { invalidateContent(kind); loadRemoteContent(kind, { force: true }); };

/** Add or edit an item. reviewed: true = «تمت المراجعة», false/undefined = needs review. */
export async function saveItem(kind, id, data, reviewed) {
  const out = await api.put(`/admin/content/${seg(kind)}/${seg(id)}`, { data, ...(reviewed !== undefined ? { reviewed: !!reviewed } : {}) });
  refresh(kind);
  return out;
}

/** Hide a bundled item / remove an added one. */
export async function deleteItem(kind, id) {
  const out = await api.del(`/admin/content/${seg(kind)}/${seg(id)}`);
  refresh(kind);
  return out;
}

/** Drop the server row: the bundled version comes back. */
export async function restoreItem(kind, id) {
  const out = await api.post(`/admin/content/${seg(kind)}/${seg(id)}/restore`);
  refresh(kind);
  return out;
}
