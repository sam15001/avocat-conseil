// Bot Discord en mode REST : aucun processus permanent nécessaire.
// Le token du bot n'est utilisé que côté serveur (fonctions Netlify).
import { DISCORD_API, SITE_URL, getSettings } from './config.mjs';
import { STATUS_BY_KEY, DOMAIN_BY_SLUG } from '../shared/domains.mjs';

const GOLD = 0xB08D57;
const COLORS = { requests: GOLD, appointments: 0x8A9BA8, active: 0xC9A96E, closed: 0x6B6B6B, admin: 0x9E4B3C, reviews: 0xD4AF37, convocations: 0x5B6B8C };

export async function discordFetch(path, { method = 'GET', body, bot = true, token, form } = {}) {
  const headers = {};
  if (bot) headers.authorization = `Bot ${process.env.DISCORD_BOT_TOKEN}`;
  if (token) headers.authorization = `Bearer ${token}`;
  let payload;
  if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
  else if (body) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(DISCORD_API() + path, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

// Envoi dans un salon configuré. Ne bloque jamais l'action principale en cas d'échec.
export async function notify(channelKey, embed, { components, content, mentions } = {}) {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return { skipped: 'no-token' };
    const settings = await getSettings();
    const channel = settings[`channel_${channelKey}`];
    if (!channel) return { skipped: 'no-channel' };
    const r = await discordFetch(`/channels/${channel}/messages`, {
      method: 'POST',
      body: { ...(content ? { content } : {}), embeds: [{ color: COLORS[channelKey] ?? GOLD, timestamp: new Date().toISOString(), footer: { text: 'Dominion Law Firm - Avocat & Conseil' }, ...embed }],
        ...(components ? { components } : {}), allowed_mentions: mentions ? { users: mentions } : { parse: [] } }
    });
    if (!r.ok) console.error('[discord] notify', channelKey, r.status, r.data);
    return r;
  } catch (e) {
    console.error('[discord] notify error', e.message);
    return { error: e.message };
  }
}

// Message privé de confirmation (le citoyen doit partager un serveur avec le bot)
// Rangée de boutons-liens vers le site : linkButtons(['Prendre rendez-vous', '/rendez-vous.html'], …)
export function linkButtons(...links) {
  return [{ type: 1, components: links.slice(0, 5).map(([label, path, emoji]) => ({ type: 2, style: 5, label, url: SITE_URL() + path, ...(emoji ? { emoji: { name: emoji } } : {}) })) }];
}

// Message d'accueil du serveur : tout passe par le site
export function welcomeMessage() {
  return {
    embeds: [{
      color: GOLD,
      title: 'Dominion Law Firm - Avocat & Conseil — Cabinet d’avocats à Los Santos',
      description: [
        'Toutes les démarches se font sur **notre site** : c’est là que votre dossier reçoit un numéro et que vous suivez son avancement.',
        '',
        '**Prendre rendez-vous** : choisissez le domaine, la prestation, puis un créneau libre. Confirmation immédiate.',
        '**Déposer une demande** : exposez votre situation et joignez vos preuves.',
        '**Mon espace** : vos dossiers, vos rendez-vous et les messages de votre avocat.',
        '',
        'Connexion en un clic avec votre compte Discord. Une question ? **Ouvrez un ticket** : un salon privé avec nos avocats. Les demandes envoyées ici en message ne sont pas traitées.'
      ].join('\n'),
      footer: { text: 'Assistant sur Discord : /cabinet, /rdv, /demande, /rediger, /ticket' }
    }],
    components: linkButtons(['Prendre rendez-vous', '/rendez-vous.html', '📅'], ['Déposer une demande', '/espace-client.html?nouvelle=1', '📝'],
      ['Mon espace', '/espace-client.html', '📂'], ['Nos honoraires', '/honoraires.html', '⚖️']).concat([{ type: 1, components: [
      // Assistant sur Discord : la réponse n'est visible que de la personne qui clique
      { type: 2, style: 1, label: 'Rendez-vous ici', emoji: { name: '📅' }, custom_id: 'wz:start:rdv' }, { type: 2, style: 1, label: 'Demande ici', emoji: { name: '📨' }, custom_id: 'wz:start:case' },
      { type: 2, style: 2, label: 'Rédiger un document', emoji: { name: '📝' }, custom_id: 'wz:start:doc' }, { type: 2, style: 2, label: 'Mes archives', emoji: { name: '📂' }, custom_id: 'arch:open' },
      { type: 2, style: 3, label: 'Ouvrir un ticket', emoji: { name: '🎫' }, custom_id: 'tk:menu' }] }]),
    allowed_mentions: { parse: [] }
  };
}

export async function postMessage(channelId, body) {
  if (!process.env.DISCORD_BOT_TOKEN) return { ok: false, status: 0 };
  return discordFetch(`/channels/${channelId}/messages`, { method: 'POST', body });
}

export async function dm(discordId, embed, buttons = [['Ouvrir mon espace client', '/espace-client.html']], extraRows = []) {
  try {
    if (!/^\d{15,22}$/.test(discordId || '')) return { skipped: 'no-discord' };
    if (!process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_DM_CONFIRMATIONS === 'false') return { skipped: true };
    const body = { embeds: [{ color: GOLD, footer: { text: 'Dominion Law Firm - Avocat & Conseil' }, ...embed }], components: [...extraRows, ...(buttons?.length ? linkButtons(...buttons) : [])] };
    import('./client-channel.mjs').then(m => m.mirrorToClient(discordId, body)).catch(() => null);
    const ch = await discordFetch('/users/@me/channels', { method: 'POST', body: { recipient_id: discordId } });
    if (!ch.ok) return ch;
    return await discordFetch(`/channels/${ch.data.id}/messages`, { method: 'POST', body });
  } catch (e) { return { error: e.message }; }
}

const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '—');
const domainName = slug => DOMAIN_BY_SLUG[slug]?.name || slug;
const statusLabel = key => STATUS_BY_KEY[key]?.label || key || '—';
export const mention = discordId => /^\d{15,22}$/.test(discordId || '') ? `<@${discordId}>` : '—';

export function formatDateFr(date, time) {
  const [y, m, d] = String(date).slice(0, 10).split('-');
  return `${d}/${m}/${y}${time ? ' à ' + String(time).slice(0, 5) : ''}`;
}

export const embeds = {
  newCase: (c, client) => ({
    title: `Nouvelle demande — ${c.number}`,
    url: `${SITE_URL()}/dossier.html?n=${c.number}`,
    description: trunc(c.description, 900),
    fields: [
      { name: 'Citoyen', value: `${client.rp_name || client.global_name || client.username}`, inline: true },
      { name: 'Discord', value: `${mention(client.discord_id)} (${client.discord_id})`, inline: true },
      { name: 'Domaine', value: domainName(c.domain), inline: true },
      ...(c.service ? [{ name: 'Prestation', value: trunc(c.service, 200), inline: true }] : []),
      ...(c.auto_lawyer ? [{ name: 'Avocat référent', value: c.auto_lawyer, inline: true }] : []),
      { name: 'Objet', value: trunc(c.title, 200) },
      { name: 'Reçue le', value: `<t:${Math.floor(new Date(c.created_at).getTime() / 1000)}:F>`, inline: true },
      { name: 'Dossier', value: `[Ouvrir sur le site](${SITE_URL()}/dossier.html?n=${c.number})`, inline: true }
    ]
  }),
  newAppointment: (a, client, lawyerName) => ({
    title: 'Nouveau rendez-vous',
    fields: [
      { name: 'Citoyen', value: `${client.rp_name || client.global_name || client.username} (${mention(client.discord_id)})`, inline: true },
      { name: 'Avocat', value: lawyerName, inline: true },
      { name: 'Date', value: formatDateFr(a.date, a.time), inline: true },
      ...(client.phone ? [{ name: 'Téléphone', value: String(client.phone), inline: true }] : []),
      { name: a.domains?.length > 1 ? 'Domaines' : 'Domaine', value: (a.domains?.length ? a.domains : [a.domain]).map(domainName).join(', '), inline: true },
      ...(a.services?.length > 1 ? [{ name: `Prestations (${a.services.length})`, value: trunc(a.services.map(x => `• ${x.name}`).join('\n'), 1000) }]
        : a.service ? [{ name: 'Prestation', value: trunc(a.service, 200), inline: true }] : []),
      ...(a.case_number ? [{ name: 'Dossier', value: a.case_number, inline: true }] : []),
      { name: 'Motif', value: trunc(a.reason, 500) }
    ]
  }),
  deleteAppointment: (a, who) => ({
    title: 'Rendez-vous supprimé',
    description: 'Le rendez-vous a été retiré de l’agenda (erreur ou test).',
    fields: [
      { name: 'Date', value: formatDateFr(a.date, a.time), inline: true },
      { name: 'Avocat', value: a.lawyer_name || '—', inline: true },
      { name: 'Supprimé par', value: who, inline: true }
    ]
  }),
  review: (r, clientName, c) => ({
    title: `${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} — Avis client`,
    description: r.comment ? `« ${trunc(r.comment, 900)} »` : '_Sans commentaire._',
    fields: [
      { name: 'Client', value: clientName, inline: true },
      { name: 'Domaine', value: domainName(c.domain), inline: true },
      ...(c.lawyer_name ? [{ name: 'Avocat', value: c.lawyer_name, inline: true }] : [])
    ]
  }),
  convocation: (v, c, clientName, by) => ({
    title: `Convocation — ${c.number}`,
    description: `${clientName} est convoqué(e) au cabinet.`,
    fields: [
      { name: 'Date', value: formatDateFr(v.date, v.time), inline: true },
      { name: 'Lieu', value: trunc(v.place, 200), inline: true },
      { name: 'Convoqué par', value: by, inline: true },
      { name: 'Motif', value: trunc(v.reason, 800) }
    ]
  }),
  cancelAppointment: (a, who, lawyerName) => ({
    title: 'Rendez-vous annulé',
    fields: [
      { name: 'Date', value: formatDateFr(a.date, a.time), inline: true },
      { name: 'Avocat', value: lawyerName, inline: true },
      { name: 'Annulé par', value: who, inline: true }
    ]
  }),
  statusChange: (c, from, to, lawyerName, by, message) => ({
    title: `Mise à jour — ${c.number}`,
    url: `${SITE_URL()}/dossier.html?n=${c.number}`,
    fields: [
      { name: 'Ancien statut', value: statusLabel(from), inline: true },
      { name: 'Nouveau statut', value: statusLabel(to), inline: true },
      { name: 'Avocat responsable', value: lawyerName || 'Non attribué', inline: true },
      { name: 'Modifié par', value: by, inline: true },
      ...(message ? [{ name: 'Commentaire', value: trunc(message, 500) }] : [])
    ]
  }),
  assign: (c, lawyerName, by) => ({
    title: `Dossier attribué — ${c.number}`,
    url: `${SITE_URL()}/dossier.html?n=${c.number}`,
    fields: [
      { name: 'Avocat', value: lawyerName, inline: true },
      { name: 'Domaine', value: domainName(c.domain), inline: true },
      { name: 'Attribué par', value: by, inline: true }
    ]
  }),
  lawyerRefused: (c, lawyerName, reason) => ({
    title: `Prise en charge refusée — ${c.number}`,
    description: `${lawyerName} a refusé le dossier. Il doit être réattribué.`,
    fields: reason ? [{ name: 'Motif', value: trunc(reason, 500) }] : []
  }),
  application: (a) => ({
    title: 'Nouvelle candidature',
    fields: [
      { name: 'Nom RP', value: a.rp_name, inline: true },
      { name: 'Poste', value: a.position, inline: true },
      { name: 'Contact', value: trunc(a.contact, 100), inline: true },
      { name: 'Motivation', value: trunc(a.motivation, 800) }
    ]
  }),
  contact: (m) => ({
    title: `Message de contact — ${trunc(m.subject, 80)}`,
    description: trunc(m.message, 900),
    fields: [{ name: 'De', value: `${m.name} (${trunc(m.contact, 100)})` }]
  })
};

// Canal à utiliser pour une mise à jour de statut
export const channelForStatus = s => (s === 'cloture' || s === 'refuse') ? 'closed' : 'active';

// Message avec fichier joint (multipart) : salon ou message privé
export async function sendFile(channelId, payload, filename, buffer, mime = 'application/pdf') {
  if (!process.env.DISCORD_BOT_TOKEN) return { ok: false, status: 0, skipped: 'no-token' };
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify({ allowed_mentions: { parse: [] }, ...payload, attachments: [{ id: 0, filename }] }));
  fd.append('files[0]', new Blob([buffer], { type: mime }), filename);
  const res = await fetch(`${DISCORD_API()}/channels/${channelId}/messages`, { method: 'POST', headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` }, body: fd });
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}
export async function dmFile(discordId, payload, filename, buffer) {
  try {
    if (!/^\d{15,22}$/.test(discordId || '')) return { ok: false, skipped: 'no-discord' };
    import('./client-channel.mjs').then(m => m.mirrorToClient(discordId, payload, { name: filename, data: buffer })).catch(() => null);
    const ch = await discordFetch('/users/@me/channels', { method: 'POST', body: { recipient_id: discordId } });
    if (!ch.ok) return ch;
    return await sendFile(ch.data.id, payload, filename, buffer);
  } catch (e) { return { ok: false, error: e.message }; }
}
export async function channelFile(channelKey, payload, filename, buffer) {
  try {
    const channel = (await getSettings())[`channel_${channelKey}`];
    if (!channel) return { ok: false, skipped: 'no-channel' };
    return await sendFile(channel, payload, filename, buffer);
  } catch (e) { return { ok: false, error: e.message }; }
}

// Modifie la réponse d'une interaction déjà « différée » (délai de 15 minutes au lieu de 3 secondes)
export const editOriginal = (interaction, body) =>
  discordFetch(`/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, { method: 'PATCH', bot: false, body: { allowed_mentions: { parse: [] }, ...body } });
