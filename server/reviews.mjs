// Avis clients, automatisés : demande à la clôture d'un dossier ou d'un ticket suivi par un avocat, une relance, publication dans
// #avis, message permanent avec la note moyenne, alerte du cabinet pour une note de 3 ou moins.
// Secret professionnel : l'avis public ne dit ni le numéro ni le domaine du dossier, et le client reste anonyme sauf s'il dit oui.
import { all, get, insert, update, addEvent, rtdb } from './store.mjs';
import { discordFetch, dm, notify } from './discord.mjs';
import { getSettings, invalidateSettings } from './config.mjs';
import { getCase } from './services.mjs';
import { ensureChannel, patient, refusal } from './tickets.mjs';
import { fail } from './http.mjs';

const GOLD = 0xD4AF37, DAY = 864e5;
const FOOT = { text: 'Dominion Law Firm - Avocat & Conseil' };
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
const isId = v => /^\d{15,22}$/.test(v || '');
export const reviewButton = ref => [{ type: 1, components: [{ type: 2, style: 1, label: 'Laisser un avis', emoji: { name: '⭐' }, custom_id: `review:${ref}` }] }];

const COOLDOWN = 30 * DAY; // un avis « conseil » par personne tous les 30 jours
// ref : numéro de dossier, « T12 » pour un ticket, « C » pour un conseil reçu en jeu (sans dossier)
async function subject(ref) {
  if (/^T\d+$/.test(ref)) {
    const t = await get('tickets', Number(ref.slice(1)));
    return t && { ticket: t, client: t.opener_id, name: t.name, lawyer: t.lawyer_name, done: ['ferme', 'supprime'].includes(t.status), review: t.review, label: `Ticket n° ${String(t.id).padStart(4, '0')}` };
  }
  const c = await getCase(ref);
  return c && { case: c, client: c.client_discord_id, name: c.client_name || c.company, lawyer: c.lawyer_name, done: c.status === 'cloture', review: c.review, label: `Dossier ${c.number}` };
}
// Bouton permanent de #avis : la dernière affaire terminée du membre qui n'a pas encore d'avis
async function latestFor(who) {
  const [cases, users, tickets] = await Promise.all([all('cases'), all('users'), all('tickets')]);
  const me = users.find(u => u.discord_id === who);
  const list = [...(me ? cases.filter(c => c.client_id === me.id && c.status === 'cloture' && !c.review).map(c => ({ ref: c.number, at: c.closed_at || c.updated_at })) : []),
    ...tickets.filter(t => t.opener_id === who && t.lawyer_name && ['ferme', 'supprime'].includes(t.status) && !t.review).map(t => ({ ref: `T${t.id}`, at: t.closed_at }))];
  return list.sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]?.ref || null;
}

export async function saveReview(ref, who, { rating, comment, named, name }) {
  const s = ref === 'C' ? { client: who, name, done: true, label: 'Conseil sans dossier' } : await subject(ref);
  if (!s || s.client !== who) fail(403, 'Seul le client du dossier peut laisser un avis.');
  if (!s.done) fail(400, 'Vous pourrez laisser un avis une fois le dossier clôturé.');
  if (s.review) fail(400, 'Vous avez déjà laissé un avis pour ce dossier. Merci !');
  const r = Number(String(rating).trim().replace(/\/5$/, '').replace(',', '.'));
  if (!Number.isInteger(r) || r < 1 || r > 5) fail(400, 'La note doit être un nombre entier entre 1 et 5.');
  const text = String(comment || '').trim().slice(0, 800);
  // Double envoi : un seul avis passe
  if (ref === 'C') {
    const now = Date.now();
    if (!(await rtdb.txn(`review_advice/${who}`, v => (v && now - Number(v) < COOLDOWN ? undefined : now))).committed) fail(400, 'Vous avez déjà laissé un avis ce mois-ci. Merci !');
  }
  const path = s.ticket ? `tables/tickets/${s.ticket.id}/review` : `tables/cases/${s.case?.id}/review`;
  if (ref !== 'C' && !(await rtdb.txn(path, v => (v ? undefined : r))).committed) fail(400, 'Vous avez déjà laissé un avis pour ce dossier. Merci !');
  const row = await insert('reviews', { case_id: s.case?.id || null, ticket_id: s.ticket?.id || null, client_id: s.case?.client_id || s.ticket?.user_id || null, lawyer_id: s.case?.lawyer_id || null, domain: s.case?.domain || null, rating: r, comment: text, named: !!named, discord_id: who, author: s.name || null });
  if (s.case) await addEvent(s.case.id, { type: 'review', message: `Avis du client : ${r}/5`, internal: true });
  const post = await notify('reviews', { title: `${stars(r)} — Avis client`, description: text ? `« ${text} »` : '_Sans commentaire._', fields: [{ name: 'Client', value: (named && s.name) || 'Client anonyme', inline: true }, { name: 'Prestation', value: ref === 'C' ? 'Conseil' : 'Affaire suivie par le cabinet ✔', inline: true }] });
  if (post?.ok && post.data?.id) await update('reviews', row.id, { discord_channel_id: post.data.channel_id || (await getSettings()).channel_reviews, discord_message_id: post.data.id });
  if (r <= 3) await notify('admin', { title: `⚠️ Avis ${r}/5 à traiter`, description: `${text ? `« ${text} »\n\n` : ''}Reprenez contact avec le client pour comprendre ce qui n’a pas été.`, fields: [{ name: 'Client', value: `${s.name || '—'} (<@${who}>)`, inline: true }, { name: 'Affaire', value: s.label, inline: true }, { name: 'Avocat', value: s.lawyer || '—', inline: true }] });
  await refreshPanel().catch(() => null);
}

// ── Boutons et formulaire Discord : review:<ref|open> puis reviewm:<ref>
export async function reviewComponent(interaction, actorFrom) {
  const [kind, raw] = interaction.data.custom_id.split(':');
  const who = interaction.user?.id || interaction.member?.user?.id;
  // Depuis #avis, la réponse est privée ; en message privé, elle remplace le bouton
  const answer = content => (interaction.member ? { type: 4, data: { flags: 64, content } } : { type: 7, data: { components: [], embeds: interaction.message?.embeds, content } });
  // Une affaire terminée sans avis passe d'abord ; sinon, avis sur un conseil reçu en jeu
  const ref = raw === 'open' ? (await latestFor(who)) || 'C' : raw;
  let s;
  if (ref === 'C') {
    const [actor, last, given] = await Promise.all([actorFrom(interaction), rtdb.get(`review_advice/${who}`), rtdb.get(`discord_names/${who}`)]);
    if (actor?.role >= 1) return { type: 4, data: { flags: 64, content: 'Les membres du cabinet ne peuvent pas laisser d’avis.' } };
    const m = interaction.member, u = m?.user || interaction.user;
    s = { client: who, name: actor?.rp_name || given?.name || m?.nick || u?.global_name || u?.username, review: last && Date.now() - Number(last) < COOLDOWN };
  } else s = await subject(ref);
  if (!s || s.client !== who) return { type: 4, data: { flags: 64, content: 'Dossier introuvable.' } };
  if (s.review) return answer(ref === 'C' ? 'Merci, vous avez déjà laissé un avis ce mois-ci.' : 'Merci, votre avis a déjà été enregistré.');
  const input = (custom_id, label, style, o) => ({ type: 1, components: [{ type: 4, custom_id, label, style, ...o }] });
  if (kind === 'review') return { type: 9, data: { custom_id: `reviewm:${ref}`, title: 'Votre avis sur le cabinet', components: [
    input('note', 'Note de 1 à 5', 1, { required: true, min_length: 1, max_length: 3, placeholder: '5' }),
    input('commentaire', 'Commentaire (facultatif, publié)', 2, { required: false, max_length: 800, placeholder: 'Ne racontez pas les détails de votre affaire.' }),
    input('nom', 'Afficher votre nom RP ? (oui / non)', 1, { required: false, max_length: 3, placeholder: 'Vide ou « non » : avis anonyme' })] } };
  const val = id => String(interaction.data.components?.flatMap(r => r.components || []).find(x => x.custom_id === id)?.value ?? '').trim();
  await saveReview(ref, who, { rating: val('note'), comment: val('commentaire'), named: /^o/i.test(val('nom')), name: s.name });
  return answer('⭐ Merci pour votre avis ! Il est publié dans le salon des avis.');
}

// Avis donné de vive voix en jeu et saisi par un avocat : publié avec cette mention, jamais compté dans la moyenne,
// qui ne repose que sur les avis laissés par les personnes elles-mêmes.
export async function recordReview(b, user) {
  const name = String(b.name || '').trim().slice(0, 60), text = String(b.comment || '').trim().slice(0, 800), r = Number(b.rating);
  if (name.length < 2) fail(400, 'Indiquez le nom RP de la personne.');
  if (!Number.isInteger(r) || r < 1 || r > 5) fail(400, 'Choisissez une note de 1 à 5.');
  if (b.agreed !== true) fail(400, 'La personne doit être d’accord pour que son avis soit publié.');
  const lawyer = await get('lawyers', user.id), by = lawyer?.display_name || user.rp_name || user.global_name || user.username;
  const row = await insert('reviews', { rating: r, comment: text, named: b.named === true, author: name, lawyer_id: lawyer ? user.id : null, recorded_by: by });
  const post = await notify('reviews', { title: `${stars(r)} — Avis recueilli en jeu`, description: text ? `« ${text} »` : '_Sans commentaire._', fields: [{ name: 'Client', value: b.named === true ? name : 'Client anonyme', inline: true }, { name: 'Recueilli par', value: by, inline: true }] });
  if (post?.ok && post.data?.id) await update('reviews', row.id, { discord_channel_id: post.data.channel_id || (await getSettings()).channel_reviews, discord_message_id: post.data.id });
  return { ok: true, discord: !!post?.ok };
}

// ── Page « Avis » de l'administration
const REASONS = { test: 'Test du cabinet', faux: 'Faux avis ou usurpation', insultes: 'Insultes ou menaces', secret: 'Révèle des informations confidentielles' };
export async function listReviews() {
  const [reviews, cases, tickets, users, lawyers] = await Promise.all([all('reviews'), all('cases'), all('tickets'), all('users'), all('lawyers')]);
  const rows = reviews.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(r => {
    const c = cases.find(x => x.id === r.case_id), t = tickets.find(x => x.id === r.ticket_id), u = users.find(x => (r.client_id ? x.id === r.client_id : x.discord_id && x.discord_id === r.discord_id));
    return { id: r.id, rating: Number(r.rating), comment: r.comment || '', at: r.created_at, named: r.named !== false, recorded_by: r.recorded_by || null, client: r.author || u?.rp_name || u?.global_name || u?.username || t?.name || '—',
      case_number: c?.number || null, about: c ? c.title : t ? `Ticket n° ${String(t.id).padStart(4, '0')} — ${t.subject}` : r.recorded_by ? 'Conseil en jeu' : 'Conseil sans dossier', lawyer: lawyers.find(l => l.user_id === r.lawyer_id)?.display_name || t?.lawyer_name || null,
      removed: r.removed_at ? { at: r.removed_at, by: r.removed_by, reason: REASONS[r.removed_reason] || '' } : null };
  });
  const live = rows.filter(r => !r.removed && !r.recorded_by);
  return { reviews: rows, count: live.length, average: live.length ? live.reduce((t, r) => t + r.rating, 0) / live.length : null, min: MIN_AVERAGE, reasons: REASONS };
}
// Accueil du site : derniers avis commentés, quelle que soit la note. Jamais de nom sans accord, ni d'affaire, ni d'identifiant Discord.
export async function publicReviews(limit = 6) {
  const live = (await all('reviews')).filter(r => !r.removed_at), own = live.filter(r => !r.recorded_by);
  return { count: own.length, average: own.length >= MIN_AVERAGE ? own.reduce((t, r) => t + Number(r.rating), 0) / own.length : null,
    reviews: live.filter(r => r.comment).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, limit)
      .map(r => ({ rating: Number(r.rating), comment: r.comment, at: r.created_at, name: (r.named === true && r.author) || null, recorded_by: r.recorded_by || null })) };
}
// Retrait justifié, gardé en mémoire avec son motif. Une mauvaise note n'est pas un motif.
export async function removeReview(id, reason, by) {
  if (!Object.hasOwn(REASONS, reason)) fail(400, 'Choisissez un motif.');
  const r = await get('reviews', id);
  if (!r || r.removed_at) fail(404, 'Avis introuvable.');
  await update('reviews', id, { removed_at: new Date().toISOString(), removed_reason: reason, removed_by: by });
  // Après un test, le vrai client peut encore donner son avis
  if (reason === 'test') {
    if (r.case_id) await update('cases', r.case_id, { review: null }); else if (r.ticket_id) await update('tickets', r.ticket_id, { review: null }); else if (r.discord_id) await rtdb.put(`review_advice/${r.discord_id}`, null);
  }
  if (r.case_id) await addEvent(r.case_id, { type: 'review', message: `Avis ${r.rating}/5 retiré par ${by} : ${REASONS[reason]}`, internal: true });
  const gone = r.discord_message_id ? await patient(() => discordFetch(`/channels/${r.discord_channel_id}/messages/${r.discord_message_id}`, { method: 'DELETE' })) : null;
  await refreshPanel().catch(() => null);
  return { discord: !!gone && (gone.ok || gone.status === 404) };
}

// ── /avis : l'avocat demande un avis à quelqu'un qu'il vient de conseiller en jeu
export const REVIEW_COMMAND = { name: 'avis', description: '[Cabinet] Demander un avis à une personne conseillée, même sans dossier', options: [{ type: 6, name: 'personne', description: 'La personne conseillée', required: true }] };
export function reviewCommand(interaction, actorFrom, editOriginal) {
  const who = interaction.data.options?.find(o => o.name === 'personne')?.value;
  const work = async () => {
    const actor = await actorFrom(interaction);
    if (!actor || actor.role < 1) return 'Réservé aux avocats du cabinet.';
    if (!isId(who) || who === actor.discord_id || interaction.data.resolved?.users?.[who]?.bot) return 'Choisissez la personne que vous avez conseillée.';
    const last = await rtdb.get(`review_advice/${who}`);
    if (last && Date.now() - Number(last) < COOLDOWN) return 'Cette personne a déjà laissé un avis ce mois-ci.';
    // Une seule demande par semaine et par personne, même à plusieurs avocats
    const now = Date.now();
    if (!(await rtdb.txn(`review_asked/${who}`, v => (v && now - Number(v) < 7 * DAY ? undefined : now))).committed) return 'Un avis lui a déjà été demandé cette semaine : n’insistez pas.';
    const r = await dm(who, { title: '⭐ Votre avis compte', description: `**${actor.rp_name || actor.global_name || actor.username}**, du cabinet Dominion Law Firm, vous a conseillé. Êtes-vous satisfait ?\n\nUne note suffit, cela prend 10 secondes. Votre avis est publié anonymement, sauf si vous choisissez d’afficher votre nom (le cabinet, lui, sait qui l’a écrit).` }, [], reviewButton('open'));
    if (r?.ok) return `⭐ Demande d’avis envoyée à <@${who}>.`;
    await rtdb.put(`review_asked/${who}`, null);
    return `<@${who}> n’accepte pas les messages privés : invitez-le à utiliser le bouton du salon des avis.`;
  };
  return { defer: { type: 5, data: { flags: 64 } }, after: async () => editOriginal(interaction, { content: await work(), allowed_mentions: { parse: [] } }) };
}

// ── Message permanent de #avis : note moyenne et bouton
const MIN_AVERAGE = 5; // en dessous, une moyenne n'est pas représentative, bonne ou mauvaise
async function panel() {
  const list = (await all('reviews')).filter(r => !r.removed_at && !r.recorded_by), n = list.length, avg = n ? list.reduce((t, r) => t + Number(r.rating), 0) / n : 0;
  return { allowed_mentions: { parse: [] }, embeds: [{ color: GOLD, title: '⭐ Avis de nos clients', description: [
    ...(n >= MIN_AVERAGE ? [`**${avg.toFixed(1).replace('.', ',')} / 5** ${stars(Math.round(avg))} — ${n} avis`, ''] : []),
    'Un avocat du cabinet vous a conseillé ou défendu, en jeu ou ici ? Donnez votre avis en un clic. Pas besoin d’avoir un dossier.', '', 'Votre avis est publié **anonymement**, sauf si vous choisissez d’afficher votre nom. Seul le cabinet sait qui l’a écrit.'].join('\n'), footer: FOOT }], components: reviewButton('open') };
}
async function refreshPanel() {
  const m = await rtdb.get('meta/review_panel');
  return m?.message_id ? patient(async () => discordFetch(`/channels/${m.channel_id}/messages/${m.message_id}`, { method: 'PATCH', body: await panel() })) : null;
}
export async function installReviews() {
  const guild = process.env.DISCORD_GUILD_ID, app = process.env.DISCORD_APPLICATION_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'Le bot n’est pas configuré (DISCORD_GUILD_ID et DISCORD_BOT_TOKEN).' };
  const ch = await ensureChannel(guild, 'channel_reviews', /avis$/i, { name: '⭐-avis', type: 0, topic: 'Les avis des clients du cabinet.',
    permission_overwrites: [{ id: guild, type: 0, allow: String(1024 + 65536), deny: '2048' }, ...(app ? [{ id: app, type: 1, allow: String(1024 + 2048 + 16384 + 65536) }] : [])] });
  if (!ch.ok) return ch;
  const m = await rtdb.get('meta/review_panel');
  if (m?.channel_id === ch.id && (await refreshPanel())?.ok) return { ok: true, created: false };
  const body = await panel(), r = await patient(() => discordFetch(`/channels/${ch.id}/messages`, { method: 'POST', body }));
  if (!r.ok) return { ok: false, reason: r.status === 403 ? 'Le bot n’a pas accès au salon des avis : ajoutez Le Greffier dans ses permissions (Voir le salon, Envoyer des messages, Intégrer des liens).' : refusal(r) };
  await discordFetch(`/channels/${ch.id}/pins/${r.data.id}`, { method: 'PUT' }).catch(() => null);
  await rtdb.put('meta/review_panel', { channel_id: ch.id, message_id: r.data.id });
  return { ok: true, created: true };
}

// Une fois : relie le salon des avis indiqué par la direction (1er janvier 2027) et y publie le message permanent.
// Salon introuvable ou refus de Discord : rien n'est changé, nouvel essai au prochain démarrage.
const CABINET_REVIEWS = '1567635642324754452';
export async function connectReviews() {
  const guild = process.env.DISCORD_GUILD_ID;
  // Une fois : message déjà publié remis à jour (moyenne dès 5 avis, avis ouverts à tous)
  if (guild && process.env.DISCORD_BOT_TOKEN && await rtdb.get('meta/review_panel') && Number(await rtdb.get('meta/review_panel_v') || 0) < 3 && (await refreshPanel())?.ok) await rtdb.put('meta/review_panel_v', 3);
  if (!guild || !process.env.DISCORD_BOT_TOKEN || await rtdb.get('meta/reviews_channel_v')) return;
  const list = await discordFetch(`/guilds/${guild}/channels`);
  if (!Array.isArray(list.data) || !list.data.some(c => c.id === CABINET_REVIEWS && [0, 5].includes(c.type))) return;
  if (!(await rtdb.txn('meta/reviews_channel_v', v => (v ? undefined : 1))).committed) return;
  await rtdb.put('tables/settings/channel_reviews', CABINET_REVIEWS); invalidateSettings();
  const r = await installReviews().catch(e => ({ ok: false, reason: e.message }));
  if (!r.ok) { console.error('[avis] installation', r.reason); await rtdb.put('meta/reviews_channel_v', null); }
}

// ── Relance (tâche quotidienne) : une seule par affaire, de 2 à 30 jours après la clôture, un seul message par client
export async function remindReviews(nowMs = Date.now()) {
  if (!(await getSettings()).channel_reviews) return { sent: 0, skipped: 'aucun salon #avis' };
  const [cases, users] = await Promise.all([all('cases'), all('users')]);
  const due = cases.filter(c => c.status === 'cloture' && !c.review && !c.review_reminded_at && c.closed_at && nowMs - Date.parse(c.closed_at) >= 2 * DAY && nowMs - Date.parse(c.closed_at) <= 30 * DAY)
    .sort((a, b) => String(b.closed_at).localeCompare(String(a.closed_at)));
  const seen = new Set();
  let sent = 0;
  for (const c of due) {
    const u = users.find(x => x.id === c.client_id);
    if (!isId(u?.discord_id) || Math.max(Number(u.site_role) || 0, Number(u.discord_role) || 0) >= 1) continue;
    await update('cases', c.id, { review_reminded_at: new Date(nowMs).toISOString() });
    if (seen.has(u.id)) continue;
    seen.add(u.id);
    const r = await dm(u.discord_id, { title: '⭐ Votre avis compte', description: `Votre dossier **${c.number}** est terminé. Êtes-vous satisfait du cabinet ?\n\nUne note suffit, cela prend 10 secondes. Votre avis est publié anonymement, sauf si vous choisissez d’afficher votre nom (le cabinet, lui, sait qui l’a écrit).\n\n_C’est notre seul rappel._` }, [], reviewButton(c.number));
    if (r?.ok) sent++;
  }
  return { sent };
}
