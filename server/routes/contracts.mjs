// Contrats de travail rédigés depuis le site (espace client) et registre des entreprises (administration).
import crypto from 'node:crypto';
import { route } from '../router.mjs';
import { cleanProfile } from '../../shared/company-profile.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now } from '../store.mjs';
import { FAMILIES } from '../../shared/documents.mjs';
import { CONTRACT_TYPES, contractStatus, contractPdf, createContract, getContract, listContracts, signContract, refuseContract, parseBirth, dateFr,
  findCaseForContract, attachToCase, autoFile, caseNote, contractSummary, partyName, titleOf, needsCounter, joinTitles, unsignedByClient } from '../contracts.mjs';
import { listCompanies, getCompany, companiesOf, canDraftOnSite, cleanCompany, resolveNewReps, discordIdByName, dropStaffReps, isStaffUser } from '../companies.mjs';
import { SECTOR_BY_KEY, requiredClauses, sectorLabel, suggestedClauses, sectorsOf, companySectorLabel } from '../../shared/sectors.mjs';
import { STANDARD_MAX_CLAUSES } from '../../shared/offers.mjs';
import { syncMembers } from '../member-sync.mjs';
import { createCompanyChannel, syncCompanyChannel, contractToCompany, channelFailure } from '../company-channel.mjs';
import { askCabinet, sendFinal, signButtons, filename } from '../contract-bot.mjs';
import { dm, dmFile, channelFile } from '../discord.mjs';
import { displayName } from '../services.mjs';
import { draftRights } from '../payments.mjs';
import { onBehalf, holdForCompany, feeDue, usesPremium, newToken } from '../on-behalf.mjs';

const GOLD = 0xB08D57;
const SITE_URL = () => (process.env.SITE_URL || '').replace(/\/$/, '');
const pdfResponse = async c => new Response(await contractPdf(c), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${c.ref}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
const signLink = c => `${SITE_URL()}/signer-contrat.html?t=${c.sign_token}`;

// ── Registre des entreprises (responsable juridique et direction)
route('GET', '/api/admin/companies', async () => {
  await syncMembers().catch(() => null);
  const [companies, users, contracts] = await Promise.all([listCompanies(), all('users'), listContracts()]);
  const U = new Map(users.map(u => [u.id, u]));
  return json({
    companies: companies.map(c => ({ ...c, sector_label: companySectorLabel(c, null), channel_problem: c.channel_error ? channelFailure({ status: c.channel_error.status, data: { code: c.channel_error.code } }) : null, contracts: contracts.filter(k => k.company_id === c.id).length,
      reps: c.rep_ids.map(id => U.get(id)).filter(Boolean).map(u => { const R = draftRights(u);
        return { id: u.id, name: displayName(u) || `Discord ${u.discord_id}`, waiting: !u.last_login, documents_access: !!u.documents_access, access_until: R.subs.acces.active ? R.subs.acces.until : null,
          modules: Object.entries(R.modules).filter(([, m]) => m.active).map(([k, m]) => ({ key: k, premium: m.premium })) }; }) })),
    users: users.filter(u => !u.disabled && !(u.no_badge && !u.last_login)).map(u => ({ id: u.id, staff: isStaffUser(u), name: displayName(u) || `Discord ${u.discord_id}`, username: u.username, discord_id: /^\d+$/.test(String(u.discord_id)) ? String(u.discord_id) : null, waiting: !u.last_login, documents_access: !!u.documents_access }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  });
}, { auth: 2 });

route('POST', '/api/admin/companies', async ({ req }) => {
  const { data, dropped } = await dropStaffReps(cleanCompany(await resolveNewReps(await readJson(req, 20000)), await listCompanies()));
  const row = await insert('companies', { ...data, created_at: now(), updated_at: now() });
  return json({ company: row, dropped }, 201);
}, { auth: 2 });

route('PUT', '/api/admin/companies/:id', async ({ req, params, user }) => {
  const id = int(params.id, 'id');
  if (!await getCompany(id)) fail(404, 'Entreprise introuvable.');
  const before = await getCompany(id);
  const b = await readJson(req, 20000);
  const cleaned = await dropStaffReps(cleanCompany(await resolveNewReps(b), (await listCompanies()).filter(c => c.id !== id)), b.internal ?? before.internal), data = cleaned.data;
  // Nouveau salon lié : l'ancienne alerte d'envoi ne le concerne plus
  if ('channel_id' in data && (data.channel_id || null) !== (before.channel_id || null)) data.channel_error = null;
  // « C'est notre cabinet » (direction) : une seule entreprise interne, celle de l'équipe (contrats des avocats, gratuits)
  if (b.internal !== undefined && user.role >= 3) {
    data.internal = !!b.internal;
    if (data.internal) for (const c of (await listCompanies()).filter(c => c.internal && c.id !== id)) await update('companies', c.id, { internal: false });
  }
  await update('companies', id, { ...data, updated_at: now() });
  await syncCompanyChannel({ ...before, ...data }, before).catch(() => null);
  return json({ ok: true, dropped: cleaned.dropped });
}, { auth: 2 });

// Salon Discord privé de l'entreprise, créé par le bot
// En-tête épinglé « Espace … » dans le salon d'une entreprise (ou de toutes : id = all)
route('POST', '/api/admin/companies/:id/header', async ({ params }) => {
  const { companyHeader } = await import('../company-cases.mjs');
  const list = params.id === 'all' ? (await listCompanies()).filter(c => c.channel_id && !c.internal) : [await getCompany(int(params.id, 'id'))].filter(Boolean);
  if (!list.length) fail(404, 'Aucune entreprise avec un salon Discord.');
  const res = [];
  for (const co of list) res.push({ name: co.name, ...(await companyHeader(co)) });
  return json({ results: res });
}, { auth: 2 });

route('POST', '/api/admin/companies/:id/channel', async ({ params }) => {
  const co = await getCompany(int(params.id, 'id'));
  if (!co) fail(404, 'Entreprise introuvable.');
  if (co.internal) fail(400, 'Le cabinet n’a pas de salon entreprise.');
  const r = await createCompanyChannel(co);
  if (!r.ok) fail(502, r.reason);
  return json(r);
}, { auth: 2 });

route('POST', '/api/admin/companies/:id/test-channel', async ({ params }) => {
  const co = await getCompany(int(params.id, 'id'));
  if (!co) fail(404, 'Entreprise introuvable.');
  const { testCompanyChannel } = await import('../company-channel.mjs');
  return json(await testCompanyChannel(co));
}, { auth: 1 });

// Transmettre un contrat ou document au salon de son entreprise
// Profil (questionnaire) d'une entreprise : son représentant ou un membre du cabinet le complète
route('PUT', '/api/companies/:id/profile', async ({ req, params, user }) => {
  const co = await getCompany(int(params.id, 'id'));
  if (!co || (co.internal && (user.role ?? 0) < 1)) fail(404, 'Entreprise introuvable.');
  if ((user.role ?? 0) < 1 && !co.rep_ids.includes(user.id)) fail(403, 'Seuls les représentants de l’entreprise et le cabinet peuvent modifier ce profil.');
  const profile = { ...cleanProfile(await readJson(req, 10000)), updated_at: now(), updated_by: user.rp_name || displayName(user) };
  await update('companies', co.id, { profile, updated_at: now() });
  return json({ ok: true, profile });
}, { auth: 'user' });

route('POST', '/api/contracts/:id/share-company', async ({ params }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c) fail(404, 'Contrat introuvable.');
  const r = await contractToCompany(c, 'shared');
  if (!r?.ok) fail(400, r?.skipped === 'no-channel' ? 'Cette entreprise n’a pas encore de salon Discord : créez-le dans Administration › Entreprises.' : 'Discord a refusé l’envoi.');
  return json({ ok: true });
}, { auth: 1 });

route('DELETE', '/api/admin/companies/:id', async ({ params }) => {
  const id = int(params.id, 'id');
  if (!await getCompany(id)) fail(404, 'Entreprise introuvable.');
  await remove('companies', id); // les contrats déjà rédigés gardent le nom et le secteur de l'entreprise
  return json({ ok: true });
}, { auth: 2 });

// ── Attribuer un contrat à des clients : il apparaît dans leur espace (onglet Contrats)
route('PUT', '/api/admin/contracts/:id/clients', async ({ req, params }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c) fail(404, 'Contrat introuvable.');
  const b = await readJson(req, 4000);
  const users = new Map((await all('users')).map(u => [u.id, u]));
  const ids = [...new Set((Array.isArray(b.user_ids) ? b.user_ids : []).map(Number))].filter(id => users.has(id)).slice(0, 20);
  const added = ids.filter(id => !c.client_ids.includes(id));
  await update('contracts', c.id, { client_ids: ids.length ? ids : null, updated_at: now() });
  for (const id of added) {
    const u = users.get(id);
    if (u.discord_id) await dm(u.discord_id, { title: `${titleOf(c)} — ${c.ref}`, description: `Le cabinet a ajouté ce document à votre espace client${c.company ? ` (**${c.company}**)` : ''}. Vous le retrouvez dans l’onglet Contrats.` },
      [['Mon espace client', '/espace-client.html#contrats']]).catch(() => null);
  }
  return json({ ok: true, client_ids: ids });
}, { auth: 2 });

// ── Validation par un avocat depuis le site (même effet que le bouton Discord)
route('POST', '/api/admin/contracts/:id/validate', async ({ params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c) fail(404, 'Contrat introuvable.');
  if (c.status !== 'validation') fail(400, `Ce contrat est « ${contractStatus[c.status]} ».`);
  const lawyer = (await all('lawyers')).find(l => l.user_id === user.id);
  const name = `Maître ${(lawyer?.display_name || displayName(user)).replace(/^(Me|Maître)\s+/i, '')}`;
  const v = await signContract(c, 'cabinet', { name, discord_id: user.discord_id });
  await caseNote(v, `validé par ${name}, version définitive disponible`);
  await sendFinal(v, name);
  return json({ ok: true, status: v.status });
}, { auth: 1 });

// ── Espace client : ce dont le générateur a besoin
route('GET', '/api/contracts/context', async ({ user }) => {
  const mine = await companiesOf(user), companies = canDraftOnSite(user) ? mine : [];
  const cases = (await all('cases')).filter(k => k.client_id === user.id && !['cloture', 'refuse'].includes(k.status))
    .map(k => ({ number: k.number, company: k.client_kind === 'entreprise' ? k.company : null, title: k.title }));
  return json({ access: canDraftOnSite(user), represents: mine.length, rights: draftRights(user), me_name: user.rp_name || displayName(user), companies: await Promise.all(companies.map(async c => ({ id: c.id, name: c.name, sector: c.sector, activity: c.activity, address: c.address, internal: !!c.internal,
    // Membre du cabinet qui rédige pour une entreprise cliente : l'acte part à la signature de ses représentants
    ...(user.role >= 1 && !c.internal ? await (async () => { const us = (await Promise.all(c.rep_ids.map(id => get('users', id)))).filter(Boolean);
      // Modèles souscrits par l'entreprise : compris ; les autres sont facturés à l'acte
      return { on_behalf: true, reps: us.map(u => u.rp_name || displayName(u)), subscribed: [...new Set(us.flatMap(u => Object.entries(draftRights(u).modules).filter(([, m]) => m.active).map(([k]) => k)))] }; })() : {}) }))), cases });
}, { auth: 'user' });

// Lit et contrôle le formulaire → données du contrat (le secteur vient du registre, jamais du formulaire)
// Poste(s) : un ou plusieurs (cumul de fonctions dans la même entreprise), chacun avec ses missions.
// « position » et « missions » restent remplis (intitulés joints, missions à plat) pour les anciens écrans et le bot.
function readPositions(b) {
  const clean = m => (Array.isArray(m) ? m : []).map(x => String(x).trim().slice(0, 160)).filter(Boolean).slice(0, 12);
  const raw = Array.isArray(b.positions) && b.positions.length ? b.positions : [{ title: b.position, missions: b.missions }];
  if (raw.length > 4) fail(400, 'Quatre postes au maximum dans un même contrat.');
  const positions = raw.map((p, i) => ({ title: str(p?.title, raw.length > 1 ? `Intitulé du poste ${i + 1}` : 'Poste', { max: 80 }), missions: clean(p?.missions) }));
  if (new Set(positions.map(p => p.title.toLowerCase())).size < positions.length) fail(400, 'Le même poste est indiqué deux fois.');
  return { positions, position: joinTitles(positions.map(p => p.title)), missions: positions.flatMap(p => p.missions) };
}

async function readForm(req, user) { return readFormBody(await readJson(req, 60000), user); }
async function readFormBody(b, user) {
  if (!canDraftOnSite(user)) fail(403, 'La rédaction de contrats est réservée aux entreprises abonnées au service documentaire du cabinet : déclarez votre paiement dans l’onglet Contrats.');
  const co = (await companiesOf(user)).find(c => c.id === Number(b.company_id));
  if (!co) fail(403, 'Choisissez une entreprise dont vous êtes représentant auprès du cabinet.');
  const type = String(b.type || '').toUpperCase();
  if (!CONTRACT_TYPES[type]) fail(400, 'Type de contrat : CDI, CDD ou CTT.');
  const mod = draftRights(user).modules[type];
  if (!mod.active) fail(403, `Le module ${type} n’est pas souscrit ou a expiré : déclarez un paiement dans l’onglet Contrats.`);
  const e = b.employee || {};
  const employee = { last_name: str(e.last_name, 'Nom du salarié', { max: 60 }), first_name: str(e.first_name, 'Prénom du salarié', { max: 60 }),
    birth_date: parseBirth(e.birth_date) || fail(400, 'Date de naissance du salarié invalide.'), birth_place: str(e.birth_place, 'Lieu de naissance', { max: 80 }) };
  const start_date = parseBirth(b.start_date) || fail(400, 'Date de prise de fonction invalide.');
  const duration = str(b.duration, 'Durée', { optional: type === 'CDI', max: 60 });
  // Rémunération : fixe, fixe + commissions, ou commissions seules (avec un minimum garanti facultatif)
  // ou variable selon le chiffre d'affaires de l'Entreprise (pourcentage ou paliers, minimum et plafond facultatifs)
  const salary_mode = ['fixe', 'mixte', 'commission', 'ca'].includes(b.salary_mode) ? b.salary_mode : 'fixe';
  const amount = v => Number(String(v ?? '').replace(/[\s.$]/g, '').replace(',', '.'));
  const optional = salary_mode === 'commission' || salary_mode === 'ca';
  const salary = optional ? amount(b.salary || 0) : amount(b.salary);
  if (!Number.isFinite(salary) || salary < 0 || salary > 10_000_000 || (!optional && salary <= 0))
    fail(400, optional ? 'Minimum garanti : un montant en $ (0 si aucun).' : 'Salaire fixe : un montant en $ supérieur à 0.');
  let commission_rate = null, commission_base = null, ca_type = null, ca_rate = null, ca_tiers = null, salary_cap = null;
  if (salary_mode === 'ca') {
    ca_type = b.ca_type === 'paliers' ? 'paliers' : 'pourcentage';
    if (ca_type === 'pourcentage') {
      ca_rate = Math.round(Number(String(b.ca_rate ?? '').replace(',', '.')) * 100) / 100;
      if (!(ca_rate > 0 && ca_rate <= 100)) fail(400, 'Part du chiffre d’affaires : un pourcentage entre 0,01 et 100 %.');
    } else {
      // Paliers : une ligne par palier, « chiffre d'affaires à partir de … : rémunération … »
      ca_tiers = String(b.ca_tiers || '').split(/\n+/).map(l => (l.match(/\d[\d\s.]*/g) || []).map(x => amount(x))).filter(x => x.length >= 2 && x.every(Number.isFinite)).map(([from, pay]) => ({ from, pay }))
        .sort((x, y) => x.from - y.from).slice(0, 10);
      if (!ca_tiers.length) fail(400, 'Paliers : au moins une ligne « chiffre d’affaires à partir de … : rémunération … », par exemple « 1.000.000 : 150.000 ».');
      if (ca_tiers.some(t => t.pay <= 0 || t.pay > 10_000_000)) fail(400, 'Paliers : chaque rémunération doit être un montant entre 1 et 10.000.000 $.');
    }
    if (b.salary_cap !== undefined && String(b.salary_cap).trim() !== '') {
      salary_cap = amount(b.salary_cap);
      if (!(salary_cap > 0 && salary_cap <= 100_000_000)) fail(400, 'Plafond : un montant en $ supérieur à 0.');
      if (salary_cap < salary) fail(400, 'Le plafond ne peut pas être inférieur au minimum garanti.');
    }
  } else if (salary_mode !== 'fixe') {
    commission_rate = Math.round(Number(String(b.commission_rate ?? '').replace(',', '.')) * 100) / 100;
    if (!(commission_rate > 0 && commission_rate <= 100)) fail(400, 'Commission : un pourcentage entre 0,01 et 100 %.');
    commission_base = str(b.commission_base, 'Base de la commission', { min: 3, max: 160 });
  }
  const num = (x, d, min, max) => { const n = parseInt(x, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  let discord = String(e.discord_id || '').trim();
  if (discord && !/^\d{15,22}$/.test(discord)) fail(400, 'Identifiant Discord du salarié : 15 à 22 chiffres (clic droit sur son profil, « Copier l’identifiant »).');
  // Sans identifiant : retrouvé automatiquement d'après son nom (compte du site ou membre du serveur), pour l'envoi en message privé
  if (!discord) discord = await discordIdByName(`${employee.first_name} ${employee.last_name}`, `${employee.last_name} ${employee.first_name}`) || '';
  // Standard : 3 clauses proposées au maximum, au texte du cabinet. Premium : toutes, modifiables, et clause libre.
  const picked = (Array.isArray(b.clauses) ? b.clauses : []).slice(0, 15);
  const extra = str(b.extra_clauses, 'Clause libre', { optional: true, max: 1500 }) || null;
  let clause_list;
  if (mod.premium) clause_list = picked.map(k => ({ title: str(k.title, 'Titre de clause', { max: 80 }), text: str(k.text, 'Clause', { max: 900 }) }));
  else {
    if (picked.length > STANDARD_MAX_CLAUSES) fail(403, `Formule Standard : ${STANDARD_MAX_CLAUSES} clauses proposées au maximum. La formule Premium (3 semaines) ouvre toutes les clauses.`);
    if (extra) fail(403, 'La clause libre est réservée à la formule Premium (module payé pour 3 semaines).');
    const known = new Map(suggestedClauses(sectorsOf(co)).map(k => [k.id, k]));
    clause_list = picked.map(k => known.get(k.id) || [...known.values()].find(x => x.title === k.title) || fail(400, 'Clause inconnue pour ce secteur.')).map(k => ({ title: k.title, text: k.text }));
  }
  return { co, case_number: String(b.case_number || '').trim() || null, data: {
    type, company: co.name, company_id: co.id, sector: co.sector, sectors_extra: co.sectors_extra || [], activity: co.activity || null, company_address: co.address || null, company_profile: co.profile || null,
    employer_title: str(b.employer_title, 'Votre fonction', { optional: true, max: 60 }) || 'Employeur',
    // Signataire pour l'entreprise : le gérant indiqué (ex. Tony Castellano), sinon le rédacteur connecté
    employer_name: str(b.employer_name, 'Signataire pour l’entreprise', { optional: true, max: 80 }) || user.rp_name || displayName(user), drafted_by: user.rp_name || displayName(user),
    employer_user_id: user.id, employer_discord_id: user.discord_id || null,
    ...readPositions(b),
    salary: Math.round(salary), salary_mode, commission_rate, commission_base, ca_type, ca_rate, ca_tiers, salary_cap: salary_cap && Math.round(salary_cap), salary_period: b.salary_period === 'semaine' ? 'semaine' : 'mois', workplace: str(b.workplace, 'Lieu de travail', { optional: true, max: 120 }),
    start_date, duration, trial_days: num(b.trial_days, 30, 0, 365), hours_mode: b.hours_mode === 'variable' ? 'variable' : 'fixe', hours: b.hours_mode === 'variable' ? null : num(b.hours, 40, 1, 80), employee, employee_discord_id: discord || null,
    required_clauses: requiredClauses(sectorsOf(co), employee, start_date), clause_list, clauses: extra, tier: mod.premium ? 'premium' : 'standard',
    source: b.source === 'discord' ? 'discord' : 'site'
  } };
}

// Aperçu PDF avant envoi (rien n'est enregistré)
route('POST', '/api/contracts/preview', async ({ req, user }) => {
  const { data } = await readForm(req, user);
  return pdfResponse({ ...data, ref: 'APERÇU', created_at: now(), signatures: {} });
}, { auth: 'user' });

// Création : l'employeur signe tout de suite, le salarié reçoit un lien (et un message privé si son Discord est connu)
route('POST', '/api/contracts', async ({ req, user }) => createWorkContract(user, await readJson(req, 60000)), { auth: 'user' });

// Création d'un contrat de travail (site et assistant Discord) : même règles, mêmes envois
export async function createWorkContract(user, body) {
  const { co, case_number, data } = await readFormBody(body, user);
  const found = await findCaseForContract({ number: case_number, company: co.name, siteUserId: user.id, staff: user.role >= 1 });
  if (found.err) fail(400, found.err);
  if (onBehalf(user, co)) {
    let h = await createContract(data);
    h = found.kase ? await attachToCase(h, found.kase, user.id) : await autoFile(h, user.id);
    h = await holdForCompany(h, co, user);
    const due = await feeDue(co, data.type, usesPremium(data) ? 'premium' : 'standard');
    await caseNote(h, `préparé par ${data.drafted_by} pour l’entreprise, en attente de la signature de son représentant${due.subscribed ? ' (compris dans son abonnement)' : due.amount ? ` — honoraires à facturer : ${String(due.amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $ (sans abonnement)` : ''}`);
    await update('contracts', h.id, { fee_due: due.subscribed ? 0 : due.amount });
    return json({ contract: contractSummary(h), sign_link: null, awaiting_company: true, fee_due: due.subscribed ? 0 : due.amount, case_number: h.case_id ? (await get('cases', h.case_id))?.number || null : null }, 201);
  }
  let c = await createContract({ ...data, sign_token: crypto.randomBytes(18).toString('base64url') });
  c = found.kase ? await attachToCase(c, found.kase, user.id) : await autoFile(c, user.id);
  c = await signContract(c, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(c, `rédigé sur le site${data.drafted_by && data.drafted_by !== data.employer_name ? ` par ${data.drafted_by}` : ''} et signé par ${data.employer_name} (entreprise)`);
  const pdf = await contractPdf(c), emp = `${c.employee.first_name} ${c.employee.last_name}`;
  const [dm] = await Promise.all([
    c.employee_discord_id ? dmFile(c.employee_discord_id, { embeds: [{ color: GOLD, title: `${CONTRACT_TYPES[c.type]} — ${c.ref}`,
      description: `**${c.company}** vous propose un contrat de travail : vous signez **en tant que salarié**.\n\n**Poste :** ${c.position}\n**Prise de fonction :** ${dateFr(c.start_date)}\n\nLisez le contrat joint, puis signez-le avec le bouton ci-dessous ou sur le site : ${signLink(c)}`,
      footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(c.id) }, filename(c), pdf) : null,
    channelFile('requests', { embeds: [{ color: GOLD, title: `Contrat rédigé sur le site — ${c.ref}`,
      description: `${CONTRACT_TYPES[c.type]}\n**Entreprise :** ${c.company} · ${companySectorLabel(c)}\n**Employeur :** ${c.employer_name} (signé)\n**Salarié :** ${emp} · ${c.position}\nEn attente de la signature du salarié.` }] }, filename(c), pdf)
  ]);
  return json({ contract: contractSummary(c), sign_link: signLink(c), dm: dm ? !!dm.ok : null, case_number: c.case_id ? (await get('cases', c.case_id))?.number || null : null }, 201);
}

// Mes contrats : comme représentant d'entreprise ou comme salarié
route('GET', '/api/contracts/mine', async ({ user }) => {
  const mine = new Set((await companiesOf({ ...user, role: 0 })).map(c => c.id));
  const list = (await listContracts()).filter(c => c.employer_user_id === user.id || c.drafted_by_id === user.id || mine.has(c.company_id) || c.employee_user_id === user.id || c.client_ids.includes(user.id)
    || (user.discord_id && (c.employee_discord_id === user.discord_id || c.employer_discord_id === user.discord_id)));
  return json({ contracts: list.map(c => {
    const asEmployer = c.employer_user_id === user.id || mine.has(c.company_id) || (user.discord_id && c.employer_discord_id === user.discord_id) || c.client_ids.includes(user.id);
    return { ...contractSummary(c), role: asEmployer ? 'employeur' : 'salarie', start_date: c.start_date, can_delete: canDelete(c, user), can_edit: c.doc ? canEditDoc(c, user) : canEdit(c, user), edit_kind: editKind(c), has_discord: !!c.employee_discord_id,
      can_send: (user.role >= 1 || c.employer_user_id === user.id) && c.status === 'signature' && !c.signatures?.employee && needsCounter(c),
      sign_link: asEmployer && c.status === 'signature' && !c.signatures?.employee && c.sign_token ? signLink(c) : null,
      can_sign_company: c.status === 'entreprise' && mine.has(c.company_id),
      // Équipe du cabinet : signature vue en jeu, attestée à la place du client ou de l'autre partie
      can_offline: (user.role ?? 0) >= 1 && (c.status === 'entreprise' || (c.status === 'signature' && !c.signatures?.employee && needsCounter(c))), drafted_by: c.drafted_for_company ? c.drafted_by || null : null };
  }) });
}, { auth: 'user' });

// Acte préparé par le cabinet : le représentant de l'entreprise le signe (ou le refuse) depuis son espace client
route('POST', '/api/contracts/:id/company-sign', async ({ req, params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  const mine = new Set((await companiesOf({ ...user, role: 0 })).map(x => x.id));
  if (!c || !mine.has(c.company_id)) fail(404, 'Contrat introuvable.');
  if (c.status !== 'entreprise') fail(400, `Ce contrat est « ${contractStatus[c.status] || c.status} ».`);
  const b = await readJson(req, 2000), name = user.rp_name || displayName(user);
  if (b.action === 'refuse') {
    const out = await refuseContract(c, { name });
    await caseNote(out, `refusé pour l’entreprise par ${name}`);
    return json({ contract: contractSummary(out) });
  }
  if (b.action !== 'sign') fail(400, 'Action inconnue.');
  const title = str(b.title, 'Votre fonction', { optional: true, max: 60 }) || c.employer_title || 'Gérant';
  const token = needsCounter(c) ? newToken() : null;
  const patch = { employer_name: name, employer_title: title, employer_user_id: user.id, employer_discord_id: user.discord_id || null, sign_token: token };
  await update('contracts', c.id, patch);
  const s = await signContract({ ...c, ...patch }, 'employer', { name, discord_id: user.discord_id || null });
  await caseNote(s, `signé pour l’entreprise par ${name}`);
  if (s.status === 'validation') await askCabinet(s);
  else if (s.employee_discord_id) {
    await dmFile(s.employee_discord_id, { embeds: [{ color: GOLD, title: `${titleOf(s)} — ${s.ref}`,
      description: `**${s.company}** vous adresse ${s.doc ? 'un document' : 'un contrat'} à signer.\n\nLisez-le, puis signez-le avec le bouton ci-dessous ou sur le site.`,
      footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(s.id) }, filename(s), await contractPdf(s)).catch(() => null);
  }
  return json({ contract: contractSummary(s), sign_link: token ? signLink(s) : null });
}, { auth: 'user' });

// Suppression : la direction et les responsables, ou l'auteur tant que le contrat n'est pas validé par le cabinet
const canDelete = (c, user) => user.role >= 2 || (c.employer_user_id === user.id && c.status !== 'valide');
route('DELETE', '/api/contracts/:id', async ({ params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !(await mayRead(c, user))) fail(404, 'Contrat introuvable.');
  if (!canDelete(c, user)) fail(403, c.status === 'valide' ? 'Ce contrat est validé par le cabinet : seuls les responsables et la direction peuvent le supprimer.' : 'Vous ne pouvez pas supprimer ce contrat.');
  await caseNote(c, `supprimé par ${user.rp_name || displayName(user)}`);
  await remove('contracts', c.id);
  return json({ ok: true });
}, { auth: 'user' });

async function mayRead(c, user) {
  if (user.role >= 1) return true;
  if (c.employer_user_id === user.id || c.employee_user_id === user.id || c.client_ids.includes(user.id)) return true;
  if (user.discord_id && (c.employee_discord_id === user.discord_id || c.employer_discord_id === user.discord_id)) return true;
  return (await companiesOf({ ...user, role: 0 })).some(k => k.id === c.company_id);
}
route('GET', '/api/contracts/:id/pdf', async ({ params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !await mayRead(c, user)) fail(404, 'Contrat introuvable.');
  await logAccess(c, user, null);
  return pdfResponse(c);
}, { auth: 'user' });

// Rattacher un contrat ou un document à un dossier (archives documentaires) ; vide = le retirer du dossier
route('PUT', '/api/contracts/:id/case', async ({ req, params, user }) => {
  if (user.role < 1) fail(403, 'Réservé au cabinet.');
  const c = await getContract(int(params.id, 'id'));
  if (!c || !await mayRead(c, user)) fail(404, 'Document introuvable.');
  const number = String((await readJson(req)).case_number || '').trim().toUpperCase();
  const { canManageCase } = await import('../services.mjs');
  const { attachToCase, detachFromCase } = await import('../contracts.mjs');
  const old = c.case_id ? await get('cases', c.case_id) : null;
  if (!number) { if (old) await detachFromCase(c, old, user.id); return json({ ok: true, case_number: null }); }
  const k = (await all('cases')).find(x => x.number === number);
  if (!k) fail(400, `Dossier ${number} introuvable.`);
  if (!canManageCase(user, k)) fail(403, `Le dossier ${number} ne vous est pas confié.`);
  if (old && old.id !== k.id) await detachFromCase(c, old, user.id);
  if (!old || old.id !== k.id) await attachToCase(c, k, user.id);
  return json({ ok: true, case_number: k.number });
}, { auth: 'user' });

// ── Impression en jeu : une image PNG par page, à une adresse publique (jeton secret par document)
const printBase = () => SITE_URL() || '';
async function printLinks(c, reset = false) {
  const { newPrintToken, versionOf, pageCount } = await import('../print-pages.mjs');
  let token = c.print_token;
  if (!token || reset) { token = newPrintToken(); await update('contracts', c.id, { print_token: token }); c = { ...c, print_token: token }; }
  const v = versionOf(c), n = await pageCount(`${c.id}.${v}`, () => contractPdf(c));
  return { ref: c.ref, title: c.doc ? titleOf(c) : c.type, version: v, pages: Array.from({ length: n }, (_, i) => `${printBase()}/api/print/${token}.${v}/${i + 1}.png`) };
}
route('POST', '/api/contracts/:id/print', async ({ req, params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !await mayRead(c, user)) fail(404, 'Document introuvable.');
  const b = await readJson(req).catch(() => ({}));
  if (b.reset && !(user.role >= 1 || c.employer_user_id === user.id)) fail(403, 'Seuls le cabinet et l’auteur du document peuvent changer les adresses.');
  await logAccess(c, user, null);
  return json(await printLinks(c, !!b.reset));
}, { auth: 'user' });
route('GET', '/api/print/:key/:page', async ({ params }) => {
  const [token, v] = String(params.key).split('.');
  const n = parseInt(String(params.page), 10);
  if (!token || token.length < 16 || !/^\d+(\.png)?$/.test(params.page)) fail(404, 'Page introuvable.');
  const { pagePng, versionOf } = await import('../print-pages.mjs');
  let c = (await listContracts()).find(k => k.print_token === token), key, pdf;
  if (c) { key = String(c.id); pdf = () => contractPdf(c); }
  else {
    const L = await (await import('./letters.mjs')).letterForPrint(token) || await (await import('./convocations.mjs')).convocationForPrint(token);
    if (!L) fail(404, 'Adresse d’impression invalide ou révoquée.');
    c = { ...L.item, ref: L.item.ref }; key = L.key; pdf = L.pdf;
  }
  const cur = versionOf(c);
  const png = await pagePng(`${key}.${cur}`, pdf, n);
  if (!png) fail(404, 'Cette page n’existe pas.');
  // Adresse d'une version dépassée : on sert la version actuelle, sans mise en cache longue
  return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': v === cur ? 'public, max-age=3600, s-maxage=604800' : 'public, max-age=60',
    'access-control-allow-origin': '*', 'x-robots-tag': 'noindex', 'content-disposition': `inline; filename="${c.ref}-p${n}.png"` } });
});

// ── Signature du salarié par lien
async function byToken(token) {
  const t = String(token || '');
  if (t.length < 16) fail(404, 'Lien de signature invalide.');
  const c = (await listContracts()).find(k => k.sign_token && k.sign_token === t);
  if (!c) fail(404, 'Lien de signature invalide ou expiré.');
  return c;
}
// Le lien suffit : pas besoin d'être connecté ni membre du Discord. Seul l'auteur du contrat ne peut pas signer à la place du salarié.
function signerCheck(c, user) {
  // Un même joueur peut incarner plusieurs personnages : la signature se fait en recopiant le nom du salarié, pas avec le compte connecté
  void user;
}
// Nom recopié par le signataire : accents, majuscules, tirets et ordre prénom / nom ignorés
const normName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');
route('GET', '/api/contracts/sign/:token', async ({ params, user }) => {
  const c = await byToken(params.token);
  signerCheck(c, user);
  return json({ contract: { ...contractSummary(c), party: c.party || null, start_date: c.start_date, salary: c.salary, salary_mode: c.salary_mode || 'fixe', ca_type: c.ca_type || null, ca_rate: c.ca_rate ?? null, ca_tiers: c.ca_tiers || null, salary_cap: c.salary_cap ?? null, commission_rate: c.commission_rate ?? null, commission_base: c.commission_base ?? null, salary_period: c.salary_period, hours_mode: c.hours_mode || 'fixe', hours: c.hours,
    employer_name: c.employer_name, employee: c.employee, refused_by: c.refused_by || null, signed: !!c.signatures?.employee, signer_name: partyName(c) } });
});
route('GET', '/api/contracts/sign/:token/pdf', async ({ params, user }) => {
  const c = await byToken(params.token);
  signerCheck(c, user);
  return pdfResponse(c);
});
route('POST', '/api/contracts/sign/:token', async ({ req, params, user }) => {
  const c = await byToken(params.token);
  signerCheck(c, user);
  const { action, name: typed } = await readJson(req, 2000);
  if (c.status === 'refuse') fail(400, `Ce document a été refusé par ${c.refused_by}.`);
  if (c.signatures?.employee) fail(400, `Ce document a déjà été signé le ${dateFr(c.signatures.employee.at)}.`);
  const name = partyName(c);
  // Signature : le signataire recopie son prénom et son nom, tels qu'ils figurent sur le document
  if (normName(typed) !== normName(name)) fail(400, `Pour signer, recopiez exactement le nom indiqué sur le document : ${name}.`);
  const who = { employee_user_id: (user && user.id !== c.employer_user_id ? user.id : null) ?? c.employee_user_id ?? null, employee_discord_id: c.employee_discord_id || user?.discord_id || null };
  await update('contracts', c.id, who);
  const bound = { ...c, ...who };
  const tell = text => bound.employer_discord_id && dmFile(bound.employer_discord_id, { embeds: [{ color: GOLD, title: `${c.doc ? 'Document' : 'Contrat'} ${c.ref}`, description: text }] });
  if (action === 'refuse') {
    await refuseContract(bound, { name });
    await caseNote(bound, `refusé par ${name}`);
    await tell(`❌ ${name} a refusé ${c.doc ? `le document **${c.ref}** (${titleOf(c)})` : `le contrat **${c.ref}** (${c.position})`}. Il n’est pas valable.`);
    return json({ ok: true, status: 'refuse' });
  }
  if (action !== 'sign') fail(400, 'Action inconnue.');
  const s = await signContract(bound, 'employee', { name: String(typed).trim().slice(0, 80), discord_id: bound.employee_discord_id });
  await caseNote(s, `signé par ${name} (${c.doc ? 'autre partie' : 'salarié'}) sur le site`);
  if (s.status === 'valide') {
    await sendFinal(s, s.employer_name);
    await tell(`✅ ${name} a signé la convention **${c.ref}**. Elle est définitive.`);
    return json({ ok: true, status: s.status });
  }
  if (s.status === 'validation') await askCabinet(s);
  await tell(`✍️ ${name} a signé ${c.doc ? 'le document' : 'le contrat'} **${c.ref}**. Un avocat du cabinet le valide maintenant.`);
  return json({ ok: true, status: s.status });
});

// Signature hors site : l'entreprise (ou le particulier) ou l'autre partie ne veut ou ne peut pas signer sur le site.
// L'avocat atteste la signature recueillie en sa présence (en jeu) ou l'accord écrit reçu ; le circuit continue sans blocage.
route('POST', '/api/contracts/:id/offline-sign', async ({ req, params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c) fail(404, 'Contrat introuvable.');
  const b = await readJson(req, 4000);
  const mode = { presence: 'signé en présence de l’avocat', ecrit: 'accord écrit reçu par le cabinet' }[b.mode] || fail(400, 'Indiquez comment la signature a été recueillie.');
  const note = str(b.note, 'Précision', { optional: true, max: 300 }) || null;
  const lawyer = (await all('lawyers')).find(l => l.user_id === user.id), witness = lawyer?.display_name || user.rp_name || displayName(user);
  const stamp = async (s, party) => { const sig = { ...(s.signatures || {}) }; sig[party] = { ...sig[party], offline: true, mode, witness, note }; await update('contracts', s.id, { signatures: sig }); return { ...s, signatures: sig }; };
  if (b.party === 'entreprise') {
    if (c.status !== 'entreprise') fail(400, 'Ce document n’attend pas la signature de l’entreprise.');
    const name = str(b.name, 'Nom du signataire', { min: 3, max: 80 }), title = str(b.title, 'Fonction', { optional: true, max: 60 }) || c.employer_title || 'Gérant';
    const token = needsCounter(c) ? newToken() : null;
    const patch = { employer_name: name, employer_title: title, sign_token: token };
    await update('contracts', c.id, patch);
    let s = await signContract({ ...c, ...patch }, 'employer', { name, discord_id: null });
    s = await stamp(s, 'employer');
    await caseNote(s, `signé pour ${c.company || 'le client'} par ${name} hors site (${mode}, attesté par ${witness})`);
    if (s.status === 'validation') await askCabinet(s);
    else if (s.employee_discord_id) await dmFile(s.employee_discord_id, { embeds: [{ color: GOLD, title: `${titleOf(s)} — ${s.ref}`, description: `**${s.company}** vous adresse ${s.doc ? 'un document' : 'un contrat'} à signer.\n\nSignez-le avec le bouton ci-dessous : aucun compte n’est nécessaire.` }], components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Lire et signer', url: signLink(s) }] }] }, `${s.ref}.pdf`, await contractPdf(s)).catch(() => null);
    return json({ ok: true, status: s.status, sign_link: s.status === 'signature' && s.sign_token ? signLink(s) : null });
  }
  if (b.party === 'autre') {
    if (c.status !== 'signature' || c.signatures?.employee) fail(400, 'Ce document n’attend pas la signature de l’autre partie.');
    const name = partyName(c);
    let s = await signContract(c, 'employee', { name, discord_id: c.employee_discord_id || null });
    s = await stamp(s, 'employee');
    await caseNote(s, `signé par ${name} hors site (${mode}, attesté par ${witness})`);
    if (s.status === 'valide') await sendFinal(s, s.employer_name);
    else if (s.status === 'validation') await askCabinet(s);
    return json({ ok: true, status: s.status });
  }
  fail(400, 'Partie inconnue.');
}, { auth: 1 });

// Renvoi au salarié (ou à l'autre partie) : identifiant Discord ajouté si besoin, cause d'échec expliquée
route('POST', '/api/contracts/:id/send', async ({ req, params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !(await mayRead(c, user))) fail(404, 'Contrat introuvable.');
  const author = user.role >= 1 || c.employer_user_id === user.id;
  if (!author) fail(403, 'Seul l’auteur du contrat ou le cabinet peut l’envoyer.');
  if (c.status !== 'signature' || c.signatures?.employee) fail(400, 'Ce document n’attend plus de signature.');
  const b = await readJson(req, 2000);
  let to = c.employee_discord_id;
  const given = String(b.discord_id || '').trim();
  if (given) {
    if (!/^\d{15,22}$/.test(given)) fail(400, 'Identifiant Discord : 15 à 22 chiffres (clic droit sur le profil → « Copier l’identifiant »).');
    if (given === c.employer_discord_id) fail(400, 'C’est l’identifiant de l’employeur, pas celui du salarié.');
    to = given;
    await update('contracts', c.id, { employee_discord_id: given, updated_at: now() });
  }
  if (!to) fail(400, 'Aucun identifiant Discord pour le salarié : indiquez-le, ou envoyez-lui le lien de signature.');
  if (!c.sign_token) {
    const tok = crypto.randomBytes(18).toString('base64url');
    await update('contracts', c.id, { sign_token: tok }); c.sign_token = tok;
  }
  const r = await dmSigner(c, to);
  if (r.ok) return json({ ok: true, sign_link: signLink(c), ...(r.without_pdf ? { warning: `Message envoyé sans le PDF. ${r.pdf_error}` } : {}) });
  return json({ ok: false, reason: dmFailure(r), sign_link: signLink(c) });
}, { auth: 'user' });

// Message privé au salarié (ou à l'autre partie) avec le PDF et les boutons de signature ; relance si reminder
export async function dmSigner(c, to, reminder = false) {
  if (!c.sign_token) {
    const tok = crypto.randomBytes(18).toString('base64url');
    await update('contracts', c.id, { sign_token: tok }); c.sign_token = tok;
  }
  const pdf = await contractPdf(c);
  const r = await dmFile(to, { embeds: [{ color: GOLD, title: `${reminder ? '⏰ Rappel : ' : ''}${titleOf(c)} — ${c.ref}`,
    description: `${reminder ? `**${c.company}** attend toujours votre signature.` : `**${c.company}** vous a envoyé ${c.doc ? 'un document' : 'un contrat de travail'} à signer.`}\n\nLisez le PDF joint, puis signez avec le bouton ci-dessous ou sur le site (aucun compte nécessaire) : ${signLink(c)}`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(c.id) }, filename(c), pdf);
  let out = r;
  // PDF refusé (pièce jointe, taille, droit d'envoi de fichiers) : on renvoie au moins le message avec le lien de signature
  if (!r.ok && ![50007, 50278, 10013, 20026, 40002].includes(r.data?.code) && r.status !== 401 && r.status !== 0) {
    const t = await dm(to, { title: `${reminder ? '⏰ Rappel : ' : ''}${titleOf(c)} — ${c.ref}`, url: signLink(c),
      description: `**${c.company}** ${reminder ? 'attend toujours votre signature' : `vous a envoyé ${c.doc ? 'un document' : 'un contrat'} à signer`}.\n\nLe PDF n’a pas pu être joint : lisez-le et signez-le sur le site (aucun compte nécessaire) : ${signLink(c)}` },
      [['Lire et signer', `/signer-contrat.html?t=${c.sign_token}`]]).catch(() => null);
    if (t?.ok) out = { ...t, ok: true, without_pdf: true, pdf_error: dmFailure(r) };
  }
  if (reminder && out.ok) await update('contracts', c.id, { reminded_at: now(), reminders: (Number(c.reminders) || 0) + 1 });
  // Salarié injoignable (pas sur le serveur du cabinet, messages privés fermés) : une seule fois, le lien part dans le salon
  // de l'entreprise pour que l'employeur le lui transmette (le lien marche sans compte ni Discord)
  if (!out.ok && !c.link_to_company) {
    const { postToCompany } = await import('../company-channel.mjs');
    const p = await postToCompany(c, { color: GOLD, title: `📨 À transmettre à ${partyName(c) || 'l’autre partie'} — ${c.ref}`,
      description: `Le bot ne peut pas lui écrire en privé : ${partyName(c) || 'cette personne'} n’est pas sur le serveur Discord du cabinet, ou ses messages privés sont fermés.\n\nTransmettez-lui ce lien (en jeu ou ailleurs) : il signe **sans compte ni Discord**, en recopiant son prénom et son nom.\n${signLink(c)}` }).catch(() => null);
    if (p?.ok) await update('contracts', c.id, { link_to_company: now() });
  }
  return out;
}
// Cause exacte renvoyée par Discord, avec son code (pour diagnostiquer sans deviner)
export function dmFailure(r) {
  const code = r.data?.code, said = typeof r.data?.message === 'string' ? r.data.message : '';
  const why = code === 50278 ? 'Cette personne n’est pas sur le serveur Discord du cabinet : un bot ne peut écrire qu’aux membres d’un serveur où il se trouve. Envoyez-lui l’invitation au serveur, ou transmettez-lui le lien de signature (il signe sans compte ni Discord).'
    : code === 50007 ? 'Discord refuse le message privé : le salarié n’est pas sur le serveur du cabinet, ou il a désactivé « Autoriser les messages privés des membres du serveur » (paramètres de confidentialité du serveur).'
    : code === 10013 || r.status === 404 ? 'Cet identifiant Discord ne correspond à aucun compte : vérifiez-le (17 à 19 chiffres, « Copier l’identifiant » sur son profil).'
    : code === 20026 ? 'Discord a bloqué le bot par son anti-spam (trop de messages privés d’un coup). Il faut faire appel depuis le portail développeur Discord ; en attendant, copiez le lien de signature.'
    : code === 40002 ? 'Le compte du salarié doit être vérifié sur Discord (e-mail ou téléphone) pour recevoir des messages privés.'
    : r.status === 401 ? 'Le jeton du bot (DISCORD_BOT_TOKEN sur Vercel) est invalide ou a été régénéré : remettez le jeton actuel puis redéployez.'
    : r.status === 403 ? 'Discord refuse ce message au bot.'
    : r.status === 429 ? 'Discord limite le bot (trop de messages en peu de temps) : réessayez dans quelques minutes.'
    : r.skipped === 'no-token' || r.status === 0 ? 'Le bot n’est pas configuré sur le site (DISCORD_BOT_TOKEN manquant sur Vercel).'
    : 'Discord n’a pas répondu.';
  return `${why}${code || r.status ? ` (Discord : ${r.status || ''}${code ? ` · code ${code}` : ''}${said ? ` · ${said}` : ''})` : ''}`;
}

// Contrats qui attendent la signature du salarié (ou de l'autre partie) et dont on connaît l'identifiant Discord
const unsigned = async () => (await listContracts()).filter(c => c.status === 'signature' && !c.signatures?.employee && needsCounter(c) && /^\d{15,22}$/.test(c.employee_discord_id || ''));
// Relance de tous les salariés en attente, depuis l'espace avocat
route('POST', '/api/lawyer/contracts/remind-all', async () => {
  const list = await unsigned(), failed = [];
  let sent = 0;
  for (const c of list) { const r = await dmSigner(c, c.employee_discord_id, true); if (r.ok) sent++; else failed.push({ ref: c.ref, name: partyName(c), reason: dmFailure(r) }); }
  const without = (await listContracts()).filter(c => c.status === 'signature' && !c.signatures?.employee && needsCounter(c) && !/^\d{15,22}$/.test(c.employee_discord_id || '')).length;
  return json({ sent, failed, without_discord: without });
}, { auth: 1 });
// Relance automatique (tâche quotidienne) : 24 h après l'envoi, puis toutes les 48 h, 3 rappels au plus
export async function remindUnsigned() {
  let sent = 0;
  for (const c of await unsigned()) {
    const last = Date.parse(c.reminded_at || c.updated_at || c.created_at), n = Number(c.reminders) || 0;
    if (n >= 3 || Date.now() - last < (n ? 48 : 24) * 3600e3) continue;
    if ((await dmSigner(c, c.employee_discord_id, true)).ok) sent++;
  }
  return { sent };
}

// ── Espace avocat : contrats à valider, ceux de mes clients en premier
// « Mon client » : l'auteur, un représentant de l'entreprise ou un client attribué a l'avocat pour référent, ou le contrat est joint à un de ses dossiers.
route('GET', '/api/lawyer/contracts', async ({ user }) => {
  const [contracts, users, companies, cases] = await Promise.all([listContracts(), all('users'), listCompanies(), all('cases')]);
  const refOf = new Map(users.map(u => [u.id, u.referent_lawyer_id ?? null]));
  const caseLawyer = new Map(cases.map(k => [k.id, { lawyer: k.lawyer_id, number: k.number }]));
  const repsOf = new Map(companies.map(c => [c.id, c.rep_ids]));
  const mine = c => [c.employer_user_id, ...(repsOf.get(c.company_id) || []), ...c.client_ids].some(id => id && refOf.get(id) === user.id)
    || (c.case_id && caseLawyer.get(c.case_id)?.lawyer === user.id);
  // Contrats de l'équipe du cabinet (salaires des avocats) : réservés aux responsables et à la direction
  const internal = new Set(companies.filter(c => c.internal).map(c => c.id));
  const list = contracts.filter(c => c.status !== 'refuse' && (user.role >= 2 || !internal.has(c.company_id))).slice(0, 300).map(c => ({ ...contractSummary(c), employer_name: c.employer_name, mine: !!mine(c),
    case_number: caseLawyer.get(c.case_id)?.number || null, has_discord: !!c.employee_discord_id,
    can_send: c.status === 'signature' && !c.signatures?.employee && needsCounter(c),
    sign_link: c.status === 'signature' && c.sign_token && !c.signatures?.employee ? signLink(c) : null,
    can_edit: c.doc ? canEditDoc(c, user) : canEdit(c, user), edit_kind: editKind(c) }));
  return json({ contracts: list });
}, { auth: 1 });

// ── Modifier un contrat de travail : tant qu'il n'est pas validé (auteur, responsables, direction) ; validé : responsables et direction.
// Le contrat garde sa référence ; les signatures repartent de zéro (l'entreprise re-signe, le salarié signe la nouvelle version).
// Équipe du cabinet (avocats compris) : tant que l'entreprise ou le client n'a pas signé.
export const canEdit = (c, user) => !c.doc && c.status !== 'refuse' && (user.role >= 2 || ((user.role ?? 0) >= 1 && unsignedByClient(c)) || (c.employer_user_id === user.id && c.status !== 'valide'));

// Documents (modules, conventions du cabinet) : seulement avant la signature de l'entreprise ou du client.
// Conventions : l'équipe du cabinet. Autres documents : l'équipe, ou l'auteur tant que l'autre partie n'a pas signé.
export const editKind = c => !c.doc ? 'travail' : ['convention', 'convention_particulier'].includes(c.doc) ? c.doc : 'document';
export const canEditDoc = (c, user) => !!c.doc && unsignedByClient(c) && ((user.role ?? 0) >= 1 || (editKind(c) === 'document' && c.employer_user_id === user.id && c.status === 'signature'));

route('GET', '/api/contracts/:id/edit', async ({ params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !canEdit(c, user)) fail(404, 'Contrat introuvable ou non modifiable.');
  const k = c.case_id ? await get('cases', c.case_id) : null;
  return json({ contract: { id: c.id, ref: c.ref, status: c.status, type: c.type, company_id: c.company_id, duration: c.duration, employer_title: c.employer_title, employer_name: c.employer_name,
    employee: { ...c.employee, discord_id: c.employee_discord_id || '' }, position: c.position, missions: c.missions, positions: c.positions || null, salary: c.salary, salary_mode: c.salary_mode || 'fixe',
    commission_rate: c.commission_rate, commission_base: c.commission_base, ca_type: c.ca_type || null, ca_rate: c.ca_rate ?? null, ca_tiers: c.ca_tiers || null, salary_cap: c.salary_cap ?? null, salary_period: c.salary_period, hours_mode: c.hours_mode || 'fixe', hours: c.hours, trial_days: c.trial_days, start_date: c.start_date,
    workplace: c.workplace, clause_list: c.clause_list, clauses: c.clauses, case_number: k?.number || '' } });
}, { auth: 'user' });

route('PUT', '/api/contracts/:id', async ({ req, params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !canEdit(c, user)) fail(404, 'Contrat introuvable ou non modifiable.');
  const { co, data } = await readForm(req, user);
  await saveVersion(c, data.employer_name);
  // Rédigé ou modifié par le cabinet pour une entreprise cliente : l'entreprise signe la nouvelle version (jamais le cabinet à sa place)
  if (onBehalf(user, co)) {
    await update('contracts', c.id, { ...data, source: c.source || 'site', signatures: {}, refused_by: null, employee_user_id: null, edited_at: now(), edited_by: data.drafted_by, updated_at: now() });
    const h = await holdForCompany({ ...c, ...data, signatures: {} }, co, user);
    await caseNote(h, `modifié par ${data.drafted_by} avant signature : nouvelle version à signer par l’entreprise`);
    return json({ contract: contractSummary(h), sign_link: null, awaiting_company: true });
  }
  const sign_token = c.sign_token || crypto.randomBytes(18).toString('base64url');
  const patch = { ...data, source: c.source || 'site', sign_token, signatures: {}, status: 'signature', refused_by: null, employee_user_id: null, edited_at: now(), edited_by: data.employer_name, updated_at: now() };
  await update('contracts', c.id, patch);
  let s = await signContract({ ...c, ...patch }, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(s, `modifié par ${data.employer_name} : nouvelle version à signer par le salarié`);
  let dm = null;
  if (s.employee_discord_id) dm = await dmFile(s.employee_discord_id, { embeds: [{ color: GOLD, title: `Contrat modifié — ${s.ref}`,
    description: `**${s.company}** a modifié votre contrat (${titleOf(s)}, ${s.position}). Lisez la nouvelle version jointe, puis signez-la avec le bouton ci-dessous ou sur le site : ${signLink(s)}`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(s.id) }, filename(s), await contractPdf(s));
  await contractToCompany(s, 'edited').catch(() => null);
  return json({ contract: contractSummary(s), sign_link: signLink(s), dm: dm ? !!dm.ok : null });
}, { auth: 'user' });

// ── Archives documentaires : chaque entreprise retrouve tous ses actes (classés, versionnés, archivables)
// Cloisonnement côté serveur : un client ne voit que les documents de ses entreprises et les siens ; le cabinet voit tout.
const ARCH_STATUS = { entreprise: ['attente', 'En attente de signature'], signature: ['attente', 'En attente de signature'], validation: ['attente', 'En attente de validation'],
  valide: ['signe', 'Signé et validé'], refuse: ['refuse', 'Refusé'] };
const dueDate = c => [c.fields?.fin, c.fields?.echeance, c.fields?.limite].find(v => /^\d{4}-\d{2}-\d{2}/.test(String(v || '')));
function archiveState(c) {
  if (c.archived_at) return ['archive', 'Archivé'];
  const due = dueDate(c);
  if (c.status === 'valide' && due && Date.parse(due) < Date.now() - 864e5) return ['expire', 'Expiré'];
  return ARCH_STATUS[c.status] || ['attente', contractStatus[c.status] || c.status];
}
const asArr = v => (Array.isArray(v) ? v : Object.values(v || {}));
function archiveRow(c, versions, K = new Map(), U = new Map()) {
  const s = contractSummary(c), [state, state_label] = archiveState(c), v = versions.filter(x => x.contract_id === c.id).length;
  const k = c.case_id ? K.get(c.case_id) : null;
  return { id: c.id, ref: c.ref, title: s.type_label, family: s.family, category: s.family === 'cabinet' ? 'Conventions avec le cabinet' : FAMILIES[s.family] || 'Contrats de travail', party: s.employee_name || null, tier: s.tier,
    state, state_label, created_at: c.created_at, updated_at: c.edited_at || c.updated_at || c.created_at, version: v + 1, archived: !!c.archived_at, company_id: c.company_id ?? null,
    case_number: k?.number || null, case_title: k?.title || null, case_client: k ? (k.company || caseClient(U.get(k.client_id))) : null };
}
const caseClient = u => u ? u.rp_name || u.global_name || u.username : null;
async function myArchiveScope(user, groupKey) {
  const all_ = await listContracts(), versions = await all('contract_versions');
  const { archiveGroups } = await import('../doc-owners.mjs');
  const groups = (await archiveGroups(user, all_)).filter(g => !groupKey || g.key === groupKey);
  return { versions, groups: groups.map(g => ({ id: g.kind === 'entreprise' ? g.id : g.key, kind: g.kind, name: g.name, docs: g.docs })) };
}
route('GET', '/api/doc-archives', async ({ user: viewer, url }) => {
  // Espace client (scope=mine) : chacun ne voit que ses propres archives, même un membre du cabinet
  // (les archives de tous les clients sont dans l'espace avocat)
  const user = url?.searchParams?.get('scope') === 'mine' ? { ...viewer, role: 0 } : viewer;
  const q = url?.searchParams?.get('company') || '';
  const key = q ? (/^\d+$/.test(q) ? `c${q}` : q) : null;
  const [{ versions, groups }, cases, users] = await Promise.all([myArchiveScope(user, key), all('cases'), all('users')]);
  const K = new Map(cases.map(k => [k.id, k])), KN = new Map(cases.map(k => [k.number, k])), U = new Map(users.map(u => [u.id, u]));
  const out = groups.map(g => ({ id: g.id, kind: g.kind, name: g.name, docs: g.docs.map(c => archiveRow(c, versions, K, U)) }));
  // Rédaction libre (cabinet seulement) : rangée chez le client de son dossier ; sans dossier, « Documents du cabinet »
  if (user.role >= 1) {
    const { letterArchiveRows } = await import('./letters.mjs');
    for (const r of await letterArchiveRows(user, KN, U)) {
      const k = r._case, o = r._owner;
      const gk = k ? (k.company_id ? k.company_id : `p${k.client_id}`) : o ? (o.kind === 'entreprise' ? Number(o.key.slice(1)) : o.key) : 'cabinet';
      if (key && String(gk) !== String(key).replace(/^c/, '') && `${gk}` !== key) continue;
      let g = out.find(x => String(x.id) === String(gk));
      if (!g) {
        const u = k ? U.get(k.client_id) : null;
        g = { id: gk, kind: k ? (k.company_id ? 'entreprise' : 'particulier') : o ? o.kind : 'cabinet', name: k ? (k.company || caseClient(u) || 'Client') : o ? o.name : 'Archive générale du cabinet', docs: [] };
        out.push(g);
      }
      delete r._case; delete r._owner; g.docs.push(r);
    }
  }
  for (const g of out) g.docs.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  return json({ categories: { ...FAMILIES, cabinet: 'Conventions avec le cabinet', libre: 'Rédaction libre' }, groups: out });
}, { auth: 'user' });

// Historique d'un document : versions, archivage et (cabinet seulement) journal des consultations
route('GET', '/api/contracts/:id/history', async ({ params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !await mayRead(c, user)) fail(404, 'Document introuvable.');
  const versions = (await all('contract_versions')).filter(v => v.contract_id === c.id).sort((a, b) => a.version - b.version)
    .map(v => ({ version: v.version, saved_at: v.saved_at, by: v.by || null, status: contractStatus[v.status] || v.status }));
  const events = [{ at: c.created_at, what: 'Création du document', by: c.employer_name || null },
    ...versions.map(v => ({ at: v.saved_at, what: `Version ${v.version + 1} : document modifié`, by: v.by })),
    ...Object.entries(c.signatures || {}).filter(([, v]) => v?.at).map(([k, v]) => ({ at: v.at, what: { employer: 'Signature de l’entreprise', employee: 'Signature de l’autre partie', cabinet: 'Validation par le cabinet' }[k] || `Signature (${k})`, by: v.name || null })),
    ...(c.archived_at ? [{ at: c.archived_at, what: 'Archivé', by: c.archived_by || null }] : [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const access = user.role >= 1 ? (await all('contract_access')).filter(a => a.contract_id === c.id).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50).map(a => ({ at: a.at, by: a.name, version: a.version })) : undefined;
  return json({ ref: c.ref, current: versions.length + 1, versions, events, ...(access ? { access } : {}) });
}, { auth: 'user' });

// Ancienne version en PDF (la version courante passe par /pdf)
route('GET', '/api/contracts/:id/pdf/:v', async ({ params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !await mayRead(c, user)) fail(404, 'Document introuvable.');
  const v = (await all('contract_versions')).find(x => x.contract_id === c.id && x.version === int(params.v, 'version'));
  if (!v) fail(404, 'Version introuvable.');
  await logAccess(c, user, v.version);
  return pdfResponse({ ...v.snapshot, ref: `${c.ref}-v${v.version}` });
}, { auth: 'user' });

// Archiver / désarchiver : le document est conservé définitivement, il quitte seulement la liste active
route('POST', '/api/contracts/:id/archive', async ({ req, params, user }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !await mayRead(c, user)) fail(404, 'Document introuvable.');
  const rep = user.role >= 1 || c.employer_user_id === user.id || (!c.company_id && (c.client_user_id === user.id || c.employee_user_id === user.id)) || (await companiesOf({ ...user, role: 0 })).some(k => k.id === c.company_id);
  if (!rep) fail(403, 'Seuls l’entreprise et le cabinet peuvent archiver ce document.');
  const on = (await readJson(req, 500)).archived !== false;
  await update('contracts', c.id, on ? { archived_at: now(), archived_by: user.rp_name || displayName(user) } : { archived_at: null, archived_by: null });
  return json({ ok: true, archived: on });
}, { auth: 'user' });

// Journal des consultations et téléchargements (visible par le cabinet)
async function logAccess(c, user, version) {
  await insert('contract_access', { contract_id: c.id, user_id: user.id, name: user.rp_name || displayName(user), version: version ?? null, at: now() }).catch(() => null);
}
// Copie de la version remplacée, avant chaque modification
export async function saveVersion(c, by) {
  const n = (await all('contract_versions')).filter(v => v.contract_id === c.id).length + 1;
  const { sign_token, ...snapshot } = c; void sign_token;
  await insert('contract_versions', { contract_id: c.id, version: n, status: c.status, snapshot, by: by || null, saved_at: now() });
}
