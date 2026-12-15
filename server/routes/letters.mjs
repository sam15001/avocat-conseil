// Rédaction libre (espace avocat) : documents composés section par section, enregistrés comme brouillons de l'avocat.
// Hors catalogue des modules : aucun prix, aucun circuit de signature, aucune trace dans les contrats.
// Privés à leur auteur ; la direction (rôle 3) les lit et les modifie.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now, nextId, children, addChild, updateChild, removeChild, putBlob, getBlob, delBlob } from '../store.mjs';
import { PIECE_NATURES, pieceFields, pieceContent, fileResponse } from '../pieces.mjs';
import { letterPdf, LETTER_KINDS } from '../letters.mjs';
import { canManageCase, isClosed } from '../services.mjs';

const MAX_SECTIONS = 40;
const who = user => user.rp_name || user.global_name || user.username;
const asList = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === 'object' ? Object.values(v) : [];

function clean(b) {
  const date = String(b.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) fail(400, 'Date du document invalide.');
  const sections = (Array.isArray(b.sections) ? b.sections : []).slice(0, MAX_SECTIONS + 1)
    .map((s, i) => ({ title: str(s?.title, `Titre de la section ${i + 1}`, { max: 140, optional: true }) || '', text: str(s?.text, `Détail de la section ${i + 1}`, { max: 6000, optional: true }) || '' }))
    .filter(s => s.title || s.text);
  if (sections.length > MAX_SECTIONS) fail(400, `${MAX_SECTIONS} sections au maximum.`);
  if (!sections.length && !b.intro) fail(400, 'Ajoutez au moins une section avec un titre ou un détail.');
  const kind = LETTER_KINDS.includes(b.kind) ? b.kind : 'Courrier';
  return {
    kind, title: str(b.title, 'Titre du document', { max: 140 }),
    object: str(b.object, 'Objet', { max: 300, optional: true }) || '',
    recipient: str(b.recipient, 'Destinataire', { max: 600, optional: true }) || '',
    place: str(b.place, 'Lieu', { max: 80, optional: true }) || '',
    date, case_number: (str(b.case_number, 'Dossier', { max: 30, optional: true }) || '').toUpperCase(),
    owner: /^[pc]\d{1,9}$/.test(String(b.owner || '')) ? String(b.owner) : '',
    links: linksOf(b),
    discord_channel: snowflake(b.discord_channel, 'Salon Discord'),
    discord_user: snowflake(b.discord_user, 'Identifiant Discord'),
    intro: str(b.intro, 'Introduction', { max: 4000, optional: true }) || '',
    sections,
    closing: str(b.closing, 'Formule de fin', { max: 2000, optional: true }) || '',
    signer: str(b.signer, 'Signataire', { max: 80, optional: true }) || '',
    signer_title: str(b.signer_title, 'Qualité du signataire', { max: 80, optional: true }) || 'Avocat'
  };
}
// Salon ou membre Discord (facultatifs) : identifiant, ou lien du salon collé tel quel
function snowflake(v, label) {
  const raw = String(v ?? '').trim(); if (!raw) return '';
  const id = (raw.match(/(\d{15,22})\/?$/) || [])[1];
  if (!id) fail(400, `${label} : 15 à 22 chiffres (clic droit › Copier l’identifiant).`);
  return id;
}
// Rattachements d'un document : plusieurs dossiers possibles (n° d'affaire AC-…, dossier client p<id> ou entreprise c<id>).
// Le premier est repris dans case_number / owner (compatibilité, affichage principal).
const LINK = v => /^[pc]\d{1,9}$/.test(v) || /^AC-[A-Z0-9-]{4,26}$/.test(v);
function linksOf(b) {
  const raw = Array.isArray(b.links) ? b.links : [b.case_number || b.owner || ''];
  return [...new Set(raw.map(v => String(v || '').trim()).map(v => /^[pc]\d+$/i.test(v) ? v.toLowerCase() : v.toUpperCase()).filter(LINK))].slice(0, 10);
}
export { piecesOf };
export const letterLinks = l => Array.isArray(l.links) ? l.links.filter(Boolean) : Object.values(l.links || {}).filter(Boolean).length ? Object.values(l.links) : [l.case_number || l.owner || ''].filter(Boolean);
const primary = links => { const f = links[0] || ''; return /^[pc]/.test(f) ? { case_number: '', owner: f } : { case_number: f, owner: '' }; };
async function checkLinks(links, user, before = []) {
  for (const v of links) if (!before.includes(v)) { if (/^[pc]/.test(v)) await checkOwner(v, user); else await checkCase(v, user); }
}
async function journalLinks(l, links, user, before = []) {
  const { addEvent } = await import('../store.mjs');
  const cases = await all('cases');
  for (const v of links) if (!before.includes(v) && !/^[pc]/.test(v)) { const k = cases.find(x => x.number === v); if (k) await addEvent(k.id, { actor_id: user.id, type: 'document', message: `Document de rédaction libre rattaché au dossier : ${l.ref} (${l.title})`, internal: true }); }
}
const view = (l, user, pieces = []) => ({ ...l, sections: asList(l.sections), links: letterLinks(l), mine: l.author_id === user.id, pieces });
// Pièces jointes au document (rangées sous letter_pieces/<id du document>), numérotées dans l'ordre d'ajout
const piecesOf = async id => (await children('letter_pieces', id)).sort((a, b) => (a.num || 0) - (b.num || 0))
  .map(p => ({ id: p.id, num: p.num, nature: p.nature || 'Autre', label: p.label || null, fact_date: p.fact_date || null, filename: p.filename, mime: p.mime, size: p.size, created_at: p.created_at }));
// Lecture : l'auteur, la direction, et l'avocat qui a le dossier auquel le document est rattaché (archives du client)
const canRead = (l, user, k = null) => !!l && (l.author_id === user.id || user.role >= 3 || (!!k && (k.lawyer_id === user.id || user.role >= 2)));
const caseOf = async l => { const nums = l ? letterLinks(l).filter(v => !/^[pc]/.test(v)) : []; return nums.length ? (await all('cases')).find(k => nums.includes(k.number)) || null : null; };
async function mine(id, user) {
  const l = await get('lawyer_letters', int(id, 'id'));
  let k = null;
  if (l && l.author_id !== user.id && user.role < 3) { const nums = letterLinks(l).filter(v => !/^[pc]/.test(v)); k = (await all('cases')).find(x => nums.includes(x.number) && (x.lawyer_id === user.id || user.role >= 2)) || null; }
  if (!canRead(l, user, k)) fail(404, 'Document introuvable.');
  return l;
}
const pdfResponse = (buf, name, download) => new Response(buf, { headers: { 'content-type': 'application/pdf',
  'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${name.replace(/[^\w.-]+/g, '_')}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });

// Lecture d'un courrier : auteur, direction, ou avocat d'un dossier auquel il est rattaché (responsable : tous les dossiers)
export function readableBy(user, cases) {
  return l => { if (!l) return false; if (l.author_id === user.id || user.role >= 3) return true;
    const nums = letterLinks(l).filter(v => !/^[pc]/.test(v));
    return cases.some(x => nums.includes(x.number) && (x.lawyer_id === user.id || user.role >= 2)); };
}
route('GET', '/api/lawyer/letters', async ({ user }) => {
  const ok = readableBy(user, await all('cases'));
  const list = (await all('lawyer_letters')).filter(ok)
    .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
  return json({ letters: await Promise.all(list.map(async l => view(l, user, await piecesOf(l.id)))), kinds: LETTER_KINDS, natures: PIECE_NATURES });
}, { auth: 1 });

route('POST', '/api/lawyer/letters', async ({ req, user }) => {
  const f = clean(await readJson(req, 300000));
  await checkLinks(f.links, user);
  Object.assign(f, primary(f.links));
  const t = now(), seq = await nextId('letter_ref');
  const l = await insert('lawyer_letters', { ...f, ref: `AC-RL-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, author_id: user.id, author: who(user), created_at: t, updated_at: t });
  await journalLinks(l, f.links, user);
  return json({ letter: view(l, user) }, 201);
}, { auth: 1 });

route('PUT', '/api/lawyer/letters/:id', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const f = clean(await readJson(req, 300000));
  const before = letterLinks(l);
  await checkLinks(f.links, user, before);
  Object.assign(f, primary(f.links));
  await update('lawyer_letters', l.id, { ...f, links: f.links.length ? f.links : null, updated_at: now(), updated_by: who(user) });
  await journalLinks(l, f.links, user, before);
  return json({ letter: view(await get('lawyer_letters', l.id), user, await piecesOf(l.id)) });
}, { auth: 1 });

route('DELETE', '/api/lawyer/letters/:id', async ({ params, user }) => {
  const l = await mine(params.id, user);
  for (const p of await children('letter_pieces', l.id)) await delBlob(`letter_pieces/${p.id}`);
  await removeChild('letter_pieces', l.id, '');
  await remove('lawyer_letters', l.id);
  return json({ ok: true });
}, { auth: 1 });

// Aperçu du document tel qu'il est à l'écran (sans l'enregistrer)
route('POST', '/api/lawyer/letters/preview', async ({ req }) => {
  const b = await readJson(req, 300000);
  const f = clean(b);
  return pdfResponse(await letterPdf({ ...f, ref: str(b.ref, 'Référence', { max: 30, optional: true }) || 'BROUILLON' }), f.title, false);
}, { auth: 1 });

// PDF complet : le document, la liste des pièces, puis les pièces en annexe (images, PDF, textes).
// Téléchargement : limité par la taille d'envoi de Vercel. Impression GTA : chaque page part en image séparée, la limite est plus large.
async function fullLetterPdf(l, user, budget = 3.2 * 1024 * 1024) {
  const pieces = await piecesOf(l.id), annexes = [];
  for (const p of pieces) {
    const ok = ['image/png', 'image/jpeg', 'application/pdf', 'text/plain'].includes(p.mime) && p.size <= budget;
    if (ok) { budget -= p.size; const data = await getBlob(`letter_pieces/${p.id}`); if (data) { annexes.push({ ...p, data: Buffer.from(data, 'base64') }); continue; } }
    annexes.push({ ...p, data: null });
  }
  return letterPdf({ ...view(l, user || { id: 0 }, pieces), annexes });
}
const PRINT_BUDGET = 12 * 1024 * 1024;
route('GET', '/api/lawyer/letters/:id/pdf', async ({ params, user, url }) => {
  const l = await mine(params.id, user);
  return pdfResponse(await fullLetterPdf(l, user), `${l.ref} ${l.title}`, url?.searchParams?.get('download') === '1');
}, { auth: 1 });

// ── Pièces jointes au document
route('POST', '/api/lawyer/letters/:id/pieces', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const b = await readJson(req, 6 * 1024 * 1024);
  const piece = pieceFields(b), { filename, mime, data } = pieceContent(b, piece);
  const list = await children('letter_pieces', l.id);
  if (list.length >= 40) fail(400, '40 pièces au maximum par document.');
  const num = list.reduce((m, p) => Math.max(m, p.num || 0), 0) + 1;
  const meta = await addChild('letter_pieces', l.id, { ...piece, num, filename, mime, size: data.length, uploader_id: user.id });
  await putBlob(`letter_pieces/${meta.id}`, data.toString('base64'));
  await update('lawyer_letters', l.id, { updated_at: now() });
  return json({ piece: { id: meta.id, num } }, 201);
}, { auth: 1 });
route('GET', '/api/lawyer/letters/:id/pieces/:pid', async ({ params, user, query }) => {
  const l = await mine(params.id, user);
  const p = (await children('letter_pieces', l.id)).find(x => x.id === int(params.pid, 'pièce'));
  const data = p && await getBlob(`letter_pieces/${p.id}`);
  if (!data) fail(404, 'Pièce introuvable.');
  return fileResponse(Buffer.from(data, 'base64'), p.mime, p.filename, query.get('inline') === '1');
}, { auth: 1 });
route('PATCH', '/api/lawyer/letters/:id/pieces/:pid', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const p = (await children('letter_pieces', l.id)).find(x => x.id === int(params.pid, 'pièce'));
  if (!p) fail(404, 'Pièce introuvable.');
  await updateChild('letter_pieces', l.id, p.id, pieceFields(await readJson(req, 10000), true));
  await update('lawyer_letters', l.id, { updated_at: now() });
  return json({ ok: true });
}, { auth: 1 });
route('DELETE', '/api/lawyer/letters/:id/pieces/:pid', async ({ params, user }) => {
  const l = await mine(params.id, user);
  const p = (await children('letter_pieces', l.id)).find(x => x.id === int(params.pid, 'pièce'));
  if (!p) fail(404, 'Pièce introuvable.');
  await removeChild('letter_pieces', l.id, p.id);
  await delBlob(`letter_pieces/${p.id}`);
  await update('lawyer_letters', l.id, { updated_at: now() });
  return json({ ok: true });
}, { auth: 1 });

// ── Archives documentaires : une ligne par document de rédaction libre lisible par cet utilisateur
export async function letterArchiveRows(user, KN, U) {
  const rows = [];
  for (const l of await all('lawyer_letters')) {
    const links = letterLinks(l);
    const targets = [];
    for (const v of links.length ? links : ['']) {
      const k = v && !/^[pc]/.test(v) ? KN.get(v) || null : null;
      const o = v && /^[pc]/.test(v) ? await ownerOf(v) : null;
      targets.push({ v, k, o });
    }
    const label = t => t.k ? `${t.k.number}` : t.o ? t.o.name : 'Archive générale';
    for (const t of targets) {
      if (!canRead(l, user, t.k) && !(t.o && user.role >= 2)) continue;
      const u = t.k ? U.get(t.k.client_id) : null;
      rows.push({ id: `L${l.id}`, letter_id: l.id, ref: l.ref, title: `${l.kind || 'Document'} — ${l.title}`, family: 'libre', category: 'Rédaction libre',
        party: String(l.recipient || '').split('\n')[0].slice(0, 80) || null, state: 'libre', state_label: 'Rédaction libre', author: l.author || null,
        created_at: l.created_at, updated_at: l.updated_at || l.created_at, version: 1, archived: !!l.archived_at, pdf: `/api/lawyer/letters/${l.id}/pdf`,
        case_number: t.k?.number || (t.v && !/^[pc]/.test(t.v) ? t.v : null), case_title: t.k?.title || null, case_client: t.k ? (t.k.company || (u ? u.rp_name || u.global_name || u.username : null)) : t.o?.name || null,
        client_file: !!t.o, owner: t.o?.key || null, links, also: targets.filter(x => x !== t && x.v).map(label), _case: t.k, _owner: t.o });
    }
  }
  return rows;
}
route('POST', '/api/lawyer/letters/:id/archive', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const b = await readJson(req).catch(() => ({}));
  await update('lawyer_letters', l.id, { archived_at: b.archived === false ? null : now() });
  return json({ ok: true });
}, { auth: 1 });
// Impression en jeu : une image par page, comme les contrats
route('POST', '/api/lawyer/letters/:id/print', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const b = await readJson(req).catch(() => ({}));
  const { newPrintToken, versionOf, pageCount } = await import('../print-pages.mjs');
  let token = l.print_token;
  if (!token || b.reset) { token = newPrintToken(); await update('lawyer_letters', l.id, { print_token: token }); }
  const cur = { ...l, print_token: token }, v = versionOf(cur);
  const n = await pageCount(`L${l.id}.${v}`, () => fullLetterPdf(l, user, PRINT_BUDGET));
  const { SITE_URL } = await import('../config.mjs');
  return json({ ref: l.ref, title: `${l.kind || 'Document'} — ${l.title}`, version: v, pages: Array.from({ length: n }, (_, i) => `${SITE_URL() || ''}/api/print/${token}.${v}/${i + 1}.png`) });
}, { auth: 1 });
export async function letterForPrint(token) {
  const l = (await all('lawyer_letters')).find(x => x.print_token === token);
  return l ? { key: `L${l.id}`, item: l, pdf: () => fullLetterPdf(l, null, PRINT_BUDGET) } : null;
}

// ── Dossiers auxquels cet utilisateur peut rattacher un document (avocat : les siens ; responsable et direction : tous)
route('GET', '/api/lawyer/case-options', async ({ user }) => {
  const [cases, users] = await Promise.all([all('cases'), all('users')]);
  const U = new Map(users.map(u => [u.id, u]));
  const list = cases.filter(k => canManageCase(user, k) && k.status !== 'refuse')
    .sort((a, b) => (isClosed(a.status) - isClosed(b.status)) || String(b.number).localeCompare(String(a.number)))
    .map(k => { const u = U.get(k.client_id); return { number: k.number, title: k.title, client: k.company || (u ? u.rp_name || u.global_name || u.username : ''), closed: isClosed(k.status), owner: k.company_id ? `c${k.company_id}` : `p${k.client_id}` }; });
  // Dossiers clients (le client lui-même, sans affaire précise) : les clients et entreprises suivis par l'avocat ; tous pour la direction
  const { listCompanies } = await import('../companies.mjs');
  const cos = (await listCompanies()).filter(c => !c.internal);
  const mineIds = new Set(cases.filter(k => canManageCase(user, k)).map(k => k.client_id));
  const clients = users.filter(u => (u.role ?? 0) < 1 && (user.role >= 2 || u.referent_lawyer_id === user.id || mineIds.has(u.id)))
    .map(u => ({ key: `p${u.id}`, name: u.rp_name || u.global_name || u.username, kind: 'particulier' }))
    .concat(cos.filter(c => user.role >= 2 || cases.some(k => k.company_id === c.id && canManageCase(user, k))).map(c => ({ key: `c${c.id}`, name: c.name, kind: 'entreprise' })))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
  return json({ cases: list, clients });
}, { auth: 1 });
async function ownerOf(key) {
  if (!key) return null;
  const id = Number(key.slice(1));
  if (key[0] === 'p') { const u = await get('users', id); return u ? { key, kind: 'particulier', name: u.rp_name || u.global_name || u.username } : null; }
  const { getCompany } = await import('../companies.mjs'); const c = await getCompany(id);
  return c && !c.internal ? { key, kind: 'entreprise', name: c.name } : null;
}
async function checkOwner(key, user) {
  if (!key) return null;
  const o = await ownerOf(key);
  if (!o) fail(400, 'Client introuvable.');
  if (user.role < 2) {
    const cases = await all('cases'), id = Number(key.slice(1));
    const ok = key[0] === 'p' ? ((await get('users', id))?.referent_lawyer_id === user.id || cases.some(k => k.client_id === id && canManageCase(user, k)))
      : cases.some(k => k.company_id === id && canManageCase(user, k));
    if (!ok) fail(403, `Le dossier de ${o.name} n’est pas suivi par vous.`);
  }
  return o;
}
async function checkCase(number, user) {
  if (!number) return null;
  const k = (await all('cases')).find(x => x.number === number);
  if (!k) fail(400, `Dossier ${number} introuvable.`);
  if (!canManageCase(user, k)) fail(403, `Le dossier ${number} ne vous est pas confié.`);
  return k;
}
// Rattacher (ou détacher) un document de rédaction libre à un dossier, depuis les archives
route('PUT', '/api/lawyer/letters/:id/case', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const links = linksOf(await readJson(req));
  const before = letterLinks(l);
  await checkLinks(links, user, before);
  await update('lawyer_letters', l.id, { ...primary(links), links: links.length ? links : null, updated_at: now(), updated_by: who(user) });
  await journalLinks(l, links, user, before);
  const first = links[0] || '';
  const o = /^[pc]/.test(first) ? await ownerOf(first) : null;
  return json({ ok: true, links, case_number: o ? null : first || null, owner: o?.key || null, owner_name: o?.name || null });
}, { auth: 1 });

// ── Envoyer le document sur Discord : PDF dans le salon et/ou en message privé.
// Sans salon ni identifiant saisis : ceux du client du premier dossier rattaché (salon espace client, compte Discord).
route('POST', '/api/lawyer/letters/:id/send', async ({ params, user }) => {
  const l = await mine(params.id, user);
  let channel = l.discord_channel || '', member = l.discord_user || '', from = null;
  if (!channel && !member) {
    const first = letterLinks(l)[0] || '';
    let u = null, co = null;
    if (/^p\d+$/.test(first)) u = await get('users', Number(first.slice(1)));
    else if (/^c\d+$/.test(first)) { const { getCompany } = await import('../companies.mjs'); co = await getCompany(Number(first.slice(1))); }
    else if (first) { const k = (await all('cases')).find(x => x.number === first); if (k?.company_id) { const { getCompany } = await import('../companies.mjs'); co = await getCompany(k.company_id); } else if (k) u = await get('users', k.client_id); }
    if (u) { channel = u.channel_id || ''; member = /^\d{15,22}$/.test(u.discord_id || '') ? u.discord_id : ''; from = u.rp_name || u.global_name || u.username; }
    if (co) { channel = co.channel_id || ''; from = co.name; }
  }
  if (!channel && !member) fail(400, 'Indiquez un salon Discord ou un identifiant Discord, ou rattachez le document à un client qui a un salon.');
  const { sendFile, dmFile } = await import('../discord.mjs');
  const pdf = await letterPdf({ ...view(l, user), annexes: [] });
  const name = `${l.ref}.pdf`;
  const embed = { color: 0xB08D57, title: `${l.kind || 'Document'} — ${l.title}`, description: `${l.object ? `**Objet :** ${l.object}\n` : ''}Document du cabinet **Dominion Law Firm**, référence **${l.ref}**.\nAuthenticité vérifiable sur le site, page « Vérifier un acte ».`, footer: { text: 'Dominion Law Firm - Avocat & Conseil' } };
  const res = {};
  if (channel) res.channel = await sendFile(channel, { embeds: [embed] }, name, pdf);
  // En message privé, la copie dans le salon espace client est automatique : on évite le doublon si ce salon vient d'être servi
  if (member) res.member = await dmFile(member, { embeds: [embed] }, name, pdf);
  const okC = res.channel ? !!res.channel.ok : null, okM = res.member ? !!(res.member.ok ?? res.member.id) : null;
  const log = [...(Array.isArray(l.sent) ? l.sent : Object.values(l.sent || {})), { at: now(), by: who(user), channel: channel || null, member: member || null, ok_channel: okC, ok_member: okM }].slice(-20);
  await update('lawyer_letters', l.id, { sent: log });
  const { channelFailure } = await import('../company-channel.mjs');
  return json({ channel: channel ? { id: channel, ok: okC, reason: okC ? null : channelFailure(res.channel) } : null, member: member ? { id: member, ok: okM } : null, from });
}, { auth: 1 });
