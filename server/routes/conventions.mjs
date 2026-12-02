// Conventions entre le cabinet et ses entreprises clientes : prestations du catalogue, honoraires, durée, avocat référent.
// Le cabinet signe à la rédaction ; le représentant de l'entreprise signe ensuite en ligne (lien, ou bouton Discord) : la convention est alors définitive.
import crypto from 'node:crypto';
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, now } from '../store.mjs';
import { contractPdf, createContract, signContract, autoFile, caseNote, contractSummary, parseBirth, titleOf } from '../contracts.mjs';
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
      .map(s => ({ id: s.id, name: s.name, group: s.group_name || 'Prestations', price: s.price ?? null, unit: s.price_unit || '' })),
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
    return { name: s ? s.name : str(p.name, 'Prestation', { max: 120 }), price: amount(p.price, `Tarif de « ${s?.name || p.name} »`, true) ?? (s?.price ?? null),
      unit: s ? (s.price_unit || '') : str(p.unit, 'Unité', { optional: true, max: 30 }) || '', detail: str(p.detail, 'Précision', { optional: true, max: 200 }) || null };
  });
  const autres = str(b.autres, 'Autres prestations', { optional: true, max: 1500 }) || null;
  const mission = b.mission === 'generale' ? 'generale' : 'liste';
  if (mission === 'liste' && !prestations.length && !autres) fail(400, 'Choisissez au moins une prestation, ou une mission générale de représentation.');
  const exclusions = mission === 'generale' ? str(b.exclusions, 'Exclusions', { optional: true, max: 1500 }) || null : null;
  const p = b.party || {};
  const discord = String(p.discord_id || '').trim();
  if (discord && !/^\d{15,22}$/.test(discord)) fail(400, 'Identifiant Discord du représentant : 15 à 22 chiffres.');
  const party = { name: str(p.name, 'Représentant de l’entreprise', { min: 2, max: 80 }), title: str(p.title, 'Sa fonction', { optional: true, max: 60 }) || 'Gérant', address: null, discord_id: discord || null };
  const semaines = int(b.semaines ?? 1, 'Durée (semaines)');
  if (semaines < 1 || semaines > 52) fail(400, 'Durée : 1 à 52 semaines.');
  const referent = b.referent_id ? (await get('lawyers', int(b.referent_id, 'Avocat référent')))?.display_name || null : null;
  const fields = { mission, exclusions, prestations, autres, forfait: amount(b.forfait, 'Forfait par semaine', true), paiement: CONV.payWhen.includes(b.paiement) ? b.paiement : CONV.payWhen[0],
    debut: parseBirth(b.debut) || fail(400, 'Date de prise d’effet invalide.'), semaines, renouvellement: b.renouvellement === 'non' ? 'non' : 'oui',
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
