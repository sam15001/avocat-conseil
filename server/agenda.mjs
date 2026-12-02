// Agenda du cabinet : rendez-vous des clients + événements internes (réunions, audiences, formations).
// Rappels Discord : 1 h avant chaque rendez-vous (avocat et client) et chaque événement (participants + salon des rendez-vous),
// et chaque matin le programme du jour de chaque avocat. Jamais deux fois le même rappel.
import { all, get, update, rtdb, now as nowIso } from './store.mjs';
import { dm, notify } from './discord.mjs';
import { displayName } from './services.mjs';
import site from '../site.config.mjs';

export const TZ = () => process.env.CABINET_TIMEZONE || 'Europe/Paris';
export const REMIND_MIN = 60;
export const EVENT_KINDS = { reunion: 'Réunion du cabinet', audience: 'Audience', formation: 'Formation', autre: 'Autre' };

// « 2026-12-08 » + « 19:30 », heure du cabinet → instant (ms)
export function cabinetEpoch(date, time = '00:00') {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(guess)).map(x => [x.type, x.value]));
  const shown = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  return guess - (shown - guess);
}
export const todayCabinet = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ() }).format(new Date());
const dayFr = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const ts = (date, time) => `<t:${Math.floor(cabinetEpoch(date, time) / 1000)}:t>`;

// Événements internes, participants normalisés (tout le cabinet = 'all')
const asList = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === 'object' ? Object.values(v) : [];
export const listAgendaEvents = async () => (await all('agenda')).map(e => ({ ...e, participants: e.participants === 'all' ? 'all' : asList(e.participants).map(Number) }));
export const involves = (e, userId) => e.participants === 'all' || e.participants.includes(userId);

async function lawyerUsers() {
  const [lawyers, users] = await Promise.all([all('lawyers'), all('users')]);
  const U = new Map(users.map(u => [u.id, u]));
  return lawyers.filter(l => l.active !== false).map(l => ({ id: l.user_id, name: l.display_name, discord_id: U.get(l.user_id)?.discord_id || null }));
}

// Rappels dus : début dans l'heure qui vient (ou commencé il y a moins de 5 min), pas encore rappelé
export async function runReminders(at = Date.now()) {
  const due = (date, time) => { const t = cabinetEpoch(date, time); return t > at - 5 * 6e4 && t <= at + REMIND_MIN * 6e4; };
  const [appts, events, lawyers, users] = await Promise.all([all('appointments'), listAgendaEvents(), lawyerUsers(), all('users')]);
  const L = new Map(lawyers.map(l => [l.id, l])), U = new Map(users.map(u => [u.id, u]));
  const place = (site.address || []).join(', ');
  let sent = 0;
  for (const a of appts.filter(a => a.status === 'confirme' && !a.reminded_at && due(a.date, a.time))) {
    await update('appointments', a.id, { reminded_at: nowIso() });
    const law = L.get(a.lawyer_id), client = U.get(a.client_id);
    if (law?.discord_id) await dm(law.discord_id, { title: `⏰ Rendez-vous à ${a.time}`, description: `Avec **${displayName(client)}** — ${ts(a.date, a.time)}\n**Motif :** ${a.reason || '—'}${a.case_id ? `\nDossier lié : voir l’espace avocat` : ''}` }, [['Mon agenda', '/espace-avocat.html#calendrier']]);
    if (client?.discord_id) await dm(client.discord_id, { title: '⏰ Rappel de votre rendez-vous', description: `Vous avez rendez-vous **aujourd’hui à ${a.time}** (${ts(a.date, a.time)}) avec **${law?.name ? `Maître ${law.name.replace(/^(Me|Maître)\s+/i, '')}` : 'votre avocat'}**.\n**Lieu :** cabinet Dominion Law Firm, ${place}\n\nEn cas d’empêchement, annulez-le depuis votre espace client.` }, [['Mon espace client', '/espace-client.html#rendez-vous']]);
    sent++;
  }
  for (const e of events.filter(e => e.remind !== false && !e.reminded_at && due(e.date, e.time))) {
    await update('agenda', e.id, { reminded_at: nowIso() });
    const who = e.participants === 'all' ? lawyers : lawyers.filter(l => e.participants.includes(l.id));
    const text = `**${e.title}** — ${EVENT_KINDS[e.kind] || 'Événement'}\n${ts(e.date, e.time)} · ${e.duration || 60} min${e.place ? `\n**Lieu :** ${e.place}` : ''}${e.note ? `\n${e.note}` : ''}`;
    for (const l of who) if (l.discord_id) await dm(l.discord_id, { title: `⏰ Dans moins d’une heure`, description: text }, [['Agenda du cabinet', '/espace-avocat.html#calendrier']]);
    await notify('appointments', { title: `⏰ ${e.title} à ${e.time}`, description: `${text}\n**Participants :** ${e.participants === 'all' ? 'tout le cabinet' : who.map(l => l.name).join(', ') || '—'}` }).catch(() => null);
    sent++;
  }
  return { sent };
}

// Programme du jour, envoyé une fois par jour à chaque avocat qui a quelque chose
export async function dailyDigest() {
  const day = todayCabinet(), key = `meta/agenda_digest/${day}`;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ(), hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  if (hour < 8) return { skipped: 'avant 8 h' };
  if (await rtdb.get(key)) return { skipped: true };
  await rtdb.put(key, nowIso());
  const [appts, events, lawyers, users] = await Promise.all([all('appointments'), listAgendaEvents(), lawyerUsers(), all('users')]);
  const U = new Map(users.map(u => [u.id, u]));
  let sent = 0;
  for (const l of lawyers.filter(l => l.discord_id)) {
    const items = [
      ...appts.filter(a => a.status === 'confirme' && a.date === day && a.lawyer_id === l.id).map(a => ({ time: a.time, t: `Rendez-vous avec ${displayName(U.get(a.client_id))}${a.reason ? ` — ${a.reason}` : ''}` })),
      ...events.filter(e => e.date === day && involves(e, l.id)).map(e => ({ time: e.time, t: `${e.title}${e.place ? ` (${e.place})` : ''}` }))
    ].sort((a, b) => a.time.localeCompare(b.time));
    if (!items.length) continue;
    await dm(l.discord_id, { title: `📅 Votre agenda — ${dayFr(day)}`, description: items.map(x => `**${x.time}** · ${x.t}`).join('\n').slice(0, 3900) + '\n\nRappel une heure avant chaque rendez-vous.' }, [['Mon agenda', '/espace-avocat.html#calendrier']]);
    sent++;
  }
  return { sent };
}

// Sans tâche planifiée fréquente : vérification au fil des visites du site (au plus toutes les 5 minutes)
export async function maybeRemind() {
  const r = await rtdb.txn('meta/reminders_at', v => (Date.now() - (Number(v) || 0) < 5 * 6e4 ? undefined : Date.now())).catch(() => ({ committed: false }));
  if (!r.committed) return null;
  return runReminders().catch(e => ({ error: e.message }));
}
