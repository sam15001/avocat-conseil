// Comptabilité du cabinet — même modèle que PDM Management (Code général des impôts de Fratworld, legifrat.fr) :
// semaine du dimanche 12 h au dimanche 12 h ; CA = honoraires encaissés + abonnements validés ;
// bénéfice imposable = CA − dépenses hors salaires (art. 220-1, 220-5) ; impôt au barème progressif (art. 220-2), ajustable ±5 pts (art. 220-6),
// aucun impôt en cas de déficit (art. 220-1) ; reste pour les paies (art. 220-4) − commissions − salaires fixes − primes = bénéfice ou perte nette.
// Un bénéfice net positif est ensuite réparti : réserve du cabinet, puis part des associés.
import { all, rtdb } from './store.mjs';
import { displayName } from './services.mjs';

// Barème officiel de l'impôt sur les sociétés (art. 220-2), le même que celui de PDM Management
export const OFFICIAL_BRACKETS = [{ from: 0, to: 250000, rate: 20 }, { from: 250000, to: 1000000, rate: 25 }, { from: 1000000, to: 5000000, rate: 30 }, { from: 5000000, to: 10000000, rate: 35 }, { from: 10000000, to: null, rate: 40 }];
export const COMPTA_DEFAULTS = { capital: 800000, rate_fees: 40, rate_subs: 15, reserve: 20, brackets: null, lawyers: {}, weeks: {}, exempt_first_week: true, spread_from: '2026-12-06', spread_until: '2026-12-27' };
export const bracketsOf = cfg => (Array.isArray(cfg.brackets) && cfg.brackets.length ? cfg.brackets : OFFICIAL_BRACKETS);
export function taxOn(base, brackets, adj = 0) {
  if (base <= 0) return 0;
  let t = 0;
  for (const b of brackets) { const hi = b.to == null ? Infinity : b.to; if (base > b.from) t += (Math.min(base, hi) - b.from) * Math.min(100, Math.max(0, b.rate + adj)) / 100; }
  return Math.round(t);
}
// Numéro de semaine (ISO) : celui du lundi qui suit l'ouverture du dimanche midi
export const weekNumber = w => { const d = new Date(`${w}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 4); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return Math.ceil(((d - y) / 864e5 + 1) / 7); };
export async function comptaConfig() {
  const v = (await rtdb.get('meta/compta')) || {};
  return { ...COMPTA_DEFAULTS, ...v, lawyers: v.lawyers || {}, weeks: v.weeks || {} };
}

// ── Semaines (heure de Paris)
const TZ = 'Europe/Paris';
const parts = d => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' })
  .formatToParts(d).map(p => [p.type, p.value]));
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const addDays = (ymd, n) => { const t = new Date(`${ymd}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
// Clé d'une semaine : date (AAAA-MM-JJ) du dimanche où elle s'ouvre à midi
export function weekOf(date = new Date()) {
  const p = parts(new Date(date)), ymd = `${p.year}-${p.month}-${p.day}`, dow = DOW[p.weekday], h = +p.hour;
  return addDays(ymd, dow === 0 ? (h >= 12 ? 0 : -7) : -dow);
}
export const shiftWeek = (w, n) => addDays(w, 7 * n);
const short = ymd => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const weekLabel = w => `du dim. ${short(w)} 12 h au dim. ${short(shiftWeek(w, 1))} 12 h`;

const pct = (n, r) => Math.round((Number(n) || 0) * (Number(r) || 0) / 100);

// Lignes de recettes et de dépenses, avec la semaine de chacune
export async function ledger() {
  const cfg = await comptaConfig(), spreadFrom = cfg.spread_from || null, spreadUntil = cfg.spread_until === undefined ? COMPTA_DEFAULTS.spread_until : cfg.spread_until;
  const [fees, expenses, payments, cases, companies, users, lawyers, payouts, primes] = await Promise.all(
    ['fees', 'expenses', 'payments', 'cases', 'companies', 'users', 'lawyers', 'payouts', 'primes'].map(t => all(t)));
  const U = new Map(users.map(u => [u.id, u])), L = new Map(lawyers.map(l => [l.user_id, l]));
  const name = id => L.get(id)?.display_name || displayName(U.get(id)) || 'Cabinet';
  // Abonnement : crédité à l'avocat qui l'a souscrit (activé lui-même, ou validé le paiement du client).
  // Ancienne ligne sans cette information : avocat du dossier « Service documentaire » de l'entreprise, sinon référent du client
  const coByName = new Map(companies.map(c => [String(c.name).toLowerCase(), c]));
  const docsLawyer = new Map(cases.filter(c => c.docs_company_id && c.lawyer_id).map(c => [c.docs_company_id, c.lawyer_id]));
  // Un abonnement est compté (et rémunéré) sur chaque semaine qu'il couvre : 1 semaine en Standard, 3 en Premium.
  // Le montant est réparti à parts égales, le reste éventuel sur la première semaine. Un acte payé à l'unité compte en une fois.
  // Avant la semaine de départ de l'étalement (réglage spread_from), un abonnement compte en entier sur la semaine où il est validé.
  // Étalement arrêté à partir de la semaine du 27/12/2026 (spread_until) : un abonnement validé depuis compte en entier sur sa semaine
  // (impôt sur l'encaissement). Ceux validés avant gardent leurs parts restantes, leur première part étant figée dans une semaine clôturée.
  const subs = payments.filter(p => p.status === 'valide' && Number(p.amount) > 0).flatMap(p => {
    const co = p.company ? coByName.get(String(p.company).toLowerCase()) : null;
    const lawyer_id = (p.decided_by_id && L.has(Number(p.decided_by_id)) ? Number(p.decided_by_id) : null) || (co && docsLawyer.get(co.id)) || U.get(p.user_id)?.referent_lawyer_id || null;
    const at = p.decided_at || p.created_at, total = Number(p.amount), w0 = weekOf(at);
    const n = p.solo || (spreadFrom && w0 < spreadFrom) || (spreadUntil && w0 >= spreadUntil) ? 1 : (p.period === '3semaines' ? 3 : 1);
    const part = Math.floor(total / n), first = total - part * (n - 1);
    return Array.from({ length: n }, (_, i) => ({ id: n > 1 ? `${p.id}-${i + 1}` : p.id, payment_id: p.id, kind: 'abonnement', at: i ? `${shiftWeek(w0, i)}T12:00:00.000Z` : at, week: shiftWeek(w0, i),
      amount: i ? part : first, lawyer_id, label: `${p.company || p.user_name || 'Client'} — abonnement${n > 1 ? ` (semaine ${i + 1}/${n})` : ''}` }));
  });
  const fee = fees.map(f => ({ ...f, kind: 'honoraires', week: weekOf(f.at), amount: Number(f.amount) }));
  const exp = expenses.map(e => ({ ...e, week: weekOf(e.at), amount: Number(e.amount) }));
  // Première semaine d'activité du cabinet (première recette ou dépense enregistrée)
  const first_week = [...fee, ...subs, ...exp].map(r => r.week).filter(Boolean).sort()[0] || null;
  return { fees: fee, subs, expenses: exp, payouts, primes, users, lawyers, U, L, name, first_week };
}

// Rapport d'une semaine
export function weekReport(lg, cfg, week) {
  // Semaine clôturée : chiffres figés au moment de la clôture (seul l'état des versements reste vivant)
  const snap = cfg.weeks?.[week]?.closed;
  if (snap?.report) {
    const r = snap.report;
    return { ...r, closed: { at: snap.at, by: snap.by }, lawyers: (r.lawyers || []).map(l => { const paid = lg.payouts.find(p => p.week === week && p.lawyer_id === l.id && p.kind !== 'partner');
      return { ...l, primes: l.primes || [], paid: paid ? { amount: paid.amount, by: paid.paid_by, at: paid.paid_at } : null }; }), partners: withPartnerPaid(lg, week, r.partners || []), alerts: r.alerts || [], entries: r.entries || { fees: [], subs: [], expenses: [] } };
  }
  return liveReport(lg, cfg, week);
}
export const isClosedWeek = (cfg, week) => !!cfg.weeks?.[week]?.closed;
// Part d'associé : versée, laissée au cabinet (non prise), ou encore à verser
function withPartnerPaid(lg, week, partners) {
  return partners.map(x => { const p = lg.payouts.find(y => y.week === week && y.lawyer_id === x.id && y.kind === 'partner');
    return { ...x, paid: p ? { amount: p.amount, by: p.paid_by, at: p.paid_at, status: p.status || 'paid' } : null }; });
}
// Qui peut clôturer : les membres choisis dans les réglages, sinon toute la direction
export const canClose = (cfg, user) => user.role >= 3 && (!(cfg.closer_ids || []).length || cfg.closer_ids.map(Number).includes(user.id));
function liveReport(lg, cfg, week) {
  const inW = r => r.week === week;
  const fees = lg.fees.filter(inW), subs = lg.subs.filter(inW), expenses = lg.expenses.filter(inW), primes = lg.primes.filter(p => p.week === week);
  const sum = a => a.reduce((t, r) => t + Number(r.amount || 0), 0);
  const revenue = { fees: sum(fees), subs: sum(subs) }; revenue.total = revenue.fees + revenue.subs;
  const expenses_total = sum(expenses), before_tax = revenue.total - expenses_total;           // bénéfice imposable (art. 220-1)
  const meta = cfg.weeks?.[week] || {}, adj = Math.max(-5, Math.min(5, Number(meta.adj) || 0));
  // Exonération de la première semaine d'activité (réglage de la direction, activé par défaut)
  const exempt = cfg.exempt_first_week !== false && lg.first_week === week;
  const brackets = bracketsOf(cfg), tax = exempt ? 0 : taxOn(before_tax, brackets, adj), after_tax = before_tax - tax;   // reste pour les paies (art. 220-4)
  const roleOf = id => { const u = lg.U.get(id); return Math.max(u?.site_role || 0, u?.discord_role || 0); };
  // Associés (direction) : pas de commission par défaut, ils se partagent le bénéfice net
  // Salaire fixe : seulement pour une semaine où le cabinet a eu une activité (comme PDM : semaine saisie)
  const active = fees.length + subs.length + expenses.length + primes.length > 0 || lg.payouts.some(p => p.week === week);
  const rates = id => {
    const own = cfg.lawyers?.[id] || {}, partner = roleOf(id) >= 3;
    return { rate_fees: own.rate_fees ?? (partner ? 0 : cfg.rate_fees), rate_subs: own.rate_subs ?? (partner ? 0 : cfg.rate_subs), fixe: active ? Number(own.fixe) || 0 : 0, partner };
  };
  const ids = new Set([...lg.lawyers.filter(l => l.active !== false).map(l => l.user_id), ...fees.map(f => f.lawyer_id), ...subs.map(s => s.lawyer_id), ...primes.map(p => p.lawyer_id)].filter(x => x != null));
  const lawyers = [...ids].map(id => {
    const r = rates(id), f = fees.filter(x => x.lawyer_id === id), s = subs.filter(x => x.lawyer_id === id), pr = primes.filter(x => x.lawyer_id === id);
    const fees_total = sum(f), subs_total = sum(s);
    const commission = pct(fees_total, r.rate_fees) + pct(subs_total, r.rate_subs), prime = sum(pr), total = commission + r.fixe + prime;
    const paid = lg.payouts.find(p => p.week === week && p.lawyer_id === id && p.kind !== 'partner') || null;
    return { id, name: lg.name(id), partner: r.partner, rate_fees: r.rate_fees, rate_subs: r.rate_subs, n_fees: f.length, fees: fees_total, n_subs: s.length, subs: subs_total, commission, fixe: r.fixe,
      prime, primes: pr.map(x => ({ id: x.id, amount: Number(x.amount), motif: x.motif, by: x.created_by_name })), total,
      paid: paid ? { amount: paid.amount, by: paid.paid_by, at: paid.paid_at } : null };
  }).sort((a, b) => b.total - a.total || b.fees + b.subs - a.fees - a.subs || a.name.localeCompare(b.name));
  const commissions = lawyers.reduce((t, l) => t + l.commission, 0), fixes = lawyers.reduce((t, l) => t + l.fixe, 0), primes_total = lawyers.reduce((t, l) => t + l.prime, 0);
  const payroll = commissions + fixes + primes_total, net = after_tax - payroll;
  const reserve = net > 0 ? pct(net, cfg.reserve) : 0;
  const partnerIds = lg.users.filter(u => Math.max(u.site_role || 0, u.discord_role || 0) >= 3 && !u.disabled && lg.L.has(u.id)).map(u => u.id);
  const partners_total = partnerIds.length ? Math.max(0, net - reserve) : 0;   // sans associé, tout reste dans la trésorerie
  const each = partnerIds.length ? Math.floor(partners_total / partnerIds.length) : 0;
  const alerts = [];
  if (payroll && payroll > Math.max(0, after_tax)) alerts.push({ kind: 'warn', text: `Les paies (${dot(payroll)}) dépassent ce qui reste après l'impôt (${dot(Math.max(0, after_tax))}). L'IRS peut majorer le taux jusqu'à +5 points (art. 220-4 et 220-6).` });
  if (exempt && before_tax > 0) alerts.push({ kind: 'info', text: 'Première semaine d’activité du cabinet : exonérée d’impôt (réglage de la comptabilité).' });
  if (before_tax < 0) alerts.push({ kind: 'info', text: 'Semaine déficitaire : aucun impôt n’est dû, et le déficit ne se reporte pas (art. 220-1).' });
  return {
    week, closed: null, number: weekNumber(week), label: weekLabel(week), revenue, expenses_total, before_tax, adj, brackets, tax, exempt, effective_rate: before_tax > 0 ? Math.round((tax / before_tax) * 1000) / 10 : null, after_tax,
    commissions, fixes, primes: primes_total, payroll, net, bank: meta.bank ?? null, reserve_rate: Number(cfg.reserve) || 0, reserve, partners_total, partners: withPartnerPaid(lg, week, partnerIds.map(id => ({ id, name: lg.name(id), share: each }))),
    lawyers, alerts, entries: {
      fees: fees.map(f => ({ id: f.id, at: f.at, amount: f.amount, label: f.label, case_number: f.case_number, client: f.client || null, pro_bono: !!f.pro_bono, proof: !!f.proof_mime, lawyer: lg.name(f.lawyer_id), by: f.created_by_name })).sort((a, b) => b.at.localeCompare(a.at)),
      subs: subs.map(s => ({ id: s.id, at: s.at, amount: s.amount, label: s.label, lawyer: s.lawyer_id ? lg.name(s.lawyer_id) : 'Cabinet' })).sort((a, b) => b.at.localeCompare(a.at)),
      expenses: expenses.map(e => ({ id: e.id, at: e.at, amount: e.amount, label: e.label, category: e.category, proof: e.proof || null, by: e.created_by_name })).sort((a, b) => b.at.localeCompare(a.at))
    }
  };
}
const dot = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`;

export const brief = r => ({ week: r.week, number: r.number, label: r.label, revenue: r.revenue.total, fees: r.revenue.fees, subs: r.revenue.subs, expenses: r.expenses_total, before_tax: r.before_tax, tax: r.tax, after_tax: r.after_tax,
  commissions: r.commissions, fixes: r.fixes, primes: r.primes, payroll: r.payroll, net: r.net, remainder: r.net });

// Trésorerie : base financière du cabinet + résultat net de chaque semaine depuis la première activité − part des associés distribuée.
// La réserve reste dans la trésorerie.
export function treasury(lg, cfg, week) {
  const weeks = [...lg.fees, ...lg.subs, ...lg.expenses, ...lg.primes].map(r => r.week).filter(Boolean).sort();
  const capital = Number(cfg.capital ?? COMPTA_DEFAULTS.capital) || 0;
  let total = capital, before = capital, results = 0, distributed = 0, waived = 0;
  const owed = [];   // paies et parts d'associés des semaines clôturées, pas encore versées (l'argent est encore sur le compte)
  if (weeks.length) for (let w = weeks[0]; w <= week; w = shiftWeek(w, 1)) {
    const r = weekReport(lg, cfg, w);
    if (w === week) before = total;
    // Part laissée au cabinet par un associé : elle reste dans la trésorerie
    const left = r.partners.filter(x => x.paid?.status === 'waived').reduce((t, x) => t + x.share, 0);
    results += r.net; distributed += r.partners_total - left; waived += left; total += r.net - (r.partners_total - left);
    if (isClosedWeek(cfg, w)) {
      for (const l of r.lawyers) if (l.total > 0 && !l.paid) owed.push({ week: w, number: r.number, label: r.label, id: l.id, name: l.name, amount: l.total, kind: 'paie' });
      for (const x of r.partners) if (x.share > 0 && !x.paid) owed.push({ week: w, number: r.number, label: r.label, id: x.id, name: x.name, amount: x.share, kind: 'associe' });
    }
  }
  const owed_total = owed.reduce((t, o) => t + o.amount, 0);
  return { capital, results, distributed, waived, total, before, change: total - before, owed, owed_total, bank_expected: total + owed_total };
}