// Nouveautés du droit (veille LégiFrat) : la veille quotidienne ajoute les nouvelles publications dans
// shared/legal-news.json (commit sur GitHub → redéploiement). Le site les affiche dans l'espace avocat
// et poste une seule fois chaque nouveauté sur Discord, avec un ping des avocats.
import fs from 'node:fs';
import { rtdb } from './store.mjs';
import { getSettings, SITE_URL } from './config.mjs';
import { postMessage } from './discord.mjs';

export const NEWS_TYPES = { texte: 'Texte', decret: 'Décret', journal: 'Journal officiel', jurisprudence: 'Jurisprudence', glossaire: 'Glossaire' };
const ICON = { texte: '📜', decret: '🖋️', journal: '📰', jurisprudence: '⚖️', glossaire: '📖' };
const ids = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);

function readFile(url) {
  try { const v = JSON.parse(fs.readFileSync(url, 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; }
}
// Publications connues, plus récentes d'abord (fichier de test ajouté en local uniquement)
const STARTED = new Date().toISOString();
export function legalNews() {
  const list = readFile(new URL('../shared/legal-news.json', import.meta.url));
  // Tests : la publication fictive est datée du démarrage du serveur, pour rester la plus récente quel que soit le volume de la veille
  if (process.env.VERCEL_EMULATE) list.push(...readFile(new URL('../tests/fixtures/legal-news.json', import.meta.url)).map(n => ({ ...n, found_at: STARTED })));
  return list.filter(n => n && n.id && n.title && NEWS_TYPES[n.type])
    .map(n => ({ id: String(n.id), type: n.type, type_label: NEWS_TYPES[n.type], title: String(n.title), date: n.date || null, url: n.url || null,
      summary: n.summary || '', impact: n.impact || '', found_at: n.found_at || n.date || null }))
    .sort((a, b) => String(b.found_at || '').localeCompare(String(a.found_at || '')) || String(b.date || '').localeCompare(String(a.date || '')));
}

// Compte rendu du jour de la veille (shared/legal-watch-report.json, réécrit à chaque exécution) :
// { date: "AAAA-MM-JJ", run_at, news, judgments, issues: [..] }. Les jours sans nouveauté, un message
// « aucune nouveauté » est posté une seule fois dans le salon de veille (sans ping), avec les problèmes relevés.
function watchReport() {
  try { const v = JSON.parse(fs.readFileSync(new URL('../shared/legal-watch-report.json', import.meta.url), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}
async function announceQuietDay(channel) {
  const r = watchReport();
  if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '') || Number(r.news) > 0) return 0;
  if (Date.now() - Date.parse(`${r.date}T00:00:00Z`) > 2 * 86400e3) return 0; // ancien compte rendu : ne rien reposter
  const key = `meta/legal_watch_report_sent/${r.date}`;
  const t = await rtdb.txn(key, v => (v ? undefined : new Date().toISOString())).catch(() => ({ committed: false }));
  if (!t.committed) return 0;
  const day = new Date(`${r.date}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const issues = (Array.isArray(r.issues) ? r.issues : []).map(String).filter(Boolean);
  const judgments = Number(r.judgments) > 0 ? `\n${Number(r.judgments)} jugement(s) ajouté(s) à la base de jurisprudence.` : '';
  return postMessage(channel, {
    content: `📭 **Veille juridique du ${day} : aucune nouvelle publication.**${judgments}`,
    allowed_mentions: { parse: [] },
    embeds: issues.length ? [{ title: 'Points à signaler', color: 0xb08d57, description: issues.map(i => `• ${i}`).join('\n').slice(0, 3900),
      fields: [{ name: 'Sur le site', value: `[Espace avocat › Nouveautés du droit](${SITE_URL}/espace-avocat.html#veille)` }] }] : undefined
  }).then(() => 1).catch(async () => { await rtdb.put(key, null).catch(() => null); return 0; });
}

// Poste sur Discord chaque nouveauté pas encore annoncée (une seule fois, même avec plusieurs instances)
export async function announceLegalNews() {
  const s = await getSettings(), channel = s.channel_veille || s.channel_requests;
  if (!channel) return { sent: 0 };
  let sent = await announceQuietDay(channel).catch(() => 0);
  for (const n of legalNews().slice(0, 20).reverse()) {
    const key = `meta/legal_news_sent/${n.id.replace(/[.#$/[\]]/g, '_')}`;
    const r = await rtdb.txn(key, v => (v ? undefined : new Date().toISOString())).catch(() => ({ committed: false }));
    if (!r.committed) continue;
    const ping = [...ids(s.role_avocat), ...ids(s.role_responsable), ...ids(s.role_direction)].map(id => `<@&${id}>`).join(' ');
    await postMessage(channel, {
      content: `${ping} ${ICON[n.type] || '📌'} **Nouveau du droit : ${n.type_label.toLowerCase()}**`.trim(),
      allowed_mentions: { parse: [], roles: [...ids(s.role_avocat), ...ids(s.role_responsable), ...ids(s.role_direction)] },
      embeds: [{ title: n.title.slice(0, 250), url: n.url || undefined, color: 0xb08d57, description: [n.summary, n.impact ? `**Pour le cabinet :** ${n.impact}` : ''].filter(Boolean).join('\n\n').slice(0, 3900),
        fields: [{ name: 'Type', value: n.type_label, inline: true }, ...(n.date ? [{ name: 'Publié le', value: new Date(n.date).toLocaleDateString('fr-FR'), inline: true }] : []),
          { name: 'Sur le site', value: `[Espace avocat › Nouveautés du droit](${SITE_URL}/espace-avocat.html#veille)` }] }]
    }).then(() => { sent++; }).catch(async () => { await rtdb.put(key, null).catch(() => null); });
  }
  return { sent };
}
