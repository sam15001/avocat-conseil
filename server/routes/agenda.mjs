import { announceLegalNews } from '../legal-news.mjs';
// Agenda : vue par avocat ou commune, événements internes du cabinet, rappels Discord.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now } from '../store.mjs';
import { displayName } from '../services.mjs';
import { listAgendaEvents, involves, EVENT_KINDS, runReminders, dailyDigest, maybeRemind } from '../agenda.mjs';

const ymd = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
const hm = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : null);

// who = 'me' | 'all' (agenda commun) | id d'un avocat
route('GET', '/api/agenda', async ({ user, query }) => {
  await maybeRemind();
  const from = ymd(query.get('from')) || fail(400, 'Date de début invalide.'), to = ymd(query.get('to')) || fail(400, 'Date de fin invalide.');
  const w = query.get('who') || 'me', target = w === 'all' ? null : w === 'me' ? user.id : int(w, 'Avocat');
  const [appts, events, lawyers, users, cases] = await Promise.all([all('appointments'), listAgendaEvents(), all('lawyers'), all('users'), all('cases')]);
  const U = new Map(users.map(u => [u.id, u])), L = new Map(lawyers.map(l => [l.user_id, l])), C = new Map(cases.map(c => [c.id, c]));
  const inRange = d => d >= from && d <= to;
  const items = [
    ...appts.filter(a => ['confirme', 'convocation', 'report_demande'].includes(a.status) && inRange(a.date) && (target == null || a.lawyer_id === target)).map(a => ({
      kind: 'rdv', id: a.id, date: a.date, time: a.time, duration: a.duration || 30, title: displayName(U.get(a.client_id)), note: a.reason || '',
      lawyer_id: a.lawyer_id, lawyer_name: L.get(a.lawyer_id)?.display_name || '—', case_number: C.get(a.case_id)?.number || null, reminded: !!a.reminded_at, status: a.status, pending: a.status === 'convocation' ? 'Réponse du client attendue' : a.status === 'report_demande' ? 'Report demandé par le client' : null })),
    ...events.filter(e => inRange(e.date) && (target == null || involves(e, target))).map(e => ({
      kind: 'event', id: e.id, date: e.date, time: e.time, duration: e.duration || 60, title: e.title, type: e.kind, type_label: EVENT_KINDS[e.kind] || 'Événement', place: e.place || '', note: e.note || '',
      participants: e.participants, participant_names: e.participants === 'all' ? 'Tout le cabinet' : e.participants.map(id => L.get(id)?.display_name).filter(Boolean).join(', '),
      remind: e.remind !== false, can_edit: user.role >= 2 || e.created_by === user.id, by: e.created_by_name }))
  ].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return json({ items, lawyers: lawyers.filter(l => l.active !== false).sort((a, b) => a.display_name.localeCompare(b.display_name, 'fr')).map(l => ({ id: l.user_id, name: l.display_name })), kinds: EVENT_KINDS, me: user.id });
}, { auth: 1 });

function readEvent(b) {
  const participants = b.participants === 'all' || !Array.isArray(b.participants) || !b.participants.length ? 'all' : [...new Set(b.participants.map(Number).filter(Number.isInteger))].slice(0, 30);
  const duration = int(b.duration ?? 60, 'Durée');
  if (duration < 5 || duration > 720) fail(400, 'Durée : 5 à 720 minutes.');
  return { title: str(b.title, 'Titre', { min: 2, max: 100 }), kind: EVENT_KINDS[b.kind] ? b.kind : 'autre', date: ymd(b.date) || fail(400, 'Date invalide.'), time: hm(b.time) || fail(400, 'Heure invalide (HH:MM).'),
    duration, place: str(b.place, 'Lieu', { optional: true, max: 120 }) || null, note: str(b.note, 'Note', { optional: true, max: 600 }) || null, participants, remind: b.remind !== false };
}
route('POST', '/api/agenda/events', async ({ req, user }) => {
  const e = readEvent(await readJson(req));
  const row = await insert('agenda', { ...e, created_by: user.id, created_by_name: user.rp_name || displayName(user), created_at: now() });
  return json({ event: { id: row.id } }, 201);
}, { auth: 1 });
const mine = async (id, user) => {
  const e = await get('agenda', int(id, 'id'));
  if (!e) fail(404, 'Événement introuvable.');
  if (user.role < 2 && e.created_by !== user.id) fail(403, 'Seul l’auteur de l’événement ou un responsable peut le modifier.');
  return e;
};
route('PUT', '/api/agenda/events/:id', async ({ req, params, user }) => {
  const old = await mine(params.id, user), e = readEvent(await readJson(req));
  // Nouvelle date ou heure : le rappel repart
  await update('agenda', old.id, { ...e, ...(old.date !== e.date || old.time !== e.time ? { reminded_at: null } : {}), updated_at: now() });
  return json({ ok: true });
}, { auth: 1 });
route('DELETE', '/api/agenda/events/:id', async ({ params, user }) => {
  const e = await mine(params.id, user);
  await remove('agenda', e.id);
  return json({ ok: true });
}, { auth: 1 });

// Tâche planifiée (ou service externe, toutes les 5 à 10 min) : rappels 1 h avant + programme du jour
route('GET', '/api/cron/reminders', async ({ req }) => {
  if (process.env.CRON_SECRET && req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}` && new URL(req.url).searchParams.get('key') !== process.env.CRON_SECRET) fail(401, 'Non autorisé.');
  return json({ reminders: await runReminders(), digest: await dailyDigest().catch(e => ({ error: e.message })), legal_news: await announceLegalNews().catch(e => ({ error: e.message })),
    news_images: await (await import('../auto-news.mjs')).warmAutoNewsImages().catch(e => ({ error: e.message })) });
});
