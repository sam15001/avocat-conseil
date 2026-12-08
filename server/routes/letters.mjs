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
    intro: str(b.intro, 'Introduction', { max: 4000, optional: true }) || '',
    sections,
    closing: str(b.closing, 'Formule de fin', { max: 2000, optional: true }) || '',
    signer: str(b.signer, 'Signataire', { max: 80, optional: true }) || '',
    signer_title: str(b.signer_title, 'Qualité du signataire', { max: 80, optional: true }) || 'Avocat'
  };
}
const view = (l, user, pieces = []) => ({ ...l, sections: asList(l.sections), mine: l.author_id === user.id, pieces });
// Pièces jointes au document (rangées sous letter_pieces/<id du document>), numérotées dans l'ordre d'ajout
const piecesOf = async id => (await children('letter_pieces', id)).sort((a, b) => (a.num || 0) - (b.num || 0))
  .map(p => ({ id: p.id, num: p.num, nature: p.nature || 'Autre', label: p.label || null, fact_date: p.fact_date || null, filename: p.filename, mime: p.mime, size: p.size, created_at: p.created_at }));
// Lecture : l'auteur, la direction, et l'avocat qui a le dossier auquel le document est rattaché (archives du client)
const canRead = (l, user, k = null) => !!l && (l.author_id === user.id || user.role >= 3 || (!!k && (k.lawyer_id === user.id || user.role >= 2)));
const caseOf = async l => l?.case_number ? (await all('cases')).find(k => k.number === l.case_number) || null : null;
async function mine(id, user) {
  const l = await get('lawyer_letters', int(id, 'id'));
  if (!canRead(l, user, l && l.author_id !== user.id && user.role < 3 ? await caseOf(l) : null)) fail(404, 'Document introuvable.');
  return l;
}
const pdfResponse = (buf, name, download) => new Response(buf, { headers: { 'content-type': 'application/pdf',
  'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${name.replace(/[^\w.-]+/g, '_')}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });

route('GET', '/api/lawyer/letters', async ({ user }) => {
  const list = (await all('lawyer_letters')).filter(l => canRead(l, user))
    .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
  return json({ letters: await Promise.all(list.map(async l => view(l, user, await piecesOf(l.id)))), kinds: LETTER_KINDS, natures: PIECE_NATURES });
}, { auth: 1 });

route('POST', '/api/lawyer/letters', async ({ req, user }) => {
  const f = clean(await readJson(req, 300000));
  await checkCase(f.case_number, user);
  if (f.case_number) f.owner = ''; else await checkOwner(f.owner, user);
  const t = now(), seq = await nextId('letter_ref');
  const l = await insert('lawyer_letters', { ...f, ref: `AC-RL-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, author_id: user.id, author: who(user), created_at: t, updated_at: t });
  return json({ letter: view(l, user) }, 201);
}, { auth: 1 });

route('PUT', '/api/lawyer/letters/:id', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const f = clean(await readJson(req, 300000));
  if (f.case_number !== (l.case_number || '')) await checkCase(f.case_number, user);
  if (f.case_number) f.owner = ''; else if (f.owner !== (l.owner || '')) await checkOwner(f.owner, user);
  await update('lawyer_letters', l.id, { ...f, updated_at: now(), updated_by: who(user) });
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

route('GET', '/api/lawyer/letters/:id/pdf', async ({ params, user, url }) => {
  const l = await mine(params.id, user);
  const pieces = await piecesOf(l.id);
  // Les pièces (images, PDF, textes) sont ajoutées en annexe tant que l'ensemble reste sous la limite d'envoi de Vercel
  let budget = 3.2 * 1024 * 1024;
  const annexes = [];
  for (const p of pieces) {
    const ok = ['image/png', 'image/jpeg', 'application/pdf', 'text/plain'].includes(p.mime) && p.size <= budget;
    if (ok) { budget -= p.size; const data = await getBlob(`letter_pieces/${p.id}`); if (data) { annexes.push({ ...p, data: Buffer.from(data, 'base64') }); continue; } }
    annexes.push({ ...p, data: null });
  }
  return pdfResponse(await letterPdf({ ...view(l, user, pieces), annexes }), `${l.ref} ${l.title}`, url?.searchParams?.get('download') === '1');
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
  return json({ ok: true });
}, { auth: 1 });
route('DELETE', '/api/lawyer/letters/:id/pieces/:pid', async ({ params, user }) => {
  const l = await mine(params.id, user);
  const p = (await children('letter_pieces', l.id)).find(x => x.id === int(params.pid, 'pièce'));
  if (!p) fail(404, 'Pièce introuvable.');
  await removeChild('letter_pieces', l.id, p.id);
  await delBlob(`letter_pieces/${p.id}`);
  return json({ ok: true });
}, { auth: 1 });

// ── Archives documentaires : une ligne par document de rédaction libre lisible par cet utilisateur
export async function letterArchiveRows(user, KN, U) {
  const rows = [];
  for (const l of await all('lawyer_letters')) {
    const k = l.case_number ? KN.get(l.case_number) || null : null;
    const o = !k && l.owner ? await ownerOf(l.owner) : null;
    if (!canRead(l, user, k) && !(o && user.role >= 2)) continue;
    const u = k ? U.get(k.client_id) : null;
    rows.push({ id: `L${l.id}`, letter_id: l.id, ref: l.ref, title: `${l.kind || 'Document'} — ${l.title}`, family: 'libre', category: 'Rédaction libre',
      party: String(l.recipient || '').split('\n')[0].slice(0, 80) || null, state: 'libre', state_label: 'Rédaction libre', author: l.author || null,
      created_at: l.created_at, updated_at: l.updated_at || l.created_at, version: 1, archived: !!l.archived_at, pdf: `/api/lawyer/letters/${l.id}/pdf`,
      case_number: k?.number || l.case_number || null, case_title: k?.title || null, case_client: k ? (k.company || (u ? u.rp_name || u.global_name || u.username : null)) : o?.name || null, client_file: !!o, owner: l.owner || null, _case: k, _owner: o });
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
  const n = await pageCount(`L${l.id}.${v}`, () => letterPdf({ ...view(l, user), annexes: [] }));
  const { SITE_URL } = await import('../config.mjs');
  return json({ ref: l.ref, title: `${l.kind || 'Document'} — ${l.title}`, version: v, pages: Array.from({ length: n }, (_, i) => `${SITE_URL() || ''}/api/print/${token}.${v}/${i + 1}.png`) });
}, { auth: 1 });
export async function letterForPrint(token) {
  const l = (await all('lawyer_letters')).find(x => x.print_token === token);
  return l ? { key: `L${l.id}`, item: l, pdf: () => letterPdf({ ...l, sections: asList(l.sections), annexes: [] }) } : null;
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
  const body = await readJson(req);
  const raw = String(body.case_number || '').trim();
  const ownerKey = /^[pc]\d{1,9}$/.test(raw) ? raw : /^[pc]\d{1,9}$/.test(String(body.owner || '')) ? String(body.owner) : '';
  const number = ownerKey ? '' : raw.toUpperCase();
  const k = await checkCase(number, user);
  const o = await checkOwner(ownerKey, user);
  await update('lawyer_letters', l.id, { case_number: number || '', owner: ownerKey || '', updated_at: now(), updated_by: who(user) });
  if (o) return json({ ok: true, case_number: null, owner: o.key, owner_name: o.name });
  if (k) { const { addEvent } = await import('../store.mjs'); await addEvent(k.id, { actor_id: user.id, type: 'document', message: `Document de rédaction libre rattaché au dossier : ${l.ref} (${l.title})`, internal: true }); }
  return json({ ok: true, case_number: number || null });
}, { auth: 1 });
