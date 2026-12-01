// Paiements du service documentaire : déclaration par le client avec une preuve, décision d'un avocat, abonnements.
import { all, get, update, now, getBlob } from './store.mjs';
import { OFFERS, OFFER_BY_KEY, PERIODS, subState } from '../shared/offers.mjs';
import { fail } from './http.mjs';
import { dm, discordFetch } from './discord.mjs';
import { getSettings } from './config.mjs';

export const PAY_STATUS = { attente: 'En attente de validation', valide: 'Validé', refuse: 'Refusé' };
const money = n => `${Number(n).toLocaleString('fr-FR').replace(/ | /g, ' ')} $`;

// Droits de rédaction : l'équipe et les accès offerts (case « Accès au service de rédaction ») ouvrent tout ;
// sinon il faut l'accès actif, puis le module du type de contrat.
export function draftRights(user) {
  const subs = Object.fromEntries(OFFERS.map(o => [o.key, subState(user?.subs?.[o.key])]));
  const all = (user?.role ?? 0) >= 1 || !!user?.documents_access;
  const access = all || subs.acces.active;
  return { subs, offered: !!user?.documents_access && (user?.role ?? 0) < 1, staff: (user?.role ?? 0) >= 1, access,
    types: Object.fromEntries(['CDI', 'CDD', 'CTT'].map(t => [t, all || (subs.acces.active && subs[t].active)])) };
}

export const itemsLabel = p => p.items.map(k => OFFER_BY_KEY[k]?.short || k).join(' + ');
export const paymentView = (p, U) => ({ id: p.id, user_id: p.user_id, user_name: U?.get(p.user_id) ?? p.user_name, company: p.company || null, period: p.period, period_label: PERIODS[p.period]?.label,
  items: p.items, items_label: itemsLabel(p), amount: p.amount, method: p.method, reference: p.reference || null, status: p.status, status_label: PAY_STATUS[p.status],
  reason: p.reason || null, decided_by: p.decided_by || null, decided_at: p.decided_at || null, created_at: p.created_at });

// Décision d'un avocat (site ou bouton Discord). Un refus doit être motivé.
export async function decidePayment(id, decision, reason, actor) {
  const p = await get('payments', id);
  if (!p) fail(404, 'Paiement introuvable.');
  p.items = Array.isArray(p.items) ? p.items : Object.values(p.items || {});
  if (p.status !== 'attente') fail(400, `Ce paiement est déjà ${p.status === 'valide' ? 'validé' : 'refusé'}${p.decided_by ? ` par ${p.decided_by}` : ''}.`);
  const why = String(reason || '').trim().slice(0, 500);
  if (decision === 'refuse' && why.length < 5) fail(400, 'Indiquez le motif du refus (5 caractères minimum).');
  if (!['valide', 'refuse'].includes(decision)) fail(400, 'Décision inconnue.');
  const by = actor.name;
  await update('payments', id, { status: decision, reason: why || null, decided_by: by, decided_by_id: actor.id ?? null, decided_at: now() });
  const user = await get('users', p.user_id);
  let subs = null;
  if (decision === 'valide' && user) {
    subs = { ...(user.subs || {}) };
    for (const k of p.items) {
      const from = Math.max(Date.now(), Date.parse(subs[k] || 0) || 0);
      subs[k] = new Date(from + PERIODS[p.period].days * 864e5).toISOString();
    }
    await update('users', user.id, { subs });
  }
  if (user?.discord_id) {
    const until = subs && Object.entries(subs).filter(([k]) => p.items.includes(k)).map(([k, v]) => `${OFFER_BY_KEY[k].short} jusqu’au ${new Date(v).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}`).join(' · ');
    await dm(user.discord_id, decision === 'valide'
      ? { title: 'Paiement validé', description: `Votre paiement de **${money(p.amount)}** (${itemsLabel(p)}, ${PERIODS[p.period].label}) est validé par ${by}.\n\n${until}\n\nVous pouvez rédiger vos contrats depuis votre espace client.` }
      : { title: 'Paiement refusé', description: `Votre paiement de **${money(p.amount)}** (${itemsLabel(p)}) a été refusé par ${by}.\n\n**Motif :** ${why}\n\nVous pouvez déclarer un nouveau paiement avec une preuve corrigée.` },
      [['Mon espace client', '/espace-client.html#contrats']]);
  }
  return { ...p, status: decision, reason: why || null, decided_by: by };
}

// Message Discord du paiement : boutons retirés et décision ajoutée
export async function settlePaymentMessage(p) {
  if (!p.discord_message) return;
  const ch = (await getSettings()).channel_requests;
  if (!ch) return;
  await discordFetch(`/channels/${ch}/messages/${p.discord_message}`, { method: 'PATCH', body: { components: [],
    content: p.status === 'valide' ? `✅ Validé par ${p.decided_by}` : `❌ Refusé par ${p.decided_by} : ${p.reason}` } });
}

export const proofOf = id => getBlob(`payments/${id}`);
export { money };
