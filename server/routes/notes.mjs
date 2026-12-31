// Notes de préparation de l'avocat (rendez-vous au DOJ, au commissariat, audience) : objet, client, dossier,
// prestations suggérées au client (catalogue) et notes libres. Privées à leur auteur ; la direction peut les lire.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now, nextId, addEvent, children, addChild } from '../store.mjs';
import { assignCase, isClosed, canManageCase } from '../services.mjs';
import { cleanTags } from '../../shared/note-tags.mjs';
import { DOMAIN_BY_SLUG } from '../../shared/domains.mjs';

// Une note rattachée à un dossier est « versée au dossier » : elle suit le dossier, pas son auteur. L'avocat qui a le
// dossier (nouveau référent après un transfert compris) et la direction la lisent et la complètent ; chaque modification
// est conservée (historique des versions) et tracée dans le journal interne du dossier. Dossier clôturé : note archivée,
// en lecture seule. Une note versée au dossier ne se supprime pas (sauf direction).
const view = (n, extra = {}) => ({ id: n.id, title: n.title, client: n.client || '', client_id: n.client_id || null, case_number: n.case_number || '', services: n.services || [], tags: n.tags || [], body: n.body || '',
  author_id: n.author_id, author: n.author || '', created_at: n.created_at, updated_at: n.updated_at || n.created_at, updated_by: n.updated_by || null, versions: n.versions || 0, ...extra });
async function clean(b) {
  const active = new Map((await all('services')).filter(s => s.active).map(s => [s.name, s]));
  const services = [...new Set((Array.isArray(b.services) ? b.services : []).map(String))].filter(n => active.has(n)).slice(0, 8);
  return { title: str(b.title, 'Objet', { max: 140 }), client: str(b.client, 'Client', { max: 100, optional: true }) || '', case_number: (str(b.case_number, 'Dossier', { max: 30, optional: true }) || '').toUpperCase(),
    services, tags: cleanTags(b.tags, services), body: str(b.body, 'Notes', { max: 12000, optional: true }) || '' };
}
const casesByNumber = async () => new Map((await all('cases')).map(c => [c.number, c]));
const referents = async () => new Map((await all('users')).filter(u => u.referent_lawyer_id).map(u => [u.id, u.referent_lawyer_id]));
// Droits : auteur (note libre), avocat du dossier, direction (lecture de tout)
// … et, pour une note sur un client sans dossier, l'avocat référent actuel de ce client (portefeuille)
function access(n, user, C, R = new Map()) {
  const c = n?.case_number ? C.get(n.case_number) : null;
  const onCase = !!c && canManageCase(user, c);
  const referent = !c && !!n?.client_id && R.get(n.client_id) === user.id;
  const read = !!n && (n.author_id === user.id || user.role >= 3 || onCase || referent);
  const locked = !!c && isClosed(c.status);
  return { c, read, write: read && !locked && (onCase || referent || (!c && n.author_id === user.id) || user.role >= 3), locked, del: !!n && (c ? user.role >= 3 : n.author_id === user.id || user.role >= 3) };
}
const who = user => user.rp_name || user.global_name || user.username;
async function linkCase(number, user, C) {
  if (!number) return null;
  const c = C.get(number);
  if (!c) fail(400, `Dossier ${number} introuvable.`);
  if (!canManageCase(user, c)) fail(403, `Le dossier ${number} ne vous est pas confié : seule la direction ou l’avocat du dossier peut y verser une note.`);
  if (isClosed(c.status)) fail(400, `Le dossier ${number} est clôturé : on ne peut plus y verser de note.`);
  return c;
}
const journal = (c, user, message) => c && addEvent(c.id, { actor_id: user.id, type: 'note', message, internal: true });

route('GET', '/api/lawyer/notes', async ({ user }) => {
  const [C, R] = await Promise.all([casesByNumber(), referents()]);
  const notes = (await all('lawyer_notes')).map(n => ({ n, a: access(n, user, C, R) })).filter(x => x.a.read)
    .sort((x, y) => String(y.n.updated_at || y.n.created_at).localeCompare(String(x.n.updated_at || x.n.created_at)));
  return json({ notes: notes.map(({ n, a }) => view(n, { mine: n.author_id === user.id, can_edit: a.write, can_delete: a.del, locked: a.locked, case_status: a.c?.status || null, case_lawyer: a.c?.lawyer_name || null })) });
}, { auth: 1 });
route('POST', '/api/lawyer/notes', async ({ req, user }) => {
  const f = await clean(await readJson(req, 40000)), C = await casesByNumber();
  const c = await linkCase(f.case_number, user, C);
  const n = await insert('lawyer_notes', { ...f, client_id: c?.client_id || null, author_id: user.id, author: who(user), created_at: now(), updated_at: now() });
  await journal(c, user, `Note de préparation versée au dossier : « ${f.title} »`);
  return json({ note: view(n) }, 201);
}, { auth: 1 });
route('PUT', '/api/lawyer/notes/:id', async ({ req, params, user }) => {
  const n = await get('lawyer_notes', int(params.id, 'id')), C = await casesByNumber();
  const a = access(n, user, C, await referents());
  if (!a.read) fail(404, 'Note introuvable.');
  if (a.locked) fail(409, 'Le dossier est clôturé : cette note est archivée et ne peut plus être modifiée.');
  if (!a.write) fail(403, 'Seuls l’avocat du dossier et la direction peuvent modifier cette note.');
  const f = await clean(await readJson(req, 40000));
  if (n.case_number && f.case_number !== n.case_number && user.role < 3) fail(400, `Cette note est versée au dossier ${n.case_number} : seule la direction peut la déplacer.`);
  const c = f.case_number !== n.case_number ? await linkCase(f.case_number, user, C) : a.c;
  // Version précédente conservée
  await addChild('note_versions', n.id, { title: n.title, client: n.client || '', case_number: n.case_number || '', services: n.services || [], tags: n.tags || [], body: n.body || '', by: n.updated_by || n.author || '', at: n.updated_at || n.created_at });
  await update('lawyer_notes', n.id, { ...f, services: f.services.length ? f.services : null, tags: f.tags.length ? f.tags : null, client_id: c?.client_id || n.client_id || null, updated_at: now(), updated_by: who(user), versions: (n.versions || 0) + 1 });
  if (c && c !== a.c) await journal(c, user, `Note de préparation versée au dossier : « ${f.title} »`);
  else await journal(c, user, `Note de préparation mise à jour : « ${f.title} »`);
  return json({ note: view(await get('lawyer_notes', n.id)) });
}, { auth: 1 });
route('GET', '/api/lawyer/notes/:id/versions', async ({ params, user }) => {
  const n = await get('lawyer_notes', int(params.id, 'id'));
  if (!access(n, user, await casesByNumber(), await referents()).read) fail(404, 'Note introuvable.');
  return json({ versions: (await children('note_versions', n.id)).reverse() });
}, { auth: 1 });
route('DELETE', '/api/lawyer/notes/:id', async ({ params, user }) => {
  const n = await get('lawyer_notes', int(params.id, 'id'));
  const a = access(n, user, await casesByNumber());
  if (!a.read) fail(404, 'Note introuvable.');
  if (!a.del) fail(403, `Cette note est versée au dossier ${n.case_number} : elle fait partie du dossier et ne peut être supprimée que par la direction.`);
  await remove('lawyer_notes', n.id);
  await journal(a.c, user, `Note de préparation retirée du dossier : « ${n.title} »`);
  return json({ ok: true });
}, { auth: 1 });
// Notes d'un dossier (page du dossier) : réservées à l'équipe qui gère le dossier
export async function notesOfCase(c) {
  return (await all('lawyer_notes')).filter(n => n.case_number === c.number).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map(n => view(n, { locked: isClosed(c.status) }));
}

// Ouvrir un dossier depuis une note : le client (compte du site, son pseudo peut différer du nom RP) reçoit un dossier
// confié à l'avocat, qui apparaît dans ses « Affaires en cours » ; la note est rattachée au dossier.
const nameOf = u => u.rp_name || u.global_name || u.username || `#${u.id}`;
route('GET', '/api/lawyer/notes/clients', async ({ query }) => {
  const q = String(query.get('q') || '').trim().toLowerCase();
  if (q.length < 2) return json({ clients: [] });
  const [users, cases] = await Promise.all([all('users'), all('cases')]);
  const clients = users.filter(u => [u.username, u.global_name, u.rp_name].some(v => String(v || '').toLowerCase().includes(q)) || u.discord_id === q).slice(0, 15)
    .map(u => ({ id: u.id, name: nameOf(u), username: u.username || '', rp_name: u.rp_name || '', open_cases: cases.filter(c => c.client_id === u.id && !isClosed(c.status)).length }));
  return json({ clients });
}, { auth: 1 });
export async function caseFromNote(n, user, b) {
  if (n.case_number) fail(409, `Cette note est déjà rattachée au dossier ${n.case_number}.`);
  const client = await get('users', int(b.client_id, 'Client'));
  if (!client) fail(404, 'Compte client introuvable.');
  const domain = DOMAIN_BY_SLUG[b.domain] ? b.domain : 'penal';
  const active = (await all('services')).filter(s => s.active && s.domain === domain);
  const service = [b.service, ...(n.services || [])].find(x => x && active.some(s => s.name === x)) || null;
  const t = now(), seq = await nextId('case_number');
  const title = String(n.title || 'Dossier').slice(0, 140);
  const c = await insert('cases', { number: `AC-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, client_id: client.id, client_kind: 'particulier', company: null, company_id: null,
    domain, service, title, description: `${title}. Dossier ouvert par ${user.rp_name || user.username}, avocat du cabinet. Les éléments de préparation sont conservés dans les notes internes du dossier.`.slice(0, 6000), status: 'recue', lawyer_id: null, lawyer_accepted: null, updated_at: t });
  await addEvent(c.id, { actor_id: user.id, type: 'created', to_status: 'recue', message: `Dossier ouvert par ${user.rp_name || user.username} pour ${nameOf(client)}` });
  await assignCase(c, user.id, user, { selfTake: true });
  await update('lawyer_notes', n.id, { case_number: c.number, client_id: client.id, client: n.client || nameOf(client), updated_at: now() });
  await addEvent(c.id, { actor_id: user.id, type: 'note', message: `Note de préparation versée au dossier : « ${title} »`, internal: true });
  return c;
}
route('POST', '/api/lawyer/notes/:id/case', async ({ req, params, user }) => {
  const n = await get('lawyer_notes', int(params.id, 'id'));
  if (!n || n.author_id !== user.id) fail(404, 'Note introuvable.');
  if (!user.is_lawyer) fail(403, 'Seul un avocat actif peut ouvrir un dossier.');
  const c = await caseFromNote(n, user, await readJson(req));
  return json({ case: { number: c.number }, note: view(await get('lawyer_notes', n.id)) }, 201);
}, { auth: 1 });

// ── Ouvrir un dossier pour un client, depuis l'espace avocat (sans attendre que le client fasse une demande).
// Particulier : le compte du client. Entreprise : l'entreprise et son représentant (compte qui suivra le dossier).
// Le dossier est confié à l'avocat qui l'ouvre (ou, pour la direction, à l'avocat choisi) ; le client est prévenu.
route('GET', '/api/lawyer/new-case/form', async ({ user, query }) => {
  const id = Number(query.get('client') || 0);
  const u = id ? await get('users', id) : null;
  const cos = u ? (await all('companies')).filter(c => !c.internal && Object.values(c.rep_ids || {}).map(Number).includes(u.id)).map(c => ({ id: c.id, name: c.name })) : [];
  const lawyers = user.role >= 2 ? (await all('lawyers')).filter(l => l.active !== false).map(l => ({ id: l.user_id, name: l.display_name })) : [];
  return json({ client: u ? { id: u.id, name: nameOf(u), phone: u.phone || null } : null, companies: cos, lawyers, domains: Object.values(DOMAIN_BY_SLUG).map(d => ({ slug: d.slug, name: d.name })) });
}, { auth: 1 });
route('POST', '/api/lawyer/new-case', async ({ req, user }) => {
  const b = await readJson(req, 20000);
  const client = await get('users', int(b.client_id, 'Client')) || fail(400, 'Choisissez le compte du client.');
  const domain = DOMAIN_BY_SLUG[b.domain] ? b.domain : fail(400, 'Choisissez le domaine du droit.');
  const active = (await all('services')).filter(s => s.active && s.domain === domain);
  const service = b.service ? (active.find(s => s.name === b.service)?.name || fail(400, 'Prestation inconnue pour ce domaine.')) : null;
  let company = null;
  if (b.company_id) {
    company = await get('companies', int(b.company_id, 'Entreprise'));
    if (!company || !Object.values(company.rep_ids || {}).map(Number).includes(client.id)) fail(400, 'Ce client ne représente pas cette entreprise.');
  }
  const title = str(b.title, 'Objet du dossier', { min: 5, max: 140 });
  const description = str(b.description, 'Exposé des faits', { min: 20, max: 6000 });
  const lawyerId = user.role >= 2 && b.lawyer_id ? int(b.lawyer_id, 'Avocat') : user.id;
  if (!(await get('lawyers', lawyerId))) fail(400, 'Cet avocat n’est pas actif.');
  if (client.referent_lawyer_id && client.referent_lawyer_id !== lawyerId) {
    const ref = await get('lawyers', client.referent_lawyer_id);
    fail(409, `Ce client est suivi par ${ref?.display_name || 'un autre avocat'}, son avocat référent : c’est lui qui ouvre ses dossiers (ou la direction, en le choisissant comme avocat).`);
  }
  const t = now(), seq = await nextId('case_number');
  const c = await insert('cases', { number: `AC-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, client_id: client.id, client_kind: company ? 'entreprise' : 'particulier',
    company: company?.name || null, company_id: company?.id || null, domain, service, title, description, status: 'recue', lawyer_id: null, lawyer_accepted: null, opened_by: user.id, updated_at: t });
  await addEvent(c.id, { actor_id: user.id, type: 'created', to_status: 'recue', message: `Dossier ouvert par ${user.rp_name || user.username} pour ${company ? company.name : nameOf(client)}` });
  await assignCase(c, lawyerId, user, { selfTake: lawyerId === user.id });
  if (!company) await (await import('../client-channel.mjs')).ensureClientChannel(client.id).catch(() => null);
  if (client.discord_id) {
    const { dm } = await import('../discord.mjs');
    await dm(client.discord_id, { title: `Dossier ouvert : ${c.number}`, description: `Le cabinet a ouvert un dossier à votre nom${company ? ` pour **${company.name}**` : ''} : « ${title} ».\nVotre avocat : **${(await get('lawyers', lawyerId))?.display_name || 'le cabinet'}**. Suivez son avancement dans votre espace client.` },
      [['Voir mon dossier', `/dossier.html?n=${c.number}`]]).catch(() => null);
  }
  if (b.note_id) { const n = await get('lawyer_notes', Number(b.note_id)); if (n && n.author_id === user.id && !n.case_number) await update('lawyer_notes', n.id, { case_number: c.number, client_id: client.id, updated_at: now() }); }
  return json({ case: { number: c.number } }, 201);
}, { auth: 1 });
