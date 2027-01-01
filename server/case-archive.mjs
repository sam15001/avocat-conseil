// Clôture d'un dossier : copie automatique du dossier dans le salon privé des archives (comme pour les tickets).
// Fiche et historique (.txt) ; les pièces et les actes y sont seulement listés, ils se consultent sur le site.
// Les notes et pièces internes n'y figurent pas : tous les avocats lisent ce salon,
// alors que sur le site elles sont réservées à l'avocat du dossier et aux responsables.
import { waitUntil } from '@vercel/functions';
import { all, children, update, addEvent, withCache, rtdb } from './store.mjs';
import { discordFetch, sendFile } from './discord.mjs';
import { getSettings, invalidateSettings, SITE_URL } from './config.mjs';
import { STATUS_BY_KEY, DOMAIN_BY_SLUG } from '../shared/domains.mjs';
import { patient } from './tickets.mjs';

const GREY = 0x6B6B6B;
const FOOT = { text: 'Dominion Law Firm - Avocat & Conseil' };
const VIEW = 1024n;
const stamp = iso => iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }) : '—';
const clientLabel = c => [c.client_name, c.company].filter(Boolean).join(' / ') || '—';

// Salon réglé dans Paramètres ; sinon « archive-dossier » retrouvé par son nom, seulement s'il est fermé à @everyone
export async function archiveChannel() {
  const s = await getSettings();
  if (s.channel_archives || s.channel_closed) return s.channel_archives || s.channel_closed;
  const guild = process.env.DISCORD_GUILD_ID;
  if (!guild || !process.env.DISCORD_BOT_TOKEN) return null;
  const r = await discordFetch(`/guilds/${guild}/channels`);
  const ch = Array.isArray(r.data) ? r.data.find(x => x.type === 0 && /archives?-(des-)?dossiers?$/i.test(x.name)
    && (x.permission_overwrites || []).some(o => o.id === guild && (BigInt(o.deny || 0) & VIEW))) : null;
  if (!ch) return null;
  await rtdb.put('tables/settings/channel_archives', ch.id); invalidateSettings();
  return ch.id;
}

function sheet(c, { events, docs, hidden, acts, appts, who }) {
  const L = ['DOMINION LAW FIRM - AVOCAT & CONSEIL', `Dossier ${c.number} — ${c.title}`, `Client : ${clientLabel(c)}`, `Avocat : ${c.lawyer_name || 'non attribué'}`,
    `Domaine : ${DOMAIN_BY_SLUG[c.domain]?.name || c.domain || '—'}${c.service ? ` — ${c.service}` : ''}`, `Ouvert le ${stamp(c.created_at)} — clôturé le ${stamp(c.closed_at)}`,
    '', 'DEMANDE', c.description || '—', '', 'HISTORIQUE'];
  for (const e of events) L.push(`[${stamp(e.created_at)}] ${[who(e.actor_id), e.to_status && e.to_status !== e.from_status ? STATUS_BY_KEY[e.to_status]?.label : null, e.message].filter(Boolean).join(' — ')}`);
  if (appts.length) L.push('', 'RENDEZ-VOUS', ...appts.map(a => `${a.date} ${a.time}${a.reason ? ` — ${a.reason}` : ''} (${a.status})`));
  L.push('', 'PIÈCES', ...(docs.length ? docs.map(d => `Pièce n° ${d.num} — ${d.nature || 'Autre'} — ${d.label || d.filename} (${d.filename})`) : ['Aucune']));
  if (hidden) L.push(`(${hidden} pièce(s) interne(s) non listée(s), à consulter sur le site)`);
  L.push('', 'ACTES', ...(acts.length ? acts.map(a => `${a.ref} — ${a.title} (${a.status})`) : ['Aucun']), '');
  return Buffer.from(L.join('\n'), 'utf8');
}

// Renvoie l'état réel ; l'historique interne du dossier dit si la copie est complète
export const archiveCase = number => withCache(() => copy(number));
async function copy(number) {
  const { getCase } = await import('./services.mjs');
  const CT = await import('./contracts.mjs');
  const c = await getCase(number);
  if (!c) return { ok: false, why: 'dossier introuvable' };
  const failed = async why => { await addEvent(c.id, { type: 'note', internal: true, message: `Copie dans les archives Discord impossible : ${why}` }); return { ok: false, why }; };
  const dest = await archiveChannel();
  if (!dest) return failed('aucun salon d’archives des dossiers (Administration › Paramètres)');
  const [users, lawyers, events, pieces, appts, contracts] = await Promise.all([all('users'), all('lawyers'), children('events', c.id), children('documents', c.id), all('appointments'), CT.contractsOfCase(c.id)]);
  const who = id => { const l = lawyers.find(x => x.user_id === id), u = users.find(x => x.id === id); return l?.display_name || (u ? u.rp_name || u.global_name || u.username : null); };
  const docs = pieces.map((d, i) => ({ ...d, num: d.num || i + 1 })).filter(d => !d.internal);
  const acts = contracts.map(k => { const s = CT.contractSummary(k); return { ref: k.ref, title: s.type_label || s.type, status: s.status_label || k.status }; });
  const last = [...events].reverse().find(e => e.to_status === 'cloture');
  const file = sheet(c, { events: events.filter(e => !e.internal), docs, hidden: pieces.length - docs.length, acts, appts: appts.filter(a => a.case_id === c.id), who });
  const head = await patient(() => sendFile(dest, { embeds: [{ color: GREY, title: `🗄️ Dossier clôturé : ${c.number}`, description: `**${String(c.title).slice(0, 200)}**${last?.message ? `\n${String(last.message).slice(0, 1000)}` : ''}`,
    fields: [{ name: 'Client', value: clientLabel(c).slice(0, 200), inline: true }, { name: 'Avocat', value: c.lawyer_name || '—', inline: true }, { name: 'Clôturé par', value: who(last?.actor_id) || '—', inline: true },
      { name: 'Contenu', value: `${docs.length} pièce(s) · ${acts.length} acte(s), à consulter sur le site` }], footer: FOOT, timestamp: new Date().toISOString() }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir le dossier', url: `${SITE_URL()}/dossier.html?n=${encodeURIComponent(c.number)}` }] }] }, `dossier-${c.number}.txt`, file, 'text/plain; charset=utf-8'));
  if (!head.ok) return failed(head.status === 403 ? 'le bot n’a pas accès au salon d’archives (Voir le salon, Envoyer des messages, Intégrer des liens, Joindre des fichiers)' : `Discord a refusé l’envoi (erreur ${head.status})`);
  await update('cases', c.id, { discord_archived_at: new Date().toISOString() });
  await addEvent(c.id, { type: 'note', internal: true, message: 'Dossier copié dans les archives Discord' });
  return { ok: true };
}

// Après la réponse au site ou à Discord : l'avocat n'attend pas l'envoi
export function archiveLater(number, onFail) {
  waitUntil(archiveCase(number).then(r => (r.ok ? null : onFail?.()), e => { console.error('[archives]', number, e.message); return onFail?.(); }).catch(() => null));
}

// Dossiers clôturés pas encore copiés (anciens, ou échec) : par lots, la fonction étant limitée à 60 secondes
export async function archivePending() {
  const until = Date.now() + 40_000;
  const todo = (await all('cases')).filter(c => c.status === 'cloture' && !c.discord_archived_at).sort((a, b) => String(a.closed_at || a.updated_at).localeCompare(String(b.closed_at || b.updated_at)));
  let done = 0;
  for (const c of todo) {
    if (Date.now() > until) break;
    const r = await archiveCase(c.number);
    if (!r.ok) return { done, left: todo.length - done, error: r.why };
    done++;
  }
  return { done, left: todo.length - done };
}

// ── Page « Dossiers clôturés » de l'administration
const NEEDS = 1024 + 2048 + 16384 + 32768 + 65536; // voir, écrire, liens, fichiers, historique

export async function closedCases() {
  const s = await getSettings({ fresh: true }), guild = process.env.DISCORD_GUILD_ID;
  const [cases, lawyers, r] = await Promise.all([all('cases'), all('lawyers'), guild && process.env.DISCORD_BOT_TOKEN ? discordFetch(`/guilds/${guild}/channels`) : { data: null }]);
  const raw = Array.isArray(r.data) ? r.data : [], cat = new Map(raw.filter(c => c.type === 4).map(c => [c.id, c]));
  const channels = raw.filter(c => c.type === 0).map(c => ({ id: c.id, name: c.name, category: cat.get(c.parent_id)?.name || null, o: [cat.get(c.parent_id)?.position ?? -1, c.position ?? 0] }))
    .sort((a, b) => a.o[0] - b.o[0] || a.o[1] - b.o[1]).map(({ o, ...c }) => c);
  const { caseView } = await import('./services.mjs');
  const closed = cases.filter(c => c.status === 'cloture').sort((a, b) => String(b.closed_at || b.updated_at).localeCompare(String(a.closed_at || a.updated_at)));
  return { channel: s.channel_archives || s.channel_closed || '', channels,
    cases: await Promise.all(closed.map(async c => ({ number: c.number, title: c.title, client: clientLabel(await caseView(c)), lawyer: lawyers.find(l => l.user_id === c.lawyer_id)?.display_name || null, closed_at: c.closed_at || c.updated_at, discord_at: c.discord_archived_at || null }))) };
}

// Choix du salon : vérifie qui le voit, donne l'accès au bot, puis envoie un message de confirmation avant d'enregistrer
export async function setArchiveChannel(id, { force = false } = {}) {
  const guild = process.env.DISCORD_GUILD_ID, app = process.env.DISCORD_APPLICATION_ID;
  const [cr, rr, s] = await Promise.all([discordFetch(`/guilds/${guild}/channels`), discordFetch(`/guilds/${guild}/roles`), getSettings({ fresh: true })]);
  const ch = Array.isArray(cr.data) ? cr.data.find(c => c.id === id && c.type === 0) : null;
  if (!ch) return { ok: false, why: 'Salon introuvable sur le serveur.' };
  const ow = new Map((ch.permission_overwrites || []).map(o => [o.id, o])), has = (v, b) => !!(BigInt(v || 0) & b);
  const roles = Array.isArray(rr.data) ? rr.data : [], picked = [s.role_citoyen, s.role_client, s.role_entreprise].flatMap(v => String(v || '').split(',')).map(v => v.trim()).filter(Boolean);
  const open = has(ow.get(guild)?.allow, VIEW) || (!has(ow.get(guild)?.deny, VIEW) && has(roles.find(x => x.id === guild)?.permissions, VIEW)) ? ['tout le monde']
    : roles.filter(x => (picked.includes(x.id) || /^(citoyen(ne)?|client|entreprise)s?$/i.test(String(x.name || '').trim())) && has(ow.get(x.id)?.allow, VIEW)).map(x => x.name || 'client');
  if (open.length && !force) return { ok: false, open };
  if (app) await discordFetch(`/channels/${id}/permissions/${app}`, { method: 'PUT', body: { type: 1, allow: String(NEEDS) } });
  const r = await patient(() => discordFetch(`/channels/${id}/messages`, { method: 'POST', body: { allowed_mentions: { parse: [] }, embeds: [{ color: GREY, title: '🗄️ Dossiers clôturés', description: 'Ce salon reçoit désormais la fiche de chaque dossier clôturé par le cabinet.', footer: FOOT }] } }));
  if (!r.ok) return { ok: false, why: r.status === 403 ? `Le bot n’a pas accès à #${ch.name}. Dans Discord : Modifier le salon › Permissions › ajoutez Le Greffier, avec Voir le salon, Envoyer des messages, Intégrer des liens et Joindre des fichiers. Puis réessayez.` : `Discord a refusé le message (erreur ${r.status}).` };
  await rtdb.patch('tables/settings', { channel_archives: id, channel_closed: id }); invalidateSettings();
  // Autre salon qu'avant : les anciens dossiers redeviennent « à envoyer »
  const before = s.channel_archives || s.channel_closed;
  if (before && before !== id) for (const c of await all('cases')) if (c.discord_archived_at) await update('cases', c.id, { discord_archived_at: null });
  return { ok: true, name: ch.name };
}
