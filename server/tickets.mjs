// Tickets Discord : un panneau de boutons (ou /ticket) ouvre un salon privé entre la personne et le cabinet.
// À la fermeture, la conversation et les pièces jointes sont copiées dans le salon privé des archives, puis le salon
// peut être rouvert ou supprimé par un avocat. Il n'est jamais supprimé tant que la copie n'a pas été enregistrée.
import { all, get, insert, update, rtdb } from './store.mjs';
import { discordFetch, postMessage, sendFile, dmFile, editOriginal } from './discord.mjs';
import { getSettings, invalidateSettings, SITE_URL } from './config.mjs';

const GOLD = 0xB08D57, RED = 0xB5524B, GREEN = 0x8FA67A, GREY = 0x6B6B6B;
const VIEW = 1024, SEND = 2048, FILES = 32768, HISTORY = 65536;
const ALLOW = String(VIEW + SEND + FILES + HISTORY);
const MAX_OPEN = 2;             // tickets ouverts en même temps par personne
const MAX_FILE = 8 * 1048576;   // taille maximale d'une pièce copiée dans les archives
const FOOT = { text: 'Dominion Law Firm - Avocat & Conseil' };

export const TICKET_KINDS = [
  { key: 'question', label: 'Poser une question', emoji: '💬', style: 1, hint: 'Ex. : quels sont vos honoraires pour…' },
  { key: 'defense', label: 'Défense / affaire pénale', emoji: '⚖️', style: 1, hint: 'Ce qu’on vous reproche, la date, les agents, l’audience prévue…' },
  { key: 'entreprise', label: 'Entreprise / contrats', emoji: '🏢', style: 1, hint: 'Nom de l’entreprise et document ou conseil souhaité.' },
  { key: 'paiement', label: 'Paiement / abonnement', emoji: '💳', style: 2, hint: 'Montant, date et prestation concernée.' },
  { key: 'autre', label: 'Autre demande', emoji: '📁', style: 2, hint: 'Expliquez votre demande.' },
  { key: 'urgence', label: 'Urgence : garde à vue, audience', emoji: '🚨', style: 4, hint: 'Où êtes-vous ? Depuis quand ? Quel service ?' }
];
const KIND = Object.fromEntries(TICKET_KINDS.map(k => [k.key, k]));
const OFFSITE = { probono: { label: 'Pro bono', emoji: '🤝' }, hors_site: { label: 'Dossier suivi sur Discord', emoji: '📁' } }; // salons clos avec /archiver
const kindOf = t => KIND[t.kind] || OFFSITE[t.kind] || KIND.autre;
export const TICKET_COMMAND = { name: 'ticket', description: 'Ouvrir un ticket : salon privé avec les avocats du cabinet' };

const ids = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const isId = v => /^\d{15,22}$/.test(v || '');
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'client';
const num = t => String(t.id).padStart(4, '0');
const nameOf = a => a.rp_name || a.global_name || a.username || 'Membre';
const whisper = (content, extra = {}) => ({ type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] }, ...extra } });
const field = (i, id) => String(i.data.components?.flatMap(r => r.components || []).find(x => x.custom_id === id)?.value ?? '').trim();
const wait = ms => new Promise(ok => setTimeout(ok, ms));

// Discord limite la cadence (429) : on patiente le temps demandé puis on réessaie
export async function patient(fn) {
  let r = await fn();
  for (let i = 0; i < 2 && r?.status === 429; i++) { await wait(Math.min(5, Number(r.data?.retry_after) || 1) * 1000 + 100); r = await fn(); }
  return r;
}
const call = (path, opts) => patient(() => discordFetch(path, opts));

// ── Panneau
const kindRows = () => [0, 3].map(n => ({ type: 1, components: TICKET_KINDS.slice(n, n + 3).map(k => ({ type: 2, style: k.style, label: k.label, emoji: { name: k.emoji }, custom_id: `tk:open:${k.key}` })) }));
export function ticketPanel() {
  return { embeds: [{ color: GOLD, title: '🎫 Contacter le cabinet', description: [
    'Choisissez le motif ci-dessous, répondez à trois questions, et un **salon privé** s’ouvre avec nos avocats.', '',
    '🔒 Seuls vous et le cabinet voyez votre ticket.',
    '📎 Vous pouvez y joindre vos captures et documents.',
    '🚨 Réservez le bouton **Urgence** aux gardes à vue et aux audiences imminentes.', '',
    '_L’ouverture d’un ticket ne vaut pas engagement du cabinet : une convention d’honoraires est établie avant toute prise en charge._'].join('\n'), footer: FOOT }],
    components: kindRows(), allowed_mentions: { parse: [] } };
}
const menu = () => whisper('', { embeds: [{ color: GOLD, title: '🎫 Ouvrir un ticket', description: 'Quel est le motif de votre demande ?', footer: FOOT }], components: kindRows() });

const input = (custom_id, label, style, o = {}) => ({ type: 1, components: [{ type: 4, custom_id, label, style, required: true, ...o }] });
function openModal(interaction, k) {
  const m = interaction.member, known = String(m?.nick || m?.user?.global_name || m?.user?.username || '').slice(0, 60);
  return { type: 9, data: { custom_id: `tk:new:${k.key}`, title: k.label.slice(0, 45), components: [
    input('nom', 'Votre nom et prénom RP', 1, { min_length: 2, max_length: 60, ...(known.length >= 2 ? { value: known } : {}) }),
    input('objet', 'Objet', 1, { min_length: 3, max_length: 100, placeholder: 'En quelques mots' }),
    input('details', 'Votre demande', 2, { min_length: 10, max_length: 1500, placeholder: k.hint })] } };
}

// ── Message d'en-tête du ticket
function header(t) {
  const k = kindOf(t);
  return { embeds: [{ color: t.kind === 'urgence' ? RED : GOLD, title: `${k.emoji} Ticket n° ${num(t)} — ${t.subject}`, description: t.details,
    fields: [{ name: 'Demandeur', value: `${t.name} (<@${t.opener_id}>)`, inline: true }, { name: 'Motif', value: k.label, inline: true },
      { name: 'Pris en charge par', value: t.lawyer_name || '_En attente d’un avocat_', inline: true }], footer: FOOT }],
    components: [{ type: 1, components: [
      { type: 2, style: 3, label: t.lawyer_name ? 'Reprendre le ticket' : 'Prendre en charge', emoji: { name: '✋' }, custom_id: `tk:take:${t.id}` },
      { type: 2, style: 4, label: 'Fermer le ticket', emoji: { name: '🔒' }, custom_id: `tk:close:${t.id}` },
      { type: 2, style: 5, label: 'Déposer un dossier officiel', url: `${SITE_URL()}/espace-client.html?nouvelle=1` }] }] };
}

const staffRoles = s => [...new Set([...ids(s.role_avocat), ...ids(s.role_responsable), ...ids(s.role_direction)])];
const botAccess = () => process.env.DISCORD_APPLICATION_ID ? [{ id: process.env.DISCORD_APPLICATION_ID, type: 1, allow: ALLOW }] : [];
export const refusal = r => r.status === 403 ? 'Le bot n’a pas les permissions « Gérer les salons » et « Gérer les permissions » : Administration › Paramètres › Permissions du bot.' : `Discord a refusé l’opération (erreur ${r.status}).`;

// Salon ou catégorie enregistré, retrouvé par son nom, ou créé
export async function ensureChannel(guild, key, match, body) {
  const s = await getSettings({ fresh: true });
  const list = await call(`/guilds/${guild}/channels`);
  if (!list.ok || !Array.isArray(list.data)) return { ok: false, reason: refusal(list) };
  const found = list.data.find(c => c.id === s[key]) || list.data.find(c => c.type === body.type && match.test(c.name));
  let id = found?.id;
  if (!id) {
    const made = await call(`/guilds/${guild}/channels`, { method: 'POST', body });
    if (!made.ok) return { ok: false, reason: refusal(made) };
    id = made.data.id;
  }
  if (s[key] !== id) { await rtdb.put(`tables/settings/${key}`, id); invalidateSettings(); }
  return { ok: true, id, created: !found };
}
const ensureCategory = guild => ensureChannel(guild, 'category_tickets', /^(🎫 ?)?tickets$/i, { name: 'Tickets', type: 4 });

// Installation en un clic : catégorie, salon public du panneau, salon privé des archives, message épinglé
export async function installTickets() {
  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'Le bot n’est pas configuré (DISCORD_GUILD_ID et DISCORD_BOT_TOKEN).' };
  const s = await getSettings({ fresh: true });
  if (!staffRoles(s).length) return { ok: false, reason: 'Renseignez d’abord le rôle Discord « Avocat » ou « Direction » ci-dessus : sans lui, personne du cabinet ne verrait les tickets.' };
  const cat = await ensureCategory(guild);
  if (!cat.ok) return cat;
  const pub = await ensureChannel(guild, 'channel_tickets', /ouvrir-un-ticket$/i, { name: '🎫-ouvrir-un-ticket', type: 0, parent_id: cat.id, topic: 'Un bouton, trois questions, et un salon privé s’ouvre avec nos avocats.',
    permission_overwrites: [{ id: guild, type: 0, allow: String(VIEW + HISTORY), deny: String(SEND) }, ...botAccess()] });
  if (!pub.ok) return pub;
  const log = await ensureChannel(guild, 'channel_tickets_log', /archives-tickets$/i, { name: '🗄️-archives-tickets', type: 0, parent_id: cat.id, topic: 'Copie des tickets fermés (cabinet uniquement).',
    permission_overwrites: [{ id: guild, type: 0, deny: String(VIEW) }, ...botAccess(), ...staffRoles(s).map(id => ({ id, type: 0, allow: ALLOW }))] });
  if (!log.ok) return log;
  // Salon déjà existant : les conversations sont confidentielles, il doit rester invisible des clients
  if (!log.created) { const p = await call(`/channels/${log.id}/permissions/${guild}`, { method: 'PUT', body: { type: 0, deny: String(VIEW) } }); if (!p.ok) return { ok: false, reason: refusal(p) }; }
  const meta = await rtdb.get('meta/ticket_panel').catch(() => null);
  if (meta?.channel_id === pub.id && meta?.message_id) {
    const r = await call(`/channels/${pub.id}/messages/${meta.message_id}`, { method: 'PATCH', body: ticketPanel() });
    if (r.ok) return { ok: true, created: false, channel_id: pub.id };
  }
  const r = await patient(() => postMessage(pub.id, ticketPanel()));
  if (!r.ok) return { ok: false, reason: r.status === 403 ? 'Le bot n’a pas le droit d’écrire dans le salon des tickets.' : refusal(r) };
  await call(`/channels/${pub.id}/pins/${r.data.id}`, { method: 'PUT' }).catch(() => null);
  await rtdb.put('meta/ticket_panel', { channel_id: pub.id, message_id: r.data.id });
  return { ok: true, created: true, channel_id: pub.id };
}

// ── Ouverture
async function openTicket(interaction, k, actor) {
  const guild = process.env.DISCORD_GUILD_ID;
  const mine = (await all('tickets')).filter(t => t.opener_id === actor.discord_id && t.status === 'ouvert');
  const open = [];
  for (const t of mine) {
    // Salon supprimé à la main dans Discord : le ticket ne doit pas bloquer la personne
    if ((await call(`/channels/${t.channel_id}`)).status === 404) await update('tickets', t.id, { status: 'supprime', closed_at: new Date().toISOString() });
    else open.push(t);
  }
  if (open.length >= MAX_OPEN) return `Vous avez déjà ${open.length} tickets ouverts : ${open.map(t => `<#${t.channel_id}>`).join(', ')}. Écrivez dedans, ou fermez-en un.`;

  const s = await getSettings(), cat = await ensureCategory(guild);
  let t = await insert('tickets', { status: 'creation', kind: k.key, opener_id: actor.discord_id, user_id: actor.id, name: field(interaction, 'nom'), subject: field(interaction, 'objet'), details: field(interaction, 'details') });
  const body = { name: `${k.key === 'urgence' ? '🚨' : '🎫'}-${num(t)}-${slug(t.name)}`, type: 0, topic: `Ticket n° ${num(t)} — ${k.label}`, ...(cat.ok ? { parent_id: cat.id } : {}),
    permission_overwrites: [{ id: guild, type: 0, deny: String(VIEW) }, ...botAccess(), ...staffRoles(s).map(id => ({ id, type: 0, allow: ALLOW })), { id: actor.discord_id, type: 1, allow: ALLOW }] };
  let r = await call(`/guilds/${guild}/channels`, { method: 'POST', body });
  // Catégorie pleine (50 salons) : le ticket s'ouvre hors catégorie plutôt que d'échouer
  if (r.status === 400 && body.parent_id) { delete body.parent_id; r = await call(`/guilds/${guild}/channels`, { method: 'POST', body }); }
  if (!r.ok) {
    console.error('[tickets] création', r.status, r.data);
    await update('tickets', t.id, { status: 'echec' });
    return 'Votre ticket n’a pas pu être créé. Prévenez un membre du cabinet, ou passez par le site.';
  }
  t = { ...t, status: 'ouvert', channel_id: r.data.id };
  await update('tickets', t.id, { status: 'ouvert', channel_id: t.channel_id });
  const users = await all('users');
  const lawyers = (await all('lawyers')).filter(l => l.active).map(l => users.find(u => u.id === l.user_id)?.discord_id).filter(isId);
  const ping = [...new Set([actor.discord_id, ...lawyers])].slice(0, 20);
  const h = await patient(() => postMessage(t.channel_id, { content: `${k.key === 'urgence' ? '🚨 **URGENCE** ' : ''}${ping.map(id => `<@${id}>`).join(' ')}`, allowed_mentions: { users: ping }, ...header(t) }));
  if (h.ok) { await update('tickets', t.id, { header_id: h.data.id }); await call(`/channels/${t.channel_id}/pins/${h.data.id}`, { method: 'PUT' }).catch(() => null); }
  return `✅ Votre ticket est ouvert : <#${t.channel_id}>. Un avocat vous y répondra ; vous pouvez déjà y joindre vos pièces.`;
}

// ── Copie de la conversation
async function readAll(channel) {
  const out = [];
  let before = '';
  for (let i = 0; i < 20; i++) {
    const r = await call(`/channels/${channel}/messages?limit=100${before ? `&before=${before}` : ''}`);
    if (!r.ok || !Array.isArray(r.data)) return { ok: false, messages: out };
    out.push(...r.data);
    if (r.data.length < 100) return { ok: true, messages: out.reverse() };
    before = r.data.at(-1).id;
  }
  return { ok: true, partial: true, messages: out.reverse() };
}
const stamp = iso => iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }) : '';
function transcript(t, read) {
  const lines = read.messages.filter(m => m.type === undefined || [0, 19].includes(m.type)).map(m => {
    const text = [m.content, ...(m.embeds || []).map(e => [e.title, e.description].filter(Boolean).join(' : ')), ...(m.attachments || []).map(a => `[Pièce jointe : ${a.filename}]`)].filter(Boolean).join('\n    ');
    return `[${stamp(m.timestamp)}] ${m.author?.global_name || m.author?.username || '?'}${m.author?.bot ? ' (bot)' : ''}\n    ${text || '[message sans texte]'}`;
  });
  return Buffer.from(['DOMINION LAW FIRM - AVOCAT & CONSEIL', `Ticket n° ${num(t)} — ${t.subject}`, `Motif : ${(kindOf(t)).label}`, `Demandeur : ${t.name}${t.opener_id ? ` (Discord ${t.opener_id})` : ''}`,
    `Avocat : ${t.lawyer_name || 'non attribué'}`, `Ouvert le ${stamp(t.created_at)} — fermé le ${stamp(t.closed_at)} par ${t.closed_by}`, `Motif de fermeture : ${t.close_reason || '—'}`,
    '', 'DEMANDE INITIALE', t.details, '', 'CONVERSATION', ...(read.partial ? ['(seuls les 2 000 derniers messages sont repris)'] : []), ...lines, ''].join('\n'), 'utf8');
}
// Copie dans le salon des archives. Renvoie l'état réel : rien n'est annoncé comme archivé si l'envoi a échoué.
async function archive(t) {
  const s = await getSettings(), dest = s.channel_tickets_log;
  const read = await readAll(t.channel_id);
  const file = transcript(t, read), filename = `ticket-${num(t)}.txt`;
  if (!read.ok) return { ok: false, why: 'le bot n’a pas pu relire toute la conversation', file: null };
  if (!dest) return { ok: false, why: 'aucun salon d’archives des tickets n’est réglé', file, filename };
  const sent = await patient(() => sendFile(dest, { embeds: [{ color: GREY, title: `🗄️ Ticket n° ${num(t)} — ${t.subject}`, fields: [
    { name: 'Demandeur', value: t.opener_id ? `${t.name} (<@${t.opener_id}>)` : t.name, inline: true }, { name: 'Avocat', value: t.lawyer_name || '—', inline: true }, { name: 'Fermé par', value: t.closed_by, inline: true },
    { name: 'Motif de fermeture', value: t.close_reason || '—' }], footer: FOOT }] }, filename, file, 'text/plain; charset=utf-8'));
  if (!sent.ok) return { ok: false, why: 'le bot n’a pas pu écrire dans le salon d’archives', file, filename };
  const files = read.messages.filter(m => !m.author?.bot).flatMap(m => m.attachments || []), missed = [];
  const stop = Date.now() + 30_000; // la fonction est limitée à 60 secondes
  for (const a of files) {
    let ok = false;
    if (a.size <= MAX_FILE && Date.now() < stop) {
      try {
        const res = await fetch(a.url, { signal: AbortSignal.timeout(10_000) });
        if (res.ok) { const data = Buffer.from(await res.arrayBuffer()); ok = (await patient(() => sendFile(dest, { content: `📎 Ticket n° ${num(t)}` }, a.filename, data, a.content_type || 'application/octet-stream'))).ok; }
      } catch { /* pièce comptée comme non copiée */ }
    }
    if (!ok) missed.push(a.filename);
  }
  return { ok: true, url: `https://discord.com/channels/${process.env.DISCORD_GUILD_ID}/${dest}/${sent.data?.id}`, file, filename, copied: files.length - missed.length, missed };
}
const closedMessage = (t, a) => ({ embeds: [{ color: a.ok && !a.missed.length ? GREY : RED, title: '🔒 Ticket fermé', description: [
  `Par **${t.closed_by}**${t.close_reason ? ` : ${t.close_reason}` : ''}`, 'Le demandeur n’a plus accès à ce salon.', '',
  a.ok ? `🗄️ Conversation archivée${a.copied ? `, ${a.copied} pièce(s) copiée(s)` : ''}.` : `⚠️ **Conversation non archivée** : ${a.why}.`,
  ...(a.missed?.length ? [`⚠️ **Pièces non copiées, à enregistrer avant de supprimer** : ${a.missed.join(', ').slice(0, 800)}`] : [])].join('\n'), footer: FOOT }],
  components: [{ type: 1, components: [{ type: 2, style: 2, label: 'Rouvrir', emoji: { name: '🔓' }, custom_id: `tk:reopen:${t.id}` }, { type: 2, style: 4, label: 'Supprimer le salon', emoji: { name: '🗑️' }, custom_id: `tk:del:${t.id}` }] }], allowed_mentions: { parse: [] } });

async function closeTicket(id, actor, reason) {
  const before = await get('tickets', id);
  if (!before) return 'Ticket introuvable.';
  if (actor.role < 1 && before.opener_id !== actor.discord_id) return 'Seuls le demandeur et le cabinet peuvent fermer ce ticket.';
  // Deux fermetures en même temps : une seule passe
  const lock = await rtdb.txn(`tables/tickets/${id}/status`, v => (v === 'ouvert' ? 'ferme' : undefined));
  if (!lock.committed) return 'Ce ticket est déjà fermé.';
  const t = { ...before, status: 'ferme', closed_at: new Date().toISOString(), closed_by: nameOf(actor), close_reason: reason || null };
  await update('tickets', id, { closed_at: t.closed_at, closed_by: t.closed_by, close_reason: t.close_reason });
  if (isId(t.opener_id)) await call(`/channels/${t.channel_id}/permissions/${t.opener_id}`, { method: 'DELETE' });
  const a = await archive(t);
  await update('tickets', id, { archived: a.ok || null, archive_url: a.url || null });
  await patient(() => postMessage(t.channel_id, closedMessage(t, a)));
  const askReview = isId(t.opener_id) && !!t.lawyer_name && !t.review; // un avocat a suivi le ticket
  if (a.file) await dmFile(t.opener_id, { embeds: [{ color: GOLD, title: `Ticket n° ${num(t)} fermé`, description: `**${t.subject}**${t.close_reason ? `\nMotif : ${t.close_reason}` : ''}\n\nVoici la copie de votre échange avec le cabinet. Pour toute nouvelle demande, ouvrez un autre ticket.${askReview ? '\n\n⭐ Votre avis nous aide : notez le cabinet en un clic.' : ''}`, footer: FOOT }],
    ...(askReview ? { components: (await import('./reviews.mjs')).reviewButton(`T${t.id}`) } : {}) }, a.filename, a.file);
  return '🔒 Ticket fermé.';
}

async function takeTicket(id, actor) {
  if (actor.role < 1) return whisper('Réservé aux avocats du cabinet.');
  const t = await get('tickets', id);
  if (!t || t.status !== 'ouvert') return whisper('Ce ticket n’est plus ouvert.');
  if (t.lawyer_discord_id === actor.discord_id) return whisper('Vous suivez déjà ce ticket.');
  if (t.lawyer_discord_id && actor.role < 2) return whisper(`Ce ticket est déjà suivi par ${t.lawyer_name}.`);
  const lawyer = actor.id ? await get('lawyers', actor.id) : null;
  const next = { ...t, lawyer_discord_id: actor.discord_id, lawyer_name: lawyer?.display_name || nameOf(actor) };
  await update('tickets', id, { lawyer_discord_id: next.lawyer_discord_id, lawyer_name: next.lawyer_name });
  await postMessage(t.channel_id, { content: `<@${t.opener_id}>`, allowed_mentions: { users: [t.opener_id] }, embeds: [{ color: GREEN, description: `✋ **${next.lawyer_name}** prend votre ticket en charge.` }] });
  return { type: 7, data: { ...header(next), allowed_mentions: { parse: [] } } };
}

async function reopenTicket(id, actor) {
  const t = await get('tickets', id);
  if (!t || t.status !== 'ferme') return 'Ce ticket ne peut pas être rouvert.';
  const r = isId(t.opener_id) ? await call(`/channels/${t.channel_id}/permissions/${t.opener_id}`, { method: 'PUT', body: { type: 1, allow: ALLOW } }) : { ok: true };
  if (!r.ok) return `Le demandeur n’a pas pu retrouver l’accès : ${refusal(r)}`;
  await update('tickets', id, { status: 'ouvert', closed_at: null, closed_by: null, close_reason: null, archived: null });
  await patient(() => postMessage(t.channel_id, { ...(isId(t.opener_id) ? { content: `<@${t.opener_id}>`, allowed_mentions: { users: [t.opener_id] } } : {}), embeds: [{ color: GREEN, description: `🔓 Rouvert par **${nameOf(actor)}**. Pour le refermer, ${OFFSITE[t.kind] ? 'retapez `/archiver`' : 'utilisez le bouton du message épinglé'}.` }] }));
  return '🔓 Ticket rouvert.';
}

async function deleteTicket(id) {
  const t = await get('tickets', id);
  if (!t || t.status !== 'ferme') return 'Fermez d’abord ce ticket.';
  if (!t.archived) {
    const a = await archive(t);
    if (!a.ok) return `Salon conservé : ${a.why}. Corrigez-le (Administration › Paramètres › Installer les tickets), puis réessayez.`;
    await update('tickets', id, { archived: true });
    if (a.missed.length) return `Conversation archivée, mais ces pièces n’ont pas pu être copiées : ${a.missed.join(', ').slice(0, 800)}. Enregistrez-les, puis recliquez sur « Supprimer le salon ».`;
  }
  const r = await call(`/channels/${t.channel_id}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) return refusal(r);
  await update('tickets', id, { status: 'supprime' });
  return null; // le salon n'existe plus : aucune réponse à afficher
}

// ── /archiver : clôt un salon suivi à la main sur Discord (pro bono, affaire absente du site). Même traitement qu'un ticket fermé,
// plus une fiche dans le salon des dossiers clôturés avec un lien vers la conversation archivée.
export const ARCHIVE_COMMAND = { name: 'archiver', description: '[Cabinet] Clore et archiver ce salon (pro bono ou affaire absente du site)', options: [
  { type: 3, name: 'client', description: 'Nom RP du client', required: true, max_length: 60 },
  { type: 3, name: 'objet', description: 'Objet de l’affaire (ex. : défense pénale)', required: true, max_length: 100 },
  { type: 3, name: 'resultat', description: 'Résultat ou motif de clôture (visible du client)', required: false, max_length: 500 },
  { type: 6, name: 'compte', description: 'Compte Discord du client (son accès est retiré, il reçoit une copie)', required: false },
  { type: 5, name: 'pro_bono', description: 'Affaire pro bono (oui par défaut)', required: false }] };
async function archiveChannel(interaction, actor) {
  const opt = n => interaction.data.options?.find(o => o.name === n)?.value;
  const guild = process.env.DISCORD_GUILD_ID, id = interaction.channel_id, compte = opt('compte');
  const s = await getSettings();
  const [ch, tickets, users, companies] = await Promise.all([call(`/channels/${id}`), all('tickets'), all('users'), all('companies')]);
  if (!ch.ok) return 'Le bot ne voit pas ce salon. Modifier le salon › Permissions : ajoutez Le Greffier, avec Voir le salon et Voir les anciens messages. Puis recommencez.';
  if (ch.data.type !== 0) return 'Cette commande fonctionne dans un salon textuel, pas dans un fil ni un forum.';
  // Garde-fous : jamais un salon du site, un espace client ou entreprise, ni un salon que tout le monde voit
  const used = new Set([...Object.entries(s).filter(([k]) => k.startsWith('channel_')).flatMap(([, v]) => String(v || '').split(',').map(x => x.trim())), ...users.map(u => u.channel_id), ...companies.map(c => c.channel_id)].filter(Boolean));
  if (used.has(id)) return 'Ce salon est utilisé par le site (notifications, espace client ou entreprise) : il ne peut pas être archivé.';
  if (!(ch.data.permission_overwrites || []).some(o => o.id === guild && (BigInt(o.deny || 0) & BigInt(VIEW)))) return 'Ce salon est visible par tout le monde : tapez la commande dans le salon privé de l’affaire.';
  const mine = tickets.filter(t => t.channel_id === id && t.status !== 'supprime').at(-1);
  if (mine?.status === 'ferme') return 'Ce salon est déjà archivé.';
  const lawyer = actor.id ? await get('lawyers', actor.id) : null, by = lawyer?.display_name || nameOf(actor);
  let t = mine;
  if (!t) {
    const u = compte ? users.find(x => x.discord_id === compte) : null;
    t = await insert('tickets', { status: 'ouvert', kind: opt('pro_bono') === false ? 'hors_site' : 'probono', channel_id: id, opener_id: isId(compte) ? compte : null, user_id: u?.id || null, name: String(opt('client')).trim(),
      subject: String(opt('objet')).trim(), details: `Affaire suivie dans le salon #${ch.data.name}.`, lawyer_name: by, lawyer_discord_id: actor.discord_id });
  }
  const said = await closeTicket(t.id, actor, String(opt('resultat') || '').trim());
  t = await get('tickets', t.id);
  if (!t.archived) return `${said} ⚠️ Mais la conversation n’a pas pu être archivée : lisez le message ci-dessus avant de supprimer le salon.`;
  const dest = s.channel_archives || s.channel_closed;
  const card = dest ? await patient(() => postMessage(dest, { allowed_mentions: { parse: [] }, embeds: [{ color: GREY, title: `${kindOf(t).emoji} Dossier clôturé : ${kindOf(t).label}`, description: `**${t.subject}**${t.close_reason ? `\n${t.close_reason}` : ''}`,
    fields: [{ name: 'Client', value: t.name, inline: true }, { name: 'Avocat', value: t.lawyer_name || '—', inline: true }, { name: 'Clôturé par', value: t.closed_by, inline: true }, { name: 'Clôturé le', value: stamp(t.closed_at), inline: true }], footer: FOOT }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Voir la conversation', url: t.archive_url }] }] })) : { ok: false };
  return `🗄️ Salon archivé.${card.ok ? ' La fiche est dans le salon des dossiers clôturés.' : ' ⚠️ La fiche n’a pas pu être publiée dans le salon des dossiers clôturés : vérifiez Administration › Dossiers clôturés.'} Vous pouvez maintenant supprimer ce salon avec le bouton ci-dessus.`;
}

// ── Routage des boutons et formulaires « tk: » et de /ticket
const later = (interaction, work) => ({ defer: { type: 5, data: { flags: 64 } }, after: async () => { const content = await work(); if (content) await editOriginal(interaction, { content }); } });
const NO_ACTOR = 'Les tickets s’ouvrent depuis le serveur Discord du cabinet, avec un compte actif.';

export async function ticketInteraction(interaction, actorFrom) {
  if (interaction.type === 2 && interaction.data.name === 'archiver') return later(interaction, async () => {
    const actor = interaction.member ? await actorFrom(interaction) : null;
    return !actor || actor.role < 1 ? 'Réservé aux avocats du cabinet.' : archiveChannel(interaction, actor);
  });
  if (interaction.type === 2) return interaction.member ? menu() : whisper(NO_ACTOR);
  const [, action, arg] = interaction.data.custom_id.split(':');
  if (!interaction.member) return whisper(NO_ACTOR);
  if (action === 'menu') return menu();
  // Le formulaire doit s'afficher en moins de 3 secondes : aucune lecture en base avant
  if (action === 'open') return KIND[arg] ? openModal(interaction, KIND[arg]) : whisper('Motif inconnu.');
  if (action === 'close') return { type: 9, data: { custom_id: `tk:closem:${arg}`, title: 'Fermer le ticket', components: [
    input('motif', 'Motif (facultatif, visible du demandeur)', 2, { required: false, max_length: 500, placeholder: 'Ex. : demande traitée' })] } };
  const guarded = fn => later(interaction, async () => { const actor = await actorFrom(interaction); return actor ? fn(actor) : NO_ACTOR; });
  const staff = fn => guarded(actor => (actor.role < 1 ? 'Réservé aux avocats du cabinet.' : fn(actor)));
  if (action === 'new' && KIND[arg]) return guarded(actor => openTicket(interaction, KIND[arg], actor));
  if (action === 'closem') return guarded(actor => closeTicket(arg, actor, field(interaction, 'motif')));
  if (action === 'reopen') return staff(actor => reopenTicket(arg, actor));
  if (action === 'del') return staff(() => deleteTicket(arg));
  if (action === 'take') { const actor = await actorFrom(interaction); return actor ? takeTicket(arg, actor) : whisper(NO_ACTOR); }
  return whisper('Action inconnue.');
}
