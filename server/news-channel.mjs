// Salon #actualités : chaque article publié sur le site y est annoncé (image, résumé, bouton vers l'article complet).
// Article modifié → l'annonce suit ; article dépublié ou supprimé → l'annonce est retirée.
import { all, get, update, rtdb } from './store.mjs';
import { discordFetch } from './discord.mjs';
import { getSettings, invalidateSettings, SITE_URL } from './config.mjs';
import { ensureChannel, patient, refusal } from './tickets.mjs';
import { newsImage } from './routes/public.mjs';

const NAME = /actualit[eé]s?$/i;
const DEFAULT_ID = '1588512204930416832'; // salon des actualités du Discord du cabinet, si rien n'est réglé dans Paramètres
const call = (path, opts) => patient(() => discordFetch(path, opts));

// Salon réglé, retrouvé par son nom (texte ou annonces), ou créé en lecture seule
async function newsChannel() {
  const guild = process.env.DISCORD_GUILD_ID, app = process.env.DISCORD_APPLICATION_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'le bot n’est pas configuré' };
  const s = await getSettings({ fresh: true });
  if (s.channel_actualites) return { ok: true, id: s.channel_actualites };
  const list = await call(`/guilds/${guild}/channels`);
  const found = Array.isArray(list.data) ? list.data.find(c => c.id === DEFAULT_ID && [0, 5].includes(c.type)) || list.data.find(c => c.type === 5 && NAME.test(String(c.name).normalize('NFC'))) : null;
  if (found) { await rtdb.put('tables/settings/channel_actualites', found.id); invalidateSettings(); return { ok: true, id: found.id }; }
  return ensureChannel(guild, 'channel_actualites', NAME, { name: '📰-actualités', type: 0, topic: 'Les actualités du cabinet : le résumé ici, l’article complet sur le site.',
    permission_overwrites: [{ id: guild, type: 0, allow: String(1024 + 65536), deny: '2048' }, ...(app ? [{ id: app, type: 1, allow: String(1024 + 2048 + 16384 + 65536) }] : [])] });
}

function card(n) {
  const url = `${SITE_URL()}/actualites.html?a=${encodeURIComponent(n.slug)}`, img = newsImage(n);
  return { allowed_mentions: { parse: [] }, embeds: [{ color: 0xB08D57, author: { name: `📰 ${n.category}` }, title: String(n.title).slice(0, 256), url, description: n.excerpt,
    ...(img ? { image: { url: SITE_URL() + img } } : {}), footer: { text: 'Dominion Law Firm - Avocat & Conseil' }, timestamp: n.created_at }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Lire l’article complet', url }] }] };
}

// Met Discord en accord avec l'article. create : autorise une première annonce (nouvel article, ou envoi demandé)
export async function syncNews(id, { create = false } = {}) {
  try {
    const n = await get('news', id);
    if (!n) return { ok: false, why: 'article introuvable' };
    const path = n.discord_message_id ? `/channels/${n.discord_channel_id}/messages/${n.discord_message_id}` : null;
    if (!n.published) { if (path) await dropNews(n); return { ok: true, skipped: true }; }
    if (path) {
      const r = await call(path, { method: 'PATCH', body: card(n) });
      if (r.ok) return { ok: true };
      if (r.status !== 404) return { ok: false, why: refusal(r) };
      await update('news', id, { discord_channel_id: null, discord_message_id: null }); // annonce supprimée à la main
    }
    if (!create) return { ok: true, skipped: true };
    const ch = await newsChannel();
    if (!ch.ok) return { ok: false, why: ch.reason };
    const r = await call(`/channels/${ch.id}/messages`, { method: 'POST', body: card(n) });
    if (!r.ok) return { ok: false, why: r.status === 403 ? 'le bot n’a pas accès au salon des actualités : ajoutez Le Greffier dans ses permissions (Voir le salon, Envoyer des messages, Intégrer des liens)' : r.status === 404 ? 'le salon des actualités n’existe plus : videz ou corrigez son identifiant dans Paramètres' : `Discord a refusé le message (erreur ${r.status})` };
    await update('news', id, { discord_channel_id: ch.id, discord_message_id: r.data.id });
    return { ok: true, sent: true };
  } catch (e) { console.error('[actualités]', id, e.message); return { ok: false, why: 'Discord n’a pas répondu' }; }
}

export async function dropNews(n) {
  if (!n?.discord_message_id) return;
  const r = await call(`/channels/${n.discord_channel_id}/messages/${n.discord_message_id}`, { method: 'DELETE' }).catch(() => ({ ok: false }));
  if ((r.ok || r.status === 404) && await get('news', n.id)) await update('news', n.id, { discord_channel_id: null, discord_message_id: null });
}

// Articles déjà en ligne : du plus ancien au plus récent, pour que le dernier soit en bas du salon
export async function sendMissingNews() {
  const until = Date.now() + 40_000;
  const todo = (await all('news')).filter(n => n.published && !n.discord_message_id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  let done = 0;
  for (const n of todo) {
    if (Date.now() > until) break;
    const r = await syncNews(n.id, { create: true });
    if (!r.ok) return { done, left: todo.length - done, error: r.why };
    done++;
  }
  return { done, left: todo.length - done };
}
