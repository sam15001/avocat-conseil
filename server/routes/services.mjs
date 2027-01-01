// Catalogue des prestations (modules par secteur), géré depuis l'administration.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove } from '../store.mjs';
import { DOMAIN_BY_SLUG, OTHER_SERVICE, PRICE_UNITS, displayService } from '../../shared/domains.mjs';
import { getSettings } from '../config.mjs';

const pick = s => ({ id: s.id, domain: s.domain, group_name: s.group_name, name: s.name, description: s.description, price: s.price ?? null, price_unit: s.price_unit, sort_order: s.sort_order, active: s.active });
const ordered = list => list.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);

// Prestation valide : vide, « Autre demande », ou prestation active du secteur
export async function validateService(domain, service) {
  if (!service || service === OTHER_SERVICE) return;
  if (!(await all('services')).some(s => s.domain === domain && s.name === service && s.active)) fail(400, 'Prestation inconnue pour ce domaine.');
}

route('GET', '/api/public/services', async ({ query }) => {
  const domain = query.get('domain');
  if (domain && !DOMAIN_BY_SLUG[domain]) fail(404, 'Domaine inconnu.');
  // Tarifs documentaires affichés à la semaine ou à l'acte (sauf si la direction a choisi « par mois »)
  const mode = (await getSettings()).doc_price_display;
  const services = ordered((await all('services')).filter(s => s.active && (!domain || s.domain === domain))).map(pick).map(s => displayService(s, mode)).filter(Boolean);
  return json({ services, price_display: mode });
});

function cleanService(b) {
  const domain = str(b.domain, 'Module');
  if (!DOMAIN_BY_SLUG[domain]) fail(400, 'Module inconnu.');
  let price = null;
  if (b.price !== null && b.price !== undefined && b.price !== '') {
    price = Number(String(b.price).replace(/[\s$]/g, '').replace(',', '.'));
    if (!Number.isFinite(price) || price < 0 || price > 100000000) fail(400, 'Prix invalide.');
    price = Math.round(price);
  }
  const unit = String(b.price_unit ?? '');
  if (!PRICE_UNITS.includes(unit)) fail(400, 'Unité de prix invalide.');
  const name = str(b.name, 'Intitulé', { min: 3, max: 140 });
  if (name === OTHER_SERVICE) fail(400, 'Cet intitulé est réservé.');
  return {
    domain, name, price, unit,
    group: str(b.group_name, 'Rubrique', { max: 80, optional: true }) || 'Prestations',
    description: str(b.description, 'Description', { max: 400, optional: true }) || '',
    sort: b.sort_order === undefined || b.sort_order === '' ? null : int(b.sort_order, 'Ordre'),
    active: b.active !== false
  };
}

route('GET', '/api/admin/services', async () => {
  const price_display = (await getSettings()).doc_price_display;
  const [services, appts, cases] = await Promise.all([all('services'), all('appointments'), all('cases')]);
  const n = (arr, s) => arr.filter(x => (x.services || []).some(y => y.domain === s.domain && y.name === s.name) || (x.domain === s.domain && x.service === s.name)).length;
  return json({ services: ordered(services).sort((a, b) => a.domain.localeCompare(b.domain)).map(s => { const v = displayService(pick(s), price_display); return { ...pick(s), shown: v && v.price !== s.price ? { price: v.price, price_unit: v.price_unit } : v ? null : 'masque', appointments: n(appts, s), cases: n(cases, s) }; }), price_display });
}, { auth: 2 });

const duplicate = async (s, exceptId) => (await all('services')).some(x => x.domain === s.domain && x.name.toLowerCase() === s.name.toLowerCase() && x.id !== exceptId);

route('POST', '/api/admin/services', async ({ req }) => {
  const s = cleanService(await readJson(req, 10000));
  if (await duplicate(s)) fail(409, 'Cette prestation existe déjà dans ce module.');
  const list = await all('services');
  const inGroup = list.filter(x => x.domain === s.domain && x.group_name === s.group);
  const sort = s.sort ?? (Math.max(0, ...(inGroup.length ? inGroup : list).map(x => x.sort_order)) + 1);
  const r = await insert('services', { domain: s.domain, group_name: s.group, name: s.name, description: s.description, price: s.price, price_unit: s.unit, sort_order: sort, active: s.active });
  return json({ service: pick(r) }, 201);
}, { auth: 2 });

route('PATCH', '/api/admin/services/:id', async ({ req, params }) => {
  const id = int(params.id, 'id');
  const cur = await get('services', id);
  if (!cur) fail(404, 'Prestation introuvable.');
  const s = cleanService(await readJson(req, 10000));
  if (await duplicate(s, id)) fail(409, 'Cette prestation existe déjà dans ce module.');
  await update('services', id, { domain: s.domain, group_name: s.group, name: s.name, description: s.description, price: s.price, price_unit: s.unit, sort_order: s.sort ?? cur.sort_order, active: s.active });
  return json({ ok: true });
}, { auth: 2 });

// Suppression définitive. Les dossiers et rendez-vous gardent l'intitulé enregistré.
route('DELETE', '/api/admin/services/:id', async ({ params }) => {
  const id = int(params.id, 'id');
  if (!await get('services', id)) fail(404, 'Prestation introuvable.');
  await remove('services', id);
  return json({ ok: true });
}, { auth: 2 });

// Nouveautés du droit (veille LégiFrat) : liste pour l'espace avocat, avec ce que l'avocat n'a pas encore vu
route('GET', '/api/lawyer/legal-news', async ({ user }) => {
  const { legalNews, NEWS_TYPES, announceLegalNews } = await import('../legal-news.mjs');
  announceLegalNews().catch(() => null);
  const seen = user.news_seen_at || '';
  // Coche « lu » : qui a lu chaque publication, pour vérifier que toute l'équipe est à jour
  const { rtdb } = await import('../store.mjs');
  const [reads, users, lawyers] = await Promise.all([rtdb.get('legal_news_read').catch(() => null), all('users'), all('lawyers')]);
  const L = new Map(lawyers.map(l => [l.user_id, l]));
  // Équipe = avocats ayant une fiche (ou un rôle cabinet), comptes actifs
  const team = users.filter(u => !u.disabled && (L.has(u.id) || Math.max(u.discord_role || 0, u.site_role || 0) >= 1))
    .map(u => ({ id: u.id, name: teamName(u, L.get(u.id)), role: Math.max(u.discord_role || 0, u.site_role || 0) }))
    .sort((a, b) => b.role - a.role || a.name.localeCompare(b.name, 'fr'));
  const R = reads || {};
  return json({ types: NEWS_TYPES, me: user.id, team, items: legalNews().map(n => {
    const r = R[newsKey(n.id)] || {};
    const read_by = team.filter(t => r[t.id]).map(t => ({ id: t.id, name: t.name, at: r[t.id].at || null }));
    return { ...n, unseen: String(n.found_at || '') > seen, read: !!r[user.id], read_by };
  }) });
}, { auth: 1 });
const newsKey = id => String(id).replace(/[.#$/[\]]/g, '_');
const teamName = (u, l) => l?.display_name || [l?.first_name, l?.last_name].filter(Boolean).join(' ') || u.rp_name || u.global_name || u.username || `Avocat ${u.id}`;
route('POST', '/api/lawyer/legal-news/:id/read', async ({ req, params, user }) => {
  const { legalNews } = await import('../legal-news.mjs');
  const { rtdb, now } = await import('../store.mjs');
  if (!legalNews().some(n => n.id === params.id)) fail(404, 'Publication introuvable.');
  const b = await readJson(req);
  const at = b.read === false ? null : now();
  await rtdb.put(`legal_news_read/${newsKey(params.id)}/${user.id}`, at ? { at } : null);
  return json({ ok: true, read: !!at, at });
}, { auth: 1 });
route('POST', '/api/lawyer/legal-news/seen', async ({ user }) => {
  const { update, now } = await import('../store.mjs');
  await update('users', user.id, { news_seen_at: now() });
  return json({ ok: true });
}, { auth: 1 });

// ── « Imprimé pour GTA » : case cochée par l'avocat (ou d'office à la fin d'une impression) pour savoir qu'un document a déjà été imprimé en jeu
const printKey = id => { const k = String(id || ''); if (!/^[LA]?\d{1,9}$/.test(k)) fail(400, 'Document inconnu.'); return k; };
route('GET', '/api/lawyer/printed', async ({ query }) => {
  const ids = String(query.get('ids') || '').split(',').filter(Boolean).slice(0, 200).map(printKey);
  const { rtdb } = await import('../store.mjs');
  const all_ = ids.length ? (await rtdb.get('printed').catch(() => null)) || {} : {};
  return json({ printed: Object.fromEntries(ids.filter(k => all_[k]).map(k => [k, all_[k]])) });
}, { auth: 1 });
route('PUT', '/api/lawyer/printed/:id', async ({ req, params, user }) => {
  const k = printKey(params.id), b = await readJson(req, 1000);
  const { rtdb } = await import('../store.mjs');
  const v = b.printed ? { by: user.rp_name || user.global_name || user.username, at: new Date().toISOString() } : null;
  await rtdb.put(`printed/${k}`, v);
  return json({ ok: true, printed: v });
}, { auth: 1 });
