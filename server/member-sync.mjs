// Membres du serveur Discord du cabinet → comptes du site.
// Le site fonctionne sans connexion permanente à Discord (Vercel), il ne reçoit donc pas l'événement « arrivée d'un membre » :
// il relit la liste des membres (bouton de l'administration, tâche quotidienne, et à l'ouverture des onglets Clients / Entreprises).
// Il faut activer « Server Members Intent » pour le bot (Discord Developer Portal › Bot › Privileged Gateway Intents).
import { all, insert, update, now, rtdb } from './store.mjs';
import { discordFetch } from './discord.mjs';
import { getSettings, roleFromDiscordRoles, hasSiteBadge, badgesConfigured, badgesFromRoles } from './config.mjs';

const THROTTLE = 5 * 60 * 1000;

export async function syncMembers({ force = false } = {}) {
  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'Bot non configuré (DISCORD_GUILD_ID et DISCORD_BOT_TOKEN).' };
  if (!force) {
    const last = Number(await rtdb.get('meta/members_sync_at').catch(() => 0)) || 0;
    if (Date.now() - last < THROTTLE) return { ok: true, skipped: true };
  }
  await rtdb.put('meta/members_sync_at', Date.now()).catch(() => null);
  // Liste complète, 1 000 membres par page
  const members = [];
  for (let after = '0', i = 0; i < 20; i++) {
    const r = await discordFetch(`/guilds/${guild}/members?limit=1000&after=${after}`);
    if (!r.ok) return { ok: false, reason: r.status === 403 ? 'Discord refuse la liste des membres : activez « Server Members Intent » pour le bot (Developer Portal › Bot).' : `Discord a répondu ${r.status}.` };
    members.push(...r.data);
    if (r.data.length < 1000) break;
    after = r.data[r.data.length - 1].user.id;
  }
  const settings = await getSettings({ fresh: true });
  if (!badgesConfigured(settings)) return { ok: false, reason: 'Indiquez d’abord les rôles Discord « Client » et « Entreprise » dans Administration › Paramètres : seuls les membres qui ont l’un de ces badges reçoivent un compte.' };
  const byDiscord = new Map((await all('users')).map(u => [u.discord_id, u]));
  let created = 0, updated = 0;
  for (const m of members) {
    const d = m.user;
    if (!d || d.bot) continue;
    const badge = hasSiteBadge(m.roles || [], settings);
    const nick = typeof m.nick === 'string' && m.nick.trim() ? m.nick.trim().slice(0, 80) : null;
    const fields = { username: d.username, global_name: d.global_name || null, avatar: d.avatar || null, discord_role: roleFromDiscordRoles(m.roles || [], settings), badges: badgesFromRoles(m.roles || [], settings), in_guild: true };
    const u = byDiscord.get(d.id);
    // Sans badge Client / Entreprise : pas de compte créé ; un compte créé par la synchronisation et jamais utilisé est masqué
    if (!badge) {
      if (u && u.source === 'discord' && !u.last_login && !u.no_badge) { await update('users', u.id, { no_badge: true }); updated++; }
      continue;
    }
    fields.no_badge = false;
    if (!u) {
      await insert('users', { discord_id: d.id, ...fields, ...(nick ? { rp_name: nick } : {}), source: 'discord', joined_at: m.joined_at || now() });
      created++;
    } else if (u.username !== fields.username || u.global_name !== fields.global_name || (u.discord_role ?? 0) !== fields.discord_role || JSON.stringify(u.badges || {}) !== JSON.stringify(fields.badges) || !u.in_guild || u.no_badge || (nick && !u.rp_name)) {
      await update('users', u.id, { ...fields, ...(nick && !u.rp_name ? { rp_name: nick } : {}) });
      updated++;
    }
  }
  // Partis du serveur : signalés, le compte et ses dossiers restent
  const present = new Set(members.map(m => m.user?.id));
  let left = 0;
  for (const u of byDiscord.values()) if (u.in_guild && !present.has(u.discord_id)) { await update('users', u.id, { in_guild: false }); left++; }
  return { ok: true, members: members.filter(m => !m.user?.bot && hasSiteBadge(m.roles || [], settings)).length, created, updated, left };
}
