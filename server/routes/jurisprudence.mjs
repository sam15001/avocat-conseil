// Jurisprudence de la Cour de District : base des jugements publiés (DOJ), pour situer la sanction
// probable d'un client d'après les décisions rendues pour les mêmes infractions.
// Deux sources : shared/jurisprudence.json (alimenté chaque matin par la veille LégiFrat, lecture seule)
// et les jugements ajoutés à la main par les avocats (Firebase, table jurisprudence).
import fs from 'node:fs';
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now } from '../store.mjs';

export const PROCEDURES = {
  audience: 'Audience de jugement',
  plaider_coupable: 'Homologation de plaider-coupable',
  plaider_coupable_exceptionnel: 'Plaider-coupable exceptionnel',
  condamnation_extraordinaire: 'Condamnation extraordinaire',
  autre: 'Autre procédure'
};
export const VERDICTS = { condamnation: 'Condamnation', relaxe: 'Relaxe / acquittement', partiel: 'Condamnation partielle (relaxe sur certains chefs)', autre: 'Autre' };
const UNITS = ['ans', 'mois', 'jours', 'heures', 'minutes'];

function readFile(url) {
  try { const v = JSON.parse(fs.readFileSync(url, 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; }
}
const clean = j => j && j.ref && Array.isArray(j.charges);
export function publishedJudgments() {
  const list = readFile(new URL('../../shared/jurisprudence.json', import.meta.url));
  if (process.env.VERCEL_EMULATE) list.push(...readFile(new URL('../../tests/fixtures/jurisprudence.json', import.meta.url)));
  return list.filter(clean).map(j => ({ ...j, source: 'veille', editable: false }));
}

// « CP 310-1 — Refus d'obtempérer » / « 310-1 Refus d'obtempérer » / « CP 310-1 »
export function parseCharge(line) {
  const t = String(line || '').trim().replace(/^art(icle)?\.?\s*/i, ''); if (!t) return null;
  const m = t.match(/^(?:([A-Za-zÀ-ÿ]{2,6})\.?\s+)?(?:art(?:icle)?\.?\s*)?(\d{2,4}(?:-\d{1,3})*)\s*(?:[—–:-]\s*|\s+)?(.*)$/);
  if (!m) fail(400, `Infraction illisible : « ${t} ». Écrivez par exemple « CP 310-1 — Refus d'obtempérer ».`);
  return { code: (m[1] || 'CP').toUpperCase(), article: m[2], label: (m[3] || '').trim().slice(0, 120) || null };
}
function readBody(b) {
  const procedure = PROCEDURES[b.procedure] ? b.procedure : fail(400, 'Choisissez la procédure.');
  const verdict = VERDICTS[b.verdict] ? b.verdict : fail(400, 'Choisissez le verdict.');
  const lines = Array.isArray(b.charges) ? b.charges : String(b.charges || '').split('\n');
  const charges = lines.map(x => typeof x === 'object' && x ? parseCharge(`${x.code || ''} ${x.article || ''} ${x.label || ''}`) : parseCharge(x)).filter(Boolean);
  if (!charges.length) fail(400, 'Indiquez au moins une infraction (article du Code pénal).');
  const money = v => (v === '' || v == null ? null : int(String(v).replace(/[\s.$]/g, ''), 'Amende'));
  const pv = b.prison_value === '' || b.prison_value == null ? null : Number(String(b.prison_value).replace(',', '.'));
  if (pv != null && !(pv >= 0)) fail(400, 'Durée de détention invalide.');
  const unit = UNITS.includes(b.prison_unit) ? b.prison_unit : 'ans';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : fail(400, 'Date du jugement invalide.');
  return {
    ref: str(b.ref, 'Référence', { max: 40 }).toUpperCase(), date, court: 'Cour de District', procedure, procedure_label: PROCEDURES[procedure],
    judge: str(b.judge, 'Juge', { optional: true, max: 80 }), defendant: str(b.defendant, 'Prévenu', { optional: true, max: 80 }),
    charges, verdict, fine: money(b.fine), prison: pv != null ? { value: pv, unit } : null,
    other: str(b.other, 'Autres peines', { optional: true, max: 600 }), motifs: str(b.motifs, 'Motifs', { optional: true, max: 4000 }),
    appeal_until: /^\d{4}-\d{2}-\d{2}$/.test(b.appeal_until || '') ? b.appeal_until : null,
    url: b.url ? (/^https?:\/\//.test(b.url) ? String(b.url).slice(0, 300) : fail(400, 'Lien invalide.')) : null,
    case_number: str(b.case_number, 'Dossier', { optional: true, max: 30 })
  };
}
const by = u => u.rp_name || u.global_name || u.username || 'Avocat';
const canChange = (j, user) => j.added_by_id === user.id || user.role >= 3;

route('GET', '/api/lawyer/jurisprudence', async ({ user }) => {
  const manual = (await all('jurisprudence')).filter(clean).map(j => ({ ...j, id: `m${j.id}`, mid: j.id, source: 'manuel', editable: canChange(j, user) }));
  const pub = publishedJudgments();
  // Un jugement saisi à la main puis publié par la veille : on garde la version publiée
  const seen = new Set(pub.map(j => `${j.ref}|${j.date}`));
  const items = [...pub, ...manual.filter(j => !seen.has(`${j.ref}|${j.date}`))].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.ref).localeCompare(String(a.ref)));
  return json({ procedures: PROCEDURES, verdicts: VERDICTS, units: UNITS, items });
}, { auth: 1 });

route('POST', '/api/lawyer/jurisprudence', async ({ req, user }) => {
  const data = readBody(await readJson(req, 20000));
  if ((await all('jurisprudence')).some(j => j.ref === data.ref && j.date === data.date) || publishedJudgments().some(j => j.ref === data.ref && j.date === data.date))
    fail(409, `Le jugement ${data.ref} du ${data.date} est déjà dans la base.`);
  const j = await insert('jurisprudence', { ...data, added_by_id: user.id, added_by: by(user), created_at: now() });
  return json({ item: j }, 201);
}, { auth: 1 });

route('PUT', '/api/lawyer/jurisprudence/:id', async ({ req, params, user }) => {
  const j = await get('jurisprudence', int(params.id, 'id'));
  if (!j) fail(404, 'Jugement introuvable (les jugements relevés par la veille ne se modifient pas).');
  if (!canChange(j, user)) fail(403, 'Seul l’avocat qui l’a ajouté ou la direction peut le modifier.');
  const data = readBody(await readJson(req, 20000));
  await update('jurisprudence', j.id, { ...data, updated_at: now(), updated_by: by(user) });
  return json({ ok: true });
}, { auth: 1 });

route('DELETE', '/api/lawyer/jurisprudence/:id', async ({ params, user }) => {
  const j = await get('jurisprudence', int(params.id, 'id'));
  if (!j) fail(404, 'Jugement introuvable.');
  if (!canChange(j, user)) fail(403, 'Seul l’avocat qui l’a ajouté ou la direction peut le supprimer.');
  await remove('jurisprudence', j.id);
  return json({ ok: true });
}, { auth: 1 });
