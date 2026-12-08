import { route } from '../router.mjs';
import { feesOfCase } from './accounting.mjs';
import { archiveView, JURISDICTIONS, OUTCOMES } from '../archives.mjs';
import { isCompanyRep, companyDossiers, companiesOfRep, caseToCompany } from '../company-cases.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, now, children, addChild, addEvent, nextId, putBlob, getBlob, delBlob, updateChild, removeChild } from '../store.mjs';
import { letterPdf } from '../letters.mjs';
import { notify, dm, embeds } from '../discord.mjs';
import { getCase, canManageCase, changeStatus, assignCase, displayName, isClosed, convoke } from '../services.mjs';
import { caseButtons } from '../interactions.mjs';
import { DOMAIN_BY_SLUG, categoryOf, CATEGORY_BY_KEY } from '../../shared/domains.mjs';
import { validateService } from './services.mjs';
import { contractsOfCase, contractSummary, getContract, contractPdf, attachToCase, detachFromCase } from '../contracts.mjs';

const MAX_FILE = 3 * 1024 * 1024; // Vercel : 4,5 Mo par requête, base64 compris
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'];
// Pièces du dossier : nature, intitulé, date du fait, numéro d'ordre (pièce n° 1, 2…)
export const PIECE_NATURES = ['Preuve', 'Capture d’écran', 'Contrat', 'Relevé / facture', 'Témoignage', 'Courrier', 'Décision', 'Photo / vidéo', 'Autre'];
const pieceFields = (b, partial = false) => {
  const out = {};
  if (!partial || b.nature !== undefined) out.nature = PIECE_NATURES.includes(b.nature) ? b.nature : 'Autre';
  if (!partial || b.label !== undefined) out.label = str(b.label, 'Intitulé de la pièce', { max: 160, optional: true }) || null;
  if (!partial || b.fact_date !== undefined) { const d = String(b.fact_date || '').slice(0, 10); out.fact_date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; }
  return out;
};
// Numéro d'ordre : celui donné à l'ajout, sinon l'ordre d'arrivée (pièces ajoutées avant la numérotation)
const numbered = docs => docs.map((d, i) => ({ ...d, num: d.num || i + 1 }));

// Client représenté : le citoyen lui-même, ou une entreprise qu'il représente
export function clientKind(b) {
  const client_kind = b.client_kind === 'entreprise' ? 'entreprise' : 'particulier';
  const company = client_kind === 'entreprise' ? str(b.company, 'Nom de l’entreprise', { min: 2, max: 120 }) : null;
  return { client_kind, company };
}

// ── Citoyen : ses dossiers
route('GET', '/api/cases', async ({ user }) => {
  const lawyers = new Map((await all('lawyers')).map(l => [l.user_id, l]));
  const cases = (await all('cases')).filter(c => c.client_id === user.id)
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    .map(c => ({ number: c.number, category: categoryOf(c), client_kind: c.client_kind || 'particulier', company: c.company || null, domain: c.domain, service: c.service, title: c.title, status: c.status, created_at: c.created_at, updated_at: c.updated_at,
                 lawyer_name: lawyers.get(c.lawyer_id)?.display_name ?? null }));
  return json({ cases });
}, { auth: 'user' });

// Entreprise : les dossiers de chaque entreprise dont l'utilisateur est représentant (reconnu par son compte Discord)
route('GET', '/api/company/dossiers', async ({ user }) => json({ companies: await companyDossiers(user) }), { auth: 'user' });

route('POST', '/api/cases', async ({ req, user }) => createCase(user, await readJson(req, 40000)), { auth: 'user' });

// Dépôt d'une demande (site et assistant Discord)
export async function createCase(user, b) {
  const domain = str(b.domain, 'Domaine');
  if (!DOMAIN_BY_SLUG[domain]) fail(400, 'Domaine juridique inconnu.');
  const service = str(b.service, 'Prestation', { max: 120, optional: true });
  await validateService(domain, service);
  const title = str(b.title, 'Objet', { min: 5, max: 140 });
  const description = str(b.description, 'Description', { min: 30, max: 6000 });
  const { client_kind, company } = clientKind(b);

  const open = (await all('cases')).filter(c => c.client_id === user.id && !isClosed(c.status)).length;
  if (open >= 10) fail(429, 'Vous avez déjà 10 dossiers ouverts. Attendez la clôture de l’un d’eux.');

  // Portefeuille : un client déjà suivi voit son dossier confié directement à son avocat référent
  const referent = user.referent_lawyer_id && user.referent_active
    ? await (async () => { const l = await get('lawyers', user.referent_lawyer_id); const u = await get('users', user.referent_lawyer_id); return l && { user_id: l.user_id, display_name: l.display_name, discord_id: u?.discord_id }; })() : null;

  const seq = await nextId('case_number');
  const t = now();
  const c = await insert('cases', {
    number: `AC-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, client_id: user.id, client_kind, company, domain, service, title, description,
    company_id: client_kind === 'entreprise' ? ((await companiesOfRep(user)).find(x => x.name.toLowerCase().trim() === String(company || '').toLowerCase().trim()) || ((await companiesOfRep(user)).length === 1 ? (await companiesOfRep(user))[0] : null))?.id ?? null : null,
    status: referent ? 'attribue' : 'recue', lawyer_id: referent?.user_id ?? null, lawyer_accepted: referent ? true : null, updated_at: t
  });
  await addEvent(c.id, { actor_id: user.id, type: 'created', to_status: 'recue', message: 'Demande déposée depuis l’espace client' });
  // Particulier : son salon Discord privé est ouvert à sa première demande (le suivi y est copié)
  if (client_kind === 'particulier') await (await import('../client-channel.mjs')).ensureClientChannel(user.id).catch(() => null);
  await caseToCompany(c, { title: '📝 Nouvelle demande', description: `Demande déposée par ${user.rp_name || user.global_name || user.username}${referent ? `, confiée à ${referent.display_name}` : ''}.` }).catch(() => null);
  if (referent) await addEvent(c.id, { type: 'assign', from_status: 'recue', to_status: 'attribue', message: `Dossier confié à votre avocat référent, ${referent.display_name}` });
  await notify('requests', embeds.newCase({ ...c, auto_lawyer: referent?.display_name }, user), referent ? {} : { components: await caseButtons(c.number) });
  await dm(user.discord_id, { title: `Demande enregistrée : ${c.number}`, description: `Votre demande « ${title} » a bien été reçue.${referent ? ` Elle est confiée à votre avocat référent, ${referent.display_name}.` : ''} Suivez son avancement dans votre espace client.` }, [['Voir mon dossier', `/dossier.html?n=${c.number}`], ['Prendre rendez-vous', `/rendez-vous.html?dossier=${c.number}`]]);
  if (referent) await dm(referent.discord_id, { title: `Nouveau dossier de votre client : ${c.number}`, description: `${title}\n\nCe client fait partie de votre portefeuille : le dossier vous est confié directement.` }, [['Ouvrir le dossier', `/dossier.html?n=${c.number}`]]);
  return json({ case: { number: c.number, lawyer_name: referent?.display_name ?? null } }, 201);
}

route('GET', '/api/cases/:number', async ({ params, user }) => {
  const c = await getCase(params.number);
  const staff = c && canManageCase(user, c);
  const rep = c && !staff && c.client_id !== user.id && await isCompanyRep(user, c);
  if (!c || (c.client_id !== user.id && !staff && !rep)) fail(404, 'Dossier introuvable.');
  const [users, lawyers] = await Promise.all([all('users'), all('lawyers')]);
  const U = new Map(users.map(u => [u.id, u])), L = new Map(lawyers.map(l => [l.user_id, l]));
  const who = id => L.get(id)?.display_name || (U.get(id) ? (U.get(id).rp_name || U.get(id).global_name || U.get(id).username) : null);
  const events = (await children('events', c.id)).filter(e => staff || !e.internal)
    .map(e => ({ type: e.type, from_status: e.from_status ?? null, to_status: e.to_status ?? null, message: e.message ?? null, internal: !!e.internal, created_at: e.created_at, actor: who(e.actor_id) }));
  const documents = numbered(await children('documents', c.id)).filter(d => staff || !d.internal)
    .map(d => ({ id: d.id, num: d.num, nature: d.nature || 'Autre', label: d.label || null, fact_date: d.fact_date || null, filename: d.filename, mime: d.mime, size: d.size, internal: !!d.internal, created_at: d.created_at, uploader: who(d.uploader_id), uploader_id: d.uploader_id }));
  const appointments = (await all('appointments')).filter(a => a.case_id === c.id).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map(a => ({ id: a.id, date: a.date, time: a.time, reason: a.reason, service: a.service, status: a.status, lawyer_name: L.get(a.lawyer_id)?.display_name ?? null }));
  const contracts = (await contractsOfCase(c.id)).map(contractSummary);
  const notes = staff ? (await children('notes', c.id)).reverse().map(n => ({ id: n.id, body: n.body, created_at: n.created_at, author: who(n.author_id) })) : undefined;
  const prep_notes = staff ? await (await import('./notes.mjs')).notesOfCase(c) : undefined;
  const out = {
    number: c.number, category: categoryOf(c), domain: c.domain, service: c.service, title: c.title, description: c.description, status: c.status,
    lawyer_id: c.lawyer_id, lawyer_name: c.lawyer_name, lawyer_accepted: c.lawyer_accepted,
    created_at: c.created_at, updated_at: c.updated_at, closed_at: c.closed_at,
    client_name: c.client_name, client_display: c.client_display, client_account_name: c.client_account_name, client_kind: c.client_kind || 'particulier', company: c.company || null, company_id: c.company_id || c.docs_company_id || null, is_owner: c.client_id === user.id, can_manage: staff
  };
  if (staff) Object.assign(out, { archived: c.archived, client_id: c.client_id, client_discord_id: c.client_discord_id, notes, prep_notes,
    client_phone: U.get(c.client_id)?.phone || null, company_phone: c.company_id ? (await get('companies', c.company_id))?.fiche?.phone || null : null,
    client_referent_id: c.client_referent_id, client_referent_name: c.client_referent_name });
  return json({ viewer: staff ? 'staff' : rep ? 'company' : 'client', case: out, events, documents, piece_natures: PIECE_NATURES, appointments, contracts, fees: staff ? await feesOfCase(c.id) : undefined,
    archive: staff ? await (async () => { const a = (await all('archives')).find(x => x.case_id === c.id); return a ? archiveView(a, true) : null; })() : undefined,
    archive_options: staff ? { jurisdictions: JURISDICTIONS, outcomes: OUTCOMES } : undefined });
}, { auth: 'user' });

// ── Documents (citoyen propriétaire ou équipe)
route('POST', '/api/cases/:number/documents', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  const staff = c && canManageCase(user, c);
  if (!c || (c.client_id !== user.id && !staff && !(await isCompanyRep(user, c)))) fail(404, 'Dossier introuvable.');
  if (isClosed(c.status) && !staff) fail(400, 'Ce dossier est clôturé.');
  const b = await readJson(req, 6 * 1024 * 1024);
  const piece = pieceFields(b);
  // Pièce sans fichier (témoignage, lien, déclaration) : son texte est conservé comme un fichier .txt
  const textOnly = !b.data && b.text != null;
  if (textOnly && !piece.label) fail(400, 'Donnez un intitulé à la pièce.');
  const filename = (textOnly ? `${piece.label}.txt` : str(b.filename, 'Nom du fichier', { max: 160 })).replace(/[^\w.\-() àâäéèêëîïôöùûüç]/gi, '_');
  const mime = textOnly ? 'text/plain' : str(b.mime, 'Type', { max: 80 });
  if (!ALLOWED.includes(mime)) fail(400, 'Format non accepté. Formats acceptés : PNG, JPG, WEBP, GIF, PDF, TXT.');
  const data = textOnly ? Buffer.from(str(b.text, 'Contenu de la pièce', { max: 20000 }), 'utf8') : Buffer.from(str(b.data, 'Fichier', { max: 6 * 1024 * 1024 }), 'base64');
  if (!data.length) fail(400, 'Fichier vide.');
  if (data.length > MAX_FILE) fail(413, 'Fichier trop lourd (3 Mo maximum).');
  const internal = staff && b.internal === true;
  const existing = numbered(await children('documents', c.id));
  if (existing.length >= 60) fail(400, 'Limite de 60 pièces par dossier atteinte.');
  const num = existing.reduce((m, d) => Math.max(m, d.num || 0), 0) + 1;
  const meta = await addChild('documents', c.id, { uploader_id: user.id, filename, mime, size: data.length, internal, num, ...piece });
  await putBlob(`documents/${meta.id}`, data.toString('base64'));
  await update('documents_index', meta.id, { case_id: c.id });
  await addEvent(c.id, { actor_id: user.id, type: 'document', message: `Pièce n° ${num} ajoutée : ${piece.label || filename}`, internal });
  await update('cases', c.id, { updated_at: now() });
  const doc = { id: meta.id, num, filename };
  return json({ document: doc }, 201);
}, { auth: 'user' });

// Pièce : l'équipe du dossier corrige sa nature, son intitulé, sa date, sa visibilité, ou la retire
async function pieceOf(params, user) {
  const c = await getCase(params.number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  const d = (await children('documents', c.id)).find(x => x.id === int(params.id, 'id'));
  if (!d) fail(404, 'Pièce introuvable.');
  return { c, d };
}
route('PATCH', '/api/cases/:number/documents/:id', async ({ req, params, user }) => {
  const { c, d } = await pieceOf(params, user);
  const b = await readJson(req, 10000);
  const f = { ...pieceFields(b, true), ...(b.internal !== undefined ? { internal: b.internal === true } : {}) };
  await updateChild('documents', c.id, d.id, f);
  await addEvent(c.id, { actor_id: user.id, type: 'document', message: `Pièce n° ${d.num || '?'} modifiée : ${f.label || d.label || d.filename}`, internal: true });
  return json({ ok: true });
}, { auth: 1 });
route('DELETE', '/api/cases/:number/documents/:id', async ({ params, user }) => {
  const { c, d } = await pieceOf(params, user);
  if (isClosed(c.status) && user.role < 3) fail(400, 'Dossier clôturé : seule la direction peut retirer une pièce.');
  await removeChild('documents', c.id, d.id);
  await delBlob(`documents/${d.id}`);
  await update('documents_index', d.id, { case_id: null });
  await addEvent(c.id, { actor_id: user.id, type: 'document', message: `Pièce n° ${d.num || '?'} retirée : ${d.label || d.filename}`, internal: true });
  return json({ ok: true });
}, { auth: 1 });

// Bordereau des pièces communiquées (sans les pièces internes), à joindre à un courrier ou à des conclusions
route('GET', '/api/cases/:number/bordereau', async ({ params, user }) => {
  const c = await getCase(params.number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  const docs = numbered(await children('documents', c.id)).filter(d => !d.internal).sort((a, b) => a.num - b.num);
  if (!docs.length) fail(400, 'Aucune pièce communicable dans ce dossier.');
  const fr = iso => iso ? iso.split('-').reverse().join('/') : null;
  const pdf = await letterPdf({ kind: 'Bordereau de pièces', title: 'Bordereau de pièces communiquées', ref: c.number, case_number: c.number,
    object: `${c.title || 'Dossier'}${c.client_name ? ` — ${c.client_name}` : ''}`, place: 'Los Santos', date: now().slice(0, 10),
    sections: docs.map(d => ({ title: `Pièce n° ${d.num} — ${d.nature || 'Autre'}`, text: [d.label || d.filename, d.fact_date && `Date : ${fr(d.fact_date)}`, `Fichier : ${d.filename}`].filter(Boolean).join('\n') })),
    signer: user.rp_name || displayName(user), signer_title: 'Avocat' });
  return new Response(pdf, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="bordereau-${c.number}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}, { auth: 1 });

route('GET', '/api/documents/:id', async ({ params, user, query }) => {
  const docId = int(params.id, 'id');
  const idx = await get('documents_index', docId);
  const kase = idx ? await get('cases', idx.case_id) : null;
  const meta = kase ? (await children('documents', kase.id)).find(x => x.id === docId) : null;
  const d = meta && { ...meta, client_id: kase.client_id, lawyer_id: kase.lawyer_id };
  const staff = d && canManageCase(user, d);
  if (!d || (!staff && ((d.client_id !== user.id && !(await isCompanyRep(user, kase))) || d.internal))) fail(404, 'Document introuvable.');
  const inline = query.get('inline') === '1' && (d.mime.startsWith('image/') || d.mime === 'application/pdf');
  const data = await getBlob(`documents/${d.id}`);
  if (!data) fail(404, 'Document introuvable.');
  return new Response(Buffer.from(data, 'base64'), { headers: {
    'content-type': d.mime,
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.filename)}`,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    'cache-control': 'private, no-store'
  } });
}, { auth: 'user' });

// ── Équipe : actions sur un dossier
route('POST', '/api/cases/:number/status', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  const b = await readJson(req, 10000);
  const updated = await changeStatus(c, str(b.status, 'Statut', { max: 20 }), user, str(b.message, 'Commentaire', { max: 1000, optional: true }));
  return json({ case: { number: updated.number, status: updated.status } });
}, { auth: 1 });

route('POST', '/api/cases/:number/notes', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  const b = await readJson(req, 10000);
  const n = await addChild('notes', c.id, { author_id: user.id, body: str(b.body, 'Note', { max: 4000 }) });
  const note = { id: n.id, body: n.body, created_at: n.created_at };
  return json({ note }, 201);
}, { auth: 1 });

route('POST', '/api/cases/:number/accept', async ({ params, user }) => {
  const c = await getCase(params.number);
  if (!c || c.lawyer_id !== user.id) fail(404, 'Dossier introuvable.');
  if (c.lawyer_accepted !== null) fail(400, 'Vous avez déjà répondu pour ce dossier.');
  const next = c.status === 'attribue' ? 'en_cours' : c.status;
  await update('cases', c.id, { lawyer_accepted: true, status: next, updated_at: now() });
  await addEvent(c.id, { actor_id: user.id, type: 'accept', from_status: c.status, to_status: next, message: 'Prise en charge acceptée par l’avocat' });
  if (c.status === 'attribue') await notify('active', embeds.statusChange(c, 'attribue', 'en_cours', c.lawyer_name, displayName(user), 'Prise en charge acceptée'));
  return json({ ok: true });
}, { auth: 1 });

route('POST', '/api/cases/:number/refuse', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  if (!c || c.lawyer_id !== user.id) fail(404, 'Dossier introuvable.');
  if (c.lawyer_accepted === true) fail(400, 'Vous avez déjà accepté ce dossier. Demandez une réattribution à un responsable.');
  const b = await readJson(req, 5000);
  const reason = str(b.reason, 'Motif', { max: 500, optional: true });
  await update('cases', c.id, { lawyer_id: null, lawyer_accepted: null, status: 'attente', updated_at: now() });
  await addEvent(c.id, { actor_id: user.id, type: 'refuse', from_status: c.status, to_status: 'attente', message: `Prise en charge refusée${reason ? ' : ' + reason : ''}`, internal: true });
  await addEvent(c.id, { type: 'status', from_status: c.status, to_status: 'attente', message: 'Le dossier est en cours de réattribution' });
  await notify('admin', embeds.lawyerRefused(c, c.lawyer_name, reason));
  return json({ ok: true });
}, { auth: 1 });

route('POST', '/api/cases/:number/convocation', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  const b = await readJson(req, 5000);
  const r = await convoke(c, user, { date: str(b.date, 'Date', { max: 10 }), time: str(b.time, 'Heure', { max: 5 }), place: str(b.place, 'Lieu', { max: 200 }), reason: str(b.reason, 'Motif', { max: 800 }) });
  return json({ ok: true, ...r });
}, { auth: 1 });

route('POST', '/api/cases/:number/assign', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  if (!c) fail(404, 'Dossier introuvable.');
  const b = await readJson(req, 2000);
  const updated = await assignCase(c, int(b.lawyer_id, 'Avocat'), user);
  return json({ case: { number: updated.number, status: updated.status, lawyer_name: updated.lawyer_name } });
}, { auth: 2 });

// ── Contrats de travail joints au dossier (générés avec /contrat sur Discord)
async function caseContract(params, user, { manage = false } = {}) {
  const c = await getCase(params.number);
  const staff = c && canManageCase(user, c);
  if (!c || (manage ? !staff : (c.client_id !== user.id && !staff && !(await isCompanyRep(user, c))))) fail(404, 'Dossier introuvable.');
  return { c, staff };
}
route('GET', '/api/cases/:number/contracts/:id/pdf', async ({ params, user }) => {
  const { c } = await caseContract(params, user);
  const k = await getContract(int(params.id, 'id'));
  if (!k || k.case_id !== c.id) fail(404, 'Contrat introuvable.');
  return new Response(await contractPdf(k), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${k.ref}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}, { auth: 'user' });

route('POST', '/api/cases/:number/contracts', async ({ req, params, user }) => {
  const { c } = await caseContract(params, user, { manage: true });
  const b = await readJson(req, 2000);
  const k = await getContract(int(b.contract_id, 'Contrat'));
  if (!k) fail(404, 'Contrat introuvable.');
  if (k.case_id === c.id) fail(400, 'Ce contrat est déjà joint à ce dossier.');
  if (k.case_id) { const prev = await get('cases', k.case_id); if (prev) await detachFromCase(k, prev, user.id); }
  await attachToCase(k, c, user.id);
  return json({ ok: true }, 201);
}, { auth: 1 });

route('DELETE', '/api/cases/:number/contracts/:id', async ({ params, user }) => {
  const { c } = await caseContract(params, user, { manage: true });
  const k = await getContract(int(params.id, 'id'));
  if (!k || k.case_id !== c.id) fail(404, 'Contrat introuvable.');
  await detachFromCase(k, c, user.id);
  return json({ ok: true });
}, { auth: 1 });
