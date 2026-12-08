import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, nextId, addEvent, now, lockSlot, unlockSlot } from '../store.mjs';
import { discordFetch } from '../discord.mjs';
import { getSettings } from '../config.mjs';
import { notify, dm, embeds, formatDateFr } from '../discord.mjs';
import { freeSlots, getCase, canManageCase, displayName, setReferentIfNone, isClosed } from '../services.mjs';
import { todayInTz, nowTimeInTz } from './public.mjs';
import { DOMAIN_BY_SLUG } from '../../shared/domains.mjs';
import { validateService } from './services.mjs';

// Rendez-vous enrichis : avocat, client, dossier lié
async function apptViews(filter) {
  const [appts, lawyers, users, cases] = await Promise.all([all('appointments'), all('lawyers'), all('users'), all('cases')]);
  const L = new Map(lawyers.map(l => [l.user_id, l])), U = new Map(users.map(u => [u.id, u])), C = new Map(cases.map(c => [c.id, c]));
  return appts.filter(filter).map(a => {
    const u = U.get(a.client_id);
    return { id: a.id, date: a.date, time: a.time, duration: a.duration, domain: a.domain, domains: a.domains || [a.domain], service: a.service, services: a.services || null, reason: a.reason, status: a.status,
      lawyer_name: L.get(a.lawyer_id)?.display_name ?? null, lawyer_id: a.lawyer_id, case_id: a.case_id ?? null, case_number: C.get(a.case_id)?.number ?? null,
      client_name: displayName(u), client_discord_id: u?.discord_id ?? null, client_id: a.client_id, client_phone: a.client_phone || u?.phone || null,
      kind: a.kind || null, place: a.place || null, place_other: a.place_other || null, report: a.report || null, response: a.response || null, log: Array.isArray(a.log) ? a.log : Object.values(a.log || {}) };
  });
}
const byWhen = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
const slotKey = (lawyerId, date, time) => `${lawyerId}_${date}_${time.replace(':', '')}`;

async function book({ user, client, lawyerId, date, time, reason, domain, service = null, picks = null, caseRow, createdBy }) {
  if (picks) for (const x of picks) await validateService(x.domain, x.name); else await validateService(domain, service);
  // Portefeuille : le client ne consulte que son avocat référent
  const fresh = await get('users', client.id);
  const refLawyer = fresh?.referent_lawyer_id ? await get('lawyers', fresh.referent_lawyer_id) : null;
  const ref = fresh?.referent_lawyer_id ? { id: fresh.referent_lawyer_id, display_name: refLawyer?.display_name, active: !!refLawyer?.active } : null;
  if (ref?.id && ref.id !== lawyerId) {
    fail(409, ref.active
      ? `Ce client est suivi par ${ref.display_name}, son avocat référent : le rendez-vous doit être pris avec lui.`
      : `L'avocat référent de ce client n'est plus actif. Le cabinet doit d'abord lui attribuer un nouvel avocat.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) fail(400, 'Date ou heure invalide.');
  const today = todayInTz();
  if (date < today || (date === today && time <= nowTimeInTz())) fail(400, 'Ce créneau est déjà passé.');
  const slot = (await freeSlots(lawyerId, date)).find(s => s.time === time);
  if (!slot) fail(409, "Ce créneau n'est plus disponible. Choisissez-en un autre.");
  const lawyer = { display_name: (await get('lawyers', lawyerId)).display_name, discord_id: (await get('users', lawyerId))?.discord_id };

  // Un créneau ne peut être pris qu'une fois, même si deux personnes réservent à la même seconde
  const id = await nextId('appointments');
  const key = slotKey(lawyerId, date, time);
  if (!await lockSlot(key, id)) fail(409, "Ce créneau vient d'être réservé. Choisissez-en un autre.");
  const appt = await insert('appointments', { case_id: caseRow?.id || null, client_id: client.id, lawyer_id: lawyerId, domain, service, ...(picks?.length ? { services: picks, domains: [...new Set(picks.map(x => x.domain))] } : {}), date, time,
    duration: slot.duration, reason, status: 'confirme', created_by: createdBy.id, client_phone: client.phone || null }, { id });
  await setReferentIfNone(client.id, lawyerId);
  if (caseRow && !isClosed(caseRow.status)) {
    await update('cases', caseRow.id, { status: 'rdv', updated_at: now() });
    await addEvent(caseRow.id, { actor_id: createdBy.id, type: 'appointment', from_status: caseRow.status, to_status: 'rdv', message: `Rendez-vous le ${formatDateFr(date, time)} avec ${lawyer.display_name}` });
  }

  const sent = await notify('appointments', embeds.newAppointment({ ...appt, date, time, service, case_number: caseRow?.number }, client, lawyer.display_name));
  if (sent?.ok && sent.data?.id) await update('appointments', appt.id, { discord_message: sent.data.id });
  await dm(client.discord_id, { title: 'Rendez-vous confirmé', description: `Le ${formatDateFr(date, time)} avec ${lawyer.display_name}.${service ? `\n${picks?.length > 1 ? `Prestations (${picks.length})` : 'Prestation'} : ${service.length > 1500 ? service.slice(0, 1500) + '…' : service}` : ''}\nMotif : ${reason}` }, [['Mes rendez-vous', '/espace-client.html#rendez-vous']]);
  if (lawyer.discord_id && lawyer.discord_id !== client.discord_id) {
    await dm(lawyer.discord_id, { title: 'Nouveau rendez-vous', description: `${displayName(client)}${client.phone ? ` · 📞 ${client.phone}` : ''} — ${formatDateFr(date, time)}\n${reason}` }, [['Mon calendrier', '/espace-avocat.html#calendrier']]);
  }
  return appt;
}


// Quand le rendez-vous d'un dossier disparaît : le dossier quitte « Rendez-vous programmé » s'il n'en a plus d'autre
async function releaseCase(a, actor, why) {
  if (!a.case_id) return;
  const c = await get('cases', a.case_id);
  if (!c || c.status !== 'rdv') return;
  const today = todayInTz();
  const other = (await all('appointments')).some(x => x.id !== a.id && x.case_id === c.id && x.status === 'confirme' && x.date >= today);
  if (other) return;
  const back = c.lawyer_accepted ? 'en_cours' : (c.lawyer_id ? 'attribue' : 'attente');
  await update('cases', c.id, { status: back, updated_at: now() });
  await addEvent(c.id, { actor_id: actor.id, type: 'status', from_status: 'rdv', to_status: back, message: why });
}

// ── Citoyen
route('GET', '/api/appointments', async ({ user }) => {
  return json({ appointments: (await apptViews(a => a.client_id === user.id)).sort(byWhen).reverse() });
}, { auth: 'user' });

route('POST', '/api/appointments', async ({ req, user }) => createAppointment(user, await readJson(req, 120000)), { auth: 'user' });

// Prise de rendez-vous par un client (site et assistant Discord)
export async function createAppointment(user, b) {
  const domain = str(b.domain, 'Domaine');
  if (!DOMAIN_BY_SLUG[domain]) fail(400, 'Domaine juridique inconnu.');
  let caseRow = null;
  if (b.case_number) {
    caseRow = await getCase(b.case_number);
    if (!caseRow || caseRow.client_id !== user.id) fail(404, 'Dossier introuvable.');
  }
  const today = todayInTz();
  const upcoming = (await all('appointments')).filter(a => a.client_id === user.id && a.status === 'confirme' && a.date >= today).length;
  if (upcoming >= 3) fail(429, 'Vous avez déjà 3 rendez-vous à venir.');
  // Plusieurs prestations possibles, y compris de domaines différents : [{ domain, name }]
  let picks = Array.isArray(b.services) ? b.services : (b.service ? [{ domain, name: b.service }] : []);
  if (picks.length > 300) fail(400, 'Sélection trop longue.');
  picks = picks.map(x => ({ domain: str(x?.domain, 'Domaine'), name: str(x?.name, 'Prestation', { max: 120 }) }));
  for (const x of picks) if (!DOMAIN_BY_SLUG[x.domain]) fail(400, 'Domaine juridique inconnu.');
  picks = picks.filter((x, i) => picks.findIndex(y => y.domain === x.domain && y.name === x.name) === i);
  // Téléphone en jeu obligatoire : enregistré aussi sur le profil du client
  const phone = str(b.phone, 'Numéro de téléphone', { min: 3, max: 30 });
  if (!/^[+\d][\d\s.\-()]{2,29}$/.test(phone)) fail(400, 'Numéro de téléphone invalide.');
  if (phone !== user.phone) await update('users', user.id, { phone });
  const appt = await book({
    user, client: { ...user, phone }, createdBy: user, caseRow, domain: picks[0]?.domain || domain, picks,
    lawyerId: int(b.lawyer_id, 'Avocat'), date: str(b.date, 'Date'), time: str(b.time, 'Créneau'),
    service: picks.map(x => x.name).join(' · ') || null,
    reason: str(b.reason, 'Motif', { min: 5, max: 500 })
  });
  return json({ appointment: { id: appt.id } }, 201);
}

route('POST', '/api/appointments/:id/cancel', async ({ params, user }) => {
  const aid = int(params.id, 'id');
  const a = (await apptViews(x => x.id === aid))[0];
  const staff = a && (user.role >= 2 || (user.role >= 1 && a.lawyer_id === user.id));
  if (!a || (a.client_id !== user.id && !staff)) fail(404, 'Rendez-vous introuvable.');
  if (!['confirme', 'convocation', 'report_demande'].includes(a.status)) fail(400, 'Ce rendez-vous ne peut plus être annulé.');
  await update('appointments', a.id, { status: 'annule' });
  await unlockSlot(slotKey(a.lawyer_id, a.date, a.time));
  await releaseCase(a, user, `Rendez-vous du ${formatDateFr(a.date, a.time)} annulé`);
  await notify('appointments', embeds.cancelAppointment(a, displayName(user), a.lawyer_name));
  if (staff && a.client_discord_id) await dm(a.client_discord_id, { title: 'Rendez-vous annulé', description: `Votre rendez-vous du ${formatDateFr(a.date, a.time)} avec ${a.lawyer_name} a été annulé par le cabinet.` }, [['Reprendre rendez-vous', '/rendez-vous.html']]);
  return json({ ok: true });
}, { auth: 'user' });

// Suppression définitive (rendez-vous de test ou saisi par erreur) : responsable juridique et direction
route('DELETE', '/api/appointments/:id', async ({ params, user }) => {
  const aid = int(params.id, 'id');
  const raw = await get('appointments', aid);
  const a = raw && (await apptViews(x => x.id === aid))[0];
  if (!a) fail(404, 'Rendez-vous introuvable.');
  // Un avocat efface ses propres rendez-vous passés, annulés ou terminés ; l'administration efface tout
  if (user.role < 2) {
    if (a.lawyer_id !== user.id) fail(403, 'Vous ne pouvez effacer que vos propres rendez-vous.');
    if (a.status === 'confirme' && a.date >= new Date().toISOString().slice(0, 10)) fail(403, 'Rendez-vous à venir : annulez-le plutôt (le client est prévenu).');
  }
  if (a.status === 'confirme') {
    await unlockSlot(slotKey(a.lawyer_id, a.date, a.time));
    await releaseCase(a, user, `Rendez-vous du ${formatDateFr(a.date, a.time)} supprimé par le cabinet`);
  }
  await remove('appointments', aid);
  // Retire aussi l'annonce publiée dans le salon des rendez-vous, si on la connaît
  let discordRemoved = false;
  if (raw.discord_message && process.env.DISCORD_BOT_TOKEN) {
    const ch = (await getSettings()).channel_appointments;
    if (ch) discordRemoved = (await discordFetch(`/channels/${ch}/messages/${raw.discord_message}`, { method: 'DELETE' })).ok;
  }
  if (!discordRemoved) await notify('appointments', embeds.deleteAppointment(a, displayName(user)));
  return json({ ok: true, discord_removed: discordRemoved });
}, { auth: 1 });

// ── Avocat
route('GET', '/api/lawyer/appointments', async ({ user, query }) => {
  const everyone = query.get('all') === '1' && user.role >= 2;
  return json({ appointments: (await apptViews(a => everyone || a.lawyer_id === user.id)).sort(byWhen) });
}, { auth: 1 });

route('POST', '/api/lawyer/appointments', async ({ req, user }) => {
  const b = await readJson(req, 10000);
  const caseRow = await getCase(b.case_number);
  if (!caseRow || !canManageCase(user, caseRow)) fail(404, 'Dossier introuvable.');
  const client = await get('users', caseRow.client_id);
  const lawyerId = user.role >= 2 && b.lawyer_id ? int(b.lawyer_id, 'Avocat') : user.id;
  const appt = await book({
    user, client, createdBy: user, caseRow, domain: caseRow.domain, service: caseRow.service, lawyerId,
    date: str(b.date, 'Date'), time: str(b.time, 'Créneau'), reason: str(b.reason, 'Motif', { min: 3, max: 500 })
  });
  return json({ appointment: { id: appt.id } }, 201);
}, { auth: 1 });

route('POST', '/api/appointments/:id/complete', async ({ params, user }) => {
  const a = await get('appointments', int(params.id, 'id'));
  if (!a || (a.lawyer_id !== user.id && user.role < 2)) fail(404, 'Rendez-vous introuvable.');
  if (a.status !== 'confirme') fail(400, 'Ce rendez-vous n’est pas en attente.');
  await update('appointments', a.id, { status: 'termine' });
  return json({ ok: true });
}, { auth: 1 });
