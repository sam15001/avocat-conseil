// /raccorder : une affaire commencée hors du site (rendez-vous en jeu, salon Discord ouvert à la main) devient un dossier du site.
// Tapée par un avocat dans le salon de l'affaire : le dossier est ouvert au nom du client et confié à cet avocat ;
// le salon devient le salon de suivi du client s'il n'en a pas encore (toutes les étapes du dossier y seront publiées).
import { all, get, insert, update, nextId, now, addEvent } from './store.mjs';
import { discordFetch, postMessage } from './discord.mjs';
import { getSettings, SITE_URL } from './config.mjs';
import { DOMAINS } from '../shared/domains.mjs';

const GOLD = 0xB08D57, VIEW = 1024n;
export const LINK_COMMAND = { name: 'raccorder', description: '[Cabinet] Rattacher ce salon à un nouveau dossier du site (affaire commencée en jeu ou sur Discord)', options: [
  { type: 6, name: 'client', description: 'Compte Discord du client', required: true },
  { type: 3, name: 'objet', description: 'Objet du dossier (ex. : contestation d’une amende)', required: true, min_length: 5, max_length: 140 },
  { type: 3, name: 'domaine', description: 'Domaine du droit', required: true, choices: DOMAINS.map(d => ({ name: d.name, value: d.slug })) },
  { type: 3, name: 'faits', description: 'Résumé des faits (facultatif, modifiable ensuite sur le site)', required: false, max_length: 1500 },
  { type: 3, name: 'nom_rp', description: 'Nom RP du client, s’il n’a jamais utilisé le site', required: false, max_length: 60 }] };

const opt = (i, n) => i.data.options?.find(o => o.name === n)?.value;
const ids = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);

export async function linkChannel(interaction, actor) {
  const guild = process.env.DISCORD_GUILD_ID, chId = interaction.channel_id, clientId = opt(interaction, 'client');
  if (!actor.id || !(await get('lawyers', actor.id))?.active) return 'Seul un avocat actif du cabinet (avec un compte sur le site) peut raccorder un dossier.';
  const [ch, s, users, companies, cases] = await Promise.all([discordFetch(`/channels/${chId}`), getSettings(), all('users'), all('companies'), all('cases')]);
  if (!ch.ok) return 'Le bot ne voit pas ce salon. Modifier le salon › Permissions : ajoutez le bot du cabinet avec Voir le salon et Envoyer des messages, puis recommencez.';
  if (ch.data.type !== 0) return 'Cette commande fonctionne dans un salon textuel, pas dans un fil ni un forum.';
  const siteChannels = new Set(Object.entries(s).filter(([k]) => k.startsWith('channel_')).flatMap(([, v]) => ids(v)));
  if (siteChannels.has(chId) || companies.some(c => c.channel_id === chId)) return 'Ce salon est un salon du site (notifications ou entreprise) : tapez la commande dans le salon privé de l’affaire.';
  if (!(ch.data.permission_overwrites || []).some(o => o.id === guild && (BigInt(o.deny || 0) & VIEW))) return 'Ce salon est visible par tout le monde : tapez la commande dans le salon privé de l’affaire.';
  const already = cases.find(c => c.linked_channel_id === chId && !['cloture', 'refuse'].includes(c.status));
  if (already) return `Ce salon est déjà raccordé au dossier ${already.number} : ${SITE_URL()}/dossier.html?n=${already.number}`;
  if (clientId === actor.discord_id) return 'Indiquez le compte Discord du client, pas le vôtre.';

  // Compte du client sur le site : retrouvé par son Discord, sinon créé (il pourra se connecter ensuite avec ce même Discord)
  const du = interaction.data.resolved?.users?.[clientId] || {}, dm = interaction.data.resolved?.members?.[clientId] || {};
  if (du.bot) return 'Ce compte est un bot : indiquez le compte Discord du client.';
  let client = users.find(u => u.discord_id === clientId);
  if (client && Math.max(Number(client.site_role) || 0, Number(client.discord_role) || 0) >= 1) return 'Ce compte est celui d’un membre du cabinet : indiquez le compte du client.';
  const rp = String(opt(interaction, 'nom_rp') || '').trim();
  if (!client) client = await insert('users', { discord_id: clientId, username: du.username || 'client', global_name: du.global_name || null, avatar: du.avatar || null,
    rp_name: rp || dm.nick || du.global_name || du.username || null, site_role: 0, discord_role: 0, created_at: now(), created_via: 'raccorder' });
  else if (rp && !client.rp_name) { await update('users', client.id, { rp_name: rp }); client = { ...client, rp_name: rp }; }
  const name = client.rp_name || client.global_name || client.username;
  if (client.referent_lawyer_id && client.referent_lawyer_id !== actor.id && actor.role < 2) {
    const ref = await get('lawyers', client.referent_lawyer_id);
    return `Ce client est suivi par ${ref?.display_name || 'un autre avocat'}, son avocat référent : c’est lui (ou la direction) qui raccorde ses dossiers.`;
  }

  const domain = opt(interaction, 'domaine'), title = String(opt(interaction, 'objet')).trim();
  const faits = String(opt(interaction, 'faits') || '').trim();
  const description = `${faits ? `${faits}\n\n` : ''}Affaire commencée hors du site (rendez-vous en jeu) et suivie dans le salon Discord #${ch.data.name}, raccordée au site par ${actor.rp_name || actor.global_name || actor.username}.`;
  const t = now(), seq = await nextId('case_number');
  const c = await insert('cases', { number: `AC-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, client_id: client.id, client_kind: 'particulier', company: null, company_id: null,
    domain, service: null, title, description: description.slice(0, 6000), status: 'recue', lawyer_id: null, lawyer_accepted: null, opened_by: actor.id, linked_channel_id: chId, source: 'discord', updated_at: t });
  const { assignCase } = await import('./services.mjs');
  await addEvent(c.id, { actor_id: actor.id, type: 'created', to_status: 'recue', message: `Dossier raccordé depuis le salon Discord #${ch.data.name} par ${actor.rp_name || actor.username} (affaire commencée hors du site)` });
  const actorUser = await get('users', actor.id);
  await assignCase(c, actor.id, { ...actorUser, role: actor.role }, { selfTake: true });
  // Salon de suivi : celui-ci, si le client n'en a pas encore
  const adopt = !client.channel_id;
  if (adopt) await update('users', client.id, { channel_id: chId });
  const url = `${SITE_URL()}/dossier.html?n=${c.number}`;
  await postMessage(chId, { allowed_mentions: { parse: [] }, embeds: [{ color: GOLD, title: `📁 Dossier ouvert sur le site : ${c.number}`,
    description: `**${title}** — ${DOMAINS.find(d => d.slug === domain)?.name || domain}\nClient : **${name}** · Avocat : **${actor.rp_name || actor.global_name || actor.username}**\n\n${adopt ? 'Ce salon devient le salon de suivi du client : les étapes du dossier (rendez-vous, documents, messages de l’avocat) y seront publiées.' : `Le client a déjà son salon de suivi (<#${client.channel_id}>) : les étapes du dossier y seront publiées.`}\n\nLe client suit son dossier sur le site en se connectant avec ce compte Discord : pièces, rendez-vous, documents.`,
    footer: { text: 'Dominion Law Firm - Avocat & Conseil' } }], components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir le dossier', url }] }] }).catch(() => null);
  return `✅ Dossier **${c.number}** ouvert et confié à vous. ${url}${adopt ? '' : `\nLe client avait déjà un salon de suivi (<#${client.channel_id}>) : ce salon-ci peut être archivé avec /archiver une fois vide.`}`;
}
