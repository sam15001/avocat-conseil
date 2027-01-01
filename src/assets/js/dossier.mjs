// Page dossier : vue citoyen et vue équipe (avocat, responsable, direction)
import './print-gta.mjs';
import { pieceLink } from './preview.mjs';
import { ficheClient, ficheCompany } from './fiche.mjs';
import { conventionParticulierModal } from './convention.mjs';
document.addEventListener('click', e => { const v = e.target.closest?.('[data-convoke]'); if (v) import('./convocation.mjs').then(m => m.convocationModal({ clientId: +v.dataset.convoke, caseNumber: new URLSearchParams(location.search).get('n') })).then(r => { if (r?.appointment) location.reload(); }); });
document.addEventListener('click', e => { const b = e.target.closest?.('[data-conv-p]'); if (b) conventionParticulierModal({ clientId: +b.dataset.convP, dossier: new URLSearchParams(location.search).get('n') }).then(r => { if (r?.contract) location.reload(); }); });
import { api, $, $$, esc, toast, requireRole, statusPill, domainName, fmtDate, fmtDateTime, fmtDay, fmtSize, withLoading, modal, confirmModal, dropzone, uploadFiles, ICON_DOC, ymd, dollars, bindMoney } from './app.mjs';
import { STATUSES, STATUS_BY_KEY, DOMAINS, CASE_CATEGORIES, CATEGORY_BY_KEY, categoryPill } from './domains.mjs';

const app = $('#app');
const number = new URLSearchParams(location.search).get('n');
const me = await requireRole(0, app);
if (me) load();

async function load() {
  if (!number) { app.innerHTML = '<div class="wrap gate"><h1>Dossier introuvable</h1><a class="btn" href="/espace-client.html">Mes dossiers</a></div>'; return; }
  let data;
  try { data = await api(`/cases/${encodeURIComponent(number)}`); }
  catch (e) { app.innerHTML = `<div class="wrap gate"><h1 style="font-size:2.4rem">Dossier introuvable</h1><p>${esc(e.message)}</p><a class="btn" href="/espace-client.html#dossiers">Mes dossiers</a></div>`; return; }
  render(data);
}

function progress(status) {
  const s = STATUS_BY_KEY[status];
  const labels = ['Demande reçue', 'Avocat attribué', 'En traitement', status === 'refuse' ? 'Demande refusée' : 'Dossier clôturé'];
  return `<ol class="progress ${status === 'refuse' ? 'refused' : ''}" aria-label="Avancement du dossier">${labels.map((l, i) => {
    const step = i + 1;
    const cls = step < s.step || (step === s.step && step === 4 && status === 'cloture') ? 'done' : step === s.step ? 'current' : '';
    return `<li class="${cls}"${step === s.step ? ' aria-current="step"' : ''}>${esc(l)}</li>`;
  }).join('')}</ol>`;
}

const eventText = e => {
  if (e.type === 'convocation') return `<b>Convocation</b> — ${esc(e.message || '')}`;
  if (e.type === 'status' || e.type === 'appointment' || e.type === 'assign' || e.type === 'accept') {
    const st = e.to_status && e.from_status !== e.to_status ? ` — ${STATUS_BY_KEY[e.to_status]?.label}` : '';
    return `${esc(e.message || STATUS_BY_KEY[e.to_status]?.label || '')}${e.type === 'status' && e.message ? st : ''}`;
  }
  return esc(e.message || e.type);
};

const C_PILL = { entreprise: 'attente', signature: 'attente', validation: 'attribue', valide: 'cloture', refuse: 'refuse' };
// Actes du dossier, classés par catégorie : intitulé exact, parties, étapes de signature propres à l'acte, actions
// Courriers et documents libres (Rédaction libre) rattachés au dossier : réservés au cabinet
function lettersCard(c) {
  if (!c.letters) return '';
  const open = l => `/espace-avocat.html?lettre=${l.id}&pieces#libre`;
  return `<div class="card" id="letters"><div class="card-head"><h2>Courriers et documents libres</h2><a class="btn btn-ghost btn-sm" href="/espace-avocat.html#libre">Rédiger un courrier</a></div>
    ${c.letters.length ? `<ul class="list-plain ct-list">${c.letters.map(l => `<li class="ct-item">
      <div class="ct-head"><a class="doc-link" href="/api/lawyer/letters/${l.id}/pdf" target="_blank" rel="noopener">${ICON_DOC}<span><b>${esc(l.title)}</b></span></a><span class="pill s-${l.archived ? 'cloture' : 'attribue'}">${esc(l.kind || 'Courrier')}${l.archived ? ' · archivé' : ''}</span></div>
      <p class="ct-meta"><span class="num">${esc(l.ref)}</span>${l.recipient ? ` · à ${esc(l.recipient)}` : ''}${l.author ? ` · par ${esc(l.author)}` : ''} · modifié le ${fmtDate(l.updated_at)} · ${l.pieces ? `<b>${l.pieces} pièce${l.pieces > 1 ? 's' : ''} jointe${l.pieces > 1 ? 's' : ''}</b>` : 'aucune pièce jointe'}</p>
      <div class="ct-actions"><a class="btn btn-sm" href="${open(l)}">Ouvrir · ajouter des pièces</a><a class="btn btn-ghost btn-sm" href="/api/lawyer/letters/${l.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-ghost btn-sm" data-print-gta="L${l.id}">Impression GTA</button></div></li>`).join('')}</ul>`
      : '<p class="muted">Aucun courrier rattaché. Dans Rédaction libre, choisissez ce dossier dans « Dossier : Client » ou « Dossier : Entreprise ».</p>'}</div>`;
}

function contractsCard(c, contracts, staff) {
  if (!contracts.length && !staff) return '';
  const groups = [...new Set(contracts.map(k => k.family_label || 'Documents'))];
  const who = k => [k.company, k.employee_name].filter(Boolean).map(esc).join(' <span aria-hidden="true">→</span> ');
  const item = k => `<li class="ct-item">
      <div class="ct-head"><a class="doc-link" href="/api/cases/${encodeURIComponent(c.number)}/contracts/${k.id}/pdf" target="_blank" rel="noopener">${ICON_DOC}<span><b>${esc(k.type_label || k.type)}</b></span></a>
        <span class="pill s-${C_PILL[k.status] || 'recue'}">${esc(k.status_label)}</span></div>
      <p class="ct-meta"><span class="num">${esc(k.ref)}</span>${who(k) ? ` · ${who(k)}` : ''}${!k.doc && k.position ? ` · ${esc(k.position)}` : ''} · ${fmtDate(k.created_at)}</p>
      <ol class="ct-steps" aria-label="Signatures">${(k.steps || []).map(s => `<li class="${s.done ? 'done' : ''}" title="${s.done ? `Signé${s.by ? ` par ${esc(s.by)}` : ''}` : 'En attente'}">${s.done ? '✔' : '○'} ${esc(s.label)}</li>`).join('')}</ol>
      <div class="ct-actions"><a class="btn btn-ghost btn-sm" href="/api/cases/${encodeURIComponent(c.number)}/contracts/${k.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-ghost btn-sm" data-print-gta="${k.id}">Impression GTA</button>${staff && k.can_edit ? `<button type="button" class="btn btn-ghost btn-sm" data-ct-edit="${k.id}" data-kind="${esc(k.edit_kind)}">Modifier</button>` : ''}${staff && k.sign_link ? `<button type="button" class="btn btn-ghost btn-sm" data-ct-link="${esc(k.sign_link)}">Copier le lien de signature</button>` : ''}${staff ? `<button class="btn btn-quiet btn-sm" data-detach="${k.id}">Retirer du dossier</button>` : ''}</div></li>`;
  return `<div class="card" id="contracts"><div class="card-head"><h2>Contrats et documents</h2>${staff ? '<button class="btn btn-ghost btn-sm" id="attach-contract">Joindre un acte</button>' : `<span class="muted">${contracts.length} acte${contracts.length > 1 ? 's' : ''}</span>`}</div>
    ${contracts.length ? groups.map(g => `<h3 class="ct-group">${esc(g)} <span class="muted">(${contracts.filter(k => (k.family_label || 'Documents') === g).length})</span></h3><ul class="list-plain ct-list">${contracts.filter(k => (k.family_label || 'Documents') === g).map(item).join('')}</ul>`).join('')
      : `<p class="muted">Aucun acte joint. Rattachez un contrat, une convention ou un document avec « Joindre un acte », ou indiquez <b>${esc(c.number)}</b> comme dossier en le rédigeant.</p>`}</div>`;
}

function render({ case: c, events, documents, piece_natures: NATURES = ['Autre'], appointments, contracts = [], fees, archive, archive_options }) {
  window.__archOpts = archive_options; window.__archived = !!archive;
  document.title = `${c.number} — Dominion Law Firm - Avocat & Conseil`;
  const closed = ['cloture', 'refuse'].includes(c.status);
  const staff = c.can_manage;
  const pendingMine = c.lawyer_id === me.id && c.lawyer_accepted === null;
  const isNew = new URLSearchParams(location.search).get('nouveau');
  app.innerHTML = `
  <header class="app-head"><div class="wrap" style="align-items:flex-start">
    <div>
      <nav class="breadcrumb" style="margin-bottom:14px"><a href="${staff && !c.is_owner ? (me.role >= 2 ? '/administration.html#dossiers' : '/espace-avocat.html') : '/espace-client.html#dossiers'}">${staff && !c.is_owner ? 'Dossiers du cabinet' : 'Mes dossiers'}</a><span>/</span><span>${esc(c.number)}</span></nav>
      <h1 style="max-width:24ch">${esc(c.title)}</h1>
      <div class="sub" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:12px"><span class="num" style="color:var(--bronze-hi);font-weight:500">${esc(c.number)}</span>${categoryPill(c.category)}${statusPill(c.status)}${c.archived ? '<span class="pill neutral">Archivé</span>' : ''}</div>
    </div>
  </div></header>
  <div class="wrap" style="padding:32px var(--gutter) 80px">
    ${isNew ? `<div class="card" style="border-color:var(--bronze-lo);margin-bottom:24px"><b>Demande enregistrée.</b> Conservez votre numéro de dossier <b>${esc(c.number)}</b>. Le cabinet l'attribue à un avocat ; vous serez prévenu sur Discord à chaque étape.</div>` : ''}
    ${pendingMine ? `<div class="card" style="border-color:var(--bronze);margin-bottom:24px"><div class="card-head" style="margin:0"><div><h3 style="margin:0 0 4px">Ce dossier vous a été attribué</h3><span class="muted">Acceptez-vous la prise en charge ?</span></div>
      <div style="display:flex;gap:10px"><button class="btn btn-sm" id="accept">Accepter le dossier</button><button class="btn btn-danger btn-sm" id="refuse">Refuser</button></div></div></div>` : ''}
    <div class="card" style="margin-bottom:24px">${progress(c.status)}</div>
    <nav class="dos-tabs" role="tablist" aria-label="Sections du dossier">${dosTabs({ c, staff, documents, contracts, events }).map(t => `<button type="button" role="tab" data-view="${t.key}">${esc(t.label)}${t.n != null ? ` <b>${t.n}</b>` : ''}</button>`).join('')}</nav>
    <div class="grid-main" id="dos-grid">
      <div>
        <div class="card" id="expose"><h2>Exposé de la situation</h2><p style="white-space:pre-wrap;max-width:none;color:var(--paper-dim)">${esc(c.description)}</p></div>
        <div class="card" id="pieces"><div class="card-head"><h2>Pièces du dossier</h2><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="muted">${documents.length} pièce${documents.length > 1 ? 's' : ''}</span>${staff && documents.some(d => !d.internal) ? `<a class="btn btn-ghost btn-sm" href="/api/cases/${encodeURIComponent(c.number)}/bordereau" target="_blank" rel="noopener">Bordereau PDF</a>` : ''}</span></div>
          ${documents.length ? `<ul class="list-plain pc-list" data-gallery>${[...documents].sort((a, b) => a.num - b.num).map(d => `<li class="pc-item">
            <span class="pc-num">${d.num}</span>
            <div class="pc-main">${pieceLink(`/api/documents/${d.id}`, d, ICON_DOC)}
              <span class="muted pc-meta"><span class="pill pill-muted">${esc(d.nature)}</span>${d.internal ? ' <span class="badge-internal">Interne</span>' : ''}${d.fact_date ? ` · fait du ${esc(d.fact_date.split('-').reverse().join('/'))}` : ''} · ${esc(d.uploader)} · ${fmtSize(d.size)} · ajoutée le ${fmtDate(d.created_at)}${d.label ? ` · ${esc(d.filename)}` : ''}</span></div>
            ${staff ? `<span class="pc-tools"><button class="btn btn-quiet btn-sm" data-pc-edit="${d.id}">Modifier</button><button class="btn btn-quiet btn-sm" data-pc-del="${d.id}">Retirer</button></span>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Aucune pièce pour le moment.</p>'}
          ${!closed || staff ? `<details class="pc-add"${!staff || !documents.length || foldsOpen() ? ' open' : ''}><summary class="pc-add-sum">＋ Ajouter des pièces</summary>
            <div class="form-row" style="gap:12px"><div class="field"><label for="pc-nature">Nature</label><select class="input" id="pc-nature">${NATURES.map(n => `<option>${esc(n)}</option>`).join('')}</select></div>
              <div class="field"><label for="pc-date">Date du fait (facultatif)</label><input class="input" type="date" id="pc-date"></div></div>
            <div class="field" style="margin-top:12px"><label for="pc-label">Intitulé (facultatif)</label><input class="input" id="pc-label" maxlength="160" placeholder="Ex. : Relevé de paie PAIE-0001 — virement de 0 $"><p class="hint">Avec plusieurs fichiers, chacun reçoit cet intitulé suivi de son numéro ; vide, le nom du fichier sert d’intitulé.</p></div>
            <div id="upload" style="margin-top:12px"></div>
            ${staff ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="up-internal"> Pièce interne (invisible pour le client, hors bordereau)</label>' : ''}
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn btn-sm" id="up-send">Ajouter les pièces</button><button class="btn btn-ghost btn-sm" id="pc-text">Pièce sans fichier (témoignage, lien…)</button></div></details>` : ''}
        </div>
        ${contractsCard(c, contracts, staff)}
        ${lettersCard(c)}
        <div class="card" id="history"><h2>Historique</h2>
          <ol class="timeline">${events.map(e => `<li><div class="when">${fmtDateTime(e.created_at)} · ${esc(e.actor || 'Cabinet')}${e.internal ? '<span class="internal">interne</span>' : ''}</div><div class="what">${eventText(e)}</div></li>`).join('')}</ol>
        </div>
      </div>
      <div>
        ${staff ? staffPanel(c) : ''}
        <div class="card" id="infos"><h3>Informations</h3>
          <dl class="recap" style="border:0;margin:0">
            <div><dt>Client</dt><dd>${c.client_kind === 'entreprise' ? `${esc(c.company)}<br>${c.client_name ? `<span class="muted" style="font-size:.82rem">Entreprise représentée par ${esc(c.client_name)}</span>` : ''}` : esc(c.client_name)}</dd></div>
            <div><dt>Domaine</dt><dd>${esc(domainName(c.domain))}</dd></div>
            ${c.service ? `<div><dt>Prestation</dt><dd>${esc(c.service)}</dd></div>` : ''}
            <div><dt>Avocat</dt><dd>${esc(c.lawyer_name || 'En cours d’attribution')}${c.lawyer_name && c.lawyer_accepted === null ? ' <span class="muted">(en attente de réponse)</span>' : ''}</dd></div>
            ${staff ? `<div><dt>Joindre le client</dt><dd>${c.client_phone ? `📞 <a href="tel:${esc(c.client_phone.replace(/[^\d+]/g, ''))}">${esc(c.client_phone)}</a>` : '<span class="muted">Numéro non renseigné</span>'}${c.company_phone ? `<br><span class="muted" style="font-size:.82rem">Entreprise : ${esc(c.company_phone)}</span>` : ''}
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" class="btn btn-ghost btn-sm" data-fiche-client="${c.client_id}">Fiche du client</button><button type="button" class="btn btn-ghost btn-sm" data-convoke="${c.client_id}">Convoquer</button>${c.client_kind !== 'entreprise' ? `<button type="button" class="btn btn-ghost btn-sm" data-conv-p="${c.client_id}">Convention d’honoraires</button>` : ''}${c.company_id && c.client_kind === 'entreprise' ? `<button type="button" class="btn btn-ghost btn-sm" data-fiche-co="${c.company_id}">Fiche de l’entreprise</button>` : ''}</div></dd></div>
            <div><dt>Discord du client</dt><dd><span class="muted" style="font-size:.82rem">${esc(c.client_discord_id)}</span></dd></div>
            <div><dt>Avocat référent</dt><dd>${esc(c.client_referent_name || 'Aucun')}</dd></div>` : ''}
            <div><dt>Déposé le</dt><dd>${fmtDate(c.created_at)}</dd></div>
            <div><dt>Mis à jour</dt><dd>${fmtDateTime(c.updated_at)}</dd></div>
            ${c.closed_at ? `<div><dt>Clôturé le</dt><dd>${fmtDate(c.closed_at)}</dd></div>` : ''}
          </dl></div>
        <div class="card" id="rdv"><div class="card-head" style="margin-bottom:8px"><h3>Rendez-vous</h3>${!closed ? (staff ? '<button class="btn btn-ghost btn-sm" id="schedule">Programmer</button>' : `<a class="btn btn-ghost btn-sm" href="/rendez-vous.html?dossier=${encodeURIComponent(c.number)}&domaine=${c.domain}${c.lawyer_id ? '&avocat=' + c.lawyer_id : ''}">Prendre rendez-vous</a>`) : ''}</div>
          ${appointments.length ? appointments.map(a => `<div class="appt" style="grid-template-columns:1fr auto"><div class="w"><b>${esc(fmtDay(a.date))} · ${esc(a.time)}</b><small>${esc(a.lawyer_name)} — ${esc(a.reason)}</small></div><span class="pill s-${a.status}">${{ confirme: 'Confirmé', annule: 'Annulé', termine: 'Terminé' }[a.status]}</span></div>`).join('') : '<p class="muted">Aucun rendez-vous lié à ce dossier.</p>'}
        </div>
        ${staff ? notesPanel(c) : ''}
        ${staff && fees ? fold(feesCard(fees), 'Honoraires encaissés', dollars(fees.reduce((t, f) => t + f.amount, 0))) : ''}
        ${staff && archive_options ? fold(archiveCard(c, archive), 'Archives', archive ? 'Compte-rendu publié' : CLOSED.includes(c.status) ? 'À publier' : 'À la clôture', CLOSED.includes(c.status) && !archive) : ''}
      </div>
    </div>
  </div>`;
  bind(c, { documents, NATURES, staff });
}

// Honoraires encaissés : alimentent la comptabilité du cabinet et la commission de l'avocat du dossier (invisible pour le client)
function feesCard(fees) {
  const total = fees.reduce((t, f) => t + f.amount, 0);
  return `<div class="card" id="fees"><div class="card-head" style="margin-bottom:10px"><h3>Honoraires encaissés</h3><span class="badge-internal">Interne</span></div>
    <p style="margin:0 0 12px"><b style="font-size:1.35rem;color:var(--bronze-hi)">${dollars(total)}</b> <span class="muted">· ${fees.length} encaissement${fees.length > 1 ? 's' : ''}</span></p>
    ${fees.length ? `<ul class="list-plain fee-list">${fees.map(f => `<li><span><b>${dollars(f.amount)}</b> · ${esc(f.label)}<br><span class="muted" style="font-size:.8rem">${fmtDate(f.at)} · crédité à ${esc(f.lawyer_name || '—')}</span></span>
      <button class="btn btn-quiet btn-sm" data-del-fee="${f.id}" aria-label="Annuler cet encaissement">Annuler</button></li>`).join('')}</ul>` : ''}
    <form class="form" id="fee-form" style="gap:10px;margin-top:14px">
      <div class="field"><label for="fee-a">Montant reçu ($)</label><input class="input" id="fee-a" name="amount" data-money inputmode="numeric" required placeholder="Ex. : 150.000"></div>
      <div class="field"><label for="fee-l">Objet</label><input class="input" id="fee-l" name="label" maxlength="120" placeholder="Ex. : défense audience du 12/12"></div>
      <button class="btn btn-sm" type="submit">Encaisser</button>
      <p class="hint" style="margin:0">Compté dans la semaine comptable en cours (clôture le dimanche à 12 h) et dans la commission de l’avocat du dossier.</p>
    </form></div>`;
}

// Archives : compte-rendu du dossier publié dans le salon privé des archives (et sur la page Archives)
function archiveCard(c, a) {
  if (a) return `<div class="card" id="arch"><div class="card-head" style="margin-bottom:10px"><h3>Archives</h3><span class="pill s-cloture">Archivé</span></div>
    <p style="margin:0 0 6px"><b>${esc(a.outcome)}</b> · ${esc(a.jurisdiction)} · ${fmtDate(a.decided_on + 'T12:00:00')}</p>
    <p class="muted" style="margin:0 0 12px;font-size:.88rem">Code de vérification <b>${esc(a.code)}</b>${a.anonymized ? ' · anonymisé' : ''} · ${a.public ? 'visible sur la page publique' : 'réservé à l’équipe'}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn-ghost btn-sm" href="/archives.html?q=${encodeURIComponent(a.case_number)}">Voir aux archives</a>${a.has_pdf ? `<a class="btn btn-ghost btn-sm" href="/api/archives/${encodeURIComponent(a.code)}/pdf" target="_blank" rel="noopener">Compte-rendu PDF</a>` : ''}</div></div>`;
  return `<div class="card" id="arch"><h3>Archives</h3>
    <p class="muted" style="margin:0 0 12px;font-size:.9rem">${CLOSED.includes(c.status) ? 'Dossier clôturé : publiez son compte-rendu aux archives du cabinet.' : 'À la clôture, publiez le compte-rendu du dossier aux archives du cabinet.'}</p>
    <button class="btn btn-sm" id="arch-new">Publier aux archives</button></div>`;
}

async function archiveModal(c, opts, done, intro = '') {
  const r = await modal({ title: `Compte-rendu — ${c.number}`, wide: true, confirm: 'Publier aux archives', cancel: intro ? 'Plus tard' : 'Annuler',
    body: `<div class="form" style="gap:14px">${intro ? `<p class="arch-intro">${intro}</p>` : ''}
      <div class="cf-grid">
        <div class="field"><label for="ar-cl">Client (nom affiché)</label><input class="input" id="ar-cl" name="client_name" maxlength="80" value="${esc(c.client_name || '')}"></div>
        <div class="field"><label for="ar-d">Date de la décision</label><input class="input" type="date" id="ar-d" name="decided_on" value="${ymd(new Date())}"></div>
        <div class="field"><label for="ar-j">Juridiction</label><select class="input" id="ar-j" name="jurisdiction">${opts.jurisdictions.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="field" id="ar-jo-f" hidden><label for="ar-jo">Laquelle ?</label><input class="input" id="ar-jo" name="jurisdiction_other" maxlength="80"></div>
        <div class="field"><label for="ar-au">Type d’audience (facultatif)</label><input class="input" id="ar-au" name="audience" maxlength="80" placeholder="Ex. : condamnation extraordinaire"></div>
        <div class="field"><label for="ar-ju">Juge (facultatif)</label><input class="input" id="ar-ju" name="judge" maxlength="80" placeholder="Ex. : Juge Kyle Turner"></div>
        <div class="field"><label for="ar-o">Issue</label><select class="input" id="ar-o" name="outcome">${opts.outcomes.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="field"><label for="ar-f">Amende ($, facultatif)</label><input class="input" id="ar-f" name="fine" data-money inputmode="numeric" placeholder="Ex. : 450.000"></div>
        <div class="field"><label for="ar-p">Prison (facultatif)</label><input class="input" id="ar-p" name="prison" maxlength="60" placeholder="Aucune"></div>
      </div>
      <div class="field"><label for="ar-ch">Chefs d’accusation ou objet (un par ligne)</label><textarea class="input" id="ar-ch" name="charges" style="min-height:70px" placeholder="Refus d’obtempérer&#10;Braquage de la banque Fleeca"></textarea></div>
      <div class="field"><label for="ar-s">Compte-rendu</label><textarea class="input" id="ar-s" name="summary" required minlength="10" maxlength="3000" style="min-height:120px" placeholder="Déroulé, arguments retenus, décision…"></textarea></div>
      <label class="check"><input type="checkbox" name="anonymized"> Anonymiser : seulement les initiales du client, sans document PDF</label>
      <label class="check"><input type="checkbox" name="public"> Afficher sur la page publique des archives</label>
      <label class="check" id="ar-cs-f" hidden><input type="checkbox" name="consent"> Le client a accepté que son nom soit publié</label>
      <p class="hint" style="margin:0">Secret professionnel : par défaut le compte-rendu reste réservé à l’équipe (salon privé et page Archives). En public, il doit être anonymisé ou avoir l’accord du client.</p>
    </div>`,
    onOpen: dlg => {
      bindMoney(dlg);
      const j = $('#ar-j', dlg); j.onchange = () => { $('#ar-jo-f', dlg).hidden = j.value !== 'Autre juridiction'; };
      const f = $('form', dlg), upd = () => { $('#ar-cs-f', dlg).hidden = !(f.public.checked && !f.anonymized.checked); };
      f.public.onchange = upd; f.anonymized.onchange = upd;
    },
    onSubmit: d => api(`/cases/${c.number}/archive`, { method: 'POST', body: { ...d, anonymized: !!d.anonymized, public: !!d.public, consent: !!d.consent } })
  });
  if (r) { toast(r.discord === 'posted' ? 'Compte-rendu publié aux archives et dans le salon Discord.' : 'Compte-rendu archivé (salon des archives non configuré dans Paramètres).'); done(); }
}

function staffPanel(c) {
  return `
  <div class="card" id="manage"><h3>Gestion du dossier</h3>
    <form class="form" id="status-form" style="gap:14px">
      <div class="field"><label for="st">Statut</label><select class="input" id="st" name="status">${STATUSES.map(s => `<option value="${s.key}" ${s.key === c.status ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="st-msg">Message au client (facultatif)</label><textarea class="input" id="st-msg" name="message" maxlength="1000" style="min-height:80px"></textarea></div>
      <button class="btn btn-sm" type="submit">Mettre à jour le statut</button>
    </form>
    ${!CLOSED.includes(c.status) ? `<div style="border-top:1px solid var(--line);margin-top:22px;padding-top:20px;display:grid;gap:8px">
      <button class="btn btn-ghost btn-sm" id="convoke">Convoquer le client</button>
      <p class="hint" style="margin:0">Message privé Discord au client et fil privé dans #convocation, que lui seul voit avec le cabinet.</p></div>` : ''}
    ${me.role >= 2 ? `<div style="border-top:1px solid var(--line);margin-top:22px;padding-top:20px;display:grid;gap:10px">
      <button class="btn btn-ghost btn-sm" id="assign">${c.lawyer_id ? 'Réattribuer le dossier' : 'Attribuer à un avocat'}</button>
      <button class="btn btn-ghost btn-sm" id="edit">Modifier les informations</button>
      <button class="btn btn-quiet btn-sm" id="archive">${c.archived ? 'Désarchiver' : 'Archiver le dossier'}</button></div>` : ''}
  </div>`;
}
function notesPanel(c) {
  return `
  <div class="card" id="notes-card"><div class="card-head" style="margin-bottom:12px"><h3>Notes internes</h3><span class="badge-internal">Invisible pour le client</span></div>
    <form id="note-form" style="margin-bottom:18px"><textarea class="input" name="body" required maxlength="4000" style="min-height:90px" placeholder="Stratégie, échanges, points à vérifier…"></textarea><button class="btn btn-sm" style="margin-top:10px">Ajouter la note</button></form>
    <div id="notes">${(c.notes || []).map(n => `<div class="note"><div class="meta">${esc(n.author)} · ${fmtDateTime(n.created_at)}</div><p>${esc(n.body)}</p></div>`).join('') || '<p class="muted">Aucune note.</p>'}</div>
  </div>
  ${fold(`<div class="card" id="prep-notes"><div class="card-head" style="margin-bottom:12px"><h3>Notes de préparation</h3><span class="badge-internal">Invisible pour le client</span></div>
    <p class="hint" style="margin:0 0 14px">Versées au dossier : l’avocat qui reprend le dossier et la direction y ont accès. Chaque modification est conservée.${CLOSED.includes(c.status) ? ' Dossier clôturé : notes archivées en lecture seule.' : ''}</p>
    ${(c.prep_notes || []).map(n => `<div class="prep-note"><h4>${esc(n.title)}</h4><div class="meta muted" style="font-size:.82rem;margin-bottom:8px">${esc(n.author)} · ${fmtDateTime(n.created_at)}${n.updated_at !== n.created_at ? ` · modifiée le ${fmtDateTime(n.updated_at)}${n.updated_by ? ` par ${esc(n.updated_by)}` : ''}` : ''}${n.versions ? ` · ${n.versions} version${n.versions > 1 ? 's' : ''} antérieure${n.versions > 1 ? 's' : ''}` : ''}</div>
      ${n.services.length ? `<p style="margin:0 0 8px"><b>Prestations à proposer :</b> ${n.services.map(esc).join(' · ')}</p>` : ''}
      ${n.body ? `<div class="note-body">${esc(n.body).replace(/^## (.*)$/gm, '<b class="note-k" style="display:block;margin-top:8px">$1</b>').replace(/^- (.*)$/gm, '• $1').replace(/\n/g, '<br>')}</div>` : ''}</div>`).join('') || '<p class="muted" style="margin:0">Aucune note de préparation.</p>'}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">${CLOSED.includes(c.status) ? '' : `<a class="btn btn-ghost btn-sm" href="/espace-avocat.html?note_case=${encodeURIComponent(c.number)}&note_client=${encodeURIComponent(c.client_display || c.client_name || '')}#notes">Rédiger une note de préparation</a>`}${(c.prep_notes || []).length ? '<a class="btn btn-quiet btn-sm" href="/espace-avocat.html#notes">Modifier / historique</a>' : ''}</div>
  </div>
`, 'Notes de préparation', `${(c.prep_notes || []).length} note${(c.prep_notes || []).length > 1 ? 's' : ''}`)}`;
}

const CLOSED = ['cloture', 'refuse'];
// ── Onglets du dossier : une section à la fois ; « Tout voir » remet la page complète (choix mémorisé sur l'appareil)
const VIEW_KEY = 'dossier_view';
const SECTIONS = { resume: ['#expose', '#infos', '#rdv'], pieces: ['#pieces'], docs: ['#contracts', '#letters'], notes: ['#notes-card', '#prep-notes'], gestion: ['#manage', '#fees', '#arch'], historique: ['#history'] };
function dosTabs({ c, staff, documents, contracts, events }) {
  return [{ key: 'resume', label: 'Résumé' }, { key: 'pieces', label: 'Pièces', n: documents.length },
    ...(staff || contracts.length ? [{ key: 'docs', label: 'Documents', n: contracts.length + (c.letters || []).length }] : []),
    ...(staff ? [{ key: 'notes', label: 'Notes', n: (c.notes || []).length + (c.prep_notes || []).length }, { key: 'gestion', label: 'Gestion' }] : []),
    { key: 'historique', label: 'Historique', n: events.length }, { key: 'all', label: 'Tout voir' }];
}
function savedView() { try { return localStorage.getItem(VIEW_KEY) === 'all' ? 'all' : null; } catch { return null; } }
function bindTabs() {
  const grid = $('#dos-grid'), bar = $('.dos-tabs'); if (!grid || !bar) return;
  const keys = [...bar.querySelectorAll('[data-view]')].map(b => b.dataset.view);
  const secOf = el => Object.keys(SECTIONS).find(k => SECTIONS[k].some(q => el.matches(q) || el.querySelector(q)));
  const blocks = [...grid.children].flatMap(col => [...col.children]);
  const show = v => {
    if (!keys.includes(v)) v = 'resume';
    grid.closest('.wrap').classList.toggle('dos-tabbed', v !== 'all');
    blocks.forEach(el => { el.hidden = v !== 'all' && secOf(el) !== v; });
    if (v !== 'all') blocks.forEach(el => { if (!el.hidden && el.matches('details.fold')) el.open = true; });
    [...grid.children].forEach(col => { col.hidden = ![...col.children].some(el => !el.hidden); });
    grid.classList.toggle('one-col', [...grid.children].filter(col => !col.hidden).length === 1);
    bar.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    try { if (v === 'all') localStorage.setItem(VIEW_KEY, 'all'); else localStorage.removeItem(VIEW_KEY); } catch {}
  };
  bar.onclick = e => { const b = e.target.closest('[data-view]'); if (b) { show(b.dataset.view); history.replaceState(null, '', location.pathname + location.search + (b.dataset.view === 'resume' ? '' : '#' + b.dataset.view)); } };
  // Lien direct vers une section (#pieces, #gestion…) ou vers un élément qu'elle contient
  const h = location.hash.slice(1), target = h && !keys.includes(h) ? document.getElementById(h) : null;
  show(keys.includes(h) ? h : target ? (secOf(target.closest('#dos-grid > div > *') || target) || 'resume') : savedView() || 'resume');
  target?.scrollIntoView();
  window.onhashchange = () => { const k = location.hash.slice(1); if (keys.includes(k)) show(k); };
}
// Sections secondaires repliées : un clic sur l'intitulé les ouvre ; « Tout déplier » est mémorisé sur cet appareil
const FOLD_KEY = 'dossier_folds';
function foldsOpen() { try { return localStorage.getItem(FOLD_KEY) === 'open'; } catch { return false; } }
function fold(card, title, summary, open = false) {
  return `<details class="fold"${open || foldsOpen() ? ' open' : ''}><summary class="fold-sum"><b>${esc(title)}</b><span>${esc(summary)}</span></summary>${card}</details>`;
}

async function convokeModal(c, done) {
  const today = ymd(new Date());
  const r = await modal({ title: `Convoquer ${c.client_name || c.company || 'le client'}`, confirm: 'Envoyer la convocation',
    body: `<div class="form" style="gap:16px">
      <div class="field-row" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label for="cv-d">Date</label><input class="input" type="date" id="cv-d" name="date" required min="${today}" value="${today}"></div>
        <div class="field"><label for="cv-t">Heure</label><input class="input" type="time" id="cv-t" name="time" required value="18:00"></div></div>
      <div class="field"><label for="cv-p">Lieu</label><input class="input" id="cv-p" name="place" required maxlength="200" value="Cabinet Dominion Law Firm, Eclipse Boulevard (angle Spanish Avenue)"></div>
      <div class="field"><label for="cv-r">Motif</label><textarea class="input" id="cv-r" name="reason" required maxlength="800" style="min-height:90px" placeholder="Ex. : signature de documents, point sur la procédure…"></textarea></div>
      <p class="hint" style="margin:0">Le client reçoit la convocation en message privé Discord. Elle arrive aussi dans #convocation, dans un fil privé que les autres clients ne voient pas, et elle est ajoutée à l’historique du dossier.</p></div>`,
    onSubmit: d => api(`/cases/${c.number}/convocation`, { method: 'POST', body: d }) });
  if (r) { toast(r.dm === false ? 'Convocation enregistrée. Message privé impossible : le client est mentionné dans le salon.' : 'Convocation envoyée au client.'); done(); }
}

function bind(c, { documents = [], NATURES = ["Autre"], staff = false } = {}) {
  bindTabs();
  const reload = () => load();
  $('#arch-new')?.addEventListener('click', () => archiveModal(c, window.__archOpts, reload));
  const ff = $('#fee-form');
  if (ff) {
    bindMoney(ff);
    ff.onsubmit = e => { e.preventDefault(); withLoading(ff.querySelector('button[type=submit]'), async () => {
      try { await api(`/cases/${c.number}/fees`, { method: 'POST', body: { amount: ff.amount.value, label: ff.label.value } }); toast('Honoraires encaissés.'); reload(); } catch (err) { toast(err.message, 'error'); }
    }); };
  }
  $$('[data-del-fee]').forEach(b => b.onclick = async () => {
    if (!(await confirmModal('Annuler cet encaissement ?', 'Il sera retiré de la comptabilité et de la commission de l’avocat.', { confirm: 'Annuler l’encaissement', cancel: 'Garder', danger: true }))) return;
    try { await api(`/cases/${c.number}/fees/${b.dataset.delFee}`, { method: 'DELETE' }); toast('Encaissement annulé.'); reload(); } catch (err) { toast(err.message, 'error'); }
  });
  $('#convoke')?.addEventListener('click', () => convokeModal(c, reload));
  const dz = $('#upload') ? dropzone($('#upload')) : null;
  $('#up-send')?.addEventListener('click', e => withLoading(e.currentTarget, async () => {
    if (!dz.files.length) return toast('Ajoutez au moins un fichier.', 'error');
    const label = $('#pc-label').value.trim(), base = { nature: $('#pc-nature').value, fact_date: $('#pc-date').value || null, internal: $('#up-internal')?.checked };
    try {
      for (const [i, f] of dz.files.entries()) await uploadFiles(c.number, [f], { ...base, label: label ? (dz.files.length > 1 ? `${label} (${i + 1})` : label) : null });
      toast(dz.files.length > 1 ? 'Pièces ajoutées.' : 'Pièce ajoutée.'); reload();
    } catch (err) { toast(err.message, 'error'); }
  }));
  const pieceForm = (d = {}, text = false) => `<div class="form" style="gap:14px">
      <div class="form-row" style="gap:12px"><div class="field"><label for="pm-n">Nature</label><select class="input" id="pm-n" name="nature">${NATURES.map(n => `<option ${n === (d.nature || $('#pc-nature')?.value) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
        <div class="field"><label for="pm-d">Date du fait</label><input class="input" type="date" id="pm-d" name="fact_date" value="${esc(d.fact_date || '')}"></div></div>
      <div class="field"><label for="pm-l">Intitulé</label><input class="input" id="pm-l" name="label" maxlength="160" ${text ? 'required' : ''} value="${esc(d.label || '')}" placeholder="Ex. : Témoignage de William Cortez"></div>
      ${text ? '<div class="field"><label for="pm-t">Contenu</label><textarea class="input" id="pm-t" name="text" rows="10" maxlength="20000" required placeholder="Texte du témoignage, lien vers une vidéo, déclaration…"></textarea></div>' : ''}
      ${staff ? `<label class="check"><input type="checkbox" name="internal" ${d.internal ? 'checked' : ''}> Pièce interne (invisible pour le client, hors bordereau)</label>` : ''}</div>`;
  $('#pc-text')?.addEventListener('click', async () => {
    const ok = await modal({ title: 'Pièce sans fichier', confirm: 'Ajouter la pièce', wide: true, body: pieceForm({}, true),
      onSubmit: (x, f) => api(`/cases/${encodeURIComponent(c.number)}/documents`, { method: 'POST', body: { nature: x.nature, fact_date: x.fact_date || null, label: x.label, text: x.text, internal: !!f.elements.internal?.checked } }) });
    if (ok) { toast('Pièce ajoutée.'); reload(); }
  });
  $$('[data-pc-edit]').forEach(b => b.onclick = async () => {
    const d = documents.find(x => String(x.id) === b.dataset.pcEdit);
    const ok = await modal({ title: `Pièce n° ${d.num}`, confirm: 'Enregistrer', body: pieceForm(d),
      onSubmit: (x, f) => api(`/cases/${encodeURIComponent(c.number)}/documents/${d.id}`, { method: 'PATCH', body: { nature: x.nature, fact_date: x.fact_date || null, label: x.label, internal: !!f.elements.internal?.checked } }) });
    if (ok) { toast('Pièce modifiée.'); reload(); }
  });
  $$('[data-pc-del]').forEach(b => b.onclick = async () => {
    const d = documents.find(x => String(x.id) === b.dataset.pcDel);
    if (!(await confirmModal(`Retirer la pièce n° ${d.num} ?`, `« ${d.label || d.filename} » sera supprimée définitivement du dossier. Les autres pièces gardent leur numéro.`, { confirm: 'Retirer', danger: true }))) return;
    try { await api(`/cases/${encodeURIComponent(c.number)}/documents/${d.id}`, { method: 'DELETE' }); toast('Pièce retirée.'); reload(); } catch (err) { toast(err.message, 'error'); }
  });

  $('#accept')?.addEventListener('click', e => withLoading(e.currentTarget, async () => {
    try { await api(`/cases/${c.number}/accept`, { method: 'POST' }); toast('Dossier accepté.'); reload(); } catch (err) { toast(err.message, 'error'); }
  }));
  $('#refuse')?.addEventListener('click', async () => {
    const r = await modal({ title: 'Refuser la prise en charge', confirm: 'Refuser le dossier', danger: true,
      body: '<div class="field"><label for="rf">Motif (transmis à la direction)</label><textarea class="input" id="rf" name="reason" maxlength="500" style="min-height:90px"></textarea></div>',
      onSubmit: d => api(`/cases/${c.number}/refuse`, { method: 'POST', body: d }) });
    if (r) { toast('Dossier renvoyé pour réattribution.'); location.href = '/espace-avocat.html'; }
  });

  $('#status-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (d.status === c.status) return toast('Choisissez un statut différent du statut actuel.', 'error');
    if (d.status === 'cloture' && c.category === 'contrat' && !await confirmModal('Clôturer un contrat de suivi ?', `Ce dossier suit ${c.company || 'une entreprise'} en continu (contrats, documents) : il reste normalement ouvert tant que l’entreprise est cliente. Ses prochains contrats ouvriront un nouveau dossier.`, { confirm: 'Clôturer quand même', danger: true })) return;
    else if (['cloture', 'refuse'].includes(d.status) && c.category !== 'contrat' && !await confirmModal(`${STATUS_BY_KEY[d.status].label} ?`, 'Le client sera notifié de ce changement.', { confirm: 'Confirmer' })) return;
    await withLoading($('button', e.target), async () => {
      try {
        await api(`/cases/${c.number}/status`, { method: 'POST', body: d }); toast(`Statut mis à jour : ${STATUS_BY_KEY[d.status].label}.`);
        // Clôture : on enchaîne sur le compte-rendu, publié dans #archives-dossiers (Discord) et sur la page Archives
        if (d.status === 'cloture' && window.__archOpts && !window.__archived)
          await archiveModal({ ...c, status: d.status }, window.__archOpts, () => {}, 'Dossier clôturé. Publiez maintenant son compte-rendu : il part dans le salon Discord <b>#archives-dossiers</b> et sur la page Archives. Vous pouvez aussi le faire plus tard depuis la carte « Archives » du dossier.');
        reload();
      }
      catch (err) { toast(err.message, 'error'); }
    });
  });

  $('#note-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    await withLoading($('button', e.target), async () => {
      try { await api(`/cases/${c.number}/notes`, { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); toast('Note ajoutée.'); reload(); }
      catch (err) { toast(err.message, 'error'); }
    });
  });

  $('#assign')?.addEventListener('click', async () => {
    if (c.client_referent_id && c.client_referent_id === c.lawyer_id) {
      return toast(`Ce client est suivi par ${c.client_referent_name}. Pour changer d'avocat, transférez le client depuis Administration → Clients.`, 'error');
    }
    const { lawyers } = await api('/admin/lawyers');
    const active = lawyers.filter(l => l.active);
    if (!active.length) return toast("Aucun avocat actif. Ajoutez-en depuis l'administration.", 'error');
    const spec = active.filter(l => l.specialties.includes(c.domain)), rest = active.filter(l => !l.specialties.includes(c.domain));
    const lockedTo = c.client_referent_id;
    const opt = l => `<option value="${l.user_id}" ${l.user_id === (lockedTo || c.lawyer_id) ? 'selected' : ''} ${lockedTo && l.user_id !== lockedTo ? 'disabled' : ''}>${esc(l.display_name)} — ${l.active_cases} dossier(s) actif(s)${l.user_id === lockedTo ? ' · avocat référent' : ''}</option>`;
    const r = await modal({ title: `Attribuer ${c.number}`, confirm: 'Attribuer',
      body: `<div class="field"><label for="as">Avocat</label><select class="input" id="as" name="lawyer_id" required>
        ${spec.length ? `<optgroup label="Spécialistes ${esc(domainName(c.domain))}">${spec.map(opt).join('')}</optgroup>` : ''}
        ${rest.length ? `<optgroup label="Autres avocats">${rest.map(opt).join('')}</optgroup>` : ''}</select></div>
        <p class="muted" style="font-size:.88rem">${lockedTo ? `Ce client fait partie du portefeuille de ${esc(c.client_referent_name)} : le dossier lui est réservé.` : "L'avocat reçoit une notification et doit accepter la prise en charge. Le client rejoint son portefeuille."}</p>`,
      onSubmit: d => api(`/cases/${c.number}/assign`, { method: 'POST', body: d }) });
    if (r) { toast(`Dossier attribué à ${r.case.lawyer_name}.`); reload(); }
  });

  $('#edit')?.addEventListener('click', async () => {
    const cos = (await api('/admin/companies').catch(() => ({ companies: [] }))).companies.filter(x => !x.internal);
    const r = await modal({ title: 'Modifier le dossier', confirm: 'Enregistrer',
      body: `<div class="form" style="gap:16px"><div class="field"><label for="e-t">Objet</label><input class="input" id="e-t" name="title" value="${esc(c.title)}" maxlength="140" required></div>
        <div class="field"><label for="e-cat">Catégorie</label><select class="input" id="e-cat" name="category">${CASE_CATEGORIES.map(k => `<option value="${k.key}" ${k.key === c.category ? 'selected' : ''}>${esc(k.label)} — ${esc(k.hint)}</option>`).join('')}</select></div>
        <div class="field"><label for="e-k">Client</label><select class="input" id="e-k" name="client_kind"><option value="particulier" ${c.client_kind !== 'entreprise' ? 'selected' : ''}>Particulier${c.client_name ? ` (${esc(c.client_name)})` : ''}</option><option value="entreprise" ${c.client_kind === 'entreprise' ? 'selected' : ''}>Entreprise${c.client_name ? ` représentée par ${esc(c.client_name)}` : ''}</option></select></div>
        <div class="field"><label for="e-n">Nom du client affiché</label><input class="input" id="e-n" name="client_display" value="${esc(c.client_display || '')}" maxlength="80"></div>
        <div class="field"><label for="e-co">Entreprise cliente liée</label><select class="input" id="e-co" name="company_id"><option value="">Aucune</option>${cos.map(x => `<option value="${x.id}" ${x.id === c.company_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
          <p class="hint" style="margin:4px 0 0">Ses représentants voient le dossier dans leur espace, et son suivi arrive dans le salon Discord de l’entreprise.</p></div>
        <div class="field"><label for="e-c">Nom de l'entreprise (si elle n’est pas dans la liste)</label><input class="input" id="e-c" name="company" value="${esc(c.company || '')}" maxlength="120" placeholder="Seulement pour une entreprise"></div>
        <div class="field"><label for="e-d">Domaine</label><select class="input" id="e-d" name="domain">${DOMAINS.map(d => `<option value="${d.slug}" ${d.slug === c.domain ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="e-x">Description</label><textarea class="input" id="e-x" name="description" maxlength="6000">${esc(c.description)}</textarea></div></div>`,
      onSubmit: d => api(`/admin/cases/${c.number}`, { method: 'PATCH', body: d }) });
    if (r) { toast('Dossier modifié.'); reload(); }
  });

  $('#archive')?.addEventListener('click', async () => {
    if (!c.archived && !await confirmModal('Archiver ce dossier ?', "Il disparaîtra des listes actives. Vous pourrez le retrouver dans les archives.", { confirm: 'Archiver' })) return;
    try { await api(`/admin/cases/${c.number}/archive`, { method: 'POST', body: { archived: !c.archived } }); toast(c.archived ? 'Dossier désarchivé.' : 'Dossier archivé.'); reload(); }
    catch (err) { toast(err.message, 'error'); }
  });

  $('#schedule')?.addEventListener('click', () => scheduleModal(c, reload));

  $('#attach-contract')?.addEventListener('click', async () => {
    let list = [];
    try { list = (await api('/lawyer/contracts')).contracts.filter(k => k.case_number !== c.number); } catch (err) { return toast(err.message, 'error'); }
    if (!list.length) return toast('Aucun autre acte à joindre.', 'error');
    const r = await modal({ title: `Joindre un acte à ${c.number}`, confirm: 'Joindre',
      body: `<div class="field"><label for="k-id">Contrat, convention ou document</label><select class="input" id="k-id" name="contract_id">${list.map(k => `<option value="${k.id}">${esc(k.ref)} · ${esc(k.type_label || k.type)} — ${esc([k.company, k.employee_name].filter(Boolean).join(' → '))}${k.case_number ? ` · actuellement dans ${esc(k.case_number)}` : ''}</option>`).join('')}</select></div>
        <p class="muted" style="font-size:.88rem">Le client du dossier pourra consulter le PDF. Un acte déjà joint à un autre dossier y est retiré.</p>`,
      onSubmit: d => api(`/cases/${c.number}/contracts`, { method: 'POST', body: { contract_id: Number(d.contract_id) } }) });
    if (r) { toast('Acte joint au dossier.'); reload(); }
  });
  $$('[data-ct-link]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.ctLink); toast('Lien de signature copié.'); } catch { prompt('Lien de signature :', b.dataset.ctLink); } }));
  $$('[data-ct-edit]').forEach(b => b.addEventListener('click', async () => {
    const k = b.dataset.kind;
    if (k === 'convention' || k === 'convention_particulier') { try { const { editConvention } = await import('./convention.mjs'); if (await editConvention(+b.dataset.ctEdit)) reload(); } catch (err) { toast(err.message, 'error'); } return; }
    location.href = `/espace-client.html?modifier=${b.dataset.ctEdit}&type=${k}#contrats`;
  }));
  $$('[data-detach]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmModal('Retirer cet acte du dossier ?', 'L’acte reste valable : il reste dans les Archives documentaires et l’onglet Contrats.', { confirm: 'Retirer' })) return;
    try { await api(`/cases/${c.number}/contracts/${b.dataset.detach}`, { method: 'DELETE' }); toast('Acte retiré du dossier.'); reload(); } catch (err) { toast(err.message, 'error'); }
  }));
}

// Programmation d'un rendez-vous par l'avocat (sur ses propres créneaux, ou ceux de l'avocat du dossier pour un responsable)
let schedLawyer = null;
export async function scheduleModal(c, done) {
  const lawyerId = me.role >= 2 && c.lawyer_id ? c.lawyer_id : me.id;
  schedLawyer = lawyerId;
  const days = [...Array(21)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return ymd(d); });
  const r = await modal({ title: 'Programmer un rendez-vous', confirm: 'Programmer',
    body: `<div class="form" style="gap:16px">
      <div class="field"><label for="sc-d">Date</label><select class="input" id="sc-d" name="date">${days.map(d => `<option value="${d}">${esc(fmtDay(d))}</option>`).join('')}</select></div>
      <div class="field"><label for="sc-t">Créneau libre</label><select class="input" id="sc-t" name="time" required><option value="">Chargement…</option></select>
        <p class="hint">Les créneaux proviennent des disponibilités de ${me.role >= 2 && c.lawyer_id ? "l'avocat du dossier" : 'votre espace avocat'}.</p></div>
      <div class="field"><label for="sc-r">Motif</label><input class="input" id="sc-r" name="reason" required maxlength="500" value="Point sur le dossier ${esc(c.number)}"></div></div>`,
    onSubmit: d => { if (!d.time) throw new Error('Choisissez un créneau.'); return api('/lawyer/appointments', { method: 'POST', body: { ...d, case_number: c.number, lawyer_id: lawyerId } }); } });
  if (r) { toast('Rendez-vous programmé. Le client est prévenu.'); done(); }
}

// Remplit la liste des créneaux quand la modale de programmation est ouverte
document.addEventListener('change', e => { if (e.target.id === 'sc-d') fillSlots(); });
new MutationObserver(() => { const sel = $('#sc-t'); if (sel && !sel.dataset.init) { sel.dataset.init = '1'; fillSlots(); } }).observe(document.body, { childList: true });

async function fillSlots() {
  const sel = $('#sc-t'), date = $('#sc-d')?.value;
  if (!sel || !date) return;
  const { slots } = await api(`/public/slots?lawyer=${schedLawyer}&date=${date}`);
  sel.innerHTML = slots.length ? slots.map(s => `<option value="${s.time}">${s.time}</option>`).join('') : '<option value="">Aucun créneau libre ce jour</option>';
}
