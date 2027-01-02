import { route } from '../router.mjs';
import { json, readJson, str, int, fail, cronAllowed } from '../http.mjs';
import { all, get, insert, update, remove, rtdb, addEvent, now, allAvailability, putBlob, delBlob } from '../store.mjs';
import { stats, displayName, isClosed } from '../services.mjs';
import { notify, discordFetch, postMessage, welcomeMessage } from '../discord.mjs';
import { SETTING_KEYS, getSettings, invalidateSettings } from '../config.mjs';
import crypto from 'node:crypto';
import { cleanSpecialties, saveAvailability, getAvailability, cleanIdentity, cleanPhotoUpload, savePhoto, photoUrl } from './lawyer.mjs';
import { DOMAIN_BY_SLUG, STATUS_BY_KEY, SITE_PHOTOS, categoryOf, CATEGORY_BY_KEY } from '../../shared/domains.mjs';
import { newsImage } from './public.mjs';
import { clientKind } from './cases.mjs';
import { listContracts, getContract, contractPdf, CONTRACT_TYPES, contractStatus, contractSummary } from '../contracts.mjs';
import site from '../../site.config.mjs';
import { sectorLabel } from '../../shared/sectors.mjs';
import { draftRights } from '../payments.mjs';
import { syncMembers } from '../member-sync.mjs';
import { listCompanies, isStaffUser } from '../companies.mjs';
import { syncCompanyChannel } from '../company-channel.mjs';
import { remindRenewals } from '../renewals.mjs';

// ── Dossiers
route('GET', '/api/admin/cases', async ({ query }) => {
  const [cases, users, lawyers] = await Promise.all([all('cases'), all('users'), all('lawyers')]);
  const U = new Map(users.map(u => [u.id, u])), L = new Map(lawyers.map(l => [l.user_id, l]));
  const archived = query.get('archived') === '1';
  const q = (query.get('q') || '').trim().toLowerCase();
  const lawyerF = query.get('lawyer'), domainF = query.get('domain'), statusF = query.get('status'), catF = query.get('category');
  const lawyerId = lawyerF && lawyerF !== 'none' ? int(lawyerF, 'avocat') : null;
  const out = cases.filter(c => {
    const u = U.get(c.client_id) || {};
    if (!!c.archived !== archived) return false;
    if (domainF && c.domain !== domainF) return false;
    if (catF && categoryOf(c) !== catF) return false;
    if (statusF && c.status !== statusF) return false;
    if (lawyerF === 'none' && c.lawyer_id) return false;
    if (lawyerId !== null && c.lawyer_id !== lawyerId) return false;
    if (q && ![c.number, c.title, u.username, u.rp_name, u.global_name, u.discord_id].some(v => String(v || '').toLowerCase().includes(q))) return false;
    return true;
  }).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 300).map(c => {
    const u = U.get(c.client_id);
    return { number: c.number, category: categoryOf(c), domain: c.domain, title: c.title, status: c.status, archived: !!c.archived, lawyer_id: c.lawyer_id, lawyer_accepted: c.lawyer_accepted,
      created_at: c.created_at, updated_at: c.updated_at, lawyer_name: L.get(c.lawyer_id)?.display_name ?? null, client_name: c.client_display || (c.docs_company_id ? '' : displayName(u)),
      client_discord_id: u?.discord_id ?? null, client_referent_id: u?.referent_lawyer_id ?? null };
  });
  return json({ cases: out });
}, { auth: 2 });

const caseByNumber = async n => (await all('cases')).find(c => c.number === String(n || '').toUpperCase()) || null;

route('PATCH', '/api/admin/cases/:number', async ({ req, params }) => {
  const b = await readJson(req, 20000);
  const domain = str(b.domain, 'Domaine');
  if (!DOMAIN_BY_SLUG[domain]) fail(400, 'Domaine inconnu.');
  const c = await caseByNumber(params.number);
  if (!c) fail(404, 'Dossier introuvable.');
  await update('cases', c.id, { title: str(b.title, 'Objet', { max: 140 }), domain, description: str(b.description, 'Description', { max: 6000 }), ...(b.client_kind ? clientKind(b) : {}), ...(CATEGORY_BY_KEY[b.category] ? { category: b.category } : {}), ...(b.client_display !== undefined ? { client_display: str(b.client_display, 'Nom du client', { optional: true, max: 80 }) || null } : {}),
    ...(b.company_id !== undefined ? await (async () => { if (!b.company_id) return { company_id: null }; const co = await get('companies', Number(b.company_id)); if (!co) fail(400, 'Entreprise introuvable.'); return { company_id: co.id, client_kind: 'entreprise', company: co.name }; })() : {}), updated_at: now() });
  if (b.company_id !== undefined) { const { companyHeader } = await import('../company-cases.mjs'); for (const id of new Set([c.company_id, b.company_id].filter(Boolean).map(Number))) await companyHeader(id).catch(() => null); }
  return json({ ok: true });
}, { auth: 2 });

route('POST', '/api/admin/cases/:number/archive', async ({ req, params, user }) => {
  const b = await readJson(req, 1000);
  const c = await caseByNumber(params.number);
  if (!c) fail(404, 'Dossier introuvable.');
  await update('cases', c.id, { archived: b.archived !== false });
  await addEvent(c.id, { actor_id: user.id, type: 'archive', message: b.archived !== false ? 'Dossier archivé' : 'Dossier désarchivé', internal: true });
  return json({ ok: true });
}, { auth: 2 });

// ── Avocats
const SYNTHETIC = 'sans-discord-';
export const isRealDiscordId = id => /^\d{15,22}$/.test(id || '');

route('GET', '/api/admin/lawyers', async () => {
  const [lawyers, users, cases, avail] = await Promise.all([all('lawyers'), all('users'), all('cases'), allAvailability()]);
  const U = new Map(users.map(u => [u.id, u]));
  const out = lawyers.map(l => {
    const u = U.get(l.user_id) || {};
    const { photo_mime, ...rest } = l;
    return { ...rest, has_photo: !!photo_mime, photo: photoUrl({ ...l, has_photo: !!photo_mime }),
      discord_linked: isRealDiscordId(u.discord_id), discord_id: isRealDiscordId(u.discord_id) ? u.discord_id : null,
      username: u.username, disabled: !!u.disabled, last_login: u.last_login ?? null,
      role: Math.max(u.discord_role || 0, u.site_role || 0), site_role: u.site_role || 0, discord_role: u.discord_role || 0,
      active_cases: cases.filter(c => c.lawyer_id === l.user_id && !isClosed(c.status)).length,
      closed_cases: cases.filter(c => c.lawyer_id === l.user_id && c.status === 'cloture').length,
      portfolio: users.filter(x => x.referent_lawyer_id === l.user_id).length,
      availability: (avail[l.user_id] || []).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)) };
  }).sort((a, b) => (b.active - a.active) || a.sort_order - b.sort_order || a.display_name.localeCompare(b.display_name));
  return json({ lawyers: out });
}, { auth: 2 });

const userByDiscord = async id => (await all('users')).find(u => u.discord_id === id) || null;

function checkRoleChange(actor, newRole, target) {
  if (newRole < 0 || newRole > 3) fail(400, 'Rôle invalide.');
  if (actor.role < 3 && (newRole >= 2 || (target && target.site_role >= 2))) fail(403, 'Seule la direction peut attribuer ou retirer les rôles Responsable et Direction.');
  if (target && target.id === actor.id && newRole < actor.role) fail(400, 'Vous ne pouvez pas réduire votre propre rôle.');
}

// Ajouter un avocat : identité, coordonnées, photo. L'identifiant Discord est facultatif :
// sans lui, la fiche existe sur le site ; avec lui, la personne retrouve sa fiche en se connectant.
route('POST', '/api/admin/lawyers', async ({ req, user }) => {
  const b = await readJson(req, 4 * 1024 * 1024);
  const idn = cleanIdentity(b);
  if (!idn.first_name || !idn.last_name) fail(400, 'Le prénom et le nom sont obligatoires.');
  const photo = cleanPhotoUpload(b.photo);
  const role = Math.max(1, int(b.role ?? 1, 'Rôle'));
  const discordId = str(b.discord_id, 'Identifiant Discord', { max: 25, optional: true });
  if (discordId && !isRealDiscordId(discordId)) fail(400, 'Identifiant Discord invalide (17 à 20 chiffres).');

  let target = discordId ? await userByDiscord(discordId) : null;
  checkRoleChange(user, role, target);
  if (target && await get('lawyers', target.id)) fail(409, 'Ce compte Discord a déjà une fiche avocat.');
  if (!target) {
    target = await insert('users', { discord_id: discordId || SYNTHETIC + crypto.randomUUID(), username: idn.display_name, global_name: idn.display_name, site_role: role });
  } else {
    await update('users', target.id, { site_role: Math.max(target.site_role || 0, role) });
  }
  const created = await insert('lawyers', { display_name: idn.display_name, first_name: idn.first_name, last_name: idn.last_name, title: idn.title,
    phone: idn.phone, email: idn.email, show_contact: idn.show_contact, specialties: cleanSpecialties(b.specialties),
    bio: str(b.bio, 'Présentation', { max: 1500, optional: true }) || '', updated_at: now() }, { id: target.id });
  await savePhoto(target.id, photo || undefined);
  return json({ lawyer: { user_id: created.user_id } }, 201);
}, { auth: 2 });

route('PATCH', '/api/admin/lawyers/:id', async ({ req, params, user }) => {
  const id = int(params.id, 'id');
  const lawyerRow = await get('lawyers', id);
  const target = lawyerRow && { ...(await get('users', id)), display_name: lawyerRow.display_name };
  if (!target) fail(404, 'Avocat introuvable.');
  const b = await readJson(req, 4 * 1024 * 1024);
  const idn = cleanIdentity(b, target.display_name);
  const photo = cleanPhotoUpload(b.photo);
  await update('lawyers', id, { display_name: idn.display_name, first_name: idn.first_name, last_name: idn.last_name, title: idn.title,
    phone: idn.phone, email: idn.email, show_contact: idn.show_contact, specialties: cleanSpecialties(b.specialties),
    bio: str(b.bio, 'Présentation', { max: 1500, optional: true }) || '', active: b.active !== false, sort_order: int(b.sort_order ?? 100, 'Ordre'),
    accepts_appointments: b.accepts_appointments !== false, updated_at: now() });
  await savePhoto(id, photo);
  if (b.site_role !== undefined) {
    const role = int(b.site_role, 'Rôle');
    if (role !== target.site_role) { checkRoleChange(user, role, target); await update('users', id, { site_role: role }); }
  }
  // Lier un compte Discord à une fiche créée sans identifiant
  const newDiscord = str(b.discord_id, 'Identifiant Discord', { max: 25, optional: true });
  if (newDiscord && newDiscord !== target.discord_id) {
    if (!isRealDiscordId(newDiscord)) fail(400, 'Identifiant Discord invalide (17 à 20 chiffres).');
    if (isRealDiscordId(target.discord_id)) fail(400, 'Cette fiche est déjà liée à un compte Discord.');
    if (await userByDiscord(newDiscord)) fail(409, "Ce compte Discord s'est déjà connecté au site avec un autre profil. Supprimez ce doublon ou ajoutez l'avocat depuis son compte existant.");
    await update('users', id, { discord_id: newDiscord });
  }
  if (Array.isArray(b.availability)) await saveAvailability(id, b.availability);
  return json({ ok: true });
}, { auth: 2 });

// ── Clients
const clientRow = (u, L) => ({ id: u.id, discord_id: u.discord_id, username: u.username, global_name: u.global_name, rp_name: u.rp_name, phone: u.phone,
  disabled: !!u.disabled, created_at: u.created_at, last_login: u.last_login ?? null, site_role: u.site_role || 0, discord_role: u.discord_role || 0,
  role: Math.max(u.discord_role || 0, u.site_role || 0), badges: { client: !!u.badges?.client, entreprise: !!u.badges?.entreprise }, channel: !!u.channel_id, channel_id: u.channel_id || '', channel_error: u.channel_error || null, documents_access: !!u.documents_access, referent_lawyer_id: u.referent_lawyer_id ?? null, referent_name: L.get(u.referent_lawyer_id)?.display_name ?? null });

// Membres du serveur Discord → comptes du site (bouton, tâche quotidienne, et à l'ouverture de l'onglet Clients)
route('POST', '/api/admin/members/sync', async () => {
  const r = await syncMembers({ force: true });
  if (!r.ok) fail(502, r.reason);
  return json(r);
}, { auth: 2 });
route('GET', '/api/cron/members', async ({ req }) => {
  if (!cronAllowed(req)) fail(401, 'Non autorisé.');
  const members = await syncMembers({ force: true }).catch(e => ({ ok: false, reason: e.message }));
  const renewals = await remindRenewals().catch(e => ({ error: e.message }));
  const { runReminders, dailyDigest } = await import('../agenda.mjs');
  const agenda = { digest: await dailyDigest().catch(e => ({ error: e.message })), reminders: await runReminders().catch(e => ({ error: e.message })) };
  const unsigned = await (await import('./contracts.mjs')).remindUnsigned().catch(e => ({ error: e.message }));
  const legal_news = await (await import('../legal-news.mjs')).announceLegalNews().catch(e => ({ error: e.message }));
  const reviews = await (await import('../reviews.mjs')).remindReviews().catch(e => ({ error: e.message }));
  return json({ members, renewals, agenda, unsigned, legal_news, reviews });
});
// Assistant : lecture des nouveaux messages (tâche planifiée chaque minute, cron-job.org)
route('GET', '/api/cron/assistant', async ({ req }) => {
  if (!cronAllowed(req)) fail(401, 'Non autorisé.');
  return json(await (await import('../bot-listener.mjs')).scanMessages());
});
route('GET', '/api/admin/assistant/diagnostic', async () => json(await (await import('../bot-listener.mjs')).assistantDiagnostic()), { auth: 2 });
route('POST', '/api/admin/assistant/scan', async () => { const L = await import('../bot-listener.mjs'); await L.scanMessages(); return json(await L.assistantDiagnostic()); }, { auth: 2 });
// Relance manuelle des échéances (mêmes règles que la tâche quotidienne, jamais deux fois le même message)
route('POST', '/api/admin/renewals/remind', async () => json(await remindRenewals()), { auth: 2 });

route('GET', '/api/admin/clients', async ({ query }) => {
  await syncMembers().catch(() => null);
  const s = (query.get('q') || '').trim().toLowerCase();
  const [users, lawyers, cases, cos] = await Promise.all([all('users'), all('lawyers'), all('cases'), listCompanies()]);
  const L = new Map(lawyers.map(l => [l.user_id, l]));
  const repOf = id => cos.filter(c => !c.internal && c.rep_ids.includes(id)).map(c => ({ id: c.id, name: c.name }));
  const clients = users.filter(u => !String(u.discord_id).startsWith(SYNTHETIC) && !(u.no_badge && !u.last_login))
    .filter(u => !s || [u.username, u.global_name, u.rp_name].some(v => String(v || '').toLowerCase().includes(s)) || u.discord_id === s)
    .sort((a, b) => String(b.last_login || '').localeCompare(String(a.last_login || ''))).slice(0, 300)
    .map(u => ({ ...clientRow(u, L), companies: repOf(u.id), in_guild: u.in_guild !== false, source: u.source || null, cases_count: cases.filter(c => c.client_id === u.id).length, open_cases: cases.filter(c => c.client_id === u.id && !isClosed(c.status)).length }));
  return json({ clients });
}, { auth: 2 });

route('GET', '/api/admin/clients/:id', async ({ params }) => {
  const id = int(params.id, 'id');
  const [users, lawyers, cases, appts] = await Promise.all([all('users'), all('lawyers'), all('cases'), all('appointments')]);
  const L = new Map(lawyers.map(l => [l.user_id, l]));
  const u = users.find(x => x.id === id);
  if (!u) fail(404, 'Compte introuvable.');
  const cos = await listCompanies();
  return json({
    client: { ...clientRow(u, L), companies: cos.filter(c => !c.internal && c.rep_ids.includes(id)).map(c => ({ id: c.id, name: c.name })) },
    all_companies: cos.filter(c => !c.internal).map(c => ({ id: c.id, name: c.name })),
    cases: cases.filter(c => c.client_id === id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map(c => ({ number: c.number, domain: c.domain, title: c.title, status: c.status, created_at: c.created_at, lawyer_name: L.get(c.lawyer_id)?.display_name ?? null })),
    appointments: appts.filter(a => a.client_id === id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
      .map(a => ({ id: a.id, date: a.date, time: a.time, status: a.status, reason: a.reason, lawyer_name: L.get(a.lawyer_id)?.display_name ?? null })),
    rights: (() => { const R = draftRights(u); return { offered: !!u.documents_access, access_until: R.subs.acces.active ? R.subs.acces.until : null,
      modules: Object.entries(R.subs).filter(([k, s]) => k !== 'acces' && s.active).map(([k, s]) => ({ key: k, premium: s.premium, until: s.until })) }; })(),
    contracts: (await listContracts()).filter(c => c.client_ids.includes(id) || c.employer_user_id === id || c.employee_user_id === id).slice(0, 30).map(contractSummary)
  });
}, { auth: 2 });

// Personne physique et personne morale : un même client est particulier (pénal, civil…) ET peut représenter une ou plusieurs entreprises.
// Rattacher / détacher depuis sa fiche client (un membre du cabinet n'est jamais représentant d'une entreprise cliente).
route('POST', '/api/admin/clients/:id/companies', async ({ req, params }) => {
  const id = int(params.id, 'id'), b = await readJson(req, 1000);
  const u = await get('users', id);
  if (!u) fail(404, 'Compte introuvable.');
  const co = (await listCompanies()).find(c => c.id === Number(b.company_id) && !c.internal) || fail(404, 'Entreprise introuvable.');
  const add = b.action !== 'remove';
  if (add && isStaffUser(u)) fail(400, 'Un membre du cabinet ne peut pas représenter une entreprise cliente : il rédige pour elle, ses représentants signent.');
  const rep_ids = add ? [...new Set([...co.rep_ids, id])] : co.rep_ids.filter(x => x !== id);
  await update('companies', co.id, { rep_ids, updated_at: now() });
  await syncCompanyChannel({ ...co, rep_ids }, co).catch(() => null);
  return json({ ok: true, company: { id: co.id, name: co.name }, rep_ids });
}, { auth: 2 });

// Salon Discord privé d'un client particulier (créé à la main si besoin ; sinon à sa première demande)
route('POST', '/api/admin/clients/:id/channel', async ({ params }) => {
  const u = await get('users', int(params.id, 'id'));
  if (!u) fail(404, 'Compte introuvable.');
  const r = await (await import('../client-channel.mjs')).createClientChannel(u);
  if (!r.ok) fail(400, r.reason);
  return json(r);
}, { auth: 1 });

// Salon « espace client » déjà existant sur Discord (facultatif) : on colle son identifiant, le bot y vérifie l'accès.
// Vide = aucun salon lié (il sera créé automatiquement à sa première demande, s'il en fait une).
route('PUT', '/api/admin/clients/:id/channel', async ({ req, params, user }) => {
  const u = await get('users', int(params.id, 'id'));
  if (!u) fail(404, 'Compte introuvable.');
  const raw = String((await readJson(req)).channel_id ?? '').trim();
  const id = (raw.match(/(\d{15,22})\/?$/) || [])[1] || '';
  if (raw && !id) fail(400, 'Identifiant du salon : 15 à 22 chiffres (clic droit sur le salon › Copier l’identifiant du salon).');
  if (!id) { await update('users', u.id, { channel_id: null, channel_error: null }); return json({ ok: true, channel_id: null }); }
  const taken = (await all('users')).find(x => x.id !== u.id && x.channel_id === id) || (await all('companies')).find(x => x.channel_id === id);
  if (taken) fail(409, `Ce salon est déjà lié à ${taken.rp_name || taken.global_name || taken.username || taken.name}.`);
  await update('users', u.id, { channel_id: id, channel_error: null });
  const t = await (await import('../client-channel.mjs')).testClientChannel({ ...u, channel_id: id }, `Ce salon est désormais l’**espace client** de **${u.rp_name || u.global_name || u.username}** chez Dominion Law Firm (lié par ${user.rp_name || user.username}). Ses documents et le suivi de ses demandes y arriveront automatiquement.`);
  return json({ ok: true, channel_id: id, test: t });
}, { auth: 1 });
route('POST', '/api/admin/clients/:id/channel/test', async ({ params }) => {
  const u = await get('users', int(params.id, 'id'));
  if (!u) fail(404, 'Compte introuvable.');
  return json(await (await import('../client-channel.mjs')).testClientChannel(u));
}, { auth: 1 });

// Avocat référent d'un client (portefeuille). transfer = confier aussi ses dossiers en cours au nouvel avocat.
route('PUT', '/api/admin/clients/:id/referent', async ({ req, params, user }) => {
  const id = int(params.id, 'id');
  const client = await get('users', id);
  if (!client) fail(404, 'Compte introuvable.');
  const old = client.referent_lawyer_id ? await get('lawyers', client.referent_lawyer_id) : null;
  const b = await readJson(req, 2000);
  const lawyerId = b.lawyer_id === null || b.lawyer_id === '' ? null : int(b.lawyer_id, 'Avocat');
  let lawyer = null;
  if (lawyerId !== null) {
    lawyer = await get('lawyers', lawyerId);
    if (!lawyer || !lawyer.active) fail(400, 'Avocat introuvable ou inactif.');
  }
  const beforeRef = (await get('users', id))?.referent_lawyer_id || null;
  await update('users', id, { referent_lawyer_id: lawyerId });
  (await import('../client-channel.mjs')).syncClientChannel({ ...(await get('users', id)) }, beforeRef).catch(() => null);
  const moved = [];
  if (lawyer && b.transfer) {
    for (const c of (await all('cases')).filter(c => c.client_id === id && !isClosed(c.status) && c.lawyer_id !== lawyerId)) {
      await update('cases', c.id, { lawyer_id: lawyerId, lawyer_accepted: true, status: ['recue', 'attente'].includes(c.status) ? 'attribue' : c.status, updated_at: now() });
      await addEvent(c.id, { actor_id: user.id, type: 'assign', message: `Dossier transféré à ${lawyer.display_name}, nouvel avocat référent (notes de préparation et pièces comprises)` });
      moved.push(c);
    }
  }
  await notify('admin', { title: 'Portefeuille modifié', fields: [
    { name: 'Client', value: displayName(client), inline: true },
    { name: 'Ancien référent', value: old?.display_name || '—', inline: true },
    { name: 'Nouveau référent', value: lawyer?.display_name || 'Aucun', inline: true },
    ...(moved.length ? [{ name: 'Dossiers transférés', value: moved.map(c => c.number).join(', ') }] : [])] });
  return json({ ok: true, moved: moved.map(c => c.number) });
}, { auth: 2 });

// Désactiver un compte ou changer le rôle site (direction)
route('PATCH', '/api/admin/users/:id', async ({ req, params, user }) => {
  const id = int(params.id, 'id');
  const target = await get('users', id);
  if (!target) fail(404, 'Compte introuvable.');
  const b = await readJson(req, 2000);
  if (b.disabled !== undefined) {
    if (id === user.id) fail(400, 'Vous ne pouvez pas désactiver votre propre compte.');
    if (target.site_role >= 2 && user.role < 3) fail(403, 'Seule la direction peut désactiver ce compte.');
    await update('users', id, { disabled: !!b.disabled });
  }
  if (b.site_role !== undefined) {
    const role = int(b.site_role, 'Rôle');
    checkRoleChange(user, role, target);
    await update('users', id, { site_role: role });
  }
  if (b.documents_access !== undefined) await update('users', id, { documents_access: !!b.documents_access });
  return json({ ok: true });
}, { auth: 2 });

// ── Contrats générés depuis Discord
route('GET', '/api/admin/contracts', async ({ user }) => { const nums = new Map((await all('cases')).map(k => [k.id, k.number])); const internal = new Set((await all('companies')).filter(c => c.internal).map(c => c.id));
  return json({ contracts: (await listContracts()).filter(c => user.role >= 2 || !internal.has(c.company_id)).slice(0, 2000).map(c => ({ case_number: nums.get(c.case_id) || null,
  ...contractSummary(c), employer_name: c.employer_name, signatures: c.signatures || {}, refused_by: c.refused_by || null,
  client_ids: c.client_ids, has_discord: !!c.employee_discord_id, can_send: c.status === 'signature' && !c.signatures?.employee && (!c.doc || !!c.party),
  sign_link: c.status === 'signature' && c.sign_token && !c.signatures?.employee ? `${(process.env.SITE_URL || '').replace(/\/$/, '')}/signer-contrat.html?t=${c.sign_token}` : null })) }); }, { auth: 1 });

route('GET', '/api/admin/contracts/:id/pdf', async ({ params }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c) fail(404, 'Contrat introuvable.');
  return new Response(await contractPdf(c), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${c.ref}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}, { auth: 1 });

// ── Statistiques
route('GET', '/api/admin/stats', async () => json(await stats()), { auth: 2 });

// ── Candidatures et messages
const newest = (a, b) => String(b.created_at).localeCompare(String(a.created_at));

route('GET', '/api/admin/applications', async () => {
  const [apps, users] = await Promise.all([all('applications'), all('users')]);
  const U = new Map(users.map(u => [u.id, u]));
  return json({ applications: apps.sort(newest).slice(0, 200).map(a => ({ ...a, discord_id: U.get(a.user_id)?.discord_id ?? null })) });
}, { auth: 2 });

route('PATCH', '/api/admin/applications/:id', async ({ req, params }) => {
  const b = await readJson(req, 1000);
  if (!['nouvelle', 'entretien', 'acceptee', 'refusee'].includes(b.status)) fail(400, 'Statut invalide.');
  const id = int(params.id, 'id');
  if (!await get('applications', id)) fail(404, 'Candidature introuvable.');
  await update('applications', id, { status: b.status });
  return json({ ok: true });
}, { auth: 2 });

route('GET', '/api/admin/messages', async () => json({ messages: (await all('contact_messages')).sort((a, b) => (a.handled - b.handled) || newest(a, b)).slice(0, 200) }), { auth: 2 });

route('PATCH', '/api/admin/messages/:id', async ({ req, params }) => {
  const b = await readJson(req, 1000);
  const id = int(params.id, 'id');
  if (!await get('contact_messages', id)) fail(404, 'Message introuvable.');
  await update('contact_messages', id, { handled: !!b.handled });
  return json({ ok: true });
}, { auth: 2 });

// Demandes de contact traitées depuis l'espace avocat : tout avocat du cabinet peut les prendre en charge
route('GET', '/api/lawyer/contact-messages', async () => json({ messages: (await all('contact_messages')).sort((a, b) => (a.handled - b.handled) || newest(a, b)).slice(0, 200) }), { auth: 1 });
route('PATCH', '/api/lawyer/contact-messages/:id', async ({ req, params, user }) => {
  const b = await readJson(req, 1000);
  const id = int(params.id, 'id');
  if (!await get('contact_messages', id)) fail(404, 'Message introuvable.');
  await update('contact_messages', id, b.handled ? { handled: true, handled_by: user.rp_name || displayName(user), handled_at: now() } : { handled: false, handled_by: null, handled_at: null });
  return json({ ok: true });
}, { auth: 1 });

// ── Actualités
const slugify = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const newsRow = n => ({ id: n.id, slug: n.slug, title: n.title, category: n.category, excerpt: n.excerpt, body: n.body, published: n.published, created_at: n.created_at, on_discord: !!n.discord_message_id,
  image: n.image_mime ? `/api/admin/news/${n.id}/image?v=${n.image_v || 1}` : null });
const IMG_MAX = 3 * 1024 * 1024;
// Image d'article : undefined = inchangée, null = retirée, { mime, data } = nouvelle
async function saveNewsImage(id, image) {
  const img = cleanPhotoUpload(image, IMG_MAX);
  if (img === undefined) return;
  if (img === null) { await delBlob(`news/${id}`); await update('news', id, { image_mime: null, image_v: null }); return; }
  await putBlob(`news/${id}`, img.data.toString('base64'));
  await update('news', id, { image_mime: img.mime, image_v: Date.now() });
}

// Aperçu dans l'administration (y compris pour un article non publié)
route('GET', '/api/admin/news/:id/image', async ({ params }) => {
  const n = await get('news', int(params.id, 'id'));
  const data = n?.image_mime ? await rtdb.get(`blobs/news/${n.id}`) : null;
  if (!data) fail(404, 'Image introuvable.');
  return new Response(Buffer.from(data, 'base64'), { headers: { 'content-type': n.image_mime, 'cache-control': 'private, max-age=31536000', 'x-content-type-options': 'nosniff' } });
}, { auth: 2 });

route('GET', '/api/admin/news', async () => json({ news: (await all('news')).sort(newest).map(newsRow) }), { auth: 2 });

route('POST', '/api/admin/news', async ({ req, user }) => {
  const b = await readJson(req, 5 * 1024 * 1024);
  const title = str(b.title, 'Titre', { max: 160 });
  const n = await insert('news', { slug: slugify(title) + '-' + Date.now().toString(36).slice(-4), title, category: str(b.category, 'Catégorie', { max: 60 }),
    excerpt: str(b.excerpt, 'Résumé', { max: 300 }), body: str(b.body, 'Contenu', { max: 20000 }), published: b.published !== false, author_id: user.id });
  await saveNewsImage(n.id, b.image ?? undefined);
  const discord = await (await import('../news-channel.mjs')).syncNews(n.id, { create: true });
  return json({ news: { id: n.id, slug: n.slug }, discord }, 201);
}, { auth: 2 });

route('GET', '/api/admin/auto-news', async () => {
  const { autoNews } = await import('../auto-news.mjs');
  return json({ news: (await autoNews({ withHidden: true })).map(({ body, ...n }) => n) });
}, { auth: 2 });
route('PATCH', '/api/admin/auto-news/:slug', async ({ req, params }) => {
  const { autoNews, setAutoHidden } = await import('../auto-news.mjs');
  const b = await readJson(req, 1000);
  if (!(await autoNews({ withHidden: true })).some(n => n.slug === params.slug)) fail(404, 'Article introuvable.');
  await setAutoHidden(params.slug, !!b.hidden);
  return json({ ok: true });
}, { auth: 2 });

route('PATCH', '/api/admin/news/:id', async ({ req, params }) => {
  const b = await readJson(req, 5 * 1024 * 1024);
  const id = int(params.id, 'id');
  const before = await get('news', id);
  if (!before) fail(404, 'Article introuvable.');
  await update('news', id, { title: str(b.title, 'Titre', { max: 160 }), category: str(b.category, 'Catégorie', { max: 60 }), excerpt: str(b.excerpt, 'Résumé', { max: 300 }),
    body: str(b.body, 'Contenu', { max: 20000 }), published: b.published !== false });
  await saveNewsImage(id, b.image);
  // Brouillon mis en ligne : annoncé. Ancien article jamais annoncé : une simple correction ne le publie pas sur Discord
  const discord = await (await import('../news-channel.mjs')).syncNews(id, { create: !before.published });
  return json({ ok: true, discord });
}, { auth: 2 });

// Articles déjà publiés sur le site → salon #actualités
route('POST', '/api/admin/news/discord', async () => json(await (await import('../news-channel.mjs')).sendMissingNews()), { auth: 2 });

route('DELETE', '/api/admin/news/:id', async ({ params }) => {
  await (await import('../news-channel.mjs')).dropNews(await get('news', int(params.id, 'id')));
  await remove('news', int(params.id, 'id'));
  await delBlob(`news/${int(params.id, 'id')}`);
  return json({ ok: true });
}, { auth: 2 });

// ── Photos du site (locaux, bureaux, tribunal…)
route('GET', '/api/admin/site-photos', async () => {
  const meta = (await rtdb.get('site_photos')) || {};
  return json({ photos: SITE_PHOTOS.map(p => ({ ...p, custom: !!meta[p.key],
    url: meta[p.key] ? `/api/public/site-photo/${p.key}?v=${meta[p.key].v}` : site.photos[p.key] })) });
}, { auth: 2 });

route('PUT', '/api/admin/site-photos/:key', async ({ req, params }) => {
  if (!SITE_PHOTOS.some(p => p.key === params.key)) fail(404, 'Photo inconnue.');
  const img = cleanPhotoUpload((await readJson(req, 5 * 1024 * 1024)).image, IMG_MAX);
  if (!img) fail(400, 'Choisissez une image.');
  await putBlob(`site/${params.key}`, img.data.toString('base64'));
  const v = Date.now();
  await rtdb.put(`site_photos/${params.key}`, { mime: img.mime, v });
  return json({ ok: true, url: `/api/public/site-photo/${params.key}?v=${v}` });
}, { auth: 2 });

route('DELETE', '/api/admin/site-photos/:key', async ({ params }) => {
  if (!SITE_PHOTOS.some(p => p.key === params.key)) fail(404, 'Photo inconnue.');
  await rtdb.del(`site_photos/${params.key}`);
  await delBlob(`site/${params.key}`);
  return json({ ok: true, url: site.photos[params.key] });
}, { auth: 2 });

// ── Galerie « Les lieux » (page Le cabinet) : photos ajoutées par la direction, chacune avec son titre et une courte légende
const galleryList = async () => Object.entries((await rtdb.get('site_gallery')) || {}).filter(([, v]) => v && v.title)
  .map(([id, v]) => ({ id, title: v.title, caption: v.caption || '', order: v.order ?? 0, url: `/api/public/gallery/${id}/image?v=${v.v}` })).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
const galleryText = b => ({ title: str(b.title, 'Titre', { min: 2, max: 60 }), caption: str(b.caption, 'Légende', { optional: true, max: 120 }) || '' });
route('GET', '/api/admin/gallery', async () => json({ items: await galleryList() }), { auth: 2 });
route('POST', '/api/admin/gallery', async ({ req }) => {
  const b = await readJson(req, 5 * 1024 * 1024), t = galleryText(b);
  const img = cleanPhotoUpload(b.image, IMG_MAX);
  if (!img) fail(400, 'Choisissez une image.');
  const list = await galleryList();
  if (list.length >= 24) fail(400, 'La galerie contient déjà 24 photos : supprimez-en une avant d’en ajouter.');
  const id = `g${Date.now()}`;
  await putBlob(`gallery/${id}`, img.data.toString('base64'));
  await rtdb.put(`site_gallery/${id}`, { ...t, mime: img.mime, v: Date.now(), order: (list.at(-1)?.order ?? 0) + 1 });
  return json({ ok: true, id }, 201);
}, { auth: 2 });
route('PUT', '/api/admin/gallery/:id', async ({ req, params }) => {
  const old = /^g\d{10,16}$/.test(params.id) ? await rtdb.get(`site_gallery/${params.id}`) : null;
  if (!old) fail(404, 'Photo introuvable.');
  const b = await readJson(req, 5 * 1024 * 1024), next = { ...old, ...galleryText({ ...old, ...b }) };
  if (b.order !== undefined) next.order = Number(b.order) || 0;
  if (b.image) { const img = cleanPhotoUpload(b.image, IMG_MAX); if (!img) fail(400, 'Image invalide.'); await putBlob(`gallery/${params.id}`, img.data.toString('base64')); next.mime = img.mime; next.v = Date.now(); }
  await rtdb.put(`site_gallery/${params.id}`, next);
  return json({ ok: true });
}, { auth: 2 });
route('DELETE', '/api/admin/gallery/:id', async ({ params }) => {
  if (!/^g\d{10,16}$/.test(params.id) || !(await rtdb.get(`site_gallery/${params.id}`))) fail(404, 'Photo introuvable.');
  await rtdb.put(`site_gallery/${params.id}`, null); await delBlob(`gallery/${params.id}`);
  return json({ ok: true });
}, { auth: 2 });

// ── Paramètres Discord (direction)
route('GET', '/api/admin/settings', async () => {
  const values = await getSettings({ fresh: true });
  return json({
    settings: Object.entries(SETTING_KEYS).map(([key, d]) => ({ key, label: d.label, value: values[key] || '', env: d.env })),
    status: {
      oauth: !!(process.env.DISCORD_APPLICATION_ID && process.env.DISCORD_CLIENT_SECRET),
      bot: !!process.env.DISCORD_BOT_TOKEN,
      interactions: !!process.env.DISCORD_PUBLIC_KEY,
      guild: !!process.env.DISCORD_GUILD_ID
    },
    statuses: Object.values(STATUS_BY_KEY),
    price_display: values.doc_price_display
  });
}, { auth: 3 });

// Affichage des tarifs documentaires : par semaine et à l'acte (défaut) ou par mois
route('PUT', '/api/admin/settings/price-display', async ({ req }) => {
  const b = await readJson(req, 1000);
  if (!['semaine', 'mois'].includes(b.mode)) fail(400, 'Affichage inconnu.');
  await rtdb.put('tables/settings/doc_price_display', b.mode === 'mois' ? 'mois' : null);
  invalidateSettings();
  return json({ ok: true, mode: b.mode });
}, { auth: 3 });

route('PUT', '/api/admin/settings', async ({ req }) => {
  const b = await readJson(req, 10000);
  for (const [key, value] of Object.entries(b.settings || {})) {
    if (!(key in SETTING_KEYS)) continue;
    const v = String(value || '').trim();
    if (v && !/^\d{15,22}(\s*,\s*\d{15,22})*$/.test(v)) fail(400, `${SETTING_KEYS[key].label} : identifiant Discord invalide.`);
    await rtdb.put(`tables/settings/${key}`, v || null);
  }
  invalidateSettings();
  return json({ ok: true });
}, { auth: 3 });

// ── Outils Discord (direction) : installer les commandes slash et tester les salons, sans rien installer en local
route('POST', '/api/admin/discord/commands', async () => {
  const { DISCORD_APPLICATION_ID: app, DISCORD_GUILD_ID: guild, DISCORD_BOT_TOKEN: token } = process.env;
  if (!app || !guild || !token) fail(400, 'DISCORD_APPLICATION_ID, DISCORD_GUILD_ID et DISCORD_BOT_TOKEN doivent être renseignés dans les variables d’environnement (Vercel).');
  const { COMMANDS } = await import('../interactions.mjs');
  const r = await discordFetch(`/applications/${app}/guilds/${guild}/commands`, { method: 'PUT', body: COMMANDS });
  if (!r.ok) fail(502, `Discord a refusé l'installation (${r.status}). Vérifiez le token du bot, l'identifiant d'application et que le bot est bien sur le serveur.`);
  return json({ ok: true, commands: r.data.map(c => '/' + c.name) });
}, { auth: 3 });

route('POST', '/api/admin/discord/test', async ({ user }) => {
  if (!process.env.DISCORD_BOT_TOKEN) fail(400, 'DISCORD_BOT_TOKEN manquant dans les variables d’environnement (Vercel).');
  const settings = await getSettings({ fresh: true });
  const results = [];
  for (const key of ['requests', 'appointments', 'active', 'closed', 'admin', 'reviews', 'convocations', 'archives']) {
    if (!settings[`channel_${key}`]) { results.push({ key, label: SETTING_KEYS[`channel_${key}`].label, ok: false, error: 'Identifiant non renseigné' }); continue; }
    const r = await notify(key, { title: 'Test de connexion', description: `Message de test envoyé depuis l'administration par ${user.rp_name || user.global_name || user.username}. Ce salon est bien relié au site.` });
    results.push({ key, label: SETTING_KEYS[`channel_${key}`].label, ok: !!r?.ok, error: r?.ok ? null : (r?.status === 403 ? 'Le bot n’a pas accès à ce salon' : r?.status === 404 ? 'Salon introuvable' : r?.status === 401 ? 'Token du bot invalide' : 'Envoi impossible') });
  }
  return json({ results });
}, { auth: 3 });

// Permissions du bot sur le serveur : ce qu'il lui faut pour tout gérer (salons privés des entreprises, épingles, fichiers)
const BOT_PERMS = [
  ['VIEW_CHANNEL', 1n << 10n, 'Voir les salons'], ['SEND_MESSAGES', 1n << 11n, 'Envoyer des messages'], ['EMBED_LINKS', 1n << 14n, 'Intégrer des liens'],
  ['ATTACH_FILES', 1n << 15n, 'Joindre des fichiers (PDF)'], ['READ_MESSAGE_HISTORY', 1n << 16n, 'Voir les anciens messages'],
  ['MANAGE_MESSAGES', 1n << 13n, 'Gérer les messages (épingler les en-têtes)'], ['MANAGE_CHANNELS', 1n << 4n, 'Gérer les salons (créer les salons des entreprises)'],
  ['MANAGE_ROLES', 1n << 28n, 'Gérer les permissions (salons privés)'],
  ['MANAGE_NICKNAMES', 1n << 27n, 'Gérer les pseudos (bouton « Donner mon nom »)'],
  ['CREATE_PRIVATE_THREADS', 1n << 36n, 'Créer des fils privés (convocations)'], ['SEND_MESSAGES_IN_THREADS', 1n << 38n, 'Envoyer des messages dans les fils']];
export const botInviteUrl = () => {
  const app = process.env.DISCORD_APPLICATION_ID, guild = process.env.DISCORD_GUILD_ID;
  const bits = BOT_PERMS.reduce((t, [, b]) => t | b, 0n);
  return app ? `https://discord.com/oauth2/authorize?client_id=${app}&scope=bot%20applications.commands&permissions=${bits}${guild ? `&guild_id=${guild}&disable_guild_select=true` : ''}` : null;
};
route('GET', '/api/admin/discord/permissions', async () => {
  const { DISCORD_APPLICATION_ID: app, DISCORD_GUILD_ID: guild } = process.env;
  if (!app || !guild || !process.env.DISCORD_BOT_TOKEN) fail(400, 'DISCORD_APPLICATION_ID, DISCORD_GUILD_ID et DISCORD_BOT_TOKEN doivent être renseignés (Vercel).');
  const [m, roles] = await Promise.all([discordFetch(`/guilds/${guild}/members/${app}`), discordFetch(`/guilds/${guild}/roles`)]);
  if (!m.ok) return json({ in_guild: false, invite_url: botInviteUrl(), perms: [] });
  const mine = new Set([guild, ...(m.data.roles || [])]);
  const bits = (roles.ok ? roles.data : []).filter(r => mine.has(r.id)).reduce((t, r) => t | BigInt(r.permissions || 0), 0n);
  const admin = (bits & 8n) === 8n;
  const members = await discordFetch(`/guilds/${guild}/members?limit=1`);
  return json({ in_guild: true, admin, invite_url: botInviteUrl(), members_intent: members.ok,
    perms: BOT_PERMS.map(([key, b, label]) => ({ key, label, ok: admin || (bits & b) === b })) });
}, { auth: 3 });

// Dossiers déjà clôturés (ou dont la copie a échoué) → salon des archives
route('POST', '/api/admin/discord/case-archives', async () => json(await (await import('../case-archive.mjs')).archivePending()), { auth: 3 });

// Page « Dossiers clôturés » : liste, salon Discord, copie d'un dossier
route('GET', '/api/admin/closed-cases', async () => json(await (await import('../case-archive.mjs')).closedCases()), { auth: 2 });
route('PUT', '/api/admin/closed-cases/channel', async ({ req }) => {
  const b = await readJson(req, 1000);
  if (!/^\d{15,22}$/.test(b.channel || '')) fail(400, 'Choisissez un salon.');
  const r = await (await import('../case-archive.mjs')).setArchiveChannel(b.channel, { force: b.force === true });
  if (!r.ok && !r.open) fail(502, r.why);
  return json(r);
}, { auth: 3 });
route('POST', '/api/admin/closed-cases/:number/copy', async ({ params }) => {
  const c = (await all('cases')).find(x => x.number === params.number && x.status === 'cloture');
  if (!c) fail(404, 'Dossier clôturé introuvable.');
  const r = await (await import('../case-archive.mjs')).archiveCase(c.number);
  if (!r.ok) fail(502, `Copie impossible : ${r.why}.`);
  return json({ ok: true });
}, { auth: 2 });

// Avis : message permanent de #avis (note moyenne, bouton)
route('POST', '/api/admin/discord/reviews', async () => {
  const r = await (await import('../reviews.mjs')).installReviews();
  if (!r.ok) fail(502, r.reason);
  return json({ ok: true, created: r.created });
}, { auth: 3 });

// Page « Avis »
route('GET', '/api/admin/reviews', async () => json(await (await import('../reviews.mjs')).listReviews()), { auth: 2 });
route('POST', '/api/admin/reviews', async ({ req, user }) => json(await (await import('../reviews.mjs')).recordReview(await readJson(req, 5000), user), 201), { auth: 2 });
route('POST', '/api/admin/reviews/:id/remove', async ({ req, params, user }) => json(await (await import('../reviews.mjs')).removeReview(int(params.id, 'id'), String((await readJson(req, 500)).reason || ''), user.rp_name || user.global_name || user.username)), { auth: 3 });

// Bienvenue : message avec le bouton « Donner mon nom »
route('POST', '/api/admin/discord/bienvenue', async () => {
  const r = await (await import('../welcome-name.mjs')).installWelcome();
  if (!r.ok) fail(502, r.reason);
  return json({ ok: true, created: r.created });
}, { auth: 3 });

// Tickets : crée les salons, publie le panneau et enregistre /ticket
route('POST', '/api/admin/discord/tickets', async () => {
  const r = await (await import('../tickets.mjs')).installTickets();
  if (!r.ok) fail(502, r.reason);
  const { DISCORD_APPLICATION_ID: app, DISCORD_GUILD_ID: guild } = process.env;
  const { COMMANDS } = await import('../interactions.mjs');
  const c = app ? await discordFetch(`/applications/${app}/guilds/${guild}/commands`, { method: 'PUT', body: COMMANDS }) : { ok: false };
  return json({ ok: true, created: r.created, command: c.ok });
}, { auth: 3 });

route('POST', '/api/admin/discord/welcome', async () => {
  const settings = await getSettings({ fresh: true });
  if (!settings.channel_welcome) fail(400, "Renseignez d'abord le « Salon d’accueil des clients » ci-dessus, puis enregistrez.");
  const r = await postMessage(settings.channel_welcome, welcomeMessage());
  if (!r.ok) fail(502, r.status === 403 ? 'Le bot n’a pas le droit d’écrire dans ce salon.' : r.status === 404 ? 'Salon introuvable : vérifiez l’identifiant.' : 'Envoi impossible : vérifiez le token du bot.');
  return json({ ok: true, message_id: r.data?.id });
}, { auth: 3 });
