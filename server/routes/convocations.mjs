// Convocations : l'avocat convoque un client à une date, une heure et un lieu. Le client accepte, refuse (motif) ou
// demande un report (motif et, s'il le souhaite, un autre créneau) — sur le site ou avec les boutons Discord.
// L'avocat peut reporter à tout moment (nouvelle date à confirmer par le client) ou accepter le créneau proposé.
// États : convocation (réponse du client attendue) · report_demande (réponse du cabinet attendue) · confirme · refuse · annule · termine.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, nextId, addEvent, now, lockSlot, unlockSlot } from '../store.mjs';
import { dm, formatDateFr, notify } from '../discord.mjs';
import { postConvocation, noteConvocation } from '../convocation-thread.mjs';
import { getCase, canManageCase, displayName, isClosed } from '../services.mjs';
import { todayInTz, nowTimeInTz } from './public.mjs';

const slotKey = (lawyerId, date, time) => `${lawyerId}_${date}_${time.replace(':', '')}`;
export const PLACES = ['Cabinet Dominion Law Firm', 'Department of Justice (DOJ)', 'Cour de District', 'Commissariat', 'Par téléphone', 'Autre lieu'];
const ACTIVE = ['convocation', 'report_demande', 'confirme'];
const GOLD = 0xB08D57;

function when(b, label = 'Date et heure') {
  const date = String(b.date || '').trim(), time = String(b.time || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) fail(400, `${label} : invalides.`);
  const today = todayInTz();
  if (date < today || (date === today && time <= nowTimeInTz())) fail(400, `${label} : ce moment est déjà passé.`);
  return { date, time };
}
async function take(lawyerId, date, time, id) {
  if (!await lockSlot(slotKey(lawyerId, date, time), id)) fail(409, 'L’avocat a déjà un rendez-vous à ce moment-là. Choisissez une autre heure.');
}
const log = (a, by, what) => [...(Array.isArray(a.log) ? a.log : Object.values(a.log || {})), { at: now(), by, what }].slice(-30);
const who = u => u?.rp_name || displayName(u);
const placeOf = a => a.place === 'Autre lieu' ? a.place_other || 'Autre lieu' : a.place || 'Cabinet Dominion Law Firm';

// Boutons Discord du client (message privé) ; les copies dans son salon ne gardent que le lien
const clientButtons = id => [{ type: 1, components: [
  { type: 2, style: 3, label: 'Accepter', custom_id: `conv:acc:${id}` },
  { type: 2, style: 2, label: 'Demander un report', custom_id: `conv:rep:${id}` },
  { type: 2, style: 4, label: 'Refuser', custom_id: `conv:ref:${id}` }] }];
async function tellClient(a, title, text, withButtons) {
  const u = await get('users', a.client_id);
  if (!u?.discord_id) return null;
  const sent = await dm(u.discord_id, { color: GOLD, title, description: text }, [['Répondre dans mon espace client', '/espace-client.html#rendez-vous']], withButtons ? clientButtons(a.id) : []);
  // Même message dans #convocation, en fil privé (le même fil pour les reports)
  const lawyer = await get('users', a.lawyer_id);
  const salon = await postConvocation({ client: u.discord_id, lawyer: lawyer?.discord_id, name: `${who(u)} — ${formatDateFr(a.date, a.time)}`, thread: a.thread_id },
    { embeds: [{ color: GOLD, title, description: text }], components: withButtons ? clientButtons(a.id) : [] });
  if (salon.thread && salon.thread !== a.thread_id) await update('appointments', a.id, { thread_id: salon.thread });
  return { ok: !!(sent?.ok ?? sent?.id), salon };
}
async function tellLawyer(a, title, text) {
  const l = await get('users', a.lawyer_id);
  if (l?.discord_id) await dm(l.discord_id, { color: GOLD, title, description: text }, [['Mon agenda', '/espace-avocat.html#calendrier']]).catch(() => null);
}
const summary = a => `📅 **${formatDateFr(a.date, a.time)}**\n📍 ${placeOf(a)}\n📝 ${a.reason}${a.case_number ? `\n📁 Dossier ${a.case_number}` : ''}`;
async function caseEvent(a, actorId, message) {
  if (!a.case_id) return;
  await addEvent(a.case_id, { actor_id: actorId, type: 'appointment', message });
  await update('cases', a.case_id, { updated_at: now() });
}

// ── Avocat : convoquer
route('GET', '/api/lawyer/convocations/form', async ({ user, query }) => {
  const id = Number(query.get('client') || 0);
  const u = id ? await get('users', id) : null;
  const cases = u ? (await all('cases')).filter(k => k.client_id === u.id && !isClosed(k.status)).map(k => ({ number: k.number, title: k.title })) : [];
  const lawyers = user.role >= 2 ? (await all('lawyers')).filter(l => l.active !== false).map(l => ({ id: l.user_id, name: l.display_name })) : [];
  return json({ client: u ? { id: u.id, name: who(u), phone: u.phone || null } : null, cases, places: PLACES, lawyers });
}, { auth: 1 });

route('POST', '/api/lawyer/convocations', async ({ req, user }) => {
  const b = await readJson(req, 10000);
  let caseRow = null, client = null;
  if (b.case_number) {
    caseRow = await getCase(b.case_number);
    if (!caseRow || !canManageCase(user, caseRow)) fail(404, 'Dossier introuvable.');
    client = await get('users', caseRow.client_id);
  } else client = await get('users', int(b.client_id, 'Client'));
  if (!client) fail(400, 'Choisissez le client à convoquer.');
  const lawyerId = user.role >= 2 && b.lawyer_id ? int(b.lawyer_id, 'Avocat') : user.id;
  const { date, time } = when(b);
  const place = PLACES.includes(b.place) ? b.place : PLACES[0];
  const place_other = place === 'Autre lieu' ? str(b.place_other, 'Lieu', { max: 120 }) : null;
  const reason = str(b.reason, 'Objet de la convocation', { min: 5, max: 500 });
  const duration = [15, 20, 30, 45, 60, 90, 120].includes(Number(b.duration)) ? Number(b.duration) : 30;
  const id = await nextId('appointments');
  await take(lawyerId, date, time, id);
  const a = await insert('appointments', { case_id: caseRow?.id || null, client_id: client.id, lawyer_id: lawyerId, domain: caseRow?.domain || null, service: caseRow?.service || null,
    date, time, duration, reason, place, place_other, status: 'convocation', kind: 'convocation', created_by: user.id, client_phone: client.phone || null,
    log: [{ at: now(), by: who(user), what: `Convocation envoyée pour le ${formatDateFr(date, time)}` }] }, { id });
  const view = { ...a, case_number: caseRow?.number || null };
  await caseEvent(a, user.id, `Convocation du client le ${formatDateFr(date, time)} (${placeOf(a)}) : en attente de sa réponse`);
  const sent = await tellClient(view, '📨 Convocation — Dominion Law Firm', `${(await get('lawyers', lawyerId))?.display_name || 'Votre avocat'} vous convoque :\n\n${summary(view)}\n\nMerci de répondre : **accepter**, **demander un report** ou **refuser**.`, true);
  return json({ appointment: { id: a.id, status: a.status }, dm: sent ? sent.ok : null, salon: sent?.salon || null }, 201);
}, { auth: 1 });

// ── Client : répondre (site et Discord)
export async function respond(apptId, actorUser, b) {
  const a = await get('appointments', apptId);
  if (!a || a.client_id !== actorUser.id) fail(404, 'Rendez-vous introuvable.');
  const action = b.action;
  const caseRow = a.case_id ? await get('cases', a.case_id) : null;
  const view = { ...a, case_number: caseRow?.number || null };
  const name = who(actorUser);
  if (action === 'accept') {
    if (a.status !== 'convocation') fail(400, 'Cette convocation n’attend plus de réponse.');
    await update('appointments', a.id, { status: 'confirme', log: log(a, name, 'Convocation acceptée par le client') });
    if (caseRow && !isClosed(caseRow.status)) { await update('cases', caseRow.id, { status: 'rdv', updated_at: now() }); }
    await caseEvent(a, actorUser.id, `Convocation du ${formatDateFr(a.date, a.time)} acceptée par le client`);
    await noteConvocation(a.thread_id, `✅ **${name}** a accepté le rendez-vous du ${formatDateFr(a.date, a.time)}.`);
    await tellLawyer(view, '✅ Convocation acceptée', `${name} a accepté :\n\n${summary(view)}`);
    return { status: 'confirme' };
  }
  const motif = str(b.motif, 'Motif', { min: 3, max: 500 });
  if (action === 'refuse') {
    if (!['convocation', 'confirme', 'report_demande'].includes(a.status)) fail(400, 'Ce rendez-vous n’est plus actif.');
    await update('appointments', a.id, { status: 'refuse', response: motif, log: log(a, name, `Refusé par le client : ${motif}`) });
    await unlockSlot(slotKey(a.lawyer_id, a.date, a.time));
    await caseEvent(a, actorUser.id, `Le client a refusé le rendez-vous du ${formatDateFr(a.date, a.time)} : ${motif}`);
    await noteConvocation(a.thread_id, `❌ **${name}** a refusé le rendez-vous. Motif : ${motif}`);
    await tellLawyer(view, '❌ Convocation refusée', `${name} a refusé le rendez-vous du ${formatDateFr(a.date, a.time)}.\nMotif : ${motif}`);
    return { status: 'refuse' };
  }
  if (action === 'report') {
    if (!['convocation', 'confirme'].includes(a.status)) fail(400, 'Ce rendez-vous ne peut pas être reporté.');
    const prop = b.date || b.time ? when(b, 'Créneau proposé') : null;
    const free = String(b.proposition || '').trim().slice(0, 200) || null;
    await update('appointments', a.id, { status: 'report_demande', report: { by: 'client', motif, date: prop?.date || null, time: prop?.time || null, text: free, at: now() },
      log: log(a, name, `Report demandé : ${motif}${prop ? ` · proposé le ${formatDateFr(prop.date, prop.time)}` : free ? ` · ${free}` : ''}`) });
    await caseEvent(a, actorUser.id, `Le client demande le report du rendez-vous du ${formatDateFr(a.date, a.time)} : ${motif}`);
    await noteConvocation(a.thread_id, `🔁 **${name}** demande un report. Motif : ${motif}`);
    await tellLawyer(view, '🔁 Demande de report', `${name} demande le report du rendez-vous du ${formatDateFr(a.date, a.time)}.\nMotif : ${motif}${prop ? `\nCréneau proposé : **${formatDateFr(prop.date, prop.time)}**` : ''}${free ? `\nDisponibilités : ${free}` : ''}\n\nRépondez dans votre agenda : accepter son créneau, ou proposer une autre date.`);
    return { status: 'report_demande' };
  }
  fail(400, 'Action inconnue.');
}
route('POST', '/api/appointments/:id/respond', async ({ req, params, user }) => json(await respond(int(params.id, 'id'), user, await readJson(req, 4000))), { auth: 'user' });

// ── Avocat : reporter (nouvelle date à confirmer par le client) ou accepter le créneau proposé par le client
route('POST', '/api/appointments/:id/reschedule', async ({ req, params, user }) => {
  const a = await get('appointments', int(params.id, 'id'));
  if (!a || (a.lawyer_id !== user.id && user.role < 2)) fail(404, 'Rendez-vous introuvable.');
  if (!ACTIVE.includes(a.status)) fail(400, 'Ce rendez-vous n’est plus actif.');
  const b = await readJson(req, 4000);
  const accept = !!b.accept_proposal;
  let target;
  if (accept) {
    if (a.status !== 'report_demande' || !a.report?.date) fail(400, 'Le client n’a pas proposé de créneau précis.');
    target = when({ date: a.report.date, time: a.report.time }, 'Créneau proposé');
  } else target = when(b, 'Nouvelle date');
  const motif = accept ? null : str(b.motif, 'Motif du report', { min: 3, max: 300 });
  if (target.date !== a.date || target.time !== a.time) {
    await take(a.lawyer_id, target.date, target.time, a.id);
    await unlockSlot(slotKey(a.lawyer_id, a.date, a.time));
  }
  const by = who(user), old = formatDateFr(a.date, a.time), next = formatDateFr(target.date, target.time);
  const status = accept ? 'confirme' : 'convocation';
  await update('appointments', a.id, { ...target, status, report: null, reminded: null,
    log: log(a, by, accept ? `Créneau proposé par le client accepté : ${next}` : `Reporté par le cabinet au ${next} : ${motif}`) });
  const caseRow = a.case_id ? await get('cases', a.case_id) : null;
  const view = { ...a, ...target, case_number: caseRow?.number || null };
  await caseEvent(a, user.id, accept ? `Rendez-vous reporté au ${next}, à la demande du client` : `Rendez-vous du ${old} reporté par le cabinet au ${next} : en attente de la confirmation du client`);
  await tellClient(view, accept ? '✅ Report accepté' : '🔁 Rendez-vous reporté',
    accept ? `Le cabinet accepte votre créneau :\n\n${summary(view)}` : `Le cabinet doit déplacer votre rendez-vous du ${old}.\nMotif : ${motif}\n\nNouvelle proposition :\n${summary(view)}\n\nMerci de confirmer, de demander un autre report ou de refuser.`, !accept);
  return json({ ok: true, status });
}, { auth: 1 });

// ── Boutons Discord (message privé du client) : conv:acc|ref|rep:<id> ; fenêtres convm:ref|rep:<id>
export async function convocationComponent(interaction) {
  const cid = interaction.data?.custom_id || '';
  const [kind, act, raw] = cid.split(':');
  const discordId = interaction.member?.user?.id || interaction.user?.id;
  const u = (await all('users')).find(x => x.discord_id === discordId);
  const eph = content => ({ type: 4, data: { flags: 64, content } });
  if (!u) return eph('Connectez-vous d’abord une fois sur le site avec Discord.');
  const a = await get('appointments', Number(raw));
  if (!a || a.client_id !== u.id) return eph('Ce rendez-vous n’est pas à votre nom.');
  if (kind === 'conv' && act === 'ref') return { type: 9, data: { custom_id: `convm:ref:${a.id}`, title: 'Refuser le rendez-vous', components: [
    { type: 1, components: [{ type: 4, custom_id: 'motif', label: 'Motif (transmis à votre avocat)', style: 2, required: true, min_length: 3, max_length: 500 }] }] } };
  if (kind === 'conv' && act === 'rep') return { type: 9, data: { custom_id: `convm:rep:${a.id}`, title: 'Demander un report', components: [
    { type: 1, components: [{ type: 4, custom_id: 'motif', label: 'Motif', style: 2, required: true, min_length: 3, max_length: 500 }] },
    { type: 1, components: [{ type: 4, custom_id: 'proposition', label: 'Vos disponibilités (facultatif)', style: 1, required: false, max_length: 200, placeholder: 'Ex. : jeudi après 21 h' }] }] } };
  try {
    const val = id => interaction.data.components?.flatMap(r => r.components || []).find(x => x.custom_id === id)?.value ?? '';
    const b = kind === 'conv' && act === 'acc' ? { action: 'accept' } : act === 'ref' ? { action: 'refuse', motif: val('motif') } : { action: 'report', motif: val('motif'), proposition: val('proposition') };
    const r = await respond(a.id, u, b);
    const msg = { confirme: '✅ Rendez-vous accepté. À bientôt au cabinet.', refuse: '❌ Rendez-vous refusé : votre avocat est prévenu.', report_demande: '🔁 Demande de report envoyée : votre avocat va vous proposer une autre date.' }[r.status];
    return { type: 7, data: { content: msg, components: [] } };
  } catch (e) { return eph(e.message || 'Action impossible.'); }
}

// ── Convocation en PDF (lettre au nom du cabinet) et impression en jeu (une image par page)
export async function convocationLetter(a) {
  const [client, lawyer, k] = await Promise.all([get('users', a.client_id), get('lawyers', a.lawyer_id), a.case_id ? get('cases', a.case_id) : null]);
  const fiche = client?.fiche || {};
  const name = [fiche.first_name, fiche.last_name].filter(Boolean).join(' ') || who(client);
  const confirmed = a.status === 'confirme';
  return {
    kind: 'Convocation', ref: `AC-CV-${String(a.id).padStart(4, '0')}`, title: 'Convocation à un rendez-vous',
    object: a.reason, case_number: k?.number || '',
    recipient: [name, fiche.address || null, client?.phone ? `Tél. ${client.phone}` : null].filter(Boolean).join('\n'),
    place: 'Los Santos', date: String(a.created_at || now()).slice(0, 10),
    intro: `Madame, Monsieur,\n\nNous vous prions de bien vouloir vous présenter au rendez-vous ci-dessous${k ? `, dans le cadre de votre dossier ${k.number}` : ''}.`,
    sections: [
      { title: 'Date et heure', text: `${formatDateFr(a.date, a.time)}${a.duration ? ` (durée prévue : ${a.duration} minutes)` : ''}` },
      { title: 'Lieu', text: placeOf(a) },
      { title: 'Objet', text: a.reason },
      { title: 'Votre réponse', text: confirmed ? 'Vous avez confirmé votre présence. En cas d’empêchement, demandez un report depuis votre espace client ou sur Discord dès que possible.'
        : 'Merci de confirmer votre présence, de demander un report ou de refuser depuis votre espace client sur le site du cabinet (rubrique Rendez-vous) ou avec les boutons reçus sur Discord.' }
    ],
    closing: 'Nous vous prions d’agréer, Madame, Monsieur, l’expression de nos salutations distinguées.',
    signer: lawyer?.display_name || 'Dominion Law Firm', signer_title: 'Avocat', annexes: [], pieces: []
  };
}
async function apptFor(id, user) {
  const a = await get('appointments', int(id, 'id'));
  if (!a || !(a.client_id === user.id || a.lawyer_id === user.id || user.role >= 2)) fail(404, 'Rendez-vous introuvable.');
  return a;
}
route('GET', '/api/appointments/:id/pdf', async ({ params, user }) => {
  const a = await apptFor(params.id, user);
  const { letterPdf } = await import('../letters.mjs');
  const pdf = await letterPdf(await convocationLetter(a));
  return new Response(pdf, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="convocation-${a.id}.pdf"`, 'cache-control': 'private, no-store' } });
}, { auth: 'user' });
route('POST', '/api/appointments/:id/print', async ({ req, params, user }) => {
  const a = await apptFor(params.id, user);
  const b = await readJson(req).catch(() => ({}));
  const { newPrintToken, versionOf, pageCount } = await import('../print-pages.mjs');
  const { letterPdf } = await import('../letters.mjs');
  let token = a.print_token;
  if (!token || (b.reset && (a.lawyer_id === user.id || user.role >= 2))) { token = newPrintToken(); await update('appointments', a.id, { print_token: token }); }
  const cur = { ...a, print_token: token, updated_at: `${a.date}${a.time}${a.status}` }, v = versionOf(cur);
  const L = await convocationLetter(a);
  const n = await pageCount(`A${a.id}.${v}`, () => letterPdf(L));
  const { SITE_URL } = await import('../config.mjs');
  return json({ ref: L.ref, title: `Convocation du ${formatDateFr(a.date, a.time)}`, version: v, pages: Array.from({ length: n }, (_, i) => `${SITE_URL() || ''}/api/print/${token}.${v}/${i + 1}.png`) });
}, { auth: 'user' });
export async function convocationForPrint(token) {
  const a = (await all('appointments')).find(x => x.print_token === token);
  if (!a) return null;
  const { letterPdf } = await import('../letters.mjs');
  return { key: `A${a.id}`, item: { ...a, updated_at: `${a.date}${a.time}${a.status}` }, pdf: async () => letterPdf(await convocationLetter(a)) };
}
