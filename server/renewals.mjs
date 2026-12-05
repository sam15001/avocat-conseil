// Échéances des abonnements : chaque entreprise est prévenue (message privé + mention dans son salon Discord)
// la veille de la fin de sa formule — chaque semaine en Standard, toutes les 3 semaines en Premium — puis le jour où elle expire.
import { all, update } from './store.mjs';
import { dm } from './discord.mjs';
import { OFFER_BY_KEY, PERIODS, subState, cartAmount, expandItems } from '../shared/offers.mjs';
import { listCompanies } from './companies.mjs';
import { postToCompany } from './company-channel.mjs';

const DAY = 864e5;
const money = n => `${Number(n).toLocaleString('fr-FR').replace(/ | /g, ' ')} $`;
const dayFr = iso => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });

// Ce qu'il faudra payer pour prolonger : l'accès + les modules qui arrivent à échéance en même temps, à la même formule
export function renewalOf(user, services, now = Date.now()) {
  const subs = user.subs || {};
  const acc = subState(subs.acces, now);
  if (!acc.until) return null;
  const end = Date.parse(acc.until);
  const items = Object.keys(subs).filter(k => OFFER_BY_KEY[k] && Math.abs(Date.parse(subState(subs[k], now).until || 0) - end) < 2 * DAY);
  if (!items.includes('acces')) items.unshift('acces');
  const period = Object.keys(subs).some(k => items.includes(k) && typeof subs[k] === 'object' && subs[k]?.premium_until && Math.abs(Date.parse(subs[k].premium_until) - end) < 2 * DAY) ? '3semaines' : 'semaine';
  const paid = expandItems(items).paid, amount = cartAmount(services, items, period) || 0;
  return { until: acc.until, end, items: paid, period, amount, label: paid.map(k => OFFER_BY_KEY[k]?.short || k).join(', ') };
}

export async function remindRenewals(now = Date.now()) {
  const [users, services, companies] = await Promise.all([all('users'), all('services'), listCompanies()]);
  let sent = 0;
  for (const u of users) {
    if (u.disabled || u.documents_access || (u.site_role ?? 0) >= 1 || (u.discord_role ?? 0) >= 1) continue;
    const r = renewalOf(u, services, now);
    if (!r) continue;
    // Veille : fin dans les 36 prochaines heures ; expiré : fini depuis moins de 3 jours
    const step = r.end > now && r.end - now <= 1.5 * DAY ? 'veille' : r.end <= now && now - r.end <= 3 * DAY ? 'expire' : null;
    if (!step) continue;
    const key = `${r.until}:${step}`;
    if (u.renewal_reminders?.[key.replace(/[.#$/[\]]/g, '_')]) continue;
    const p = PERIODS[r.period];
    const mine = companies.filter(c => c.rep_ids.includes(u.id) && !c.internal);
    const title = step === 'veille' ? `⏰ Échéance de votre abonnement — ${dayFr(r.until)}` : '⚠️ Abonnement expiré : rédaction suspendue';
    const desc = `${step === 'veille' ? `Votre formule **${p.tier}** (${p.label}) arrive à échéance **${dayFr(r.until)}**.` : `Votre formule **${p.tier}** a pris fin ${dayFr(r.until)} : la rédaction de documents est suspendue.`}
\n**À régler pour la renouveler :** ${money(r.amount)}\n**Comprend :** ${r.label}\n\nDéclarez votre paiement avec sa preuve dans votre espace client (onglet Contrats) : un avocat le valide et votre abonnement est prolongé ${p.premium ? 'de 3 semaines' : 'd’une semaine'}.`;
    const buttons = [['Payer mon échéance', '/espace-client.html?payer=1#contrats']];
    await dm(u.discord_id, { title, description: desc, color: step === 'veille' ? 0xB08D57 : 0xB5524B }, buttons).catch(() => null);
    for (const co of mine) await postToCompany({ company_id: co.id }, { title: `${title} · ${co.name}`, description: desc, color: step === 'veille' ? 0xB08D57 : 0xB5524B }, null, { ping: [u.discord_id], buttons }).catch(() => null);
    await update('users', u.id, { renewal_reminders: { ...(u.renewal_reminders || {}), [key.replace(/[.#$/[\]]/g, '_')]: new Date(now).toISOString() } });
    sent++;
  }
  return { sent };
}
