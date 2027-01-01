// Salon #convocation : chaque convocation s'ouvre dans un fil privé. Seuls le client convoqué, son avocat et les membres qui
// gèrent les fils (direction) le voient. En cas d'échec, rien n'est publié dans le salon : le message privé reste envoyé.
import { discordFetch } from './discord.mjs';
import { getSettings } from './config.mjs';
import { patient } from './tickets.mjs';

const VIEW = 1024n, ADMIN = 8n;
const FOOT = { text: 'Dominion Law Firm - Avocat & Conseil' };
const isId = v => /^\d{15,22}$/.test(v || '');
const call = (path, opts) => patient(() => discordFetch(path, opts));

// Le membre voit-il le salon ? true, false, ou null si Discord ne permet pas de le savoir
async function canSee(guild, channel, userId) {
  const [m, roles] = await Promise.all([call(`/guilds/${guild}/members/${userId}`), call(`/guilds/${guild}/roles`)]);
  if (m.status === 404) return false;
  if (!m.ok || !Array.isArray(m.data?.roles) || !Array.isArray(roles.data)) return null;
  const mine = [guild, ...m.data.roles], ow = channel.permission_overwrites || [];
  let p = roles.data.filter(r => mine.includes(r.id)).reduce((t, r) => t | BigInt(r.permissions || 0), 0n);
  if (p & ADMIN) return true;
  const apply = list => { for (const o of list) p &= ~BigInt(o.deny || 0); for (const o of list) p |= BigInt(o.allow || 0); };
  apply(ow.filter(o => o.id === guild)); apply(ow.filter(o => o.id !== guild && m.data.roles.includes(o.id))); apply(ow.filter(o => o.id === userId));
  return !!(p & VIEW);
}

export async function postConvocation({ client, lawyer, name, thread }, body) {
  try {
    const guild = process.env.DISCORD_GUILD_ID;
    if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, why: 'le bot n’est pas configuré' };
    if (!isId(client)) return { ok: false, why: 'ce client n’a pas de compte Discord lié' };
    const message = { content: `<@${client}>`, allowed_mentions: { users: [client] }, ...body, embeds: (body.embeds || []).map(e => ({ footer: FOOT, ...e })) };
    if (thread) { const r = await call(`/channels/${thread}/messages`, { method: 'POST', body: message }); if (r.ok) return { ok: true, thread }; }
    const s = await getSettings(), list = await call(`/guilds/${guild}/channels`), chans = Array.isArray(list.data) ? list.data : [];
    const parent = s.channel_convocations || chans.find(c => c.type === 0 && /convocations?$/i.test(c.name))?.id;
    if (!parent) return { ok: false, why: 'aucun salon #convocation n’est réglé (Administration › Paramètres)' };
    const made = await call(`/channels/${parent}/threads`, { method: 'POST', body: { name: `Convocation — ${name}`.slice(0, 100), type: 12, invitable: false, auto_archive_duration: 10080 } });
    if (!made.ok) return { ok: false, why: made.status === 403 ? 'il manque au bot « Créer des fils privés » (Administration › Paramètres › Donner les permissions au bot)' : `Discord a refusé le fil privé (erreur ${made.status})` };
    const id = made.data.id;
    const added = await call(`/channels/${id}/thread-members/${client}`, { method: 'PUT' });
    if (isId(lawyer) && lawyer !== client) await call(`/channels/${id}/thread-members/${lawyer}`, { method: 'PUT' });
    const r = await call(`/channels/${id}/messages`, { method: 'POST', body: message });
    if (!r.ok) return { ok: false, why: r.status === 403 ? 'il manque au bot « Envoyer des messages dans les fils » (Administration › Paramètres › Donner les permissions au bot)' : `Discord a refusé le message (erreur ${r.status})` };
    const ch = chans.find(c => c.id === parent);
    if (!added.ok || (ch && await canSee(guild, ch, client) === false)) return { ok: false, thread: id, why: 'le client ne voit pas le salon #convocation : ouvrez-le à son rôle dans Discord' };
    return { ok: true, thread: id };
  } catch (e) { console.error('[convocation]', e.message); return { ok: false, why: 'Discord n’a pas répondu' }; }
}
// Réponse du client ou changement : une ligne dans le fil existant
export const noteConvocation = (thread, description) => (thread ? call(`/channels/${thread}/messages`, { method: 'POST', body: { allowed_mentions: { parse: [] }, embeds: [{ color: 0x5B6B8C, description, footer: FOOT }] } }).catch(() => null) : null);
