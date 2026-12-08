// Rédaction libre (espace avocat) : documents composés section par section, enregistrés comme brouillons de l'avocat.
// Hors catalogue des modules : aucun prix, aucun circuit de signature, aucune trace dans les contrats.
// Privés à leur auteur ; la direction (rôle 3) les lit et les modifie.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now, nextId } from '../store.mjs';
import { letterPdf, LETTER_KINDS } from '../letters.mjs';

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
    intro: str(b.intro, 'Introduction', { max: 4000, optional: true }) || '',
    sections,
    closing: str(b.closing, 'Formule de fin', { max: 2000, optional: true }) || '',
    signer: str(b.signer, 'Signataire', { max: 80, optional: true }) || '',
    signer_title: str(b.signer_title, 'Qualité du signataire', { max: 80, optional: true }) || 'Avocat'
  };
}
const view = (l, user) => ({ ...l, sections: asList(l.sections), mine: l.author_id === user.id });
const canRead = (l, user) => !!l && (l.author_id === user.id || user.role >= 3);
async function mine(id, user) {
  const l = await get('lawyer_letters', int(id, 'id'));
  if (!canRead(l, user)) fail(404, 'Document introuvable.');
  return l;
}
const pdfResponse = (buf, name, download) => new Response(buf, { headers: { 'content-type': 'application/pdf',
  'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${name.replace(/[^\w.-]+/g, '_')}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });

route('GET', '/api/lawyer/letters', async ({ user }) => {
  const list = (await all('lawyer_letters')).filter(l => canRead(l, user))
    .sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)));
  return json({ letters: list.map(l => view(l, user)), kinds: LETTER_KINDS });
}, { auth: 1 });

route('POST', '/api/lawyer/letters', async ({ req, user }) => {
  const f = clean(await readJson(req, 300000));
  const t = now(), seq = await nextId('letter_ref');
  const l = await insert('lawyer_letters', { ...f, ref: `AC-RL-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, author_id: user.id, author: who(user), created_at: t, updated_at: t });
  return json({ letter: view(l, user) }, 201);
}, { auth: 1 });

route('PUT', '/api/lawyer/letters/:id', async ({ req, params, user }) => {
  const l = await mine(params.id, user);
  const f = clean(await readJson(req, 300000));
  await update('lawyer_letters', l.id, { ...f, updated_at: now(), updated_by: who(user) });
  return json({ letter: view(await get('lawyer_letters', l.id), user) });
}, { auth: 1 });

route('DELETE', '/api/lawyer/letters/:id', async ({ params, user }) => {
  const l = await mine(params.id, user);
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
  return pdfResponse(await letterPdf(view(l, user)), `${l.ref} ${l.title}`, url?.searchParams?.get('download') === '1');
}, { auth: 1 });
