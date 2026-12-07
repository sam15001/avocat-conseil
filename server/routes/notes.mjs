// Notes de préparation de l'avocat (rendez-vous au DOJ, au commissariat, audience) : objet, client, dossier,
// prestations suggérées au client (catalogue) et notes libres. Privées à leur auteur ; la direction peut les lire.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now } from '../store.mjs';

const view = n => ({ id: n.id, title: n.title, client: n.client || '', case_number: n.case_number || '', services: n.services || [], body: n.body || '', author_id: n.author_id, author: n.author || '', created_at: n.created_at, updated_at: n.updated_at || n.created_at });
async function clean(b) {
  const active = new Map((await all('services')).filter(s => s.active).map(s => [s.name, s]));
  const services = [...new Set((Array.isArray(b.services) ? b.services : []).map(String))].filter(n => active.has(n)).slice(0, 8);
  return { title: str(b.title, 'Objet', { max: 140 }), client: str(b.client, 'Client', { max: 100, optional: true }) || '', case_number: str(b.case_number, 'Dossier', { max: 30, optional: true }) || '',
    services, body: str(b.body, 'Notes', { max: 12000, optional: true }) || '' };
}
const mine = (n, user) => n && (n.author_id === user.id || user.role >= 3);

route('GET', '/api/lawyer/notes', async ({ user }) => {
  const notes = (await all('lawyer_notes')).filter(n => mine(n, user)).sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
  return json({ notes: notes.map(view) });
}, { auth: 1 });
route('POST', '/api/lawyer/notes', async ({ req, user }) => {
  const n = await insert('lawyer_notes', { ...(await clean(await readJson(req, 40000))), author_id: user.id, author: user.rp_name || user.global_name || user.username, created_at: now(), updated_at: now() });
  return json({ note: view(n) }, 201);
}, { auth: 1 });
route('PUT', '/api/lawyer/notes/:id', async ({ req, params, user }) => {
  const n = await get('lawyer_notes', int(params.id, 'id'));
  if (!mine(n, user)) fail(404, 'Note introuvable.');
  const f = await clean(await readJson(req, 40000));
  await update('lawyer_notes', n.id, { ...f, services: f.services.length ? f.services : null, updated_at: now() });
  return json({ note: view(await get('lawyer_notes', n.id)) });
}, { auth: 1 });
route('DELETE', '/api/lawyer/notes/:id', async ({ params, user }) => {
  const n = await get('lawyer_notes', int(params.id, 'id'));
  if (!n || n.author_id !== user.id) fail(404, 'Note introuvable.');
  await remove('lawyer_notes', n.id);
  return json({ ok: true });
}, { auth: 1 });
