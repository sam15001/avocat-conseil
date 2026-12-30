// Conventions entre le cabinet et ses entreprises clientes : prestations du catalogue, honoraires, durée, avocat référent.
// Le cabinet signe à la rédaction ; le représentant de l'entreprise signe ensuite en ligne (lien, ou bouton Discord) : la convention est alors définitive.
import { cabinetActPrice } from '../../shared/offers.mjs';
import crypto from 'node:crypto';
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, update, now } from '../store.mjs';
import { saveVersion } from './contracts.mjs';
import { getContract, unsignedByClient, contractPdf, createContract, signContract, autoFile, caseNote, contractSummary, parseBirth, titleOf } from '../contracts.mjs';
import { listCompanies } from '../companies.mjs';
import { DOC_BY_KEY } from '../../shared/documents.mjs';
import { signButtons, filename } from '../contract-bot.mjs';
import { dmFile } from '../discord.mjs';
import { displayName } from '../services.mjs';
import site from '../../site.config.mjs';

const CONV = DOC_BY_KEY.convention;
const SITE_URL = () => (process.env.SITE_URL || '').replace(/\/$/, '');
const signLink = c => `${SITE_URL()}/signer-contrat.html?t=${c.sign_token}`;
const amount = (v, label, optional = false) => {
  const t = String(v ?? '').trim();
  if (!t) return optional ? null : fail(400, `${label} : indiquez un montant.`);
  const n = Number(t.replace(/[\s.$]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) fail(400, `${label} : montant invalide.`);
  return Math.round(n);
};

// Ce dont le formulaire a besoin : entreprises (hors cabinet), représentants, catalogue, avocats
route('GET', '/api/conventions/form', async ({ user }) => {
  const [companies, users, services, lawyers] = await Promise.all([listCompanies(), all('users'), all('services'), all('lawyers')]);
  const U = new Map(users.map(u => [u.id, u]));
  const me = lawyers.find(l => l.user_id === user.id);
  return json({
    companies: companies.filter(c => !c.internal).map(c => ({ id: c.id, name: c.name, address: c.address || null,
      reps: c.rep_ids.map(id => U.get(id)).filter(Boolean).map(u => ({ id: u.id, name: u.rp_name || displayName(u), discord_id: /^\d{15,22}$/.test(u.discord_id || '') ? u.discord_id : null })) })),
    services: services.filter(s => s.active !== false && !/^Module |^Accès au service de rédaction/.test(s.name))
      .sort((a, b) => String(a.group_name).localeCompare(String(b.group_name), 'fr') || (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'fr'))
      // Modèle de document : proposé à l'acte, au prix d'un acte rédigé par le cabinet (2 semaines du modèle)
      .map(s => cabinetActPrice(s) != null ? { id: s.id, name: s.name, group: s.group_name || 'Prestations', price: cabinetActPrice(s), unit: '/ acte' } : { id: s.id, name: s.name, group: s.group_name || 'Prestations', price: s.price ?? null, unit: s.price_unit || '' }),
    lawyers: lawyers.filter(l => l.active !== false).map(l => ({ id: l.user_id, name: l.display_name })),
    me: { name: me?.display_name || user.rp_name || displayName(user), title: user.role >= 3 ? 'Associé' : 'Avocat' },
    pay_when: CONV.payWhen
  });
}, { auth: 1 });

async function readConvention(req, user) {
  const b = await readJson(req, 60000);
  const co = (await listCompanies()).find(c => c.id === Number(b.company_id) && !c.internal) || fail(400, 'Choisissez l’entreprise cliente.');
  const services = await all('services');
  const raw = Array.isArray(b.prestations) ? b.prestations.slice(0, 30) : [];
  const prestations = raw.map(p => {
    const s = p.id ? services.find(x => x.id === Number(p.id)) : null;
    const unit = s ? (cabinetActPrice(s) != null ? '/ acte' : s.price_unit || '') : str(p.unit, 'Unité', { optional: true, max: 30 }) || '';
    // Prestation à l'unité (acte, heure…) : nombre prévu (1 à 99)
    const qty = unit && !/semaine/i.test(unit) ? Math.min(99, Math.max(1, Number.parseInt(p.qty, 10) || 1)) : null;
    return { name: s ? s.name : str(p.name, 'Prestation', { max: 120 }), price: amount(p.price, `Tarif de « ${s?.name || p.name} »`, true) ?? (s ? cabinetActPrice(s) ?? s.price ?? null : null),
      unit, qty, detail: str(p.detail, 'Précision', { optional: true, max: 200 }) || null };
  });
  const autres = str(b.autres, 'Autres prestations', { optional: true, max: 1500 }) || null;
  const mission = b.mission === 'generale' ? 'generale' : 'liste';
  if (mission === 'liste' && !prestations.length && !autres) fail(400, 'Choisissez au moins une prestation, ou une mission générale de représentation.');
  const exclusions = mission === 'generale' ? str(b.exclusions, 'Exclusions', { optional: true, max: 1500 }) || null : null;
  const p = b.party || {};
  const discord = String(p.discord_id || '').trim();
  if (discord && !/^\d{15,22}$/.test(discord)) fail(400, 'Identifiant Discord du représentant : 15 à 22 chiffres.');
  const party = { name: str(p.name, 'Représentant de l’entreprise', { min: 2, max: 80 }), title: str(p.title, 'Sa fonction', { optional: true, max: 60 }) || 'Gérant', address: null, discord_id: discord || null };
  // Convention à l'acte : prestations listées, toutes à l'unité, sans forfait → ni durée ni renouvellement
  const forfait = amount(b.forfait, 'Forfait par semaine', true);
  const acte = mission === 'liste' && prestations.length > 0 && !forfait && prestations.every(x => x.qty != null);
  const semaines = acte ? null : int(b.semaines ?? 1, 'Durée (semaines)');
  if (!acte && (semaines < 1 || semaines > 52)) fail(400, 'Durée : 1 à 52 semaines.');
  const referent = b.referent_id ? (await get('lawyers', int(b.referent_id, 'Avocat référent')))?.display_name || null : null;
  const fields = { mission, exclusions, prestations, autres, forfait, a_lacte: acte, paiement: CONV.payWhen.includes(b.paiement) ? b.paiement : CONV.payWhen[0],
    debut: parseBirth(b.debut) || fail(400, 'Date de prise d’effet invalide.'), semaines, renouvellement: acte ? 'non' : b.renouvellement === 'non' ? 'non' : 'oui',
    referent, particulieres: str(b.particulieres, 'Clauses particulières', { optional: true, max: 1500 }) || null };
  const signer = str(b.cabinet_name, 'Signataire pour le cabinet', { optional: true, max: 80 }) || user.rp_name || displayName(user);
  return { co, data: {
    doc: 'convention', type: 'DOC', family: 'cabinet', tier: 'standard', company: co.name, company_id: co.id, sector: co.sector, activity: co.activity || null, company_address: co.address || null,
    cabinet_address: site.address?.join(', ') || null, employer_name: signer, employer_title: str(b.cabinet_title, 'Sa fonction', { optional: true, max: 60 }) || (user.role >= 3 ? 'Associé' : 'Avocat'),
    drafted_by: user.rp_name || displayName(user), employer_user_id: user.id, employer_discord_id: user.discord_id || null,
    fields, party, employee: { first_name: party.name, last_name: '' }, employee_discord_id: party.discord_id, referent_id: b.referent_id ? Number(b.referent_id) : null,
    position: CONV.titleOf(fields) || CONV.title, missions: [], required_clauses: [], clause_list: [], clauses: null, source: 'site'
  } };
}

route('POST', '/api/conventions/preview', async ({ req, user }) => {
  const { data } = await readConvention(req, user);
  return new Response(await contractPdf({ ...data, ref: 'APERÇU', created_at: now(), signatures: {} }),
    { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="apercu.pdf"', 'cache-control': 'private, no-store' } });
}, { auth: 1 });

route('POST', '/api/conventions', async ({ req, user }) => {
  const { co, data } = await readConvention(req, user);
  let c = await createContract({ ...data, sign_token: crypto.randomBytes(18).toString('base64url') });
  c = await autoFile(c, user.id);
  c = await signContract(c, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(c, `convention rédigée et signée pour le cabinet par ${data.employer_name}`);
  let dm = null;
  if (c.employee_discord_id) dm = await dmFile(c.employee_discord_id, { embeds: [{ color: 0xB08D57, title: `${titleOf(c)} — ${c.ref}`,
    description: `Le cabinet **Dominion Law Firm** vous propose une convention (${titleOf(c).toLowerCase()}) pour **${co.name}** : vous signez **pour l’entreprise**.\n\nLisez-la, puis signez avec le bouton ci-dessous ou sur le site (recopiez votre nom) : ${signLink(c)}`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(c.id) }, filename(c), await contractPdf(c));
  return json({ contract: contractSummary(c), sign_link: signLink(c), dm: dm ? !!dm.ok : null, case_number: c.case_id ? (await get('cases', c.case_id))?.number || null : null }, 201);
}, { auth: 1 });

// ── Convention d'honoraires et mandat de représentation — client particulier.
// Même circuit que la convention entreprise : le cabinet signe à la rédaction, le client signe ensuite en ligne (lien,
// bouton Discord en message privé, copie dans son salon « espace client ») ; sa signature rend la convention définitive.
const CONVP = DOC_BY_KEY.convention_particulier;
route('GET', '/api/conventions/particulier/form', async ({ user, query }) => {
  const [lawyers, cases] = await Promise.all([all('lawyers'), all('cases')]);
  const me = lawyers.find(l => l.user_id === user.id);
  const id = Number(query.get('client') || 0);
  const u = id ? await get('users', id) : null;
  const f = u?.fiche || {};
  return json({
    client: u ? { id: u.id, name: u.rp_name || displayName(u), discord_id: /^\d{15,22}$/.test(u.discord_id || '') ? u.discord_id : null, channel: !!u.channel_id,
      naissance: f.birth_date || '', lieu_naissance: f.birth_place || '', adresse: f.address || '', telephone: u.phone || '',
      cases: cases.filter(k => k.client_id === u.id && k.client_kind !== 'entreprise' && !['cloture', 'refuse'].includes(k.status)).map(k => ({ number: k.number, title: k.title })) } : null,
    lawyers: lawyers.filter(l => l.active !== false).map(l => ({ id: l.user_id, name: l.display_name })),
    me: { name: me?.display_name || user.rp_name || displayName(user), title: user.role >= 3 ? 'Associé' : 'Avocat' },
    natures: CONVP.natures, jurisdictions: CONVP.jurisdictions, pay_when: CONVP.payWhen
  });
}, { auth: 1 });

async function readConventionP(req, user) {
  const b = await readJson(req, 40000);
  const u = await get('users', int(b.client_id, 'Client')) || fail(400, 'Choisissez le compte du client.');
  const p = b.party || {};
  const discord = String(p.discord_id || u.discord_id || '').trim();
  if (discord && !/^\d{15,22}$/.test(discord)) fail(400, 'Identifiant Discord du client : 15 à 22 chiffres.');
  const party = { name: str(p.name, 'Nom et prénom du client', { min: 2, max: 80 }), title: null, address: null, discord_id: discord || null };
  const kase = b.dossier ? (await all('cases')).find(k => k.number === String(b.dossier).trim().toUpperCase()) : null;
  if (b.dossier && !kase) fail(400, `Dossier ${b.dossier} introuvable.`);
  if (kase && kase.client_id !== u.id) fail(400, `Le dossier ${kase.number} n’est pas au nom de ce client.`);
  const natures = (Array.isArray(b.natures) ? b.natures : []).filter(n => CONVP.natures.includes(n));
  const juridiction = CONVP.jurisdictions.includes(b.juridiction) ? b.juridiction : fail(400, 'Choisissez la juridiction ou l’autorité concernée.');
  const urgence = !!b.urgence;
  const fields = {
    naissance: parseBirth(b.naissance) || null, lieu_naissance: str(b.lieu_naissance, 'Lieu de naissance', { optional: true, max: 80 }) || null,
    adresse: str(b.adresse, 'Adresse', { optional: true, max: 160 }) || null, telephone: str(b.telephone, 'Téléphone', { optional: true, max: 30 }) || null,
    objet: str(b.objet, 'Objet précis de la mission', { min: 10, max: 600 }), dossier: kase?.number || null, juridiction,
    juridiction_autre: juridiction === 'Autre juridiction' ? str(b.juridiction_autre, 'Nom de la juridiction', { max: 120 }) : null,
    adverse: str(b.adverse, 'Partie adverse', { optional: true, max: 160 }) || null, natures,
    honoraires: amount(b.honoraires, 'Honoraires', true), honoraires_detail: str(b.honoraires_detail, 'Précision sur les honoraires', { optional: true, max: 200 }) || null,
    paiement: CONVP.payWhen.includes(b.paiement) ? b.paiement : CONVP.payWhen[0], avance: amount(b.avance, 'Avance', true),
    avocat: b.avocat_id ? (await get('lawyers', int(b.avocat_id, 'Avocat')))?.display_name || null : null,
    urgence: urgence ? 'oui' : null, urgence_date: urgence ? parseBirth(b.urgence_date) || fail(400, 'Date de l’intervention urgente invalide.') : null,
    urgence_detail: urgence ? str(b.urgence_detail, 'Intervention urgente réalisée', { min: 5, max: 400 }) : null,
    particulieres: str(b.particulieres, 'Clauses particulières', { optional: true, max: 1500 }) || null };
  if (fields.honoraires && fields.avance && fields.avance > fields.honoraires) fail(400, 'L’avance ne peut pas dépasser les honoraires prévus.');
  const signer = str(b.cabinet_name, 'Signataire pour le cabinet', { optional: true, max: 80 }) || user.rp_name || displayName(user);
  return { u, kase, data: {
    doc: 'convention_particulier', type: 'DOC', family: 'cabinet', tier: 'standard', company: null, company_id: null, client_user_id: u.id,
    cabinet_address: site.address?.join(', ') || null, employer_name: signer, employer_title: str(b.cabinet_title, 'Sa fonction', { optional: true, max: 60 }) || (user.role >= 3 ? 'Associé' : 'Avocat'),
    drafted_by: user.rp_name || displayName(user), employer_user_id: user.id, employer_discord_id: user.discord_id || null,
    fields, party, employee: { first_name: party.name, last_name: '' }, employee_discord_id: party.discord_id,
    position: CONVP.title, missions: [], required_clauses: [], clause_list: [], clauses: null, source: 'site'
  } };
}
route('POST', '/api/conventions/particulier/preview', async ({ req, user }) => {
  const { data } = await readConventionP(req, user);
  return new Response(await contractPdf({ ...data, ref: 'APERÇU', created_at: now(), signatures: {} }),
    { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="apercu.pdf"', 'cache-control': 'private, no-store' } });
}, { auth: 1 });
route('POST', '/api/conventions/particulier', async ({ req, user }) => {
  const { u, kase, data } = await readConventionP(req, user);
  let c = await createContract({ ...data, sign_token: crypto.randomBytes(18).toString('base64url') });
  if (kase) { const { attachToCase } = await import('../contracts.mjs'); c = await attachToCase(c, kase, user.id); }
  c = await signContract(c, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(c, `convention d’honoraires rédigée et signée pour le cabinet par ${data.employer_name}`);
  // Le client n'a pas encore de salon : on ne le crée pas ici, il reçoit la convention en message privé
  let dm = null;
  if (c.employee_discord_id) dm = await dmFile(c.employee_discord_id, { embeds: [{ color: 0xB08D57, title: `${titleOf(c)} — ${c.ref}`,
    description: `Le cabinet **Dominion Law Firm** vous adresse votre **convention d’honoraires et mandat de représentation** pour l’affaire : ${data.fields.objet}.\n\nLisez-la, puis signez avec le bouton ci-dessous ou sur le site (recopiez votre nom) : ${signLink(c)}`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(c.id) }, filename(c), await contractPdf(c));
  return json({ contract: contractSummary(c), sign_link: signLink(c), dm: dm ? !!dm.ok : null, channel: !!u.channel_id, case_number: kase?.number || null }, 201);
}, { auth: 1 });

// ── Modifier une convention tant que l'entreprise ou le client ne l'a pas signée.
// Elle garde sa référence ; la version précédente est conservée (historique) ; le cabinet re-signe et la nouvelle version
// part au signataire (message privé, salon), l'ancien lien de signature ouvrant la nouvelle version.
async function editable(id, doc) {
  const c = await getContract(int(id, 'id'));
  if (!c || c.doc !== doc) fail(404, 'Convention introuvable.');
  if (!unsignedByClient(c)) fail(409, c.status === 'refuse' ? 'Cette convention a été refusée : rédigez-en une nouvelle.' : 'Cette convention est déjà signée par le client : elle ne peut plus être modifiée.');
  return c;
}
route('GET', '/api/conventions/:id/edit', async ({ params }) => {
  const c = await getContract(int(params.id, 'id'));
  if (!c || !['convention', 'convention_particulier'].includes(c.doc)) fail(404, 'Convention introuvable.');
  const e = await editable(c.id, c.doc);
  return json({ convention: { id: e.id, ref: e.ref, doc: e.doc, company_id: e.company_id, client_user_id: e.client_user_id || null, party: { ...e.party, discord_id: e.employee_discord_id || '' },
    fields: e.fields || {}, referent_id: e.referent_id || null, cabinet_name: e.employer_name, cabinet_title: e.employer_title } });
}, { auth: 1 });

async function reissue(c, data, user, extra = {}) {
  await saveVersion(c, user.rp_name || displayName(user));
  const sign_token = c.sign_token || crypto.randomBytes(18).toString('base64url');
  const patch = { ...data, ...extra, sign_token, signatures: {}, status: 'signature', refused_by: null, employee_user_id: null, edited_at: now(), edited_by: user.rp_name || displayName(user), updated_at: now() };
  await update('contracts', c.id, patch);
  const s = await signContract({ ...c, ...patch }, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(s, `convention modifiée avant signature par ${patch.edited_by} : nouvelle version à signer`);
  let dm = null;
  if (s.employee_discord_id) dm = await dmFile(s.employee_discord_id, { embeds: [{ color: 0xB08D57, title: `Convention modifiée — ${s.ref}`,
    description: `Le cabinet **Dominion Law Firm** a modifié la convention (${titleOf(s).toLowerCase()}) avant votre signature. L’ancienne version n’est plus valable.\n\nLisez la nouvelle version jointe, puis signez avec le bouton ci-dessous ou sur le site (recopiez votre nom) : ${signLink(s)}`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(s.id) }, filename(s), await contractPdf(s));
  return json({ contract: contractSummary(s), sign_link: signLink(s), dm: dm ? !!dm.ok : null });
}
route('PUT', '/api/conventions/:id', async ({ req, params, user }) => {
  const c = await editable(params.id, 'convention');
  const { data } = await readConvention(req, user);
  return reissue(c, { ...data, drafted_by: c.drafted_by || data.drafted_by }, user);
}, { auth: 1 });
route('PUT', '/api/conventions/particulier/:id', async ({ req, params, user }) => {
  const c = await editable(params.id, 'convention_particulier');
  const { kase, data } = await readConventionP(req, user);
  if (kase && kase.id !== c.case_id) { const { attachToCase } = await import('../contracts.mjs'); await attachToCase(c, kase, user.id); }
  return reissue(c, { ...data, drafted_by: c.drafted_by || data.drafted_by }, user, kase ? { case_id: kase.id } : {});
}, { auth: 1 });
