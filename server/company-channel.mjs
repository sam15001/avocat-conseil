// Salon Discord privé de chaque entreprise cliente : ses contrats, documents et abonnements y arrivent automatiquement.
// Le salon est créé par le bot (catégorie « Entreprises »), visible seulement par les représentants de l'entreprise et l'équipe du cabinet.
import { get, update } from './store.mjs';
import { discordFetch, sendFile, postMessage } from './discord.mjs';
import { getSettings, SITE_URL } from './config.mjs';
import { listCompanies, findCompanyByName } from './companies.mjs';

const GOLD = 0xB08D57, GREEN = 0x8FA67A, RED = 0xB5524B;
// Voir le salon, écrire, joindre des fichiers, lire l'historique
const ALLOW = String(1024 + 2048 + 32768 + 65536);
const VIEW = String(1024);
const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'entreprise';
const repIds = co => (Array.isArray(co.rep_ids) ? co.rep_ids : Object.values(co.rep_ids || {})).map(Number).filter(Boolean);

async function repDiscordIds(co) {
  const out = [];
  for (const id of repIds(co)) { const u = await get('users', id); if (/^\d{15,22}$/.test(u?.discord_id || '')) out.push(u.discord_id); }
  return out;
}

// Catégorie « Entreprises » : réglage de l'administration, sinon trouvée ou créée sur le serveur
async function category(guild) {
  const s = await getSettings();
  if (s.category_companies) return s.category_companies;
  const list = await discordFetch(`/guilds/${guild}/channels`);
  const found = list.ok && Array.isArray(list.data) ? list.data.find(c => c.type === 4 && /^entreprises?$/i.test(c.name)) : null;
  if (found) return found.id;
  const made = await discordFetch(`/guilds/${guild}/channels`, { method: 'POST', body: { name: 'Entreprises', type: 4, permission_overwrites: [{ id: guild, type: 0, deny: VIEW }] } });
  return made.ok ? made.data.id : null;
}

export async function createCompanyChannel(co) {
  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'Le bot n’est pas configuré (DISCORD_GUILD_ID et DISCORD_BOT_TOKEN).' };
  const s = await getSettings();
  const staffRoles = [s.role_avocat, s.role_responsable, s.role_direction].filter(Boolean);
  const overwrites = [{ id: guild, type: 0, deny: VIEW },
    ...(process.env.DISCORD_APPLICATION_ID ? [{ id: process.env.DISCORD_APPLICATION_ID, type: 1, allow: ALLOW }] : []),
    ...staffRoles.map(id => ({ id, type: 0, allow: ALLOW })),
    ...(await repDiscordIds(co)).map(id => ({ id, type: 1, allow: ALLOW }))];
  const parent = await category(guild);
  const r = await discordFetch(`/guilds/${guild}/channels`, { method: 'POST', body: { name: `🏢-${slug(co.name)}`, type: 0, ...(parent ? { parent_id: parent } : {}),
    topic: `Espace privé de ${co.name} avec Dominion Law Firm : dossiers, contrats, documents et abonnement.`, permission_overwrites: overwrites } });
  if (!r.ok) return { ok: false, reason: r.status === 403 ? 'Le bot n’a pas les permissions « Gérer les salons » et « Gérer les permissions » : Administration › Paramètres › Permissions du bot.' : `Discord a refusé la création du salon (erreur ${r.status}).` };
  await update('companies', co.id, { channel_id: r.data.id });
  await (await import('./company-cases.mjs')).companyHeader({ ...co, channel_id: r.data.id, header_message_id: null }).catch(() => null);
  await postMessage(r.data.id, { embeds: [{ color: GOLD, title: `Bienvenue, ${co.name}`, description: `Ce salon privé relie votre entreprise au cabinet **Dominion Law Firm**.\n\nVous y recevez automatiquement vos contrats et documents (à chaque étape : signature, validation), ainsi que votre abonnement au service de rédaction.\n\nPour rédiger : ${SITE_URL()}/espace-client.html#contrats` }] }).catch(() => null);
  return { ok: true, channel_id: r.data.id };
}

// Représentants ajoutés ou retirés : accès au salon mis à jour
export async function syncCompanyChannel(co, before = null) {
  if (!co.channel_id || !process.env.DISCORD_BOT_TOKEN) return;
  const now = new Set(await repDiscordIds(co)), old = new Set(before ? await repDiscordIds(before) : []);
  for (const id of now) if (!old.has(id)) await discordFetch(`/channels/${co.channel_id}/permissions/${id}`, { method: 'PUT', body: { type: 1, allow: ALLOW } }).catch(() => null);
  for (const id of old) if (!now.has(id)) await discordFetch(`/channels/${co.channel_id}/permissions/${id}`, { method: 'DELETE' }).catch(() => null);
}

async function companyOf(x) {
  if (x.company_id) { const co = await get('companies', x.company_id); if (co) return co; }
  return x.company ? findCompanyByName(x.company) : null;
}

// Message dans le salon de l'entreprise (avec un PDF si fourni). Sans salon : rien.
export async function postToCompany(x, embed, file = null, { ping = [], buttons = [] } = {}) {
  try {
    const co = await companyOf(x);
    // Convention du cabinet avec un client particulier : la version définitive arrive dans son salon « espace client »
    // (la convention à signer y est déjà copiée depuis son message privé)
    if (!co && x.client_user_id) {
      if (!/Convention signée/.test(embed.title || '')) return { ok: false, skipped: 'dm-mirror' };
      const u = await get('users', x.client_user_id);
      if (!u?.channel_id) return { ok: false, skipped: 'no-channel' };
      const payload = { embeds: [{ footer: { text: 'Dominion Law Firm - Avocat & Conseil' }, ...embed }] };
      const { noteClientChannel } = await import('./client-channel.mjs');
      return noteClientChannel(u, file ? await sendFile(u.channel_id, payload, file.name, file.data) : await postMessage(u.channel_id, payload));
    }
    // Acte d'un particulier en son nom : il arrive dans son salon privé
    if (!co && x.individual && x.employer_user_id) {
      const { ensureClientChannel } = await import('./client-channel.mjs');
      const chId = await ensureClientChannel(x.employer_user_id);
      if (!chId) return { ok: false, skipped: 'no-channel' };
      const payload = { embeds: [{ footer: { text: 'Dominion Law Firm - Avocat & Conseil' }, ...embed }], ...(buttons.length ? { components: [{ type: 1, components: buttons.map(([label, path]) => ({ type: 2, style: 5, label, url: `${SITE_URL()}${path}` })) }] } : {}) };
      const r = file ? await sendFile(chId, payload, file.name, file.data) : await postMessage(chId, payload);
      const { noteClientChannel } = await import('./client-channel.mjs');
      return noteClientChannel(await get('users', x.employer_user_id), r);
    }
    if (!co?.channel_id || co.internal) return { ok: false, skipped: 'no-channel' };
    const ids = ping.filter(id => /^\d{15,22}$/.test(id || ''));
    const payload = { ...(ids.length ? { content: ids.map(id => `<@${id}>`).join(' '), allowed_mentions: { users: ids } } : {}),
      embeds: [{ footer: { text: 'Dominion Law Firm - Avocat & Conseil' }, ...embed }],
      ...(buttons.length ? { components: [{ type: 1, components: buttons.map(([label, path]) => ({ type: 2, style: 5, label, url: `${SITE_URL()}${path}` })) }] } : {}) };
    const r = file ? await sendFile(co.channel_id, payload, file.name, file.data) : await postMessage(co.channel_id, payload);
    await noteChannel(co, r);
    return r;
  } catch (e) { return { ok: false, error: e.message }; }
}

// Dernier échec d'envoi dans le salon de l'entreprise : affiché dans Administration › Entreprises, effacé au prochain envoi réussi
async function noteChannel(co, r) {
  if (!r || r.skipped || !r.status) return;
  if (r.ok) { if (co.channel_error) await update('companies', co.id, { channel_error: null }).catch(() => null); return; }
  await update('companies', co.id, { channel_error: { status: r.status, code: r.data?.code ?? null, at: new Date().toISOString() } }).catch(() => null);
}

// Explication d'un refus de Discord pour un salon d'entreprise
export function channelFailure(r) {
  const code = r?.data?.code ?? r?.code, status = r?.status;
  if (!status) return 'Le bot n’est pas configuré (DISCORD_BOT_TOKEN).';
  if (code === 10003 || status === 404) return 'Ce salon n’existe plus ou l’identifiant est faux : recréez le salon, ou collez le bon identifiant dans la fiche de l’entreprise.';
  if (code === 50001) return 'Le bot ne voit pas ce salon : dans les permissions du salon, ajoutez le bot (ou son rôle) avec « Voir le salon », « Envoyer des messages », « Joindre des fichiers » et « Voir les anciens messages ».';
  if (code === 50013 || status === 403) return 'Le bot voit le salon mais n’a pas le droit d’y écrire ou d’y joindre le PDF : donnez-lui « Envoyer des messages », « Intégrer des liens » et « Joindre des fichiers » dans ce salon.';
  if (status === 401) return 'Le jeton du bot est invalide : à régénérer dans le portail développeur Discord.';
  if (status === 429) return 'Discord limite temporairement le bot : réessayez dans une minute.';
  return `Discord a refusé le message (erreur ${status}${code ? ` · code ${code}` : ''}).`;
}

// Test du salon : un message court, et l'explication en cas de refus
export async function testCompanyChannel(co) {
  if (!co?.channel_id) return { ok: false, reason: 'Aucun salon Discord n’est lié à cette entreprise : créez-le, ou collez l’identifiant du salon existant dans sa fiche.' };
  const r = await sendFile(co.channel_id, { embeds: [{ color: GREEN, title: '🔔 Test du salon', description: `Les notifications de **${co.name}** (contrats, documents, abonnement, dossiers) arrivent bien ici, avec leur PDF.`, footer: { text: 'Dominion Law Firm - Avocat & Conseil' } }] }, 'test.txt', Buffer.from('Test du salon : les PDF des contrats et documents seront joints ainsi.'), 'text/plain');
  await noteChannel(co, r);
  return r.ok ? { ok: true } : { ok: false, reason: channelFailure(r) };
}

// Étapes d'un contrat ou document, avec le PDF à jour
export async function contractToCompany(c, step) {
  const { contractPdf, titleOf, partyName, needsCounter } = await import('./contracts.mjs');
  const who = partyName(c), what = `${titleOf(c)}${who ? ` — ${who}` : ''}`;
  const txt = {
    created: [GOLD, `📄 Nouveau ${c.doc ? 'document' : 'contrat'} — ${c.ref}`, `${what}\nSigné pour l’entreprise par ${c.employer_name}.\n${needsCounter(c) ? `En attente de la signature ${c.doc ? 'de l’autre partie' : 'du salarié'}.` : 'Transmis au cabinet pour validation.'}`],
    edited: [GOLD, `✏️ Contrat modifié — ${c.ref}`, `${what}\nNouvelle version signée pour l’entreprise par ${c.employer_name}, renvoyée ${c.employee_discord_id ? 'en message privé ' : ''}au salarié pour signature.`],
    signed: [GOLD, `✍️ Signé — ${c.ref}`, `${what}\nSigné par ${c.doc ? 'l’autre partie' : 'le salarié'}. Un avocat du cabinet le valide maintenant.`],
    validated: [GREEN, `✅ Validé par le cabinet — ${c.ref}`, `${what}\nVersion définitive signée par toutes les parties, ci-jointe : à conserver.`],
    refused: [RED, `❌ Refusé — ${c.ref}`, `${what}\nRefusé par ${c.refused_by || 'le signataire'} : ce document n’est pas valable.`],
    conv_created: [GOLD, `🤝 Convention avec le cabinet — ${c.ref}`, `${titleOf(c)}\nSignée pour le cabinet par ${c.employer_name}. En attente de la signature de ${who || 'l’entreprise'}.`],
    conv_done: [GREEN, `✅ Convention signée — ${c.ref}`, `${titleOf(c)}\nSignée par le cabinet et par ${who}. Version définitive ci-jointe, à conserver.`],
    shared: [GOLD, `📎 Document du cabinet — ${c.ref}`, `${what}\nTransmis par le cabinet.`]
  }[step];
  if (!txt) return;
  // Étapes intermédiaires : un simple message (le document se consulte dans l'espace client) ;
  // le PDF n'est joint qu'à la version définitive signée, ou quand le cabinet transmet un document
  const final = ['validated', 'conv_done', 'shared'].includes(step);
  const file = final ? { name: `${c.ref}.pdf`, data: await contractPdf(c) } : null;
  return postToCompany(c, { color: txt[0], title: txt[1], description: txt[2] }, file, final ? {} : { buttons: [['Voir dans mon espace', '/espace-client.html#contrats']] });
}

export { listCompanies };
