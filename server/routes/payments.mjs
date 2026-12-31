// Paiements du service documentaire : le client déclare son paiement avec une preuve, un avocat valide ou refuse en motivant.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now, putBlob, delBlob } from '../store.mjs';
import { OFFERS, OFFER_BY_KEY, PERIODS, SOLO_PERIODS, OFFER_FAMILIES as FAMILIES, TIER_FEATURES, SOLO_KEYS, offerPrice, extendSub, expandItems, cartAmount } from '../../shared/offers.mjs';
import { draftRights, decidePayment, paymentView, proofOf, itemsLabel, money, settlePaymentMessage } from '../payments.mjs';
import { companiesOf, listCompanies } from '../companies.mjs';
import { sendFile, dm, postMessage } from '../discord.mjs';
import { postToCompany } from '../company-channel.mjs';
import { getSettings } from '../config.mjs';
import { displayName } from '../services.mjs';

const METHODS = { virement: 'Virement bancaire', especes: 'Espèces', cheque: 'Chèque' };
const ALL_METHODS = { ...METHODS, offert: 'Offert par le cabinet' };
const MAX_PROOF = 3 * 1024 * 1024;
const GOLD = 0xB08D57;

// Offres, prix du catalogue, mes abonnements et mes paiements
route('GET', '/api/payments', async ({ user }) => {
  const services = await all('services');
  const prices = Object.fromEntries(OFFERS.map(o => [o.key, Object.fromEntries(Object.keys(PERIODS).map(p => [p, offerPrice(services, o.key, p)]))]));
  const mine = (await all('payments')).filter(p => p.user_id === user.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map(p => paymentView({ ...p, items: Array.isArray(p.items) ? p.items : Object.values(p.items || {}) }));
  return json({ solo_periods: SOLO_PERIODS, offers: OFFERS.map(o => ({ key: o.key, label: o.label, short: o.short, family: o.family || null, required: !!o.required, individual: !!o.individual, ...(o.pack ? { pack: true, covers: o.covers, best: !!o.best, perk: o.perk || null } : {}) })), families: FAMILIES, features: TIER_FEATURES, periods: PERIODS, prices, methods: METHODS,
    rights: draftRights(user), payments: mine, companies: (await companiesOf({ ...user, role: 0 })).map(c => ({ id: c.id, name: c.name })) });
}, { auth: 'user' });

route('POST', '/api/payments', async ({ req, user }) => {
  const b = await readJson(req, 5 * 1024 * 1024);
  const period = PERIODS[b.period] ? b.period : fail(400, 'Choisissez la formule : Standard (1 semaine) ou Premium (3 semaines).');
  const items = [...new Set((Array.isArray(b.items) ? b.items : []).filter(k => OFFER_BY_KEY[k]))];
  if (!items.length) fail(400, 'Choisissez au moins une formule.');
  const rights = draftRights(user);
  const acc = rights.subs.acces;
  // Actes rédigés en son nom propre (particulier) : l'accès au service B2B n'est pas demandé
  const soloOnly = !b.company_id && items.every(k => SOLO_KEYS.includes(k));
  const withPack = items.some(k => OFFER_BY_KEY[k]?.pack);
  if (!soloOnly && !withPack && !items.includes('acces') && !acc.active) fail(400, 'L’accès au service de rédaction est obligatoire : ajoutez-le à votre paiement.');
  // Les modules ne servent qu'avec l'accès : il doit couvrir toute la durée payée (1 jour de tolérance)
  if (!soloOnly && !withPack && !items.includes('acces') && Date.parse(acc.until) < Date.now() + (PERIODS[period].days - 1) * 864e5)
    fail(400, `Votre accès au service expire le ${new Date(acc.until).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}, avant la fin de cette formule : ajoutez l’accès à votre paiement.`);
  const services = await all('services');
  const total = cartAmount(services, items, period);
  if (total == null) fail(400, 'Une formule choisie n’a pas de prix au catalogue. Contactez le cabinet.');
  const method = METHODS[b.method] ? b.method : fail(400, 'Choisissez le moyen de paiement.');
  const reference = str(b.reference, 'Référence', { optional: true, max: 120 });
  const pr = b.proof || {};
  if (!/^image\/(jpeg|png|webp)$/.test(pr.mime || '') || typeof pr.data !== 'string') fail(400, 'La preuve du paiement (capture) est obligatoire.');
  if (pr.data.length * 0.75 > MAX_PROOF) fail(413, 'Preuve trop lourde (3 Mo maximum).');
  const mine = (await all('payments')).filter(p => p.user_id === user.id && p.status === 'attente');
  if (mine.length >= 3) fail(429, 'Vous avez déjà 3 paiements en attente : patientez jusqu’à leur validation.');
  let company = null;
  if (b.company_id) company = (await companiesOf({ ...user, role: 0 })).find(c => c.id === Number(b.company_id))?.name || fail(400, 'Entreprise inconnue.');
  const amount = total;
  const row = await insert('payments', { user_id: user.id, user_name: user.rp_name || displayName(user), company, period, items, amount, method, reference,
    status: 'attente', created_at: now(), ...(soloOnly ? { solo: true } : {}) });
  await putBlob(`payments/${row.id}`, { mime: pr.mime, data: pr.data });
  // Salon des nouvelles demandes : la preuve, avec les boutons Valider / Refuser
  const ch = (await getSettings()).channel_requests;
  if (ch && process.env.DISCORD_BOT_TOKEN) {
    const ext = pr.mime.split('/')[1].replace('jpeg', 'jpg'), file = `preuve-${row.id}.${ext}`;
    const sent = await sendFile(ch, { embeds: [{ color: GOLD, title: `Paiement à valider — ${money(amount)}`,
      description: `**Client :** ${row.user_name}${user.discord_id ? ` (<@${user.discord_id}>)` : ''}${company ? `\n**Entreprise :** ${company}` : ''}\n**Formule :** ${soloOnly ? `Particulier · ${PERIODS[period].tier} · 1 acte par modèle` : `${PERIODS[period].tier} · ${PERIODS[period].label}`}\n**Modules :** ${itemsLabel(row)}\n**Moyen :** ${METHODS[method]}${reference ? ` · réf. ${reference}` : ''}\n\nVérifiez la preuve ci-dessous, puis validez ou refusez en indiquant le motif.`,
      image: { url: `attachment://${file}` }, footer: { text: 'Dominion Law Firm - Avocat & Conseil · Service documentaire' } }],
      components: [{ type: 1, components: [{ type: 2, style: 3, label: 'Valider le paiement', custom_id: `payok:${row.id}` }, { type: 2, style: 4, label: 'Refuser', custom_id: `payno:${row.id}` }] }] },
      file, Buffer.from(pr.data, 'base64'), pr.mime).catch(() => null);
    if (sent?.ok && sent.data?.id) await update('payments', row.id, { discord_message: sent.data.id });
  }
  return json({ payment: paymentView(row) }, 201);
}, { auth: 'user' });

// Le client annule une déclaration encore en attente
route('DELETE', '/api/payments/:id', async ({ params, user }) => {
  const p = await get('payments', int(params.id, 'id'));
  if (!p || p.user_id !== user.id) fail(404, 'Paiement introuvable.');
  if (p.status !== 'attente') fail(400, 'Seul un paiement en attente peut être annulé.');
  await remove('payments', p.id); await delBlob(`payments/${p.id}`);
  return json({ ok: true });
}, { auth: 'user' });

route('GET', '/api/payments/:id/proof', async ({ params, user }) => {
  const p = await get('payments', int(params.id, 'id'));
  if (!p || (p.user_id !== user.id && user.role < 1)) fail(404, 'Preuve introuvable.');
  const blob = await proofOf(p.id);
  if (!blob) fail(404, 'Preuve introuvable.');
  return new Response(Buffer.from(blob.data, 'base64'), { headers: { 'content-type': blob.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}, { auth: 'user' });

// ── Administration : abonnement enregistré directement (payé au cabinet en main propre, ou offert)
async function grantSubscription(userIds, b, actor, company = null) {
  const period = PERIODS[b.period] ? b.period : fail(400, 'Choisissez la formule : Standard (1 semaine) ou Premium (3 semaines).');
  const chosen = [...new Set((Array.isArray(b.items) ? b.items : []).filter(k => OFFER_BY_KEY[k] && k !== 'acces'))];
  if (!chosen.length) fail(400, 'Choisissez un pack ou au moins un module (CDI, CDD…).');
  const items = chosen.some(k => OFFER_BY_KEY[k].pack) ? chosen : ['acces', ...chosen];
  const method = ['especes', 'virement', 'cheque', 'offert'].includes(b.method) ? b.method : 'especes';
  const services = await all('services');
  const amount = method === 'offert' ? 0 : cartAmount(services, items, period) || 0;
  const lawyer = (await all('lawyers')).find(l => l.user_id === actor.id);
  const by = lawyer?.display_name || actor.rp_name || displayName(actor);
  const users = [];
  for (const id of userIds) {
    const u = await get('users', id);
    if (!u) continue;
    const subs = { ...(u.subs || {}) };
    const ex = expandItems(items);
    for (const k of ex.all) subs[k] = extendSub(subs[k], period, Date.now(), ex.premium.has(k));
    await update('users', id, { subs });
    users.push(u);
  }
  if (!users.length) fail(404, 'Client introuvable.');
  // Une ligne de paiement (trace comptable, sans preuve), au nom du premier client concerné
  await insert('payments', { user_id: users[0].id, user_name: users[0].rp_name || displayName(users[0]), company, period, items, amount, method,
    reference: str(b.reference, 'Référence', { optional: true, max: 120 }) || null, status: 'valide', manual: true,
    reason: method === 'offert' ? 'Abonnement offert par le cabinet' : 'Payé au cabinet', decided_by: by, decided_by_id: actor.id, decided_at: now(), created_at: now() });
  for (const u of users) if (u.discord_id) await dm(u.discord_id, { title: 'Abonnement activé', description: `Le cabinet a activé votre abonnement au service de rédaction${company ? ` pour **${company}**` : ''} : **${itemsLabel({ items })}**, formule ${PERIODS[period].tier} (${PERIODS[period].label}).${amount ? `\n\nMontant réglé : ${money(amount)}.` : ''}\n\nVous pouvez rédiger vos documents depuis votre espace client.` },
    [['Mon espace client', '/espace-client.html#contrats']]).catch(() => null);
  if (company) await postToCompany({ company }, { color: 0x8FA67A, title: '✅ Abonnement activé', description: `Service de rédaction : **${itemsLabel({ items })}**\nFormule ${PERIODS[period].tier} (${PERIODS[period].label})${amount ? ` · ${money(amount)} réglés au cabinet` : ' · offert par le cabinet'}.\nRédigez vos documents : ${process.env.SITE_URL || ''}/espace-client.html#contrats` });
  return { amount, users: users.length };
}

// Correction d'un règlement déjà validé (ex. abonnement saisi « offert » alors qu'il a été payé) : responsable ou direction.
// L'ancienne valeur est conservée dans l'historique de la ligne ; la recette compte dans la semaine de la validation.
route('POST', '/api/lawyer/payments/:id/correct', async ({ req, params, user }) => {
  const p = await get('payments', int(params.id, 'id'));
  if (!p) fail(404, 'Paiement introuvable.');
  if (p.status !== 'valide') fail(400, 'Seul un paiement validé peut être corrigé.');
  const b = await readJson(req, 4000);
  const method = ['especes', 'virement', 'cheque', 'offert'].includes(b.method) ? b.method : fail(400, 'Mode de règlement inconnu.');
  const amount = method === 'offert' ? 0 : Number(String(b.amount ?? '').replace(/[\s.$]/g, ''));
  if (method !== 'offert' && (!Number.isInteger(amount) || amount <= 0 || amount > 1e9)) fail(400, 'Indiquez le montant encaissé, en dollars.');
  const motif = str(b.motif, 'Motif de la correction', { min: 5, max: 300 });
  const lawyer = (await all('lawyers')).find(l => l.user_id === user.id), by = lawyer?.display_name || user.rp_name || displayName(user);
  const corrections = [...(Array.isArray(p.corrections) ? p.corrections : Object.values(p.corrections || {})), { at: now(), by, motif, from: { method: p.method, amount: Number(p.amount) || 0 }, to: { method, amount } }];
  await update('payments', p.id, { method, amount, reference: str(b.reference, 'Référence', { optional: true, max: 120 }) ?? p.reference ?? null,
    reason: method === 'offert' ? 'Abonnement offert par le cabinet' : 'Payé au cabinet', corrections });
  const { comptaConfig, weekOf, isClosedWeek } = await import('../accounting.mjs');
  const closed = isClosedWeek(await comptaConfig(), weekOf(p.decided_at || p.created_at));
  return json({ ok: true, amount, closed_week: closed });
}, { auth: 2 });

// Réponse du client à une demande d'informations : la souscription repasse en attente de validation
route('POST', '/api/payments/:id/reply', async ({ req, params, user }) => {
  const p = await get('payments', int(params.id, 'id'));
  if (!p || p.user_id !== user.id) fail(404, 'Souscription introuvable.');
  if (p.status !== 'infos') fail(400, 'Le cabinet n’attend pas de réponse sur cette souscription.');
  const text = str((await readJson(req, 4000)).text, 'Réponse', { min: 2, max: 800 });
  const exchanges = [...(Array.isArray(p.exchanges) ? p.exchanges : Object.values(p.exchanges || {})), { by: user.rp_name || displayName(user), from: 'client', text, at: now() }];
  await update('payments', p.id, { status: 'attente', exchanges });
  const s = await getSettings();
  if (s.channel_requests) await postMessage(s.channel_requests, { content: `💬 **${user.rp_name || displayName(user)}** a répondu à votre demande d’informations (souscription n° ${p.id}) :\n> ${text}` }).catch(() => null);
  return json({ ok: true });
}, { auth: 'user' });

// Entreprises clientes et leurs abonnements (espace avocat) : l'avocat active, prolonge et suit sans passer par l'administration
route('GET', '/api/lawyer/companies', async () => {
  const [cos, users, payments] = await Promise.all([listCompanies(), all('users'), all('payments')]);
  const U = new Map(users.map(u => [u.id, u]));
  const companies = cos.filter(c => !c.internal).map(c => {
    const reps = c.rep_ids.map(id => U.get(id)).filter(Boolean);
    const R = reps.map(u => draftRights(u));
    const best = k => R.map(r => r.subs[k]).filter(Boolean).sort((a, b) => String(b.until || '').localeCompare(String(a.until || '')))[0] || null;
    const active = OFFERS.filter(o => !o.required).map(o => ({ key: o.key, label: o.short || o.label, pack: !!o.pack, ...best(o.key) })).filter(x => x.active);
    const inPack = new Set(OFFERS.filter(o => o.pack && active.some(a => a.key === o.key)).flatMap(o => o.covers));
    return { id: c.id, name: c.name, sector: c.sector, activity: c.activity || '', profile: c.profile || null,
      reps: reps.map(u => ({ id: u.id, name: u.rp_name || displayName(u) })), access: best('acces'),
      active: active.filter(a => a.pack || !inPack.has(a.key)), pending: payments.filter(p => ['attente', 'infos'].includes(p.status) && (p.company === c.name || c.rep_ids.includes(p.user_id))).length };
  }).sort((a, b) => (b.access?.active ? 1 : 0) - (a.access?.active ? 1 : 0) || a.name.localeCompare(b.name, 'fr'));
  return json({ companies });
}, { auth: 1 });

// Renouvellement : reprend la formule en cours (ou qui vient d'expirer) des représentants de l'entreprise
route('GET', '/api/lawyer/companies/:id/renewal', async ({ params }) => {
  const co = await get('companies', int(params.id, 'id'));
  if (!co) fail(404, 'Entreprise introuvable.');
  const { renewalOf } = await import('../renewals.mjs');
  const services = await all('services');
  const reps = (Array.isArray(co.rep_ids) ? co.rep_ids : Object.values(co.rep_ids || {})).map(Number).filter(Boolean);
  const list = (await Promise.all(reps.map(id => get('users', id)))).filter(Boolean).map(u => renewalOf(u, services)).filter(r => r && r.items.some(k => k !== 'acces'));
  const r = list.sort((a, b) => b.end - a.end)[0];
  return json({ renewal: r ? { items: r.items.filter(k => k !== 'acces'), period: r.period, amount: r.amount, label: r.label, until: r.until } : null });
}, { auth: 1 });

route('POST', '/api/admin/companies/:id/subscription', async ({ req, params, user }) => {
  const b = await readJson(req, 10000);
  const co = await get('companies', int(params.id, 'id'));
  if (!co) fail(404, 'Entreprise introuvable.');
  const reps = (Array.isArray(co.rep_ids) ? co.rep_ids : Object.values(co.rep_ids || {})).map(Number).filter(Boolean);
  if (!reps.length) fail(400, 'Ajoutez d’abord un représentant à cette entreprise (bouton Modifier) : l’abonnement est attaché à son compte.');
  const r = await grantSubscription(reps, b, user, co.name);
  return json({ ok: true, amount: r.amount, reps: r.users, compta: r.amount > 0 });
}, { auth: 1 });

route('POST', '/api/admin/users/:id/subscription', async ({ req, params, user }) => {
  const b = await readJson(req, 10000);
  const r = await grantSubscription([int(params.id, 'id')], b, user, str(b.company, 'Entreprise', { optional: true, max: 80 }) || null);
  return json({ ok: true, amount: r.amount, compta: r.amount > 0 });
}, { auth: 1 });

// ── Avocats : liste et décision
route('GET', '/api/lawyer/payments', async () => {
  const U = new Map((await all('users')).map(u => [u.id, u.rp_name || displayName(u)]));
  const list = (await all('payments')).map(p => paymentView({ ...p, items: Array.isArray(p.items) ? p.items : Object.values(p.items || {}) }, U))
    .sort((a, b) => (a.status === 'attente' ? 0 : 1) - (b.status === 'attente' ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)));
  return json({ payments: list, methods: ALL_METHODS });
}, { auth: 1 });

route('POST', '/api/lawyer/payments/:id/decide', async ({ req, params, user }) => {
  const b = await readJson(req, 4000);
  const lawyer = (await all('lawyers')).find(l => l.user_id === user.id);
  const p = await decidePayment(int(params.id, 'id'), b.decision, b.reason, { id: user.id, name: lawyer?.display_name || user.rp_name || displayName(user) });
  if (p.status !== 'infos') await settlePaymentMessage({ ...(await get('payments', p.id)) });
  return json({ ok: true, status: p.status });
}, { auth: 1 });
