// Comptabilité : honoraires encaissés sur les dossiers, dépenses, commissions des avocats, part des associés.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, remove, rtdb, addEvent, now, putBlob, getBlob, delBlob } from '../store.mjs';
import { getCase, canManageCase, displayName } from '../services.mjs';
import { ledger, weekReport, weekOf, shiftWeek, weekLabel, comptaConfig, brief, OFFICIAL_BRACKETS, treasury, isClosedWeek, canClose } from '../accounting.mjs';
import { notify } from '../discord.mjs';

// Montant saisi « 2.500.000 », « 2 500 000 $ » ou « 2500000 »
const money = (v, label = 'Montant') => {
  const n = Number(String(v ?? '').replace(/[\s.$]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000_000) fail(400, `${label} : un montant en $ supérieur à 0.`);
  return Math.round(n);
};
const okWeek = w => (/^\d{4}-\d{2}-\d{2}$/.test(w || '') ? weekOf(`${w}T13:00:00Z`) : weekOf());
const who = u => u.rp_name || displayName(u);

// ── Direction et responsables : rapport d'une semaine, avec la semaine précédente et l'historique
route('GET', '/api/admin/compta', async ({ query, user }) => {
  const [lg, cfg] = await Promise.all([ledger(), comptaConfig()]);
  const week = okWeek(query.get('week')), current = weekOf();
  const report = weekReport(lg, cfg, week);
  const history = Array.from({ length: 8 }, (_, i) => brief(weekReport(lg, cfg, shiftWeek(week, -7 + i))));
  const lawyers = lg.lawyers.filter(l => l.active !== false).map(l => {
    const u = lg.U.get(l.user_id) || {}, own = cfg.lawyers[l.user_id] || {};
    return { id: l.user_id, name: l.display_name, partner: Math.max(u.site_role || 0, u.discord_role || 0) >= 3, rate_fees: own.rate_fees ?? null, rate_subs: own.rate_subs ?? null, fixe: own.fixe ?? null };
  });
  return json({ report, can_close: canClose(cfg, user), treasury: treasury(lg, cfg, week), prev: brief(weekReport(lg, cfg, shiftWeek(week, -1))), history, current, is_current: week === current,
    next: week < current ? shiftWeek(week, 1) : null, previous: shiftWeek(week, -1), config: cfg, official: OFFICIAL_BRACKETS, lawyers });
}, { auth: 2 });

// Réglages : commissions (cabinet et par avocat), salaire fixe, réserve, barème de l'impôt — direction uniquement
route('PUT', '/api/admin/compta/config', async ({ req }) => {
  const b = await readJson(req, 40000), old = await comptaConfig();
  const rate = (v, label, nullable = false) => {
    if ((v === null || v === '' || v === undefined) && nullable) return null;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 100) fail(400, `${label} : un pourcentage entre 0 et 100.`);
    return Math.round(n * 100) / 100;
  };
  const amt = (v, label) => { if (v === null || v === '' || v === undefined) return null; const n = Number(String(v).replace(/[\s.$]/g, '')); if (!Number.isFinite(n) || n < 0 || n > 1e9) fail(400, `${label} : montant invalide.`); return Math.round(n); };
  // Barème : null = barème officiel (art. 220-2) ; sinon tranches contiguës, de 0 à « au-delà »
  let brackets = old.brackets ?? null;
  if (b.brackets !== undefined) {
    if (b.brackets === null) brackets = null;
    else {
      const rows = (Array.isArray(b.brackets) ? b.brackets : []).map((x, i) => ({ from: amt(x.from, `Tranche ${i + 1} (de)`) ?? 0, to: amt(x.to, `Tranche ${i + 1} (à)`), rate: rate(x.rate, `Tranche ${i + 1} (taux)`) }));
      if (!rows.length) fail(400, 'Le barème doit avoir au moins une tranche.');
      rows.sort((x, y) => x.from - y.from);
      if (rows[0].from !== 0) fail(400, 'La première tranche commence à 0 $.');
      rows.forEach((r, i) => { if (i < rows.length - 1 && r.to !== rows[i + 1].from) fail(400, `Tranche ${i + 1} : elle doit finir là où commence la suivante (${rows[i + 1].from} $).`); });
      if (rows.at(-1).to != null) fail(400, 'La dernière tranche doit rester ouverte (champ « à » vide = au-delà).');
      brackets = rows;
    }
  }
  const cfg = { ...old, rate_fees: b.rate_fees !== undefined ? rate(b.rate_fees, 'Commission sur honoraires') : old.rate_fees, rate_subs: b.rate_subs !== undefined ? rate(b.rate_subs, 'Commission sur abonnements') : old.rate_subs,
    reserve: b.reserve !== undefined ? rate(b.reserve, 'Réserve du cabinet') : old.reserve, brackets,
    spread_from: b.spread_from !== undefined ? (b.spread_from ? (/^\d{4}-\d{2}-\d{2}$/.test(String(b.spread_from)) ? weekOf(`${b.spread_from}T14:00:00Z`) : fail(400, 'Étalement : date invalide.')) : null) : (old.spread_from ?? null),
    exempt_first_week: b.exempt_first_week !== undefined ? b.exempt_first_week !== false : old.exempt_first_week !== false,
    closer_ids: Array.isArray(b.closer_ids) ? [...new Set(b.closer_ids.map(Number).filter(Number.isInteger))] : (old.closer_ids || []),
    capital: b.capital !== undefined ? (amt(b.capital, 'Base financière') ?? 0) : (old.capital ?? 800000), lawyers: b.lawyers ? {} : old.lawyers };
  delete cfg.is_rate;
  for (const [id, r] of Object.entries(b.lawyers || {})) {
    if (!(await get('lawyers', int(id, 'Avocat')))) continue;
    const o = { rate_fees: rate(r?.rate_fees, 'Commission sur honoraires', true), rate_subs: rate(r?.rate_subs, 'Commission sur abonnements', true), fixe: amt(r?.fixe, 'Salaire fixe') };
    if (o.rate_fees != null || o.rate_subs != null || o.fixe) cfg.lawyers[id] = o;
  }
  await rtdb.put('meta/compta', cfg);
  return json({ ok: true, config: cfg });
}, { auth: 3 });

// Déclaration de la semaine : ajustement IRS (±5 points, art. 220-6) et solde bancaire de fin de semaine
route('PUT', '/api/admin/compta/week', async ({ req }) => {
  const b = await readJson(req), week = okWeek(b.week), cfg = await comptaConfig();
  if (isClosedWeek(cfg, week)) fail(409, 'Semaine clôturée : rouvrez-la pour modifier la déclaration.');
  const adj = Number(b.adj || 0);
  if (!Number.isInteger(adj) || adj < -5 || adj > 5) fail(400, 'L’ajustement IRS va de −5 à +5 points (art. 220-6).');
  const bank = b.bank === '' || b.bank == null ? null : Math.round(Number(String(b.bank).replace(/[\s.$]/g, '')));
  if (bank != null && !Number.isFinite(bank)) fail(400, 'Solde bancaire invalide.');
  await rtdb.put(`meta/compta/weeks/${week}`, { ...(cfg.weeks?.[week] || {}), adj, bank, updated_at: now() });
  return json({ ok: true });
}, { auth: 2 });

// Clôture de la semaine (comme PDM Management) : chiffres, paies et primes figés ; réservée à la direction (ou aux membres choisis)
route('POST', '/api/admin/compta/close', async ({ req, user }) => {
  const b = await readJson(req), week = okWeek(b.week);
  const [lg, cfg] = await Promise.all([ledger(), comptaConfig()]);
  if (!canClose(cfg, user)) fail(403, 'Seul le membre de la direction désigné dans les réglages peut clôturer ou rouvrir la semaine.');
  const meta = cfg.weeks?.[week] || {};
  if (b.action === 'reopen') {
    if (!meta.closed) fail(400, 'Cette semaine n’est pas clôturée.');
    if (lg.payouts.some(p => p.week === week)) fail(409, 'Des paies ont déjà été versées sur cette semaine : annulez d’abord les versements.');
    const { closed, ...rest } = meta;
    await rtdb.put(`meta/compta/weeks/${week}`, { ...rest, reopened_at: now(), reopened_by: who(user) });
    return json({ ok: true, closed: false });
  }
  if (meta.closed) fail(409, `Semaine déjà clôturée par ${meta.closed.by}.`);
  if (week >= weekOf()) fail(400, 'La semaine est encore en cours : elle se clôture après le dimanche 12 h.');
  const report = weekReport(lg, cfg, week);
  const frozen = JSON.parse(JSON.stringify({ ...report, lawyers: report.lawyers.map(({ paid, ...l }) => l) }));
  await rtdb.put(`meta/compta/weeks/${week}`, { ...meta, closed: { at: now(), by: who(user), by_id: user.id, report: frozen } });
  const D = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`;
  await notify('admin', { title: `🔒 Semaine ${report.number} clôturée`, description: [`Par ${who(user)} — ${report.label}`, '',
    `**Chiffre d’affaires :** ${D(report.revenue.total)}`, `**Dépenses :** ${D(report.expenses_total)}`, `**Impôt (barème) :** ${D(report.tax)}`,
    `**Paies :** ${D(report.payroll)}`, `**${report.net >= 0 ? 'Bénéfice net' : 'Perte nette'} :** ${D(report.net)}`, '',
    ...report.lawyers.filter(l => l.total).map(l => `${l.name} : **${D(l.total)}**`)].join('\n').slice(0, 3900) }).catch(() => null);
  return json({ ok: true, closed: true });
}, { auth: 3 });

// Primes : montant + motif obligatoire (justificatif, art. 220-3)
route('POST', '/api/admin/compta/primes', async ({ req, user }) => {
  const b = await readJson(req), week = okWeek(b.week), id = int(b.lawyer_id, 'Avocat');
  if (isClosedWeek(await comptaConfig(), week)) fail(409, 'Semaine clôturée : les primes sont figées.');
  if (!(await get('lawyers', id))) fail(404, 'Avocat introuvable.');
  const row = await insert('primes', { week, lawyer_id: id, amount: money(b.amount, 'Prime'), motif: str(b.motif, 'Motif de la prime (justificatif, art. 220-3)', { min: 3, max: 120 }), created_by: user.id, created_by_name: who(user), created_at: now() });
  return json({ ok: true, id: row.id }, 201);
}, { auth: 2 });
route('DELETE', '/api/admin/compta/primes/:id', async ({ params }) => {
  const pr = await get('primes', int(params.id, 'id'));
  if (!pr) fail(404, 'Prime introuvable.');
  if (isClosedWeek(await comptaConfig(), pr.week)) fail(409, 'Semaine clôturée : les primes sont figées.');
  await remove('primes', int(params.id, 'id'));
  return json({ ok: true });
}, { auth: 2 });

// Dépenses du cabinet (loyer, achats, frais de procédure…)
route('POST', '/api/admin/compta/expenses', async ({ req, user }) => {
  const b = await readJson(req);
  if (b.date && isClosedWeek(await comptaConfig(), weekOf(`${b.date}T14:00:00Z`))) fail(409, 'Semaine clôturée : rouvrez-la pour ajouter une dépense.');
  const row = await insert('expenses', { label: str(b.label, 'Libellé', { max: 120 }), category: str(b.category, 'Catégorie', { optional: true, max: 40 }) || 'Autre',
    proof: str(b.proof, 'Justificatif', { optional: true, max: 120 }) || null, amount: money(b.amount), at: b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? new Date(`${b.date}T14:00:00Z`).toISOString() : now(), created_by: user.id, created_by_name: who(user), created_at: now() });
  return json({ ok: true, id: row.id }, 201);
}, { auth: 2 });
route('DELETE', '/api/admin/compta/expenses/:id', async ({ params }) => {
  const ex = await get('expenses', int(params.id, 'id'));
  if (!ex) fail(404, 'Dépense introuvable.');
  if (isClosedWeek(await comptaConfig(), weekOf(ex.at))) fail(409, 'Semaine clôturée : rouvrez-la pour supprimer cette dépense.');
  await remove('expenses', int(params.id, 'id'));
  return json({ ok: true });
}, { auth: 2 });

// Paie versée à un avocat, ou part versée (ou laissée au cabinet) par un associé, pour une semaine close (montant figé)
route('POST', '/api/admin/compta/payouts', async ({ req, user }) => {
  const b = await readJson(req), week = okWeek(b.week), id = int(b.lawyer_id, 'Avocat'), kind = b.kind === 'partner' ? 'partner' : 'paie';
  const [lg, cfg] = await Promise.all([ledger(), comptaConfig()]);
  if (!isClosedWeek(cfg, week)) fail(400, 'Clôturez d’abord la semaine : les paies se versent sur les chiffres figés.');
  const r = weekReport(lg, cfg, week);
  if (kind === 'partner') {
    const x = r.partners.find(p => p.id === id);
    if (!x || x.share <= 0) fail(400, 'Aucune part d’associé à verser à cette personne cette semaine.');
    if (x.paid) fail(409, x.paid.status === 'waived' ? `Part déjà laissée au cabinet (${x.paid.by}).` : `Part déjà versée par ${x.paid.by}.`);
    const status = b.status === 'waived' ? 'waived' : 'paid';
    await insert('payouts', { week, lawyer_id: id, kind, status, amount: x.share, paid_by: who(user), paid_by_id: user.id, paid_at: b.paid_at && /^\d{4}-\d{2}-\d{2}$/.test(b.paid_at) ? `${b.paid_at}T12:00:00.000Z` : now() });
    return json({ ok: true, amount: x.share, status });
  }
  const line = r.lawyers.find(l => l.id === id);
  if (!line || line.total <= 0) fail(400, 'Rien à verser à cet avocat cette semaine.');
  if (line.paid) fail(409, `Paie déjà versée par ${line.paid.by}.`);
  await insert('payouts', { week, lawyer_id: id, kind, amount: line.total, paid_by: who(user), paid_by_id: user.id, paid_at: b.paid_at && /^\d{4}-\d{2}-\d{2}$/.test(b.paid_at) ? `${b.paid_at}T12:00:00.000Z` : now() });
  return json({ ok: true, amount: line.total });
}, { auth: 2 });
route('DELETE', '/api/admin/compta/payouts', async ({ query }) => {
  const week = okWeek(query.get('week')), id = int(query.get('lawyer_id'), 'Avocat'), partner = query.get('kind') === 'partner';
  const p = (await all('payouts')).find(x => x.week === week && x.lawyer_id === id && (x.kind === 'partner') === partner);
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
  if (isClosedWeek(await comptaConfig(), weekOf(f.at))) fail(409, 'Semaine clôturée : cet encaissement est figé dans la comptabilité.');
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
      partner_share: r.partners.find(p => p.id === user.id)?.share ?? null, partner_paid: r.partners.find(p => p.id === user.id)?.paid || null, closed: !!r.closed,
      // Associé : vue du résultat du cabinet, d'où vient sa part
      ...(user.role >= 3 ? { cabinet: { revenue: r.revenue.total, subs: r.revenue.subs, fees: r.revenue.fees, expenses: r.expenses_total, tax: r.tax, exempt: !!r.exempt, payroll: r.payroll, reserve: r.reserve, net: r.net, partners: r.partners.length } } : {}) };
  };
  const w = weekOf();
  return json({ current: mine(w), previous: mine(shiftWeek(w, -1)) });
}, { auth: 1 });

export { weekLabel };

// ── Pro bono : défense rémunérée par le DOJ (50.000 $ par défaut), sans client ni dossier — saisie rapide par l'avocat
export const PRO_BONO_DEFAULT = 50000;
// Date de l'encaissement (pro bono, honoraires déclarés) : aujourd'hui par défaut. Un avocat ne peut dater que dans la semaine
// fiscale en cours ; un responsable ou la direction peut antidater dans une semaine non clôturée. Jamais dans le futur.
async function paidAt(date, user) {
  if (!date) return now();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || isNaN(Date.parse(`${date}T12:00:00Z`))) fail(400, 'Date invalide.');
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  if (date > today) fail(400, 'La date ne peut pas être dans le futur.');
  if (date === today) return now();
  const at = new Date(`${date}T12:00:00Z`).toISOString(), w = weekOf(at);
  if (isClosedWeek(await comptaConfig(), w)) fail(409, 'Cette semaine est clôturée : impossible d’y ajouter un encaissement.');
  if (user.role < 2 && w !== weekOf()) fail(403, 'Vous pouvez seulement dater dans la semaine en cours. Pour une semaine passée, demandez à un responsable.');
  return at;
}
route('GET', '/api/lawyer/pro-bono', async ({ user }) => {
  const mine = (await all('fees')).filter(f => f.pro_bono && (f.lawyer_id === user.id || user.role >= 2)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
  return json({ default_amount: PRO_BONO_DEFAULT, week: weekOf(), entries: mine.map(f => ({ ...feeView(f), mine: f.lawyer_id === user.id })) });
}, { auth: 1 });
route('POST', '/api/lawyer/pro-bono', async ({ req, user }) => {
  const b = await readJson(req);
  const amount = b.amount == null || b.amount === '' ? PRO_BONO_DEFAULT : money(b.amount, 'Montant');
  const lawyer = (await all('lawyers')).find(l => l.user_id === user.id);
  const detail = str(b.label, 'Objet', { optional: true, max: 100 });
  const row = await insert('fees', { case_id: null, case_number: null, case_title: null, pro_bono: true, lawyer_id: user.id, lawyer_name: lawyer?.display_name || who(user),
    amount, label: `Pro bono — rémunération DOJ${detail ? ` · ${detail}` : ''}`, at: await paidAt(b.date, user), created_by: user.id, created_by_name: who(user), created_at: now() });
  return json({ ok: true, fee: feeView(row) }, 201);
}, { auth: 1 });
route('DELETE', '/api/lawyer/pro-bono/:id', async ({ params, user }) => {
  const f = await get('fees', int(params.id, 'id'));
  if (!f || !f.pro_bono) fail(404, 'Saisie introuvable.');
  if (isClosedWeek(await comptaConfig(), weekOf(f.at))) fail(409, 'Semaine clôturée : cette saisie est figée dans la comptabilité.');
  if (user.role < 2 && (f.created_by !== user.id || weekOf(f.at) !== weekOf())) fail(403, 'Semaine close : demandez à un responsable de corriger cette saisie.');
  await remove('fees', f.id);
  return json({ ok: true });
}, { auth: 1 });

// ── Honoraires déclarés depuis l'espace avocat, avec la photo de la facture (preuve) : écrits aussitôt en comptabilité.
// Rattachés à un dossier de l'avocat, ou à un client hors dossier. La direction voit la preuve dans la Comptabilité.
const feeRow = f => ({ ...feeView(f), case_number: f.case_number || null, client: f.client || null, pro_bono: !!f.pro_bono, proof: !!f.proof_mime });
route('GET', '/api/lawyer/fees', async ({ user }) => {
  const [fees, cases] = await Promise.all([all('fees'), all('cases')]);
  const mine = fees.filter(f => f.lawyer_id === user.id || f.created_by === user.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30).map(feeRow);
  const myCases = cases.filter(c => c.lawyer_id === user.id || (user.role >= 2 && c.status !== 'refuse')).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 60)
    .map(c => ({ number: c.number, title: c.title, client: c.client_display || c.client_name || c.company || '' }));
  return json({ fees: mine, cases: myCases, week: weekOf() });
}, { auth: 1 });
route('POST', '/api/lawyer/fees', async ({ req, user }) => {
  const b = await readJson(req, 6 * 1024 * 1024);
  const { cleanPhotoUpload } = await import('./lawyer.mjs');
  // Facture obligatoire pour les avocats ; facultative pour la direction
  if (!b.proof && user.role < 3) fail(400, 'Joignez la photo de la facture : elle sert de preuve en comptabilité.');
  const img = b.proof ? cleanPhotoUpload(b.proof, 4 * 1024 * 1024) : null;
  const amount = money(b.amount, 'Honoraires');
  const c = b.case_number ? await getCase(String(b.case_number)) : null;
  if (b.case_number && (!c || !canManageCase(user, c))) fail(404, 'Dossier introuvable.');
  const client = c ? null : str(b.client, 'Client', { min: 2, max: 80 });
  const lawyer_id = c?.lawyer_id || user.id, lawyer = await get('lawyers', lawyer_id) || (await all('lawyers')).find(l => l.user_id === lawyer_id);
  const row = await insert('fees', { case_id: c?.id || null, case_number: c?.number || null, case_title: c?.title || null, client, lawyer_id, lawyer_name: lawyer?.display_name || who(user),
    amount, label: str(b.label, 'Objet', { optional: true, max: 120 }) || (client ? `Honoraires — ${client}` : 'Honoraires'), proof_mime: img?.mime || null, declared: true,
    at: await paidAt(b.date, user), created_by: user.id, created_by_name: who(user), created_at: now() });
  if (img) await putBlob(`fee_proofs/${row.id}`, img.data.toString('base64'));
  if (c) await addEvent(c.id, { actor_id: user.id, type: 'note', internal: true, message: `Honoraires encaissés : ${amount.toLocaleString('de-DE')} $ (${row.label})${img ? ', facture jointe' : ''}` });
  return json({ ok: true, fee: feeRow(row) }, 201);
}, { auth: 1 });
route('GET', '/api/fees/:id/proof', async ({ params, user }) => {
  const f = await get('fees', int(params.id, 'id'));
  if (!f || !f.proof_mime || (user.role < 2 && f.lawyer_id !== user.id && f.created_by !== user.id)) fail(404, 'Preuve introuvable.');
  const data = await getBlob(`fee_proofs/${f.id}`);
  if (!data) fail(404, 'Preuve introuvable.');
  return new Response(Buffer.from(data, 'base64'), { headers: { 'content-type': f.proof_mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}, { auth: 1 });
route('DELETE', '/api/lawyer/fees/:id', async ({ params, user }) => {
  const f = await get('fees', int(params.id, 'id'));
  if (!f || f.pro_bono || (user.role < 2 && f.created_by !== user.id)) fail(404, 'Encaissement introuvable.');
  if (isClosedWeek(await comptaConfig(), weekOf(f.at))) fail(409, 'Semaine clôturée : cet encaissement est figé dans la comptabilité.');
  if (user.role < 2 && weekOf(f.at) !== weekOf()) fail(403, 'Semaine close : demandez à un responsable de corriger cet encaissement.');
  await remove('fees', f.id);
  if (f.proof_mime) await delBlob(`fee_proofs/${f.id}`).catch(() => null);
  if (f.case_id) await addEvent(f.case_id, { actor_id: user.id, type: 'note', internal: true, message: `Encaissement annulé : ${Number(f.amount).toLocaleString('de-DE')} $ (${f.label})` });
  return json({ ok: true });
}, { auth: 1 });
