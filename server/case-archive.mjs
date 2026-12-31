// Clôture d'un dossier : copie automatique du dossier dans le salon privé des archives (comme pour les tickets).
// Fiche + historique (.txt), pièces et actes. Les notes et pièces internes n'y figurent pas : tous les avocats lisent ce salon,
// alors que sur le site elles sont réservées à l'avocat du dossier et aux responsables.
import { waitUntil } from '@vercel/functions';
import { all, children, update, addEvent, getBlob, withCache, rtdb } from './store.mjs';
import { discordFetch, sendFile } from './discord.mjs';
import { getSettings, invalidateSettings, SITE_URL } from './config.mjs';
import { STATUS_BY_KEY, DOMAIN_BY_SLUG } from '../shared/domains.mjs';
import { patient } from './tickets.mjs';

const GREY = 0x6B6B6B, RED = 0xB5524B;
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
  if (hidden) L.push(`(${hidden} pièce(s) interne(s) non copiée(s), à consulter sur le site)`);
  L.push('', 'ACTES', ...(acts.length ? acts.map(a => `${a.ref} — ${a.title} (${a.status})`) : ['Aucun']), '');
  return Buffer.from(L.join('\n'), 'utf8');
}

// Renvoie l'état réel ; l'historique interne du dossier dit si la copie est complète
export const archiveCase = (number, opts) => withCache(() => copy(number, opts));
async function copy(number, { until = Date.now() + 40_000 } = {}) {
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
  const acts = contracts.map(k => { const s = CT.contractSummary(k); return { k, ref: k.ref, title: s.type_label || s.type, status: s.status_label || k.status }; });
  const last = [...events].reverse().find(e => e.to_status === 'cloture');
  const file = sheet(c, { events: events.filter(e => !e.internal), docs, hidden: pieces.length - docs.length, acts, appts: appts.filter(a => a.case_id === c.id), who });
  const head = await patient(() => sendFile(dest, { embeds: [{ color: GREY, title: `🗄️ Dossier clôturé : ${c.number}`, description: `**${String(c.title).slice(0, 200)}**${last?.message ? `\n${String(last.message).slice(0, 1000)}` : ''}`,
    fields: [{ name: 'Client', value: clientLabel(c).slice(0, 200), inline: true }, { name: 'Avocat', value: c.lawyer_name || '—', inline: true }, { name: 'Clôturé par', value: who(last?.actor_id) || '—', inline: true },
      { name: 'Contenu', value: `${docs.length} pièce(s) · ${acts.length} acte(s)` }], footer: FOOT, timestamp: new Date().toISOString() }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir le dossier', url: `${SITE_URL()}/dossier.html?n=${encodeURIComponent(c.number)}` }] }] }, `dossier-${c.number}.txt`, file, 'text/plain; charset=utf-8'));
  if (!head.ok) return failed(head.status === 403 ? 'le bot n’a pas accès au salon d’archives (Voir le salon, Envoyer des messages, Intégrer des liens, Joindre des fichiers)' : `Discord a refusé l’envoi (erreur ${head.status})`);
  const missed = [];
  const push = async (label, name, mime, load) => {
    let ok = false;
    if (Date.now() < until) try { const data = await load(); if (data) ok = (await patient(() => sendFile(dest, { content: `📎 ${c.number} · ${label}`.slice(0, 300) }, name, data, mime))).ok; } catch (e) { console.error('[archives]', c.number, name, e.message); }
    if (!ok) missed.push(label);
  };
  for (const d of docs) await push(`Pièce n° ${d.num} — ${d.label || d.filename}`, d.filename, d.mime, async () => { const b = await getBlob(`documents/${d.id}`); return b ? Buffer.from(b, 'base64') : null; });
  for (const a of acts) await push(`${a.ref} — ${a.title}`, `${a.ref}.pdf`, 'application/pdf', () => CT.contractPdf(a.k));
  if (missed.length) await patient(() => discordFetch(`/channels/${dest}/messages`, { method: 'POST', body: { allowed_mentions: { parse: [] }, embeds: [{ color: RED, description: `⚠️ **${c.number}** — non copié ici, à consulter sur le site : ${missed.join(', ').slice(0, 1500)}` }] } }));
  await update('cases', c.id, { discord_archived_at: new Date().toISOString() });
  await addEvent(c.id, { type: 'note', internal: true, message: `Dossier copié dans les archives Discord${missed.length ? ` (non copié : ${missed.join(', ').slice(0, 500)})` : ''}` });
  return { ok: true, missed };
}

// Après la réponse au site ou à Discord : l'avocat n'attend pas l'envoi des pièces
export function archiveLater(number, onFail) {
  waitUntil(archiveCase(number).then(r => (r.ok ? null : onFail?.()), e => { console.error('[archives]', number, e.message); return onFail?.(); }).catch(() => null));
}

// Dossiers clôturés pas encore copiés (anciens, ou échec) : par lots, la fonction étant limitée à 60 secondes
export async function archivePending() {
  const until = Date.now() + 40_000;
  const todo = (await all('cases')).filter(c => c.status === 'cloture' && !c.discord_archived_at).sort((a, b) => String(a.closed_at || a.updated_at).localeCompare(String(b.closed_at || b.updated_at)));
  let done = 0;
  for (const c of todo) {
    if (Date.now() > until - 10_000) break;
    const r = await archiveCase(c.number, { until });
    if (!r.ok) return { done, left: todo.length - done, error: r.why };
    done++;
  }
  return { done, left: todo.length - done };
}
