// Archives des dossiers + vérification publique d'un acte du cabinet (compte-rendu ou contrat)
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, update, remove, now, addEvent } from '../store.mjs';
import { getCase, canManageCase, displayName } from '../services.mjs';
import { getSettings } from '../config.mjs';
import { discordFetch } from '../discord.mjs';
import { titleOf } from '../contracts.mjs';
import { JURISDICTIONS, OUTCOMES, initials, newCode, archiveView, postArchive, ensureHeader, archivePdf } from '../archives.mjs';

const ymd = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
const amount = v => { const t = String(v ?? '').trim(); if (!t) return null; const n = Number(t.replace(/[\s.$]/g, '')); if (!Number.isFinite(n) || n < 0 || n > 1e10) fail(400, 'Amende : montant invalide.'); return Math.round(n) || null; };

// Publier le compte-rendu d'un dossier aux archives (avocat du dossier, responsables, direction)
route('POST', '/api/cases/:number/archive', async ({ req, params, user }) => {
  const c = await getCase(params.number);
  if (!c || !canManageCase(user, c)) fail(404, 'Dossier introuvable.');
  if ((await all('archives')).some(a => a.case_id === c.id)) fail(409, 'Ce dossier est déjà aux archives.');
  const b = await readJson(req, 20000);
  const jurisdiction = JURISDICTIONS.includes(b.jurisdiction) ? b.jurisdiction : fail(400, 'Choisissez la juridiction.');
  const outcome = OUTCOMES.includes(b.outcome) ? b.outcome : fail(400, 'Choisissez l’issue du dossier.');
  const anonymized = !!b.anonymized, consent = !!b.consent, pub = !!b.public;
  if (pub && !anonymized && !consent) fail(400, 'Secret professionnel : une archive publique doit être anonymisée, ou le client doit avoir accepté la publication de son nom.');
  const client_name = str(b.client_name, 'Nom du client', { optional: true, max: 80 }) || c.client_name || '—';
  const a = await insert('archives', {
    code: newCode(), case_id: c.id, case_number: c.number, domain: c.domain || null, client_name, client_initials: initials(client_name), anonymized, consent, public: pub,
    lawyer_name: c.lawyer_name || null, jurisdiction, jurisdiction_other: jurisdiction === 'Autre juridiction' ? str(b.jurisdiction_other, 'Juridiction', { max: 80 }) : null,
    audience: str(b.audience, 'Type d’audience', { optional: true, max: 80 }) || null, judge: str(b.judge, 'Juge', { optional: true, max: 80 }) || null, outcome,
    charges: String(b.charges || '').split('\n').map(x => x.trim().slice(0, 100)).filter(Boolean).slice(0, 12), fine: amount(b.fine), prison: str(b.prison, 'Prison', { optional: true, max: 60 }) || null,
    summary: str(b.summary, 'Compte-rendu', { min: 10, max: 3000 }), decided_on: ymd(b.decided_on) || new Date().toISOString().slice(0, 10),
    created_by: user.id, created_by_name: user.rp_name || displayName(user), created_at: now()
  });
  const posted = await postArchive(a).catch(e => ({ ok: false, error: e.message }));
  if (posted.ok) await update('archives', a.id, { discord: { channel: posted.channel, message_id: posted.message_id } });
  // L'entreprise reçoit le compte-rendu de son propre dossier dans son salon privé (le secret ne joue pas envers le client)
  const { caseToCompany } = await import('../company-cases.mjs');
  await caseToCompany(c, { title: '📄 Compte-rendu de dossier', color: 0x8FA67A, description: `**Issue :** ${a.outcome} · ${a.jurisdiction === 'Autre juridiction' ? a.jurisdiction_other : a.jurisdiction}${a.fine ? `\n**Amende :** ${String(a.fine).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $` : ''}${a.prison ? `\n**Prison :** ${a.prison}` : ''}\n\n${a.summary.slice(0, 900)}\n\nCode de vérification ${a.code}`,
    file: { name: `compte-rendu-${a.case_number}.pdf`, data: await archivePdf({ ...a, anonymized: false }) } }).catch(() => null);
  await addEvent(c.id, { actor_id: user.id, type: 'note', internal: true, message: `Compte-rendu publié aux archives (code ${a.code}${a.anonymized ? ', anonymisé' : ''}${a.public ? ', public' : ''})` });
  return json({ archive: archiveView(a, true), discord: posted.ok ? 'posted' : posted.skipped || 'error' }, 201);
}, { auth: 1 });

route('GET', '/api/archives', async ({ user, query }) => {
  const staff = (user?.role || 0) >= 1, q = (query.get('q') || '').toLowerCase().trim();
  const list = (await all('archives')).filter(a => staff || a.public).map(a => archiveView(a, staff))
    .filter(a => !q || [a.client, a.client_name, a.case_number, a.code, a.outcome, a.jurisdiction, a.lawyer, a.judge, ...(a.charges || [])].some(x => String(x || '').toLowerCase().includes(q)))
    .sort((x, y) => y.decided_on.localeCompare(x.decided_on) || y.id - x.id);
  return json({ archives: list, staff, channel: staff ? !!(await getSettings()).channel_archives : undefined });
});

route('GET', '/api/archives/:code/pdf', async ({ user, params }) => {
  const a = (await all('archives')).find(x => x.code === params.code);
  const staff = (user?.role || 0) >= 1;
  if (!a || (!staff && !a.public) || (a.anonymized && !staff)) fail(404, 'Compte-rendu introuvable.');
  return new Response(await archivePdf(a), { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="compte-rendu-${a.case_number}.pdf"`, 'cache-control': 'private, no-store' } });
});

// Retirer une archive (responsables, direction) : la publication Discord est supprimée aussi
route('DELETE', '/api/archives/:id', async ({ params }) => {
  const a = await get('archives', int(params.id, 'id'));
  if (!a) fail(404, 'Archive introuvable.');
  if (a.discord?.message_id) await discordFetch(`/channels/${a.discord.channel}/messages/${a.discord.message_id}`, { method: 'DELETE' }).catch(() => null);
  await remove('archives', a.id);
  await ensureHeader().catch(() => null);
  return json({ ok: true });
}, { auth: 2 });

// (Ré)installer le message d'en-tête épinglé du salon des archives
route('POST', '/api/admin/archives/header', async () => {
  const r = await ensureHeader();
  if (!r.ok) fail(400, r.skipped === 'no-channel' ? 'Indiquez d’abord le salon des archives dans Paramètres.' : r.error || 'Discord a refusé le message.');
  return json(r);
}, { auth: 2 });

// Salon « Mes archives » : message épinglé avec le bouton de consultation privée
route('POST', '/api/admin/doc-archives/panel', async () => {
  const { ensureArchivePanel } = await import('../doc-archive-panel.mjs');
  const r = await ensureArchivePanel();
  if (!r.ok) fail(400, r.skipped === 'no-channel' ? 'Indiquez d’abord le salon « Mes archives » dans Paramètres.' : r.code === 50001 ? 'Le bot ne voit pas ce salon : ajoutez-le aux permissions du salon (Voir le salon, Envoyer des messages).' : `Discord a refusé le message (erreur ${r.status}${r.code ? ` · code ${r.code}` : ''}).`);
  return json(r);
}, { auth: 2 });

// Vérifier un acte : code d'un compte-rendu (DLF-XXXXXX) ou référence d'un contrat (AC-CT-… / AC-DOC-…). Aucune donnée sensible.
route('GET', '/api/verify', async ({ query }) => {
  const code = String(query.get('code') || '').trim().toUpperCase();
  if (!code) fail(400, 'Indiquez un code.');
  const a = (await all('archives')).find(x => x.code === code);
  if (a) return json({ valid: true, kind: 'archive', code: a.code, title: 'Compte-rendu de dossier', case_number: a.case_number, date: a.decided_on, client: a.client_initials,
    jurisdiction: a.jurisdiction === 'Autre juridiction' ? a.jurisdiction_other : a.jurisdiction, outcome: a.outcome, lawyer: a.lawyer_name });
  const c = (await all('contracts')).find(x => String(x.ref || '').toUpperCase() === code);
  if (c) return json({ valid: c.status === 'valide', kind: 'contract', code: c.ref, title: titleOf(c), company: c.company, date: c.created_at?.slice(0, 10),
    status: { valide: 'Signé et validé par le cabinet', signature: 'En attente de signature', validation: 'En attente de validation du cabinet', refuse: 'Refusé' }[c.status] || c.status });
  // Rédaction libre (AC-RL-…) et convocations (AC-CV-…)
  const l = (await all('lawyer_letters')).find(x => String(x.ref || '').toUpperCase() === code);
  if (l) return json({ valid: true, kind: 'letter', code: l.ref, title: `${l.kind || 'Document'} — ${l.title}`, date: l.date || l.created_at?.slice(0, 10), lawyer: l.signer || l.author || null, status: 'Document émis par le cabinet' });
  const m = code.match(/^AC-CV-0*(\d+)$/);
  const ap = m ? await get('appointments', Number(m[1])) : null;
  if (ap && ap.kind === 'convocation') return json({ valid: !['annule', 'refuse'].includes(ap.status), kind: 'convocation', code, title: 'Convocation à un rendez-vous', date: ap.date,
    status: { convocation: 'Convocation envoyée, réponse attendue', report_demande: 'Report demandé', confirme: 'Rendez-vous confirmé', refuse: 'Refusée par le client', annule: 'Annulée', termine: 'Rendez-vous tenu' }[ap.status] || ap.status });
  return json({ valid: false, kind: null });
});
