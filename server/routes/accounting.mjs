// Comptabilité : honoraires encaissés sur les dossiers, dépenses, commissions des avocats, part des associés.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, remove, rtdb, addEvent, now } from '../store.mjs';
import { getCase, canManageCase, displayName } from '../services.mjs';
import { ledger, weekReport, weekOf, shiftWeek, weekLabel, comptaConfig, brief } from '../accounting.mjs';

// Montant saisi « 2.500.000 », « 2 500 000 $ » ou « 2500000 »
const money = (v, label = 'Montant') => {
  const n = Number(String(v ?? '').replace(/[\s.$]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000_000) fail(400, `${label} : un montant en $ supérieur à 0.`);
  return Math.round(n);
};
const okWeek = w => (/^\d{4}-\d{2}-\d{2}$/.test(w || '') ? weekOf(`${w}T13:00:00Z`) : weekOf());
const who = u => u.rp_name || displayName(u);

// ── Direction et responsables : rapport d'une semaine, avec la semaine précédente et l'historique
route('GET', '/api/admin/compta', async ({ query }) => {
  const [lg, cfg] = await Promise.all([ledger(), comptaConfig()]);
  const week = okWeek(query.get('week')), current = weekOf();
  const report = weekReport(lg, cfg, week);
  const history = Array.from({ length: 8 }, (_, i) => brief(weekReport(lg, cfg, shiftWeek(week, -7 + i))));
  const lawyers = lg.lawyers.filter(l => l.active !== false).map(l => {
    const u = lg.U.get(l.user_id) || {}, own = cfg.lawyers[l.user_id] || {};
    return { id: l.user_id, name: l.display_name, partner: Math.max(u.site_role || 0, u.discord_role || 0) >= 3, rate_fees: own.rate_fees ?? null, rate_subs: own.rate_subs ?? null };
  });
  return json({ report, prev: brief(weekReport(lg, cfg, shiftWeek(week, -1))), history, current, is_current: week === current,
    next: week < current ? shiftWeek(week, 1) : null, previous: shiftWeek(week, -1), config: cfg, lawyers });
}, { auth: 2 });

// Réglages : taux de commission (cabinet et par avocat), taux d'impôt, réserve — direction uniquement
route('PUT', '/api/admin/compta/config', async ({ req }) => {
  const b = await readJson(req);
  const rate = (v, label, nullable = false) => {
    if ((v === null || v === '' || v === undefined) && nullable) return null;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 100) fail(400, `${label} : un pourcentage entre 0 et 100.`);
    return Math.round(n * 100) / 100;
  };
  const cfg = { rate_fees: rate(b.rate_fees, 'Commission sur honoraires'), rate_subs: rate(b.rate_subs, 'Commission sur abonnements'),
    is_rate: rate(b.is_rate, 'Taux d’impôt', true), reserve: rate(b.reserve, 'Réserve du cabinet'), lawyers: {} };
  for (const [id, r] of Object.entries(b.lawyers || {})) {
    if (!(await get('lawyers', int(id, 'Avocat')))) continue;
    const o = { rate_fees: rate(r?.rate_fees, 'Commission sur honoraires', true), rate_subs: rate(r?.rate_subs, 'Commission sur abonnements', true) };
    if (o.rate_fees != null || o.rate_subs != null) cfg.lawyers[id] = o;
  }
  await rtdb.put('meta/compta', cfg);
  return json({ ok: true, config: cfg });
}, { auth: 3 });

// Dépenses du cabinet (loyer, achats, frais de procédure…)
route('POST', '/api/admin/compta/expenses', async ({ req, user }) => {
  const b = await readJson(req);
  const row = await insert('expenses', { label: str(b.label, 'Libellé', { max: 120 }), category: str(b.category, 'Catégorie', { optional: true, max: 40 }) || 'Autre',
    amount: money(b.amount), at: b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? new Date(`${b.date}T14:00:00Z`).toISOString() : now(), created_by: user.id, created_by_name: who(user), created_at: now() });
  return json({ ok: true, id: row.id }, 201);
}, { auth: 2 });
route('DELETE', '/api/admin/compta/expenses/:id', async ({ params }) => {
  if (!(await get('expenses', int(params.id, 'id')))) fail(404, 'Dépense introuvable.');
  await remove('expenses', int(params.id, 'id'));
  return json({ ok: true });
}, { auth: 2 });

// Commission versée à un avocat pour une semaine close (montant figé au moment du versement)
route('POST', '/api/admin/compta/payouts', async ({ req, user }) => {
  const b = await readJson(req), week = okWeek(b.week), id = int(b.lawyer_id, 'Avocat');
  if (week === weekOf()) fail(400, 'La semaine n’est pas close : les commissions se versent après le dimanche 12 h.');
  const [lg, cfg] = await Promise.all([ledger(), comptaConfig()]);
  const line = weekReport(lg, cfg, week).lawyers.find(l => l.id === id);
  if (!line || line.commission <= 0) fail(400, 'Aucune commission à verser pour cet avocat cette semaine.');
  if (line.paid) fail(409, `Commission déjà versée par ${line.paid.by}.`);
  await insert('payouts', { week, lawyer_id: id, amount: line.commission, paid_by: who(user), paid_by_id: user.id, paid_at: now() });
  return json({ ok: true, amount: line.commission });
}, { auth: 2 });
route('DELETE', '/api/admin/compta/payouts', async ({ query }) => {
  const week = okWeek(query.get('week')), id = int(query.get('lawyer_id'), 'Avocat');
  const p = (await all('payouts')).find(x => x.week === week && x.lawyer_id === id);
  if (!p) fail(404, 'Versement introuvable.');
  await remove('payouts', p.id);
  return json({ ok: true });
}, { auth: 2 });

// ── Honoraires encaissés sur un dossier (avocat du dossier, responsables, direction)
async function staffCase(number, user) {
  const c = await getCase(number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  return c;
}
export const feeView = f => ({ id: f.id, at: f.at, amount: Number(f.amount), label: f.label, lawyer_id: f.lawyer_id, lawyer_name: f.lawyer_name, by: f.created_by_name, week: weekOf(f.at) });
export const feesOfCase = async caseId => (await all('fees')).filter(f => f.case_id === caseId).sort((a, b) => b.at.localeCompare(a.at)).map(feeView);

route('POST', '/api/cases/:number/fees', async ({ req, params, user }) => {
  const c = await staffCase(params.number, user), b = await readJson(req);
  const amount = money(b.amount, 'Honoraires');
  const lawyer_id = c.lawyer_id || user.id;
  const lawyer = await get('lawyers', lawyer_id);
  const row = await insert('fees', { case_id: c.id, case_number: c.number, case_title: c.title, lawyer_id, lawyer_name: lawyer?.display_name || who(user),
    amount, label: str(b.label, 'Objet', { optional: true, max: 120 }) || 'Honoraires', at: now(), created_by: user.id, created_by_name: who(user), created_at: now() });
  await addEvent(c.id, { actor_id: user.id, type: 'note', internal: true, message: `Honoraires encaissés : ${amount.toLocaleString('de-DE')} $ (${row.label})` });
  return json({ ok: true, fee: feeView(row) }, 201);
}, { auth: 1 });

// Une saisie se corrige pendant sa semaine (auteur) ; ensuite, responsables et direction seulement
route('DELETE', '/api/cases/:number/fees/:id', async ({ params, user }) => {
  const c = await staffCase(params.number, user), f = await get('fees', int(params.id, 'id'));
  if (!f || f.case_id !== c.id) fail(404, 'Encaissement introuvable.');
  if (user.role < 2 && (f.created_by !== user.id || weekOf(f.at) !== weekOf())) fail(403, 'Semaine close : demandez à un responsable de corriger cet encaissement.');
  await remove('fees', f.id);
  await addEvent(c.id, { actor_id: user.id, type: 'note', internal: true, message: `Encaissement annulé : ${Number(f.amount).toLocaleString('de-DE')} $ (${f.label})` });
  return json({ ok: true });
}, { auth: 1 });

// ── Espace avocat : ma rémunération (semaine en cours et précédente)
route('GET', '/api/lawyer/compta', async ({ user }) => {
  const [lg, cfg] = await Promise.all([ledger(), comptaConfig()]);
  const mine = w => {
    const r = weekReport(lg, cfg, w), line = r.lawyers.find(l => l.id === user.id) || null;
    return { week: w, label: r.label, line, fees: r.entries.fees.filter(f => lg.fees.find(x => x.id === f.id)?.lawyer_id === user.id),
      subs: lg.subs.filter(s => s.week === w && s.lawyer_id === user.id).map(s => ({ at: s.at, amount: s.amount, label: s.label })),
      partner_share: r.partners.find(p => p.id === user.id)?.share ?? null };
  };
  const w = weekOf();
  return json({ current: mine(w), previous: mine(shiftWeek(w, -1)) });
}, { auth: 1 });

export { weekLabel };
