// Paiements du service documentaire : déclaration par le client avec une preuve, décision d'un avocat, abonnements.
import { all, get, update, now, getBlob } from './store.mjs';
import { OFFERS, OFFER_BY_KEY, MODULE_KEYS, SOLO_KEYS, PERIODS, SOLO_PERIODS, periodInfo, subState, extendSub, credits, expandItems } from '../shared/offers.mjs';
import { rtdb } from './store.mjs';
import { fail } from './http.mjs';
import { dm, discordFetch } from './discord.mjs';
import { getSettings, SITE_URL } from './config.mjs';

export const PAY_STATUS = { attente: 'En attente de validation', infos: 'Informations demandées', valide: 'Validé', refuse: 'Refusé' };
const money = n => `${Number(n).toLocaleString('fr-FR').replace(/ | /g, ' ')} $`;

// Droits de rédaction : l'équipe et les accès offerts (case « Accès au service de rédaction ») ouvrent tout, en Premium ;
// sinon il faut l'accès actif, puis le module du document. Premium = module payé en formule 3 semaines.
export function draftRights(user) {
  const subs = Object.fromEntries(OFFERS.map(o => [o.key, subState(user?.subs?.[o.key])]));
  const all = (user?.role ?? 0) >= 1 || !!user?.documents_access;
  const access = all || subs.acces.active;
  const modules = Object.fromEntries(MODULE_KEYS.map(k => {
    const on = all || (access && subs[k].active);
    return [k, { active: on, premium: all || (on && subs[k].premium) }];
  }));
  // En son nom propre (particulier) : payé à l'acte (crédits Standard / Premium), sans l'accès au service B2B.
  // Les anciens paiements à la semaine restent valables jusqu'à leur fin (rédaction illimitée).
  const solo = Object.fromEntries(SOLO_KEYS.map(k => {
    const c = credits(user, k), unlimited = all || subs[k].active;
    return [k, { active: unlimited || c.std + c.prem > 0, premium: all || (subs[k].active && subs[k].premium) || c.prem > 0, unlimited, credits: c }];
  }));
  return { subs, offered: !!user?.documents_access && (user?.role ?? 0) < 1, staff: (user?.role ?? 0) >= 1, access, modules, solo,
    types: Object.fromEntries(['CDI', 'CDD', 'CTT'].map(t => [t, modules[t].active])) };
}

// Consomme un acte d'un particulier (Premium si demandé, sinon Standard en priorité). Renvoie le type consommé, ou null.
export async function useCredit(userId, key, premium) {
  for (const t of premium ? ['prem'] : ['std', 'prem']) {
    const r = await rtdb.txn(`tables/users/${userId}/acts/${key}/${t}`, v => (Number(v) || 0) > 0 ? Number(v) - 1 : undefined);
    if (r.committed) return t;
  }
  return null;
}

export const itemsLabel = p => p.items.map(k => OFFER_BY_KEY[k]?.short || k).join(' + ');
export const periodLabel = p => { const i = p.solo ? SOLO_PERIODS[p.period] : periodInfo(p.period); return i ? `${i.label} · ${i.tier}` : p.period; };
export const paymentView = (p, U) => ({ id: p.id, user_id: p.user_id, user_name: U?.get(p.user_id) ?? p.user_name, company: p.company || null, period: p.period, period_label: periodLabel(p), solo: !!p.solo,
  items: p.items, items_label: itemsLabel(p), amount: p.amount, method: p.method, reference: p.reference || null, status: p.status, status_label: PAY_STATUS[p.status],
  manual: !!p.manual, reason: p.reason || null, exchanges: Array.isArray(p.exchanges) ? p.exchanges : Object.values(p.exchanges || {}), corrections: Array.isArray(p.corrections) ? p.corrections : Object.values(p.corrections || {}), decided_by: p.decided_by || null, decided_at: p.decided_at || null, created_at: p.created_at });

// Décision d'un avocat (site ou bouton Discord). Un refus doit être motivé.
export async function decidePayment(id, decision, reason, actor) {
  const p = await get('payments', id);
  if (!p) fail(404, 'Paiement introuvable.');
  p.items = Array.isArray(p.items) ? p.items : Object.values(p.items || {});
  if (!['attente', 'infos'].includes(p.status)) fail(400, `Ce paiement est déjà ${p.status === 'valide' ? 'validé' : 'refusé'}${p.decided_by ? ` par ${p.decided_by}` : ''}.`);
  const why = String(reason || '').trim().slice(0, 500);
  if (decision === 'refuse' && why.length < 5) fail(400, 'Indiquez le motif du refus (5 caractères minimum).');
  if (!['valide', 'refuse', 'infos'].includes(decision)) fail(400, 'Décision inconnue.');
  const by = actor.name;
  // Demande d'informations : la souscription reste ouverte, le client répond depuis son espace
  if (decision === 'infos') {
    if (why.length < 5) fail(400, 'Précisez les informations demandées (5 caractères minimum).');
    const exchanges = [...(Array.isArray(p.exchanges) ? p.exchanges : Object.values(p.exchanges || {})), { by, from: 'cabinet', text: why, at: now() }];
    await update('payments', id, { status: 'infos', exchanges });
    const u = await get('users', p.user_id);
    if (u?.discord_id) await dm(u.discord_id, { content: `❔ **Le cabinet a besoin d’informations sur votre souscription** (${itemsLabel(p)}).\n> ${why}\nRépondez depuis votre espace client, onglet Contrats : ${SITE_URL}/espace-client.html#contrats` }).catch(() => null);
    return { ...p, status: 'infos', exchanges };
  }
  await update('payments', id, { status: decision, reason: why || null, decided_by: by, decided_by_id: actor.id ?? null, decided_at: now() });
  const user = await get('users', p.user_id);
  let subs = null;
  if (decision === 'valide' && user && p.solo) {
    // Particulier : un acte par modèle payé, en Standard ou en Premium
    const t = PERIODS[p.period]?.premium ? 'prem' : 'std';
    for (const k of p.items) await rtdb.txn(`tables/users/${user.id}/acts/${k}/${t}`, v => (Number(v) || 0) + 1);
  } else if (decision === 'valide' && user) {
    subs = { ...(user.subs || {}) };
    const ex = expandItems(p.items);
    for (const k of ex.all) subs[k] = extendSub(subs[k], p.period, Date.now(), ex.premium.has(k));
    await update('users', user.id, { subs });
  }
  if (user?.discord_id) {
    const until = p.solo ? `Vous pouvez rédiger 1 acte ${SOLO_PERIODS[p.period]?.tier} de chaque modèle payé.` : subs && Object.entries(subs).filter(([k]) => p.items.includes(k) || (k === 'acces' && !p.items.some(x => OFFER_BY_KEY[x]?.pack))).map(([k, v]) => `${OFFER_BY_KEY[k]?.short || k} jusqu’au ${new Date(v.until).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}`).join(' · ');
    await dm(user.discord_id, decision === 'valide'
      ? { title: 'Paiement validé', description: `Votre paiement de **${money(p.amount)}** (${itemsLabel(p)}, ${periodLabel(p)}) est validé par ${by}.\n\n${until}\n\nVous pouvez rédiger vos documents depuis votre espace client.` }
      : { title: 'Paiement refusé', description: `Votre paiement de **${money(p.amount)}** (${itemsLabel(p)}) a été refusé par ${by}.\n\n**Motif :** ${why}\n\nVous pouvez déclarer un nouveau paiement avec une preuve corrigée.` },
      [['Mon espace client', '/espace-client.html#contrats']]);
  }
  if (p.company) {
    const { postToCompany } = await import('./company-channel.mjs');
    await postToCompany({ company: p.company }, decision === 'valide'
      ? { color: 0x8FA67A, title: '✅ Paiement validé', description: `${itemsLabel(p)} · ${periodInfo(p.period)?.label} (${periodInfo(p.period)?.tier}) · ${money(p.amount)}\nValidé par ${by}. Le service de rédaction est ouvert.` }
      : { color: 0xB5524B, title: '❌ Paiement refusé', description: `${itemsLabel(p)} · ${money(p.amount)}\nMotif : ${why}` });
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
