// Commandes slash Discord reçues par HTTP (Interactions Endpoint URL).
// Aucun bot connecté en permanence : Discord appelle /api/discord/interactions.
import crypto from 'node:crypto';
import { all, withCache } from './store.mjs';
import { getSettings, roleFromDiscordRoles, SITE_URL } from './config.mjs';
import { getCase, changeStatus, assignCase, canManageCase, stats, isClosed, saveReview, convoke } from './services.mjs';
import { decidePayment } from './payments.mjs';
const recent = (a, b) => String(b.updated_at).localeCompare(String(a.updated_at));
import { HttpError } from './http.mjs';
import { STATUSES, STATUS_BY_KEY, DOMAIN_BY_SLUG } from '../shared/domains.mjs';
import { formatDateFr, linkButtons, welcomeMessage } from './discord.mjs';
import { TICKET_COMMAND, ticketInteraction } from './tickets.mjs';
import { CONTRACT_COMMAND, contractCommand, contractModal, contractButton, contractEdit } from './contract-bot.mjs';

// Commandes ouvertes à tous : elles renvoient vers le site
export const PUBLIC_COMMANDS = [
  { name: 'rdv', description: 'Prendre rendez-vous : domaine, avocat, créneau libre' },
  { name: 'demande', description: 'Déposer une demande juridique au cabinet' },
  { name: 'site', description: 'Le site du cabinet : rendez-vous, demandes, suivi de vos dossiers' }
];

export const COMMANDS = [
  ...PUBLIC_COMMANDS,
  TICKET_COMMAND,
  { ...CONTRACT_COMMAND, description: 'Établir un contrat de travail (CDI, CDD, CTT) avec l’assistant', options: CONTRACT_COMMAND.options.map(o => ({ ...o, required: false })) },
  { name: 'rediger', description: 'Rédiger un document ou un contrat avec l’assistant (questions à remplir)' },
  { name: 'cabinet', description: 'Assistant du cabinet : document, rendez-vous, demande, archives' },
  { name: 'dossiers', description: 'Lister les nouvelles demandes ou vos dossiers en cours',
    options: [{ type: 3, name: 'filtre', description: 'Quels dossiers afficher', required: false,
      choices: [{ name: 'Nouvelles demandes', value: 'nouvelles' }, { name: 'Mes dossiers', value: 'mes' }, { name: 'Tous les dossiers actifs', value: 'actifs' }] }] },
  { name: 'agenda', description: 'Cabinet : afficher les prochains rendez-vous' },
  { name: 'dossier', description: "Afficher le détail d'un dossier",
    options: [{ type: 3, name: 'numero', description: 'Numéro du dossier (ex. AC-2026-0001)', required: true }] },
  { name: 'attribuer', description: 'Attribuer un dossier à un avocat',
    options: [
      { type: 3, name: 'numero', description: 'Numéro du dossier', required: true },
      { type: 6, name: 'avocat', description: 'Avocat à qui confier le dossier', required: true }] },
  { name: 'statut', description: "Modifier le statut d'un dossier",
    options: [
      { type: 3, name: 'numero', description: 'Numéro du dossier', required: true },
      { type: 3, name: 'statut', description: 'Nouveau statut', required: true, choices: STATUSES.map(s => ({ name: s.label, value: s.key })) },
      { type: 3, name: 'commentaire', description: 'Message transmis au client', required: false }] },
  { name: 'convocation', description: 'Convoquer le client d’un dossier (message privé + salon #convocation)',
    options: [
      { type: 3, name: 'numero', description: 'Numéro du dossier', required: true },
      { type: 3, name: 'date', description: 'Date (JJ/MM/AAAA)', required: true },
      { type: 3, name: 'heure', description: 'Heure (HH:MM)', required: true },
      { type: 3, name: 'lieu', description: 'Lieu de la convocation', required: true },
      { type: 3, name: 'motif', description: 'Motif de la convocation', required: true }] },
  { name: 'stats', description: 'Nombre de dossiers actifs et statistiques du cabinet' }
];

// ── Boutons sous chaque nouvelle demande (#nouveaux-dossiers)
export async function caseButtons(number) {
  const lawyers = (await all('lawyers')).filter(l => l.active).sort((a, b) => String(a.display_name).localeCompare(String(b.display_name), 'fr')).slice(0, 25);
  return [
    { type: 1, components: [
      { type: 2, style: 3, label: 'Prendre le dossier', emoji: { name: '✋' }, custom_id: `dtake:${number}` },
      { type: 2, style: 4, label: 'Refuser la demande', custom_id: `drefuse:${number}` },
      { type: 2, style: 5, label: 'Ouvrir sur le site', url: `${SITE_URL()}/dossier.html?n=${number}` }] },
    ...(lawyers.length ? [{ type: 1, components: [{ type: 3, custom_id: `dassign:${number}`, placeholder: 'Attribuer à un avocat…', min_values: 1, max_values: 1,
      options: lawyers.map(l => ({ label: String(l.display_name).slice(0, 100), value: String(l.user_id) })) }] }] : [])
  ];
}

// Remplace les boutons du message par la suite donnée
function settle(interaction, text) {
  const e = (interaction.message?.embeds || [])[0] || {};
  const fields = (e.fields || []).filter(f => f.name !== 'Suite donnée');
  return { type: 7, data: { embeds: [{ ...e, fields: [...fields, { name: 'Suite donnée', value: text.slice(0, 1000) }] }], components: [] } };
}

const modalValue = (i, id) => i.data.components?.flatMap(r => r.components || []).find(x => x.custom_id === id)?.value ?? '';

async function caseComponent(interaction) {
  const [kind, number] = interaction.data.custom_id.split(':');
  const actor = await actorFrom(interaction);
  if (!actor) return reply('Action possible uniquement sur le serveur du cabinet.');
  if (!actor.id) return reply('Connectez-vous une fois au site avec Discord pour lier votre compte, puis réessayez.');
  const c = await getCase(number);
  if (!c) return reply('Dossier introuvable.');
  if (isClosed(c.status)) return settle(interaction, `Dossier déjà ${STATUS_BY_KEY[c.status].label.toLowerCase()}.`);

  if (kind === 'dtake') {
    if (actor.role < 1) return reply('Réservé aux avocats du cabinet.');
    if (c.lawyer_id && c.lawyer_id !== actor.id) return reply(`Ce dossier est déjà confié à ${c.lawyer_name}.`);
    if (c.lawyer_id === actor.id) return settle(interaction, `Pris en charge par **${c.lawyer_name}**.`);
    const lawyer = (await all('lawyers')).find(l => l.user_id === actor.id && l.active);
    if (!lawyer) return reply("Vous n'avez pas de fiche avocat active sur le site.");
    const u = await assignCase(c, actor.id, actor, { selfTake: true });
    return settle(interaction, `✋ Pris en charge par **${u.lawyer_name}** (<t:${Math.floor(Date.now() / 1000)}:R>).`);
  }
  if (actor.role < 2) return reply('Seuls les responsables juridiques et la direction peuvent attribuer ou refuser une demande.');
  if (kind === 'dassign') {
    const u = await assignCase(c, Number(interaction.data.values?.[0]), actor);
    return settle(interaction, `Attribué à **${u.lawyer_name}** par ${actor.rp_name || actor.global_name || actor.username}.`);
  }
  if (kind === 'drefuse') {
    return { type: 9, data: { custom_id: `drefusem:${number}`, title: `Refuser ${number}`.slice(0, 45), components: [
      { type: 1, components: [{ type: 4, custom_id: 'motif', label: 'Motif (envoyé au client)', style: 2, required: true, min_length: 5, max_length: 800, placeholder: 'Ex. : la demande ne relève pas de nos domaines.' }] }] } };
  }
  if (kind === 'drefusem') {
    const motif = modalValue(interaction, 'motif').trim();
    await changeStatus(c, 'refuse', actor, motif);
    return settle(interaction, `Refusée par ${actor.rp_name || actor.global_name || actor.username} : ${motif}`);
  }
  return reply('Action inconnue.');
}

// ── Paiements du service documentaire : Valider / Refuser (motif obligatoire) depuis #nouveaux-dossiers
async function paymentComponent(interaction) {
  const [kind, raw] = interaction.data.custom_id.split(':');
  const actor = await actorFrom(interaction);
  if (!actor) return reply('Action possible uniquement sur le serveur du cabinet.');
  if (!actor.id || actor.role < 1) return reply('Seuls les avocats du cabinet valident les paiements.');
  const lawyer = (await all('lawyers')).find(l => l.user_id === actor.id);
  const who = { id: actor.id, name: lawyer?.display_name || actor.rp_name || actor.global_name || actor.username };
  const settle = p => ({ type: 7, data: { components: [], content: p.status === 'valide' ? `✅ Validé par ${who.name}` : `❌ Refusé par ${who.name} : ${p.reason}`, allowed_mentions: { parse: [] } } });
  if (kind === 'payno') return { type: 9, data: { custom_id: `paynom:${raw}`, title: 'Refuser le paiement', components: [
    { type: 1, components: [{ type: 4, custom_id: 'motif', label: 'Motif du refus (envoyé au client)', style: 2, required: true, min_length: 5, max_length: 500, placeholder: 'Ex. : la capture ne montre pas le montant ni le destinataire.' }] }] } };
  if (kind === 'payok') return settle(await decidePayment(Number(raw), 'valide', '', who));
  return settle(await decidePayment(Number(raw), 'refuse', modalValue(interaction, 'motif'), who));
}

// ── Avis : bouton reçu en message privé à la clôture du dossier
async function reviewComponent(interaction) {
  const [kind, number] = interaction.data.custom_id.split(':');
  const who = interaction.user?.id || interaction.member?.user?.id;
  const c = await getCase(number);
  if (!c || c.client_discord_id !== who) return reply('Dossier introuvable.');
  if (c.review) return { type: 7, data: { components: [], embeds: interaction.message?.embeds, content: 'Merci, votre avis a déjà été enregistré.' } };
  if (kind === 'review') {
    return { type: 9, data: { custom_id: `reviewm:${number}`, title: 'Votre avis sur le cabinet', components: [
      { type: 1, components: [{ type: 4, custom_id: 'note', label: 'Note de 1 à 5', style: 1, required: true, min_length: 1, max_length: 3, placeholder: '5' }] },
      { type: 1, components: [{ type: 4, custom_id: 'commentaire', label: 'Commentaire (facultatif, publié)', style: 2, required: false, max_length: 800 }] }] } };
  }
  await saveReview(c, who, modalValue(interaction, 'note'), modalValue(interaction, 'commentaire'));
  return { type: 7, data: { components: [], embeds: interaction.message?.embeds, content: '⭐ Merci pour votre avis ! Il a été transmis au cabinet.' } };
}

// Vérification Ed25519 exigée par Discord
export function verifySignature(rawBody, signature, timestamp, publicKeyHex) {
  try {
    if (!signature || !timestamp || !publicKeyHex) return false;
    const key = crypto.createPublicKey({
      key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyHex, 'hex')]),
      format: 'der', type: 'spki'
    });
    return crypto.verify(null, Buffer.from(timestamp + rawBody), key, Buffer.from(signature, 'hex'));
  } catch { return false; }
}

const reply = (content, { embeds, components, ephemeral = true } = {}) =>
  ({ type: 4, data: { content, embeds, components, flags: ephemeral ? 64 : 0, allowed_mentions: { parse: [] } } });

function publicReply(name) {
  const GOLD = 0xB08D57;
  if (name === 'rdv') return reply(null, { embeds: [{ color: GOLD, title: 'Prendre rendez-vous',
    description: 'Les rendez-vous se prennent sur le site, en 1 minute : choisissez le domaine, la prestation, puis un créneau libre. Votre avocat est prévenu aussitôt et vous recevez la confirmation ici en message privé.' }],
    components: linkButtons(['Prendre rendez-vous', '/rendez-vous.html', '📅'], ['Nos honoraires', '/honoraires.html', '⚖️']) });
  if (name === 'demande') return reply(null, { embeds: [{ color: GOLD, title: 'Déposer une demande',
    description: 'Exposez votre situation sur le site et joignez vos preuves. Votre demande reçoit un numéro de dossier et vous suivez chaque étape depuis votre espace client.' }],
    components: linkButtons(['Déposer une demande', '/espace-client.html?nouvelle=1', '📝'], ['Mon espace', '/espace-client.html', '📂']) });
  const w = welcomeMessage();
  return reply(null, { embeds: w.embeds, components: w.components });
}

const opt = (i, name) => i.data.options?.find(o => o.name === name)?.value;
const link = n => `[${n}](${SITE_URL()}/dossier.html?n=${n})`;

async function actorFrom(interaction) {
  const member = interaction.member;
  if (!member) return null; // commande envoyée en message privé
  const settings = await getSettings();
  const discordRole = roleFromDiscordRoles(member.roles || [], settings);
  const site = (await all('users')).find(u => u.discord_id === member.user.id) || null;
  if (site?.disabled) return null;
  return {
    id: site?.id ?? null,
    discord_id: member.user.id,
    username: member.user.username,
    global_name: member.user.global_name,
    rp_name: site?.rp_name,
    role: Math.max(discordRole, site?.site_role ?? 0, site?.discord_role ?? 0)
  };
}

export const handleInteraction = interaction => withCache(() => handleInner(interaction));

async function handleInner(interaction) {
  if (interaction.type === 1) return { type: 1 }; // PING
  try {
    // Contrats : questionnaire (5), boutons de signature et de validation (3)
    if (interaction.type === 5 && interaction.data?.custom_id?.startsWith('contrat:')) return await contractModal(interaction);
    if (interaction.type === 3 && interaction.data?.custom_id?.startsWith('cedit:')) return await contractEdit(interaction);
    if (interaction.type === 3 && /^(csign|crefuse|cvalid):/.test(interaction.data?.custom_id || '')) return await contractButton(interaction);
    // Assistant : menus et cases à remplir (rédaction, contrat de travail, rendez-vous, demande)
    if (interaction.type === 2 && ['contrat', 'rediger', 'cabinet', 'rdv', 'demande'].includes(interaction.data?.name)) {
      const w = await (await import('./bot-wizard.mjs')).wizardCommand(interaction);
      if (w) return w;
      if (interaction.data.name === 'contrat') return await contractCommand(interaction);
      return publicReply(interaction.data.name);
    }
  } catch (e) { console.error('[contrat]', e); return reply('Erreur lors du traitement du contrat, réessayez.'); }
  try {
    const cid = interaction.data?.custom_id || '';
    if (cid.startsWith('nom:')) return (await import('./welcome-name.mjs')).nameInteraction(interaction);
    if ((interaction.type === 2 && interaction.data?.name === 'ticket') || cid.startsWith('tk:')) return await ticketInteraction(interaction, actorFrom);
    if ((interaction.type === 3 || interaction.type === 5) && /^(dtake|dassign|drefuse|drefusem):/.test(cid)) return await caseComponent(interaction);
    if ((interaction.type === 3 || interaction.type === 5) && /^(review|reviewm):/.test(cid)) return await reviewComponent(interaction);
    if ((interaction.type === 3 || interaction.type === 5) && /^(payok|payno|paynom):/.test(cid)) return await paymentComponent(interaction);
    if ((interaction.type === 3 || interaction.type === 5) && cid.startsWith('wz:')) return await (await import('./bot-wizard.mjs')).wizardComponent(interaction);
    if ((interaction.type === 3 || interaction.type === 5) && /^convm?:/.test(cid)) return await (await import('./routes/convocations.mjs')).convocationComponent(interaction);
    if (interaction.type === 3 && cid.startsWith('arch:')) return await (await import('./doc-archive-panel.mjs')).archiveComponent(interaction, await actorFrom(interaction));
  } catch (e) {
    if (e instanceof HttpError) return reply(e.message);
    console.error('[boutons]', e); return reply('Erreur interne, réessayez.');
  }
  if (interaction.type !== 2) return reply('Interaction non prise en charge.');
  if (PUBLIC_COMMANDS.some(c => c.name === interaction.data?.name)) return publicReply(interaction.data.name);

  const actor = await actorFrom(interaction);
  if (!actor) return reply('Utilisez cette commande sur le serveur du cabinet.');
  if (actor.role < 1) return reply("Cette commande est réservée aux membres du cabinet. Pour vos démarches, passez par le site :", { components: linkButtons(['Prendre rendez-vous', '/rendez-vous.html'], ['Mon espace', '/espace-client.html']) });
  const name = interaction.data.name;

  try {
    if (name === 'dossiers') {
      const filtre = opt(interaction, 'filtre') || (actor.role >= 2 ? 'nouvelles' : 'mes');
      let rows;
      if (filtre === 'mes' || actor.role < 2) {
        rows = (await all('cases')).filter(c => c.lawyer_id === (actor.id ?? -1) && !isClosed(c.status)).sort(recent).slice(0, 15);
      } else if (filtre === 'nouvelles') {
        rows = (await all('cases')).filter(c => ['recue', 'attente'].includes(c.status) && !c.archived).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).slice(0, 15);
      } else {
        const L = new Map((await all('lawyers')).map(l => [l.user_id, l]));
        rows = (await all('cases')).filter(c => !isClosed(c.status) && !c.archived).sort(recent).slice(0, 15).map(c => ({ ...c, lawyer: L.get(c.lawyer_id)?.display_name }));
      }
      if (!rows.length) return reply('Aucun dossier à afficher.');
      return reply(null, { embeds: [{ color: 0xB08D57, title: 'Dossiers', description: rows.map(r =>
        `**${link(r.number)}** · ${STATUS_BY_KEY[r.status].label}\n${r.title.slice(0, 80)} — ${DOMAIN_BY_SLUG[r.domain]?.name || r.domain}${r.lawyer ? ` — ${r.lawyer}` : ''}`).join('\n\n') }] });
    }

    if (name === 'agenda') {
      const mine = actor.role < 2;
      const [appts, lawyers, users] = await Promise.all([all('appointments'), all('lawyers'), all('users')]);
      const L = new Map(lawyers.map(l => [l.user_id, l])), U = new Map(users.map(u => [u.id, u]));
      const today = new Date().toISOString().slice(0, 10);
      const rows = appts.filter(a => a.status === 'confirme' && a.date >= today && (!mine || a.lawyer_id === (actor.id ?? -1)))
        .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 15)
        .map(a => { const u = U.get(a.client_id); return { date: a.date, time: a.time, reason: a.reason, lawyer: L.get(a.lawyer_id)?.display_name, client: u ? (u.rp_name || u.global_name || u.username) : '—' }; });
      if (!rows.length) return reply('Aucun rendez-vous à venir.');
      return reply(null, { embeds: [{ color: 0x8A9BA8, title: 'Prochains rendez-vous', description: rows.map(r =>
        `**${formatDateFr(r.date, r.time)}** — ${r.client} avec ${r.lawyer}\n${r.reason.slice(0, 100)}`).join('\n\n') }] });
    }

    if (name === 'dossier') {
      const c = await getCase(opt(interaction, 'numero'));
      if (!c || !canManageCase(actor, c)) return reply('Dossier introuvable ou non attribué à vous.');
      return reply(null, { embeds: [{ color: 0xB08D57, title: c.number, url: `${SITE_URL()}/dossier.html?n=${c.number}`, description: c.description.slice(0, 1000), fields: [
        { name: 'Objet', value: c.title.slice(0, 200) },
        { name: 'Client', value: c.client_name || c.company || '—', inline: true },
        { name: 'Statut', value: STATUS_BY_KEY[c.status].label, inline: true },
        { name: 'Avocat', value: c.lawyer_name || 'Non attribué', inline: true }] }] });
    }

    if (name === 'attribuer') {
      if (actor.role < 2) return reply('Seuls les responsables juridiques et la direction peuvent attribuer un dossier.');
      if (!actor.id) return reply("Connectez-vous une fois au site pour lier votre compte avant d'utiliser cette commande.");
      const c = await getCase(opt(interaction, 'numero'));
      if (!c) return reply('Dossier introuvable.');
      const lawyerDiscord = opt(interaction, 'avocat');
      const u = (await all('users')).find(x => x.discord_id === lawyerDiscord);
      const lawyer = u && (await all('lawyers')).find(l => l.user_id === u.id && l.active);
      if (!lawyer) return reply("Ce membre n'a pas de fiche avocat active sur le site.");
      const updated = await assignCase(c, lawyer.user_id, actor);
      return reply(`Dossier ${link(c.number)} attribué à **${updated.lawyer_name}**.`, { ephemeral: false });
    }

    if (name === 'statut') {
      if (!actor.id) return reply("Connectez-vous une fois au site pour lier votre compte avant d'utiliser cette commande.");
      const c = await getCase(opt(interaction, 'numero'));
      if (!c || !canManageCase(actor, c)) return reply('Dossier introuvable ou non attribué à vous.');
      const to = opt(interaction, 'statut');
      await changeStatus(c, to, actor, opt(interaction, 'commentaire') || null);
      return reply(`Dossier ${link(c.number)} : ${STATUS_BY_KEY[c.status].label} → **${STATUS_BY_KEY[to].label}**.`, { ephemeral: false });
    }

    if (name === 'convocation') {
      if (!actor.id) return reply("Connectez-vous une fois au site pour lier votre compte avant d'utiliser cette commande.");
      const c = await getCase(opt(interaction, 'numero'));
      if (!c || !canManageCase(actor, c)) return reply('Dossier introuvable ou non attribué à vous.');
      const m = String(opt(interaction, 'date') || '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
      const h = String(opt(interaction, 'heure') || '').trim().replace(/h/i, ':').match(/^(\d{1,2}):?(\d{2})?$/);
      if (!m) return reply('Date invalide : utilisez le format JJ/MM/AAAA (ex. 14/11/2026).');
      if (!h || +h[1] > 23 || +(h[2] || 0) > 59) return reply('Heure invalide : utilisez le format HH:MM (ex. 18:30).');
      const date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, time = `${h[1].padStart(2, '0')}:${h[2] || '00'}`;
      const r = await convoke(c, actor, { date, time, place: opt(interaction, 'lieu'), reason: opt(interaction, 'motif') }, { background: true });
      return reply(`Convocation envoyée pour ${link(c.number)} : ${c.client_name}, le ${formatDateFr(date, time)}.${r.dm ? '' : ' (Message privé impossible : le client a peut-être bloqué les MP. Il est mentionné dans #convocation.)'}`);
    }

    if (name === 'stats') {
      const s = await stats();
      return reply(null, { embeds: [{ color: 0xB08D57, title: 'Activité du cabinet', fields: [
        { name: 'Dossiers actifs', value: String(s.totals.active), inline: true },
        { name: 'En attente', value: String(s.totals.pending), inline: true },
        { name: 'Non attribués', value: String(s.totals.unassigned), inline: true },
        { name: 'Clôturés', value: String(s.totals.closed), inline: true },
        { name: 'Total', value: String(s.totals.total), inline: true },
        { name: 'RDV à venir', value: String(s.appointments.upcoming), inline: true }] }] });
    }
    return reply('Commande inconnue.');
  } catch (e) {
    if (e instanceof HttpError) return reply(e.message);
    console.error('[interactions]', e);
    return reply('Erreur interne, réessayez.');
  }
}
