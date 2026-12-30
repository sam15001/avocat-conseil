// Documents des modules RH, rupture, commercial et sociétés, rédigés depuis l'espace client.
// Même circuit que les contrats de travail : signature de l'entreprise, signature de l'autre partie s'il y en a une, validation d'un avocat.
import crypto from 'node:crypto';
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { get, update, now, rtdb } from '../store.mjs';
import { getContract, contractPdf, createContract, signContract, parseBirth, findCaseForContract, attachToCase, autoFile, caseNote, contractSummary, titleOf, needsCounter } from '../contracts.mjs';
import { companiesOf, canDraftOnSite, discordIdByName } from '../companies.mjs';
import { requiredClauses, sectorLabel, sectorsOf } from '../../shared/sectors.mjs';
import { DOC_BY_KEY, FAMILIES, PREMIUM_CLAUSES } from '../../shared/documents.mjs';
import { askCabinet, signButtons, filename } from '../contract-bot.mjs';
import { dmFile, channelFile } from '../discord.mjs';
import { displayName } from '../services.mjs';
import { draftRights, useCredit } from '../payments.mjs';
import { onBehalf, holdForCompany, feeDue, usesPremium } from '../on-behalf.mjs';

const GOLD = 0xB08D57;
const SITE_URL = () => (process.env.SITE_URL || '').replace(/\/$/, '');
const signLink = c => `${SITE_URL()}/signer-contrat.html?t=${c.sign_token}`;

// Valeur d'un champ selon son type (le modèle du document fixe les champs attendus)
function fieldValue(f, raw) {
  let v = raw == null ? '' : String(raw).trim();
  // Choix ajouté à un modèle (ex. nature de l'assemblée) : une page ouverte avant la mise à jour ne l'envoie pas → valeur par défaut
  if (!v && f.type === 'select' && f.required && f.legacy !== undefined) return f.legacy;
  if (!v) return f.required ? fail(400, `Complétez : ${f.label}.`) : null;
  switch (f.type) {
    case 'date': return parseBirth(v) || fail(400, `${f.label} : date invalide.`);
    case 'money': case 'number': {
      const n = Number((f.type === 'money' ? v.replace(/[\s$.]/g, '') : v.replace(/[\s$]/g, '')).replace(',', '.'));
      if (!Number.isFinite(n) || n < (f.min ?? 0) || n > (f.max ?? 100_000_000)) fail(400, `${f.label} : nombre invalide${f.min != null ? ` (minimum ${f.min})` : ''}${f.max != null ? ` (maximum ${f.max})` : ''}.`);
      return Math.round(n);
    }
    case 'select': return f.options.includes(v) ? v : fail(400, `${f.label} : choix invalide.`);
    case 'textarea': return str(v, f.label, { max: f.maxLength || 2000 });
    default: return str(v, f.label, { max: 200 });
  }
}

async function readDoc(req, user) { return readDocBody(await readJson(req, 80000), user); }
async function readDocBody(b, user, edit = null) {
  // Modification avant signature : même modèle, sans nouveau paiement ni acte consommé
  if (edit) b = { ...b, doc: edit.doc, as: edit.individual ? 'particulier' : undefined };
  const d = DOC_BY_KEY[b.doc] || fail(400, 'Document inconnu.');
  // En son nom propre : actes immobiliers et actes entre particuliers, sans entreprise ni accès au service B2B
  const solo = b.as === 'particulier';
  if (solo && !d.individual) fail(400, 'Ce document se rédige au nom d’une entreprise.');
  if (!edit && !solo && !canDraftOnSite(user)) fail(403, 'La rédaction est réservée aux entreprises abonnées au service documentaire du cabinet : déclarez votre paiement dans l’onglet Contrats.');
  const R = draftRights(user), mod = edit ? { active: true, premium: edit.tier === 'premium' || !!(solo ? R.solo[d.key] : R.modules[d.key])?.premium, unlimited: true } : solo ? R.solo[d.key] : R.modules[d.key];
  if (!mod?.active) fail(403, solo ? `Aucun acte « ${d.service} » disponible : payez-le à l’acte dans l’onglet Contrats.` : `Le module « ${d.service} » n’est pas souscrit ou a expiré : déclarez un paiement dans l’onglet Contrats.`);
  const co = solo ? { id: null, name: edit ? edit.company : user.rp_name || displayName(user), sector: null, activity: null,
    address: str(b.address, 'Votre adresse', { optional: true, max: 120 }) || null }
    : (await companiesOf(user)).find(c => c.id === Number(b.company_id)) || fail(403, 'Choisissez une entreprise dont vous êtes représentant auprès du cabinet.');
  const src = b.fields || {};
  const fields = Object.fromEntries(d.fields.map(f => [f.k, fieldValue(f, src[f.k])]));
  const bad = d.check?.(fields); if (bad) fail(400, bad);
  // L'autre partie (salarié ou cocontractant)
  let party = null;
  if (d.party) {
    const p = b.party || {};
    const discord = String(p.discord_id || '').trim();
    if (discord && !/^\d{15,22}$/.test(discord)) fail(400, 'Identifiant Discord : 15 à 22 chiffres (clic droit sur le profil, « Copier l’identifiant »).');
    party = { name: str(p.name, d.party.kind === 'salarie' ? 'Nom du salarié' : 'Nom de l’autre partie', { min: 2, max: 80 }),
      title: str(p.title, 'Qualité', { optional: true, max: 80 }) || null, address: str(p.address, 'Adresse', { optional: true, max: 120 }) || null,
      discord_id: discord || await discordIdByName(p.name) || null };
  }
  // Formule : Standard = le document seul ; Premium = clauses avancées et clause libre
  const picked = Array.isArray(b.clauses) ? b.clauses.slice(0, 10) : [];
  const extra = str(b.extra_clauses, 'Clause libre', { optional: true, max: 1500 }) || null;
  const wantsPremium = !!(picked.length || extra);
  if (!mod.premium && wantsPremium) fail(403, solo ? 'Les clauses supplémentaires et la clause libre sont réservées à un acte Premium.' : 'Les clauses supplémentaires et la clause libre sont réservées à la formule Premium (module payé pour 3 semaines).');
  // Particulier payé à l'acte : un acte Premium est consommé si des clauses Premium sont choisies, sinon un Standard en priorité
  const credit = solo && !edit && !mod.unlimited ? (wantsPremium ? 'prem' : mod.credits.std > 0 ? 'std' : 'prem') : null;
  const known = new Map((PREMIUM_CLAUSES[d.family] || []).map(k => [k.id, k]));
  const clause_list = picked.map(k => { const base = known.get(k.id) || fail(400, 'Clause inconnue pour ce document.'); return { title: base.title, text: str(k.text ?? base.text, base.title, { max: 900 }) }; });
  const employer_name = solo ? co.name : str(b.employer_name, 'Signataire pour l’entreprise', { optional: true, max: 80 }) || user.rp_name || displayName(user);
  return { co, credit, case_number: String(b.case_number || '').trim() || null, d, data: {
    doc: d.key, type: 'DOC', family: d.family, tier: edit ? (edit.tier === 'premium' || wantsPremium ? 'premium' : 'standard') : credit ? (credit === 'prem' ? 'premium' : 'standard') : mod.premium ? 'premium' : 'standard',
    company: co.name, company_id: co.id, sector: co.sector, sectors_extra: co.sectors_extra || [], activity: co.activity || null, company_address: co.address || null, company_profile: co.profile || null, individual: solo || undefined,
    employer_title: solo ? null : str(b.employer_title, 'Votre fonction', { optional: true, max: 60 }) || 'Gérant',
    employer_name, drafted_by: user.rp_name || displayName(user), employer_user_id: user.id, employer_discord_id: user.discord_id || null,
    fields, party, employee: { first_name: party?.name || '', last_name: '' }, employee_discord_id: party?.discord_id || null,
    position: titleOf({ doc: d.key }), missions: [],
    required_clauses: d.sectorRules ? requiredClauses(sectorsOf(co)) : [], clause_list, clauses: extra, source: b.source === 'discord' ? 'discord' : 'site'
  } };
}

route('POST', '/api/documents/preview', async ({ req, user }) => {
  const { data } = await readDoc(req, user);
  return new Response(await contractPdf({ ...data, ref: 'APERÇU', created_at: now(), signatures: {} }),
    { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="apercu.pdf"', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}, { auth: 'user' });

route('POST', '/api/documents', async ({ req, user }) => createDocument(user, await readJson(req, 80000)), { auth: 'user' });

// ── Modifier un document tant que l'entreprise ou l'autre partie ne l'a pas signé : il garde sa référence,
// l'ancienne version est conservée (historique) et les signatures repartent de zéro.
route('GET', '/api/documents/:id/edit', async ({ params, user }) => {
  const { canEditDoc } = await import('./contracts.mjs');
  const c = await getContract(int(params.id, 'id'));
  if (!c || !canEditDoc(c, user) || editKindOf(c) !== 'document') fail(404, 'Document introuvable ou déjà signé par l’entreprise ou le client.');
  const k = c.case_id ? await get('cases', c.case_id) : null;
  return json({ document: { id: c.id, ref: c.ref, status: c.status, doc: c.doc, tier: c.tier || 'standard', solo: !!c.individual, company_id: c.company_id, employer_name: c.employer_name, employer_title: c.employer_title,
    address: c.company_address || '', fields: c.fields || {}, party: c.party ? { ...c.party, discord_id: c.employee_discord_id || c.party.discord_id || '' } : null,
    clause_list: c.clause_list || [], clauses: c.clauses || '', case_number: k?.number || '' } });
}, { auth: 'user' });

route('PUT', '/api/documents/:id', async ({ req, params, user }) => {
  const { canEditDoc, saveVersion } = await import('./contracts.mjs');
  const c = await getContract(int(params.id, 'id'));
  if (!c || !canEditDoc(c, user) || editKindOf(c) !== 'document') fail(404, 'Document introuvable ou déjà signé par l’entreprise ou le client.');
  const b = await readJson(req, 80000);
  const { co, d, data } = await readDocBody(b, user, c);
  // Une clause choisie dans la liste reprend son texte : on garde les clauses de la version précédente si rien n'est renvoyé
  const by = user.rp_name || displayName(user);
  await saveVersion(c, by);
  const behalf = onBehalf(user, co);
  const patch = { ...data, employer_user_id: behalf ? user.id : c.employer_user_id, employer_discord_id: behalf ? user.discord_id || null : c.employer_discord_id,
    drafted_by: behalf ? data.drafted_by : c.drafted_by || data.drafted_by, signatures: {}, refused_by: null, employee_user_id: null, edited_at: now(), edited_by: by, updated_at: now() };
  if (behalf) {
    await update('contracts', c.id, patch);
    const h = await holdForCompany({ ...c, ...patch }, co, user);
    await caseNote(h, `modifié par ${by} avant signature : nouvelle version à signer par ${co.name}`);
    return json({ contract: contractSummary(h), sign_link: null, awaiting_company: true });
  }
  const counter = needsCounter(data);
  const sign_token = counter ? c.sign_token || crypto.randomBytes(18).toString('base64url') : null;
  await update('contracts', c.id, { ...patch, sign_token, status: 'signature' });
  const s = await signContract({ ...c, ...patch, sign_token, status: 'signature' }, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(s, `modifié par ${by} avant la signature de l’autre partie : nouvelle version${s.status === 'signature' ? ' à signer' : ''}`);
  let dm = null;
  if (s.status === 'validation') await askCabinet(s);
  else if (s.employee_discord_id) dm = await dmFile(s.employee_discord_id, { embeds: [{ color: GOLD, title: `Document modifié — ${s.ref}`,
    description: `**${s.company}** a modifié le document « ${d.title} » avant votre signature. Lisez la nouvelle version jointe (l’ancienne n’est plus valable), puis signez-la avec le bouton ci-dessous ou sur le site : ${signLink(s)}`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(s.id) }, filename(s), await contractPdf(s));
  return json({ contract: contractSummary(s), sign_link: counter ? signLink(s) : null, dm: dm ? !!dm.ok : null });
}, { auth: 'user' });
const editKindOf = c => (['convention', 'convention_particulier'].includes(c.doc) ? c.doc : c.doc ? 'document' : 'travail');

// Création d'un document (site et assistant Discord)
export async function createDocument(user, body) {
  const { co, credit, case_number, d, data } = await readDocBody(body, user);
  // Acte payé à l'acte : retiré avant la rédaction (deux envois simultanés ne consomment jamais le même acte)
  const used = credit ? await useCredit(user.id, d.key, credit === 'prem') : null;
  if (credit && !used) fail(403, `Aucun acte « ${d.service} » disponible : payez-le à l’acte dans l’onglet Contrats.`);
  try { return await draftDocument(user, co, case_number, d, data); }
  catch (e) { if (used) await rtdb.txn(`tables/users/${user.id}/acts/${d.key}/${used}`, v => (Number(v) || 0) + 1); throw e; }
}

async function draftDocument(user, co, case_number, d, data) {
  const found = data.individual && !case_number ? {} : await findCaseForContract({ number: case_number, company: co.name, siteUserId: user.id, staff: user.role >= 1 });
  if (found.err) fail(400, found.err);
  // Rédigé par le cabinet pour une entreprise cliente : son représentant signe d'abord, depuis son espace client
  if (onBehalf(user, co)) {
    let h = await createContract(data);
    h = found.kase ? await attachToCase(h, found.kase, user.id) : await autoFile(h, user.id);
    h = await holdForCompany(h, co, user);
    const due = await feeDue(co, data.doc, usesPremium(data) ? 'premium' : 'standard');
    await caseNote(h, `préparé par ${data.drafted_by} pour l’entreprise, en attente de la signature de son représentant${due.subscribed ? ' (compris dans son abonnement)' : due.amount ? ` — honoraires à facturer : ${String(due.amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $ (sans abonnement)` : ''}`);
    await update('contracts', h.id, { fee_due: due.subscribed ? 0 : due.amount });
    return json({ contract: contractSummary(h), sign_link: null, awaiting_company: true, fee_due: due.subscribed ? 0 : due.amount, case_number: h.case_id ? (await get('cases', h.case_id))?.number || null : null }, 201);
  }
  const counter = needsCounter(data);
  let c = await createContract({ ...data, ...(counter ? { sign_token: crypto.randomBytes(18).toString('base64url') } : {}) });
  c = found.kase ? await attachToCase(c, found.kase, user.id) : await autoFile(c, user.id);
  c = await signContract(c, 'employer', { name: data.employer_name, discord_id: user.discord_id || null });
  await caseNote(c, `rédigé sur le site${data.drafted_by && data.drafted_by !== data.employer_name ? ` par ${data.drafted_by}` : ''} et signé par ${data.employer_name} (${data.individual ? 'en son nom propre' : 'entreprise'})`);
  const pdf = await contractPdf(c);
  let dm = null;
  if (c.status === 'validation') await askCabinet(c);
  else {
    if (c.employee_discord_id) dm = await dmFile(c.employee_discord_id, { embeds: [{ color: GOLD, title: `${d.title} — ${c.ref}`,
      description: `**${c.company}** vous adresse le document « ${d.title} » : vous signez **${d.party.ack ? 'pour accuser réception' : `en tant que ${d.party.who.toLowerCase()}`}**.\n\nLisez le document joint, puis signez-le avec le bouton ci-dessous ou sur le site : ${signLink(c)}`,
      footer: { text: 'Dominion Law Firm - Avocat & Conseil · Signature électronique' } }], components: signButtons(c.id) }, filename(c), pdf);
    await channelFile('requests', { embeds: [{ color: GOLD, title: `Document rédigé sur le site — ${c.ref}`,
      description: `${d.title} · ${FAMILIES[d.family]}${c.tier === 'premium' ? ' · Premium' : ''}\n${c.individual ? `**Particulier :** ${c.company}` : `**Entreprise :** ${c.company} · ${sectorLabel(c.sector, c.activity)}`}\n**Signé par :** ${c.employer_name}\n**${d.party.who} :** ${c.party.name}\nEn attente de sa signature.` }] }, filename(c), pdf);
  }
  return json({ contract: contractSummary(c), sign_link: counter ? signLink(c) : null, dm: dm ? !!dm.ok : null, case_number: c.case_id ? (await get('cases', c.case_id))?.number || null : null }, 201);
}
