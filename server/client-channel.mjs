// Salon Discord privé de chaque client particulier (personne physique) : il y reçoit tous ses documents et
// le suivi de ses demandes, et son avocat référent (plus la direction) peut suivre et lui répondre.
import { all, get, update } from './store.mjs';
import { discordFetch, postMessage } from './discord.mjs';
import { getSettings, SITE_URL } from './config.mjs';

const GOLD = 0xB08D57;
const ALLOW = String(1024 + 2048 + 32768 + 65536), VIEW = String(1024);
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'client';
const ids = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const isClient = u => u && Math.max(Number(u.site_role) || 0, Number(u.discord_role) || 0) < 1 && /^\d{15,22}$/.test(u.discord_id || '');
const nameOf = u => u.rp_name || u.global_name || u.username || 'client';

async function category(guild) {
  const s = await getSettings();
  if (s.category_clients) return s.category_clients;
  const list = await discordFetch(`/guilds/${guild}/channels`);
  const found = list.ok && Array.isArray(list.data) ? list.data.find(c => c.type === 4 && /^clients?( particuliers)?$/i.test(c.name)) : null;
  if (found) return found.id;
  const made = await discordFetch(`/guilds/${guild}/channels`, { method: 'POST', body: { name: 'Clients', type: 4, permission_overwrites: [{ id: guild, type: 0, deny: VIEW }] } });
  return made.ok ? made.data.id : null;
}
// Qui voit le salon : le client, son avocat référent (à défaut le rôle Avocat), le responsable et la direction
async function overwrites(u, guild) {
  const s = await getSettings();
  const ref = u.referent_lawyer_id ? await get('users', u.referent_lawyer_id) : null;
  const lawyerSide = /^\d{15,22}$/.test(ref?.discord_id || '') ? [{ id: ref.discord_id, type: 1, allow: ALLOW }] : ids(s.role_avocat).map(id => ({ id, type: 0, allow: ALLOW }));
  return [{ id: guild, type: 0, deny: VIEW },
    ...(process.env.DISCORD_APPLICATION_ID ? [{ id: process.env.DISCORD_APPLICATION_ID, type: 1, allow: ALLOW }] : []),
    ...[...ids(s.role_responsable), ...ids(s.role_direction)].map(id => ({ id, type: 0, allow: ALLOW })),
    ...lawyerSide, { id: u.discord_id, type: 1, allow: ALLOW }];
}

export async function createClientChannel(u) {
  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'Le bot n’est pas configuré (DISCORD_GUILD_ID et DISCORD_BOT_TOKEN).' };
  if (!isClient(u)) return { ok: false, reason: 'Salon réservé aux clients particuliers ayant un compte Discord (pas aux membres du cabinet).' };
  if (u.channel_id) return { ok: true, channel_id: u.channel_id, existed: true };
  const parent = await category(guild);
  const r = await discordFetch(`/guilds/${guild}/channels`, { method: 'POST', body: { name: `👤-${slug(nameOf(u))}`, type: 0, ...(parent ? { parent_id: parent } : {}),
    topic: `Espace privé de ${nameOf(u)} avec Dominion Law Firm : demandes, rendez-vous, documents.`, permission_overwrites: await overwrites(u, guild) } });
  if (!r.ok) return { ok: false, reason: r.status === 403 ? 'Le bot n’a pas les permissions « Gérer les salons » et « Gérer les permissions » : Administration › Paramètres › Permissions du bot.' : `Discord a refusé la création du salon (erreur ${r.status}).` };
  await update('users', u.id, { channel_id: r.data.id });
  await postMessage(r.data.id, { content: `<@${u.discord_id}>`, allowed_mentions: { users: [u.discord_id] }, embeds: [{ color: GOLD, title: `Bienvenue, ${nameOf(u)}`,
    description: `Ce salon privé vous relie au cabinet **Dominion Law Firm**.\n\nVous y retrouvez automatiquement vos demandes, rendez-vous et documents, et votre avocat référent peut vous y répondre.\n\nVotre espace : ${SITE_URL()}/espace-client.html`, footer: { text: 'Dominion Law Firm - Avocat & Conseil' } }] }).catch(() => null);
  return { ok: true, channel_id: r.data.id };
}

// Crée le salon d'un client particulier s'il n'existe pas encore (silencieux en cas d'échec)
export async function ensureClientChannel(userId) {
  const u = await get('users', userId);
  if (!isClient(u) || u.channel_id) return u?.channel_id || null;
  return (await createClientChannel(u).catch(() => ({}))).channel_id || null;
}

// Avocat référent changé : l'accès au salon suit
export async function syncClientChannel(u, beforeRefId = null) {
  if (!u?.channel_id || !process.env.DISCORD_BOT_TOKEN) return;
  const s = await getSettings();
  const before = beforeRefId ? await get('users', beforeRefId) : null, after = u.referent_lawyer_id ? await get('users', u.referent_lawyer_id) : null;
  if (/^\d{15,22}$/.test(before?.discord_id || '') && before.discord_id !== after?.discord_id) await discordFetch(`/channels/${u.channel_id}/permissions/${before.discord_id}`, { method: 'DELETE' }).catch(() => null);
  if (/^\d{15,22}$/.test(after?.discord_id || '')) {
    await discordFetch(`/channels/${u.channel_id}/permissions/${after.discord_id}`, { method: 'PUT', body: { type: 1, allow: ALLOW } }).catch(() => null);
    for (const id of ids(s.role_avocat)) await discordFetch(`/channels/${u.channel_id}/permissions/${id}`, { method: 'DELETE' }).catch(() => null);
    await postMessage(u.channel_id, { embeds: [{ color: GOLD, description: `👤 Votre avocat référent est maintenant **${after.rp_name || after.global_name || after.username}**.` }] }).catch(() => null);
  } else for (const id of ids(s.role_avocat)) await discordFetch(`/channels/${u.channel_id}/permissions/${id}`, { method: 'PUT', body: { type: 0, allow: ALLOW } }).catch(() => null);
}

// Copie dans le salon du client ce que le cabinet lui envoie en message privé (documents, demandes, rendez-vous).
// Seuls les boutons-liens sont repris : les boutons d'action (signer, refuser…) restent dans ses messages privés.
export async function mirrorToClient(discordId, body, file = null) {
  if (!/^\d{15,22}$/.test(discordId || '')) return;
  const u = (await all('users')).find(x => x.discord_id === discordId);
  if (!isClient(u) || !u.channel_id) return;
  const components = (body.components || []).map(row => ({ ...row, components: (row.components || []).filter(b => b.style === 5) })).filter(row => row.components.length);
  const payload = { ...body, components, allowed_mentions: { parse: [] } };
  if (file) { const { sendFile } = await import('./discord.mjs'); return noteClientChannel(u, await sendFile(u.channel_id, payload, file.name, file.data)); }
  return noteClientChannel(u, await postMessage(u.channel_id, payload));
}

// Dernier échec d'envoi dans le salon du client (affiché dans son profil), effacé au prochain envoi réussi
export async function noteClientChannel(u, r) {
  if (!u?.id || !r) return r;
  const { channelFailure } = await import('./company-channel.mjs');
  const err = r.ok ? null : r.skipped ? null : channelFailure(r);
  if ((u.channel_error || null) !== err) await update('users', u.id, { channel_error: err }).catch(() => null);
  return r;
}
export async function testClientChannel(u, text = null) {
  if (!u?.channel_id) return { ok: false, reason: 'Aucun salon lié à ce client : collez l’identifiant de son salon « espace client », ou créez-le.' };
  const { sendFile } = await import('./discord.mjs');
  const r = await sendFile(u.channel_id, { embeds: [{ color: 0x3BA55D, title: '🔔 Espace client', description: text || `Test du salon de **${nameOf(u)}** : les documents et le suivi de ses demandes arrivent bien ici.`, footer: { text: 'Dominion Law Firm - Avocat & Conseil' } }] }, 'test.txt', Buffer.from('Test de réception des documents : ce fichier peut être supprimé.\n'));
  await noteClientChannel(u, r);
  const { channelFailure } = await import('./company-channel.mjs');
  return r.ok ? { ok: true } : { ok: false, reason: channelFailure(r).replace(/la fiche de l’entreprise/g, 'le profil du client') };
}
