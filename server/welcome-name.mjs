// Salon « Bienvenue » : le membre donne le nom de son personnage, le bot met à jour son pseudo Discord et son nom RP sur le site.
// Le nom se donne une seule fois (il figure sur les dossiers et les contrats) ; ensuite, le cabinet le corrige.
import { all, update, rtdb } from './store.mjs';
import { discordFetch, postMessage, editOriginal } from './discord.mjs';
import { getSettings, SITE_URL } from './config.mjs';
import { ensureChannel, refusal } from './tickets.mjs';

const GOLD = 0xB08D57;
const FOOT = { text: 'Dominion Law Firm - Avocat & Conseil' };
const key = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const whisper = (content, extra = {}) => ({ type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] }, ...extra } });

export async function welcomePanel() {
  const s = await getSettings();
  return { embeds: [{ color: GOLD, title: '👋 Bienvenue chez Dominion Law Firm', description: [
    'Pour commencer, indiquez le **nom de votre personnage**. Il servira pour vos demandes, vos contrats et vos dossiers.', '',
    '> **1.** Appuyez sur **Donner mon nom**.', '> **2.** Écrivez le prénom et le nom de votre personnage, puis confirmez.', '> **3.** Votre pseudo est mis à jour et vous recevez le rôle **Citoyen**.', '',
    `⚠️ Vous ne pourrez plus changer ce nom ensuite. En cas d’erreur, ouvrez un ticket${s.channel_tickets ? ` dans <#${s.channel_tickets}>` : ''}.`].join('\n'),
    image: { url: `${SITE_URL()}/assets/img/bienvenue-discord.png` }, footer: FOOT }],
    components: [{ type: 1, components: [{ type: 2, style: 3, label: 'Donner mon nom', emoji: { name: '✍️' }, custom_id: 'nom:open' },
      { type: 2, style: 2, label: 'Ouvrir un ticket', emoji: { name: '🎫' }, custom_id: 'tk:menu' }] }], allowed_mentions: { parse: [] } };
}

// Publie (ou met à jour) le message dans le salon « bienvenue », retrouvé par son nom ou créé
export async function installWelcome() {
  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'Le bot n’est pas configuré (DISCORD_GUILD_ID et DISCORD_BOT_TOKEN).' };
  const ch = await ensureChannel(guild, 'channel_bienvenue', /bienvenue?$/i, { name: '👋-bienvenue', type: 0, topic: 'Donnez le nom de votre personnage pour commencer.',
    permission_overwrites: [{ id: guild, type: 0, allow: String(1024 + 65536), deny: '2048' }, ...(process.env.DISCORD_APPLICATION_ID ? [{ id: process.env.DISCORD_APPLICATION_ID, type: 1, allow: String(1024 + 2048 + 16384 + 65536) }] : [])] });
  if (!ch.ok) return ch;
  const panel = await welcomePanel(), meta = await rtdb.get('meta/welcome_name_panel').catch(() => null);
  if (meta?.channel_id === ch.id && meta?.message_id && (await discordFetch(`/channels/${ch.id}/messages/${meta.message_id}`, { method: 'PATCH', body: panel })).ok) return { ok: true, created: false };
  const r = await postMessage(ch.id, panel);
  if (!r.ok) return { ok: false, reason: r.status === 403 ? 'Le bot n’a pas le droit d’écrire dans le salon de bienvenue : donnez-lui « Voir le salon », « Envoyer des messages » et « Intégrer des liens ».' : refusal(r) };
  await discordFetch(`/channels/${ch.id}/pins/${r.data.id}`, { method: 'PUT' }).catch(() => null);
  await rtdb.put('meta/welcome_name_panel', { channel_id: ch.id, message_id: r.data.id });
  return { ok: true, created: true };
}

// Connexion au site : le client doit d'abord avoir donné son nom RP dans le salon « bienvenue ».
// Renvoie { ok, name, channel }. Sans message de bienvenue publié, rien n'est exigé (sinon plus personne ne pourrait entrer).
// Un client déjà inscrit avec un prénom et un nom valables n'a rien à refaire.
export async function nameGate(discordId, existing) {
  const [panel, given] = await Promise.all([rtdb.get('meta/welcome_name_panel'), rtdb.get(`discord_names/${discordId}`)]);
  if (given?.name) return { ok: true, name: given.name };
  if (!panel?.message_id) return { ok: true };
  return { ok: !!(existing?.rp_name && cleanName(existing.rp_name).name), channel: panel.channel_id };
}

// « tony MORETTI » → « Tony Moretti » ; un nom déjà mis en forme (McCoy, de la Vega) reste tel quel
export function cleanName(raw) {
  const s = String(raw || '').replace(/[’`]/g, '\'').replace(/\s+/g, ' ').trim();
  if (s.length > 32) return { error: 'Discord limite les pseudos à 32 caractères : raccourcissez le nom.' };
  if (!/^\p{L}[\p{L}'. -]*$/u.test(s)) return { error: 'Utilisez seulement des lettres, espaces, tirets et apostrophes.' };
  if (s.split(' ').filter(w => /\p{L}{2,}/u.test(w)).length < 2) return { error: 'Indiquez le prénom **et** le nom de votre personnage.' };
  return { name: s.split(' ').map(w => (w === w.toLowerCase() || (w.length > 2 && w === w.toUpperCase())) ? w.toLowerCase().replace(/(^|[-'])\p{L}/gu, x => x.toUpperCase()) : w).join(' ') };
}

// Rôle « Citoyen » : réglage de l'administration, sinon retrouvé par son nom sur le serveur
async function giveCitizen(guild, member) {
  let id = String((await getSettings()).role_citoyen || '').split(',')[0].trim();
  if (!id) {
    const r = await discordFetch(`/guilds/${guild}/roles`);
    id = Array.isArray(r.data) ? r.data.find(x => /^citoyens?$/i.test(String(x.name || '').trim()))?.id : null;
  }
  if (!id) { console.error('[bienvenue] rôle citoyen introuvable'); return false; }
  if ((member.roles || []).includes(id)) return true;
  const r = await discordFetch(`/guilds/${guild}/members/${member.user.id}/roles/${id}`, { method: 'PUT' });
  if (!r.ok) console.error('[bienvenue] rôle citoyen', r.status, r.data);
  return r.ok;
}
const NO_ROLE = '\n⚠️ Le rôle **Citoyen** n’a pas pu vous être donné : ouvrez un ticket, le cabinet s’en occupe.';

async function setName(interaction, raw) {
  const me = interaction.member.user.id, guild = process.env.DISCORD_GUILD_ID;
  const { name, error } = cleanName(raw);
  if (error) return `❌ ${error}`;
  const done = await rtdb.get(`discord_names/${me}`);
  if (done) return `Vous avez déjà donné votre nom : **${done.name}**. Pour le corriger, ouvrez un ticket.${await giveCitizen(guild, interaction.member) ? '' : NO_ROLE}`;
  // Personne ne prend le nom d'un avocat ou d'un autre client
  const [users, lawyers, names] = await Promise.all([all('users'), all('lawyers'), rtdb.get('discord_names')]);
  const mine = users.find(u => u.discord_id === me), k = key(name);
  if (users.some(u => u.discord_id !== me && key(u.rp_name) === k) || lawyers.some(l => l.user_id !== mine?.id && key(l.display_name) === k) || Object.entries(names || {}).some(([id, n]) => id !== me && key(n.name) === k))
    return '❌ Ce nom est déjà utilisé. Si c’est bien celui de votre personnage, ouvrez un ticket.';
  const r = await discordFetch(`/guilds/${guild}/members/${me}`, { method: 'PATCH', body: { nick: name } });
  if (!r.ok) {
    console.error('[bienvenue] pseudo', r.status, r.data);
    return r.status === 403 ? '❌ Le bot n’a pas le droit de changer votre pseudo. Prévenez le cabinet. (Le propriétaire du serveur et les membres dont le rôle est au-dessus de celui du bot doivent se renommer eux-mêmes.)' : '❌ Discord n’a pas accepté le changement, réessayez dans un instant.';
  }
  await rtdb.put(`discord_names/${me}`, { name, at: new Date().toISOString() });
  if (mine) await update('users', mine.id, { rp_name: name });
  const role = await giveCitizen(guild, interaction.member);
  return `✅ Bienvenue, **${name}** ! Votre pseudo est à jour${role ? ' et vous avez le rôle **Citoyen**' : ''}. Vous pouvez maintenant vous connecter au site : ${SITE_URL()}/connexion.html${role ? '' : NO_ROLE}`;
}

export function nameInteraction(interaction) {
  if (!interaction.member) return whisper('Utilisez ce bouton depuis le serveur Discord du cabinet.');
  if (interaction.data.custom_id === 'nom:open') return { type: 9, data: { custom_id: 'nom:set', title: 'Le nom de votre personnage', components: [
    { type: 1, components: [{ type: 4, custom_id: 'nom', label: 'Prénom et nom', style: 1, required: true, min_length: 3, max_length: 32, placeholder: 'Ex. : Tony Moretti' }] }] } };
  const raw = interaction.data.components?.flatMap(r => r.components || []).find(x => x.custom_id === 'nom')?.value;
  return { defer: { type: 5, data: { flags: 64 } }, after: async () => editOriginal(interaction, { content: await setName(interaction, raw) }) };
}
