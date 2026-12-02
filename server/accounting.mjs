// Comptabilité du cabinet : semaine comptable du dimanche 12 h au dimanche suivant 12 h (heure de Paris).
// Recettes : honoraires encaissés sur les dossiers (saisis par l'avocat) + abonnements du service documentaire (paiements validés).
// Dépenses saisies par la direction. Impôt au taux indiqué dans les réglages (rien n'est calculé tant qu'il n'est pas renseigné).
// Les commissions des avocats sont payées sur le bénéfice après impôt ; le reste va à la réserve puis aux associés (direction).
import { all, rtdb } from './store.mjs';
import { displayName } from './services.mjs';

export const COMPTA_DEFAULTS = { rate_fees: 40, rate_subs: 15, is_rate: null, reserve: 20, lawyers: {} };
export async function comptaConfig() {
  const v = (await rtdb.get('meta/compta')) || {};
  return { ...COMPTA_DEFAULTS, ...v, lawyers: v.lawyers || {} };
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
  const [fees, expenses, payments, cases, companies, users, lawyers, payouts] = await Promise.all(
    ['fees', 'expenses', 'payments', 'cases', 'companies', 'users', 'lawyers', 'payouts'].map(t => all(t)));
  const U = new Map(users.map(u => [u.id, u])), L = new Map(lawyers.map(l => [l.user_id, l]));
  const name = id => L.get(id)?.display_name || displayName(U.get(id)) || 'Cabinet';
  // Abonnement : crédité à l'avocat du dossier « Service documentaire » de l'entreprise, sinon au référent du client
  const coByName = new Map(companies.map(c => [String(c.name).toLowerCase(), c]));
  const docsLawyer = new Map(cases.filter(c => c.docs_company_id && c.lawyer_id).map(c => [c.docs_company_id, c.lawyer_id]));
  const subs = payments.filter(p => p.status === 'valide' && Number(p.amount) > 0).map(p => {
    const co = p.company ? coByName.get(String(p.company).toLowerCase()) : null;
    const lawyer_id = (co && docsLawyer.get(co.id)) || U.get(p.user_id)?.referent_lawyer_id || null;
    const at = p.decided_at || p.created_at;
    return { id: p.id, kind: 'abonnement', at, week: weekOf(at), amount: Number(p.amount), lawyer_id, label: `${p.company || p.user_name || 'Client'} — abonnement` };
  });
  const fee = fees.map(f => ({ ...f, kind: 'honoraires', week: weekOf(f.at), amount: Number(f.amount) }));
  const exp = expenses.map(e => ({ ...e, week: weekOf(e.at), amount: Number(e.amount) }));
  return { fees: fee, subs, expenses: exp, payouts, users, lawyers, U, L, name };
}

// Rapport d'une semaine
export function weekReport(lg, cfg, week) {
  const inW = r => r.week === week;
  const fees = lg.fees.filter(inW), subs = lg.subs.filter(inW), expenses = lg.expenses.filter(inW);
  const sum = a => a.reduce((t, r) => t + r.amount, 0);
  const revenue = { fees: sum(fees), subs: sum(subs) }; revenue.total = revenue.fees + revenue.subs;
  const expenses_total = sum(expenses), before_tax = revenue.total - expenses_total;
  const is_rate = cfg.is_rate == null || cfg.is_rate === '' ? null : Number(cfg.is_rate);
  const tax = is_rate == null ? 0 : Math.max(0, pct(before_tax, is_rate));
  const after_tax = before_tax - tax;
  const roleOf = id => { const u = lg.U.get(id); return Math.max(u?.site_role || 0, u?.discord_role || 0); };
  // Associés (direction) : pas de commission par défaut, ils se partagent le résultat
  const rates = id => {
    const own = cfg.lawyers?.[id] || {}, partner = roleOf(id) >= 3;
    return { rate_fees: own.rate_fees ?? (partner ? 0 : cfg.rate_fees), rate_subs: own.rate_subs ?? (partner ? 0 : cfg.rate_subs), partner };
  };
  const ids = new Set([...lg.lawyers.filter(l => l.active !== false).map(l => l.user_id), ...fees.map(f => f.lawyer_id), ...subs.map(s => s.lawyer_id)].filter(x => x != null));
  const lawyers = [...ids].map(id => {
    const r = rates(id), f = fees.filter(x => x.lawyer_id === id), s = subs.filter(x => x.lawyer_id === id);
    const fees_total = sum(f), subs_total = sum(s);
    const commission = pct(fees_total, r.rate_fees) + pct(subs_total, r.rate_subs);
    const paid = lg.payouts.find(p => p.week === week && p.lawyer_id === id) || null;
    return { id, name: lg.name(id), partner: r.partner, rate_fees: r.rate_fees, rate_subs: r.rate_subs, n_fees: f.length, fees: fees_total, n_subs: s.length, subs: subs_total, commission,
      paid: paid ? { amount: paid.amount, by: paid.paid_by, at: paid.paid_at } : null };
  }).sort((a, b) => b.commission - a.commission || b.fees + b.subs - a.fees - a.subs || a.name.localeCompare(b.name));
  const commissions = lawyers.reduce((t, l) => t + l.commission, 0);
  const remainder = after_tax - commissions;
  const reserve = remainder > 0 ? pct(remainder, cfg.reserve) : 0;
  const partnerIds = lg.users.filter(u => Math.max(u.site_role || 0, u.discord_role || 0) >= 3 && !u.disabled && lg.L.has(u.id)).map(u => u.id);
  const partners_total = Math.max(0, remainder - reserve);
  const each = partnerIds.length ? Math.floor(partners_total / partnerIds.length) : 0;
  return {
    week, label: weekLabel(week), revenue, expenses_total, before_tax, is_rate, tax, after_tax, commissions, remainder, reserve_rate: Number(cfg.reserve) || 0, reserve,
    partners_total, partners: partnerIds.map(id => ({ id, name: lg.name(id), share: each })),
    lawyers, entries: {
      fees: fees.map(f => ({ id: f.id, at: f.at, amount: f.amount, label: f.label, case_number: f.case_number, lawyer: lg.name(f.lawyer_id), by: f.created_by_name })).sort((a, b) => b.at.localeCompare(a.at)),
      subs: subs.map(s => ({ id: s.id, at: s.at, amount: s.amount, label: s.label, lawyer: s.lawyer_id ? lg.name(s.lawyer_id) : 'Cabinet' })).sort((a, b) => b.at.localeCompare(a.at)),
      expenses: expenses.map(e => ({ id: e.id, at: e.at, amount: e.amount, label: e.label, category: e.category, by: e.created_by_name })).sort((a, b) => b.at.localeCompare(a.at))
    },
    warning: remainder < 0 ? 'Les commissions dépassent le bénéfice après impôt de la semaine : le cabinet paie plus qu’il ne gagne.' : null
  };
}

export const brief = r => ({ week: r.week, label: r.label, revenue: r.revenue.total, fees: r.revenue.fees, subs: r.revenue.subs, expenses: r.expenses_total, tax: r.tax, after_tax: r.after_tax, commissions: r.commissions, remainder: r.remainder });
