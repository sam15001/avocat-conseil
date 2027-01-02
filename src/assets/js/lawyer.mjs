// Espace avocat
import './print-gta.mjs';
import { loadServices } from './app.mjs';
import { offlineSign, offlineLabel } from './offline-sign.mjs';
import { ficheClient } from './fiche.mjs';
import { servicePicker, bindServicePicker } from './service-picker.mjs';
import { newCaseModal } from './case-new.mjs';
import { NOTE_TAGS, NOTE_TAG_BY_KEY } from './note-tags.mjs';
import './preview.mjs';
import { convocationModal, rescheduleModal, rdvPill, placeOf } from './convocation.mjs';
import { api, $, $$, esc, toast, tabs, requireRole, statusPill, domainName, fmtDate, fmtDateTime, fmtDay, withLoading, confirmModal, modal, dashShell, discordBadge, kpiCard, sendToEmployee, dollars, fmtDots, bindMoney, resizeImage } from './app.mjs';
import { conventionModal, conventionParticulierModal } from './convention.mjs';
import { subscriptionModal, subscriptionToast } from './subscription.mjs';
import { archivesPanel } from './doc-archives.mjs';
import { profileModal } from './profile.mjs';
import { contractsPanel } from './contrats.mjs';
import { renderAgenda } from './agenda.mjs';
import { redactionPanel } from './redaction.mjs';
import { lawyerFields, bindPhoto, readLawyerForm } from './lawyer-form.mjs';
import { WEEKDAYS, categoryPill, DOMAINS, fmtPrice, STATUS_BY_KEY } from './domains.mjs';
import { entryFor, codeName, codeUrl, GAPS, VERIFIED_ON } from './registre.mjs';

const app = $('#app');
const me = await requireRole(1, app);
if (me) render();

function render() {
  app.innerHTML = dashShell({
    label: 'Espace avocat',
    title: `Bonjour Maître ${esc((me.rp_name || me.name).split(/\s+/).slice(-1)[0])},`,
    sub: 'Vos dossiers, votre agenda et votre fiche professionnelle.',
    actions: discordBadge(),
    nav: [
      { group: 'Dossiers et clients', icon: 'folder', items: [
        { key: 'dossiers', icon: 'folder', label: 'Mes dossiers' },
        { key: 'notes', icon: 'note', label: 'Mes notes' },
        { key: 'calculateur', icon: 'calculator', label: 'Calculateur des honoraires' },
        { key: 'honoraires', icon: 'coins', label: 'Déclarer des honoraires' },
        { key: 'portefeuille', icon: 'briefcase', label: 'Mon portefeuille' },
        { key: 'contact', icon: 'message', label: 'Demandes de contact' },
        { key: 'historique', icon: 'history', label: 'Historique' }] },
      { group: 'Agenda', icon: 'calendar', items: [
        { key: 'calendrier', icon: 'calendar', label: 'Agenda' },
        { key: 'disponibilites', icon: 'clock', label: 'Disponibilités' }] },
      { group: 'Contrats et documents', icon: 'pen', items: [
        { key: 'contrats', icon: 'fileCheck', label: 'À valider' },
        { key: 'rediger', icon: 'pen', label: 'Rédiger un acte' },
        { key: 'libre', icon: 'news', label: 'Rédaction libre' },
        { key: 'archives', icon: 'archive', label: 'Archives documentaires' }] },
      { group: 'Entreprises', icon: 'building', items: [
        { key: 'entreprises', icon: 'building', label: 'Entreprises et abonnements' },
        { key: 'paiements', icon: 'check', label: 'Demandes de souscription' }] },
      { group: 'Ressources juridiques', icon: 'scales', items: [
        { key: 'veille', icon: 'book', label: 'Nouveautés du droit' },
        { key: 'jurisprudence', icon: 'gavel', label: 'Jurisprudence' },
        { key: 'registre', icon: 'scales', label: 'Registre des prestations' }] },
      { group: 'Mon compte', icon: 'user', items: [
        { key: 'remuneration', icon: 'coins', label: 'Ma rémunération' },
        { key: 'fiche', icon: 'user', label: 'Ma fiche' }] },
      // Responsables et direction : les outils de gestion à portée de clic, sans changer d'espace pour les chercher
      ...(me.role >= 2 ? [{ group: 'Gestion du cabinet', icon: 'settings', items: [
        { href: '/administration.html#tableau', icon: 'dashboard', label: 'Tableau de bord du cabinet' },
        { href: '/administration.html#dossiers', icon: 'folder', label: 'Tous les dossiers' },
        { href: '/administration.html#comptabilite', icon: 'coins', label: 'Comptabilité' },
        { href: '/administration.html#avocats', icon: 'scales', label: 'Avocats' },
        { href: '/administration.html', icon: 'settings', label: 'Toute l’administration' }] }] : []),
      { sep: true },
      { href: '/espace-client.html', icon: 'home', label: 'Mon espace personnel' }
    ]
  });
  const show = tabs(app, name => loaders[name]());
  app.addEventListener('click', e => { const g = e.target.closest('[data-goto-tab]'); if (g && show) { e.preventDefault(); show(g.dataset.gotoTab); } });
  api('/lawyer/contact-messages').then(({ messages }) => setCount('contact', messages.filter(m => !m.handled).length)).catch(() => {});
  api('/lawyer/payments').then(({ payments }) => setPayCount(payments.filter(x => x.status === 'attente').length)).catch(() => {});
  api('/lawyer/contracts').then(({ contracts }) => setCount('contrats', contracts.filter(x => x.status === 'validation').length)).catch(() => {});
}
const setCount = (k, n) => { const el = $(`[data-count="${k}"]`); if (el) { el.textContent = n; el.hidden = !n; } };
const setPayCount = n => { const el = $('[data-count="paiements"]'); if (el) { el.textContent = n; el.hidden = !n; } };
const money = dollars;
const PAY_PILL = { attente: 's-attente_docs', valide: 's-cloture', refuse: 's-refuse' };
function zoom(src) {
  const d = document.createElement('dialog'); d.className = 'modal wide proof-zoom';
  d.innerHTML = `<img src="${src}" alt="Preuve du paiement"><button class="btn btn-ghost btn-sm" autofocus>Fermer</button>`;
  document.body.append(d); d.showModal();
  d.onclick = () => d.close(); d.onclose = () => d.remove();
}

const panel = n => $(`[data-panel="${n}"]`);
const table = list => `<div class="table-wrap"><table class="data stack"><thead><tr><th>Dossier</th><th>Client</th><th>Objet</th><th>Domaine</th><th>Statut</th><th>Mise à jour</th></tr></thead><tbody>
  ${list.map(c => `<tr class="clickable" data-href="/dossier.html?n=${encodeURIComponent(c.number)}">
    <td data-label="Dossier"><a class="num" href="/dossier.html?n=${encodeURIComponent(c.number)}">${esc(c.number)}</a></td>
    <td data-label="Client">${c.client_name ? esc(c.client_name) : '<span class="muted">—</span>'}</td><td data-label="Objet">${esc(c.title)}<br>${categoryPill(c.category)}</td><td data-label="Domaine">${esc(domainName(c.domain))}</td>
    <td data-label="Statut">${statusPill(c.status)}${c.lawyer_accepted === null ? ' <span class="pill s-attente_docs">À accepter</span>' : ''}</td><td data-label="Mise à jour">${fmtDate(c.updated_at)}</td></tr>`).join('')}</tbody></table></div>`;
document.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a,button')) location.href = tr.dataset.href; });

const loaders = {
  // Honoraires encaissés, déclarés par l'avocat avec la photo de la facture : écrits aussitôt dans la comptabilité du cabinet
  async honoraires() {
    const p = $('[data-panel="honoraires"]');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { fees, cases, week } = await api('/lawyer/fees');
    let proof = null;
    p.innerHTML = `<div class="grid-main">
      <form class="card form" id="hf-form" style="gap:14px"><h2>Déclarer des honoraires</h2>
        <p class="muted" style="margin:0">Le client vous a payé ? Déclarez-le ici avec la photo de la facture : le montant entre tout de suite dans la comptabilité de la semaine, à votre nom (commission habituelle). Pas besoin de l’administration.</p>
        <div class="field"><label for="hf-c">Dossier</label><select class="input" id="hf-c" name="case_number"><option value="">Hors dossier (indiquer le client)</option>${cases.map(c => `<option value="${esc(c.number)}">${esc(c.number)} · ${esc(c.title)}${c.client ? ` — ${esc(c.client)}` : ''}</option>`).join('')}</select></div>
        <div class="field" id="hf-cl-f"><label for="hf-cl">Client</label><input class="input" id="hf-cl" name="client" maxlength="80" placeholder="Nom du client"></div>
        <div class="cf-grid"><div class="field"><label for="hf-a">Montant reçu ($)</label><input class="input" id="hf-a" name="amount" data-money inputmode="numeric" required placeholder="Ex. : 150.000"></div>
          <div class="field"><label for="hf-l">Objet</label><input class="input" id="hf-l" name="label" maxlength="120" placeholder="Ex. : défense audience du 31/12"></div></div>
        <div class="field"><label for="hf-d">Date du paiement</label><input class="input" type="date" id="hf-d" name="date" value="${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })}" max="${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })}" required style="max-width:220px">
          <p class="hint" style="margin:4px 0 0">${me.role >= 2 ? 'Une date passée range l’encaissement dans sa semaine (si elle n’est pas clôturée).' : 'Dans la semaine en cours uniquement.'}</p></div>
        <div class="field"><span class="label">Photo de la facture (${me.role >= 3 ? 'facultative pour la direction' : 'obligatoire'})</span>
          <div class="hf-proof"><button type="button" class="btn btn-ghost btn-sm" id="hf-pick">Choisir la photo</button><input type="file" id="hf-file" accept="image/png,image/jpeg,image/webp" hidden><span class="muted" id="hf-name">Aucune photo</span></div>
          <div id="hf-prev" class="hf-prev" hidden></div></div>
        <button class="btn" type="submit">Déclarer et encaisser</button></form>
      <div class="card"><h2>Mes encaissements</h2>
        ${fees.length ? `<ul class="list-plain fee-list" data-gallery>${fees.map(f => `<li><span><b>${dollars(f.amount)}</b> · ${esc(f.label)}<br><span class="muted" style="font-size:.8rem">${fmtDate(f.at)} · ${f.pro_bono ? 'Pro bono (DOJ)' : f.case_number ? `<a href="/dossier.html?n=${encodeURIComponent(f.case_number)}">${esc(f.case_number)}</a>` : esc(f.client || 'Hors dossier')}${f.proof ? ` · <a href="/api/fees/${f.id}/proof" data-preview="/api/fees/${f.id}/proof" data-pv-title="Facture — ${esc(f.label)}">facture</a>` : ''}</span></span>
          ${!f.pro_bono && f.week === week ? `<button type="button" class="btn btn-quiet btn-sm" data-hf-del="${f.id}">Annuler</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Aucun encaissement pour le moment.</p>'}
        <p class="hint" style="margin:12px 0 0">Une erreur ? Annulez pendant la semaine en cours ; ensuite, un responsable peut corriger tant que la semaine n’est pas clôturée.</p></div></div>`;
    bindMoney(p);
    const f = $('#hf-form', p), sel = $('#hf-c', p);
    sel.onchange = () => { $('#hf-cl-f', p).hidden = !!sel.value; };
    $('#hf-pick', p).onclick = () => $('#hf-file', p).click();
    $('#hf-file', p).onchange = async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      try { const img = await resizeImage(file, 1800); proof = { mime: img.mime, data: img.data }; $('#hf-name', p).textContent = file.name; const pv = $('#hf-prev', p); pv.hidden = false; pv.innerHTML = `<img src="${img.preview}" alt="Aperçu de la facture">`; }
      catch (ex) { toast(ex.message, 'error'); }
    };
    f.onsubmit = async e => {
      e.preventDefault();
      if (!proof && me.role < 3) return toast('Joignez la photo de la facture.', 'error');
      const d = Object.fromEntries(new FormData(f));
      await withLoading($('button[type=submit]', f), async () => {
        try { const r = await api('/lawyer/fees', { method: 'POST', body: { case_number: d.case_number || null, client: d.client, amount: String(d.amount).replace(/\D/g, ''), label: d.label, date: d.date, proof: proof || undefined } });
          toast(`${dollars(r.fee.amount)} déclarés : enregistrés dans la comptabilité.`); loaders.honoraires(); }
        catch (ex) { toast(ex.message, 'error'); }
      });
    };
    $$('[data-hf-del]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Annuler cet encaissement ?', 'Il sera retiré de la comptabilité de la semaine.', { confirm: 'Annuler l’encaissement', danger: true })) return;
      try { await api(`/lawyer/fees/${b.dataset.hfDel}`, { method: 'DELETE' }); toast('Encaissement annulé.'); loaders.honoraires(); } catch (ex) { toast(ex.message, 'error'); }
    });
  },
  // Messages laissés via le formulaire « Contact » du site : le premier avocat disponible les prend en charge
  async contact() {
    const p = $('[data-panel="contact"]');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { messages } = await api('/lawyer/contact-messages');
    setCount('contact', messages.filter(m => !m.handled).length);
    p.innerHTML = `<p class="muted" style="margin:0 0 16px">Messages du formulaire « Contact » du site. Cochez « Traité » une fois la personne recontactée : l’équipe voit qui s’en est occupé.</p>` + (messages.length ? messages.map(m => `<div class="card contact-msg${m.handled ? ' done' : ''}">
      <div class="card-head"><div><h3 style="margin:0">${esc(m.subject)}</h3><span class="muted" style="font-size:.85rem">${esc(m.name)} · ${esc(m.contact)} · ${fmtDateTime(m.created_at)}${m.handled && m.handled_by ? ` · traité par ${esc(m.handled_by)}` : ''}</span></div>
        <label class="check"><input type="checkbox" data-msg="${m.id}" ${m.handled ? 'checked' : ''}> Traité</label></div>
      <p style="white-space:pre-wrap;color:var(--paper-dim);margin:0">${esc(m.message)}</p></div>`).join('') : '<div class="empty"><h3>Aucune demande de contact</h3><p>Les messages envoyés depuis la page Contact apparaissent ici.</p></div>');
    $$('[data-msg]', p).forEach(c => c.onchange = async () => { await api(`/lawyer/contact-messages/${c.dataset.msg}`, { method: 'PATCH', body: { handled: c.checked } }).catch(e => toast(e.message, 'error')); loaders.contact(); });
  },
  // Nouveautés du droit : veille quotidienne de LégiFrat (textes, décrets, Journal officiel, jurisprudence, glossaire)
  // Notes de préparation (DOJ, commissariat, audience) : objet, client, dossier, prestations à proposer, notes
  async notes() {
    const p = panel('notes');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const [{ notes }, services] = await Promise.all([api('/lawyer/notes'), loadServices()]);
    const byName = new Map(services.map(s => [s.name, s]));
    const price = n => { const s = byName.get(n); return s ? fmtPrice(s.price, s.price_unit) : ''; };
    const total = list => list.reduce((t, n) => t + (Number(byName.get(n)?.price) || 0), 0);
    const fmtBody = t => esc(t).replace(/^## (.*)$/gm, '<h3>$1</h3>').replace(/^- (.*)$/gm, '<span class="note-li">• $1</span>').replace(/\n/g, '<br>').replace(/(<\/h3>|<\/span>)<br>/g, '$1');
    const card = n => `<article class="card note-card${n.locked ? ' is-locked' : ''}" data-note="${n.id}">
      <div class="card-head"><div><h2 style="margin:0">${esc(n.title)}</h2>
        <div class="note-tags">${n.case_number ? `<span class="pill">📁 Versée au dossier ${esc(n.case_number)}</span>` : '<span class="pill pill-muted">Note libre</span>'}${n.locked ? '<span class="pill pill-muted">🔒 Archivée · dossier clôturé</span>' : ''}${!n.mine ? `<span class="pill pill-muted">Rédigée par ${esc(n.author)}</span>` : ''}${(n.tags || []).map(t => NOTE_TAG_BY_KEY[t] ? `<span class="pill note-tag" data-tag="${t}">${NOTE_TAG_BY_KEY[t].icon} ${esc(NOTE_TAG_BY_KEY[t].label)}</span>` : '').join('')}</div>
        <span class="muted" style="font-size:.85rem">${n.client ? `Client : <b>${esc(n.client)}</b> · ` : ''}créée le ${fmtDateTime(n.created_at)}${n.updated_at !== n.created_at ? ` · modifiée le ${fmtDateTime(n.updated_at)}${n.updated_by ? ` par ${esc(n.updated_by)}` : ''}` : ''}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${n.case_number ? `<a class="btn btn-ghost btn-sm" href="/dossier.html?n=${encodeURIComponent(n.case_number)}">Voir le dossier</a>` : n.mine ? `<button class="btn btn-sm" data-case-note="${n.id}">Ouvrir un dossier</button>` : ''}${n.can_edit ? `<button class="btn btn-ghost btn-sm" data-edit-note="${n.id}">Modifier</button>` : ''}${n.versions ? `<button class="btn btn-quiet btn-sm" data-hist-note="${n.id}">Historique (${n.versions})</button>` : ''}${n.can_delete ? `<button class="btn btn-quiet btn-sm" data-del-note="${n.id}">Supprimer</button>` : ''}</div></div>
      ${n.services.length ? `<div class="note-sv"><p class="note-k">Prestations à proposer</p><ul class="list-plain">${n.services.map(x => `<li style="display:flex;justify-content:space-between;gap:12px"><span>${esc(x)}</span><b>${esc(price(x))}</b></li>`).join('')}</ul>${n.services.length > 1 ? `<p class="muted" style="margin:6px 0 0;text-align:right">Total si tout est retenu : <b>${dollars(total(n.services))}</b></p>` : ''}</div>` : ''}
      ${n.body ? `<div class="note-body">${fmtBody(n.body)}</div>` : ''}</article>`;
    const svOptions = sel => {
      const groups = new Map();
      for (const s of services.filter(x => x.price != null)) { const k = `${domainName(s.domain)} — ${s.group_name}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
      return [...groups].map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(s => `<option value="${esc(s.name)}" ${sel.includes(s.name) ? 'selected' : ''}>${esc(s.name)} — ${esc(fmtPrice(s.price, s.price_unit))}</option>`).join('')}</optgroup>`).join('');
    };
    const edit = async (n = {}) => {
      const ok = await modal({ title: n.id ? 'Modifier la note' : 'Nouvelle note', confirm: 'Enregistrer', wide: true, body: `<div class="form" style="gap:14px">
        <div class="field"><label for="nt-t">Objet</label><input class="input" id="nt-t" name="title" maxlength="140" required value="${esc(n.title || '')}" placeholder="Ex. : Restitution du PPA — rendez-vous au DOJ"></div>
        <div class="cf-grid"><div class="field"><label for="nt-c">Client</label><input class="input" id="nt-c" name="client" maxlength="100" value="${esc(n.client || '')}"></div>
          <div class="field"><label for="nt-d">Verser au dossier (facultatif)</label><input class="input" id="nt-d" name="case_number" maxlength="30" value="${esc(n.case_number || '')}" placeholder="AC-2026-…" ${n.case_number && n.id && me.role < 3 ? 'readonly' : ''}></div></div>
        <div class="field"><span class="label">Catégories (une ou plusieurs)</span><div class="note-tag-pick" id="nt-tags">${NOTE_TAGS.map(t => `<label class="note-tag-opt"><input type="checkbox" value="${t.key}"${(n.tags || []).includes(t.key) ? ' checked' : ''}><span>${t.icon} ${esc(t.label)}</span></label>`).join('')}</div>
          <p class="hint">Pour retrouver la note dans le dossier. « Prestation » est ajoutée d’office si vous proposez des prestations.</p></div>
        <div class="field"><span class="label">Prestations à proposer au client</span>${servicePicker(services, n.services || [], { id: 'nt-sp' })}
          <p class="hint">Choisissez le droit, cherchez, cochez. Prix du catalogue en vigueur.</p></div>
        <div class="field"><label for="nt-b">Notes</label><textarea class="input" id="nt-b" name="body" rows="14" maxlength="12000" placeholder="## Faits&#10;- …&#10;## Arguments&#10;- …">${esc(n.body || '')}</textarea>
          <p class="hint">« ## Titre » pour une rubrique, « - » pour une puce.</p></div></div>`,
        onSubmit: (x, f) => api(n.id ? `/lawyer/notes/${n.id}` : '/lawyer/notes', { method: n.id ? 'PUT' : 'POST', body: { title: x.title, client: x.client, case_number: x.case_number, services: $$('#nt-sp input:checked', f).map(i => i.value), tags: $$('#nt-tags input:checked', f).map(i => i.value), body: x.body } }), onOpen: d => bindServicePicker(d) });
      if (ok) { toast('Note enregistrée.'); loaders.notes(); }
    };
    // Note préparée depuis le calculateur des honoraires : prestations cochées et détail du calcul dans le corps
    { let pre = null; try { pre = JSON.parse(sessionStorage.getItem('calc_to_note') || 'null'); sessionStorage.removeItem('calc_to_note'); } catch { /* rien */ }
      if (pre) setTimeout(() => edit({ title: pre.title, services: pre.services, body: pre.body }), 0); }
    // Classement par dossier : à gauche les dossiers (les miens, et ceux où une note est versée), à droite le dossier
    // choisi avec ses notes et son suivi (journal, rendez-vous, documents). « Notes libres » : notes sans dossier.
    const [{ cases: openC }, { cases: closedC }] = await Promise.all([api('/lawyer/cases').catch(() => ({ cases: [] })), api('/lawyer/cases?history=1').catch(() => ({ cases: [] }))]);
    const G = new Map();
    for (const k of [...openC, ...closedC]) G.set(k.number, { number: k.number, title: k.title, client: k.client_name, status: k.status, closed: closedC.includes(k), notes: [] });
    for (const n of notes) {
      const key = n.case_number || '__libre';
      if (!G.has(key)) G.set(key, key === '__libre' ? { number: '__libre', title: 'Notes libres', client: 'Sans dossier', notes: [] } : { number: key, title: n.title, client: n.client, status: n.case_status, closed: !!n.locked, notes: [] });
      G.get(key).notes.push(n);
    }
    if (!G.has('__libre')) G.set('__libre', { number: '__libre', title: 'Notes libres', client: 'Sans dossier', notes: [] });
    const groups = [...G.values()].sort((a, b) => (a.number === '__libre') - (b.number === '__libre') || (!!a.closed - !!b.closed) || (b.notes.length - a.notes.length) || String(b.number).localeCompare(String(a.number)));
    let sel = sessionStorage.getItem('notes_sel');
    if (!G.has(sel)) sel = (groups.find(g => g.notes.length) || groups[0]).number;
    let filter = '', state = '', tag = '', nq = '';
    const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const tagged = (n, t) => !t || (n.tags || []).includes(t);
    const statusLabel = st => STATUS_BY_KEY[st]?.label || st || '';
    const EVT = { created: '📥', status: '🔁', assign: '👤', appointment: '📅', contract: '📄', document: '📎', note: '📝', message: '💬', fee: '💵' };
    p.innerHTML = `<div class="card-head" style="margin-bottom:14px"><div><h2 style="margin:0">Mes notes</h2><p class="muted" style="margin:4px 0 0;max-width:80ch">Classées par dossier. Choisissez un dossier pour voir ses notes de préparation et tout son suivi. Une note versée à un dossier suit le dossier : l’avocat qui le reprend et la direction y ont accès ; invisibles pour le client.</p></div><button class="btn btn-sm" id="nt-new">Nouvelle note</button></div>
      <div class="nd-layout"><aside class="nd-side card"><label class="lib-search" style="margin:0 0 10px"><span class="sr-only">Rechercher</span><input type="search" id="nd-q" placeholder="Nom du dossier, numéro, client…" autocomplete="off"></label>
        <div class="nd-filters"><select class="input" id="nd-st" aria-label="État du dossier"><option value="">Tous les dossiers</option><option value="open">En cours</option><option value="closed">Archivés (clôturés)</option></select>
          <select class="input" id="nd-tag" aria-label="Catégorie de note"><option value="">Toutes les catégories</option>${NOTE_TAGS.map(t => `<option value="${t.key}">${t.icon} ${esc(t.label)}</option>`).join('')}</select></div>
        <nav id="nd-list"></nav></aside>
      <section class="nd-main" id="nd-main"></section></div>`;
    const side = () => {
      const q = norm(filter);
      // Recherche sur le nom du dossier, son numéro, le client et l'objet des notes ; filtres état et catégorie
      const list = groups.filter(g => (!q || norm(`${g.number} ${g.title} ${g.client} ${g.notes.map(n => n.title).join(' ')}`).includes(q))
        && (!state || (g.number !== '__libre' && (state === 'closed' ? g.closed : !g.closed)))
        && (!tag || g.notes.some(n => tagged(n, tag))));
      $('#nd-list', p).innerHTML = list.map(g => `<button type="button" class="nd-item${g.number === sel ? ' is-on' : ''}${g.closed ? ' is-closed' : ''}" data-sel="${esc(g.number)}">
          <span class="nd-top"><b>${g.number === '__libre' ? 'Notes libres' : esc(g.number)}</b><span class="nd-count" title="Notes">${tag ? `${g.notes.filter(n => tagged(n, tag)).length}/` : ''}${g.notes.length}</span></span>
          <span class="nd-title">${g.number === '__libre' ? 'Sans dossier' : esc(g.title || '')}</span>
          ${g.number === '__libre' ? '' : `<span class="nd-sub">${esc(g.client || '—')}${g.status ? ` · ${g.closed ? 'Clôturé' : esc(statusLabel(g.status))}` : ''}</span>`}</button>`).join('') || `<p class="muted">${filter || state || tag ? 'Aucun dossier ne correspond.' : 'Aucun dossier.'}</p>`;
      $$('[data-sel]', p).forEach(b => b.onclick = () => { sel = b.dataset.sel; sessionStorage.setItem('notes_sel', sel); side(); main(); });
    };
    const main = async () => {
      const g = G.get(sel), m = $('#nd-main', p);
      if (!g) { m.innerHTML = ''; return; }
      if (g.number === '__libre') {
        m.innerHTML = `<div class="card nd-head"><h3 style="margin:0">Notes libres</h3><p class="muted" style="margin:6px 0 0">Notes qui ne sont versées à aucun dossier. Ouvrez un dossier depuis une note quand l’affaire se confirme.</p></div>
          ${g.notes.length ? `${notesBar(g)}<div id="nd-notes"></div>` : '<div class="empty"><h3>Aucune note libre</h3></div>'}`;
        drawNotes(g, m); return;
      }
      m.innerHTML = '<span class="loader">Chargement du dossier</span>';
      const d = await api(`/cases/${encodeURIComponent(g.number)}`).catch(() => null);
      if (sel !== g.number) return;
      const k = d?.case;
      const upcoming = (d?.appointments || []).filter(a => ['confirme', 'convocation', 'report_demande'].includes(a.status));
      m.innerHTML = `<div class="card nd-head">
          <div class="card-head" style="align-items:flex-start"><div><p class="lib-eyebrow" style="margin:0 0 4px">${esc(g.number)}</p><h3 style="margin:0">${esc(k?.title || g.title || '')}</h3>
            <p class="muted" style="margin:6px 0 0">${esc(k?.client_display || k?.client_name || g.client || '')}${k?.client_phone ? ` · 📞 <a href="tel:${esc(k.client_phone.replace(/[^\d+]/g, ''))}">${esc(k.client_phone)}</a>` : ''}${k?.lawyer_name ? ` · Avocat : ${esc(k.lawyer_name)}` : ''}</p></div>
            ${k ? statusPill(k.status) : ''}</div>
          <div class="nd-kpis"><span><b>${g.notes.length}</b> note${g.notes.length > 1 ? 's' : ''}</span><span><b>${(d?.events || []).length}</b> étape${(d?.events || []).length > 1 ? 's' : ''} de suivi</span><span><b>${(d?.contracts || []).length + (d?.documents || []).length}</b> document${(d?.contracts || []).length + (d?.documents || []).length > 1 ? 's' : ''}</span><span><b>${upcoming.length}</b> rendez-vous à venir</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${g.closed ? '' : `<button type="button" class="btn btn-sm" data-new-in="${esc(g.number)}">Nouvelle note pour ce dossier</button>`}<a class="btn btn-ghost btn-sm" href="/dossier.html?n=${encodeURIComponent(g.number)}">Ouvrir le dossier complet</a>${k?.client_id ? `<button type="button" class="btn btn-ghost btn-sm" data-fiche-client="${k.client_id}">Fiche du client</button>` : ''}</div></div>
        <div class="nd-cols">
          <div><h3 class="nd-h">Notes de préparation</h3>${g.notes.length ? `${notesBar(g)}<div id="nd-notes"></div>` : `<div class="empty"><h3>Aucune note sur ce dossier</h3><p>${g.closed ? 'Dossier clôturé.' : 'Rédigez la première note de préparation.'}</p></div>`}</div>
          <aside><h3 class="nd-h">Suivi du dossier</h3>
            ${upcoming.length ? `<div class="card nd-box"><p class="note-k" style="margin:0 0 6px">Rendez-vous</p>${upcoming.map(a => `<p style="margin:0 0 4px">📅 ${esc(fmtDay(a.date))} à ${esc(a.time)}${a.status !== 'confirme' ? ` <span class="pill s-attente_docs">${a.status === 'convocation' ? 'Convocation envoyée' : 'Report demandé'}</span>` : ''}<br><span class="muted">${esc(a.reason || '')}</span></p>`).join('')}</div>` : ''}
            ${(d?.contracts || []).length ? `<div class="card nd-box"><p class="note-k" style="margin:0 0 6px">Contrats et actes</p>${d.contracts.map(x => `<p style="margin:0 0 4px">📄 <a href="/api/contracts/${x.id}/pdf" target="_blank" rel="noopener">${esc(x.ref)}</a> · ${esc(x.type_label || x.type || '')}</p>`).join('')}</div>` : ''}
            <ol class="nd-timeline">${(d?.events || []).slice().reverse().map(e => `<li class="${e.internal ? 'is-internal' : ''}"><span class="nd-ic">${EVT[e.type] || '•'}</span><div><p style="margin:0">${esc(e.message || statusLabel(e.to_status) || e.type)}${e.internal ? ' <span class="badge-internal">Interne</span>' : ''}</p><span class="muted" style="font-size:.8rem">${fmtDateTime(e.created_at)}${e.actor ? ` · ${esc(e.actor)}` : ''}</span></div></li>`).join('') || '<li class="muted">Aucun événement.</li>'}</ol>
          </aside></div>`;
      drawNotes(g, m);
    };
    // Dans un dossier : chercher dans les notes, et n'afficher qu'une catégorie (prestation, preuve, témoignage…)
    function notesBar(g) {
      const count = t => g.notes.filter(n => tagged(n, t)).length;
      return `<div class="nd-notebar"><input type="search" class="input" id="nd-nq" placeholder="Chercher dans les notes du dossier…" value="${esc(nq)}" autocomplete="off" aria-label="Chercher dans les notes">
        <div class="nd-chips" role="tablist"><button type="button" data-ntag="" aria-selected="${!tag}">Toutes <span>${g.notes.length}</span></button>${NOTE_TAGS.filter(t => count(t.key)).map(t => `<button type="button" data-ntag="${t.key}" aria-selected="${tag === t.key}">${t.icon} ${esc(t.label)} <span>${count(t.key)}</span></button>`).join('')}</div></div>`;
    }
    function drawNotes(g, m) {
      const box = $('#nd-notes', m); if (!box) return bind(m);
      const q = norm(nq), shown = g.notes.filter(n => tagged(n, tag) && (!q || norm(`${n.title} ${n.body} ${n.client} ${(n.services || []).join(' ')}`).includes(q)));
      box.innerHTML = shown.length ? shown.map(card).join('') : `<div class="empty"><h3>Aucune note ne correspond</h3><p>${tag ? `Aucune note « ${esc(NOTE_TAG_BY_KEY[tag]?.label || tag)} »${q ? ' avec cette recherche' : ''} dans ce dossier.` : 'Changez la recherche.'}</p></div>`;
      $$('[data-ntag]', m).forEach(b => b.onclick = () => { tag = b.dataset.ntag; $('#nd-tag', p).value = tag; $$('[data-ntag]', m).forEach(x => x.setAttribute('aria-selected', String(x === b))); side(); drawNotes(g, m); });
      const inp = $('#nd-nq', m); if (inp && !inp.dataset.bound) { inp.dataset.bound = '1'; inp.oninput = e => { nq = e.target.value.trim(); drawNotes(g, m); }; }
      bind(m);
    }
    $('#nd-q', p).oninput = e => { filter = e.target.value.trim(); side(); };
    $('#nd-st', p).onchange = e => { state = e.target.value; side(); };
    $('#nd-tag', p).onchange = e => { tag = e.target.value; side(); main(); };
    side(); main();
    function bind(root) {
      $$('[data-new-in]', root).forEach(b => b.onclick = () => { const g = G.get(b.dataset.newIn); edit({ case_number: g.number, client: g.client || '' }); });
      $$('[data-edit-note]', root).forEach(b => b.onclick = () => edit(notes.find(x => x.id === +b.dataset.editNote)));
      $$('[data-case-note]', root).forEach(b => b.onclick = () => openCase(notes.find(x => x.id === +b.dataset.caseNote)));
      $$('[data-hist-note]', root).forEach(b => b.onclick = () => history(b.dataset.histNote));
      $$('[data-del-note]', root).forEach(b => b.onclick = () => del(b.dataset.delNote));
    }
    $('#nt-new', p).onclick = () => edit(sel && sel !== '__libre' && !G.get(sel)?.closed ? { case_number: sel, client: G.get(sel)?.client || '' } : {});
    // Ouvrir un dossier depuis la note : on cherche le compte du client (pseudo Discord ou nom RP), le dossier vous est confié
    async function openCase(n) {
      const ok = await newCaseModal({ note: n, services });
      if (ok?.case) { sessionStorage.setItem('notes_sel', ok.case.number); loaders.notes(); }
    }
    async function history(id) {
      const { versions } = await api(`/lawyer/notes/${id}/versions`);
      await modal({ title: 'Historique de la note', confirm: 'Fermer', wide: true, body: `<p class="muted" style="margin:0 0 12px">Versions antérieures, de la plus récente à la plus ancienne.</p>${versions.map(v => `<details class="card" style="padding:12px 16px;margin-bottom:8px"><summary><b>${esc(v.title)}</b> <span class="muted">· version du ${fmtDateTime(v.at)}${v.by ? ` · ${esc(v.by)}` : ''}${v.case_number ? ` · ${esc(v.case_number)}` : ''}</span></summary>${v.services?.length ? `<p class="note-k" style="margin-top:10px">Prestations</p><p>${v.services.map(esc).join(' · ')}</p>` : ''}<div class="note-body">${fmtBody(v.body || '')}</div></details>`).join('') || '<p class="muted">Aucune version antérieure.</p>'}` });
    }
    // Arrivée depuis un dossier (« Rédiger une note de préparation ») : formulaire prérempli
    const fromCase = new URLSearchParams(location.search).get('note_case');
    if (fromCase && !sessionStorage.getItem(`note_case_${fromCase}`)) { sessionStorage.setItem(`note_case_${fromCase}`, '1'); edit({ case_number: fromCase, client: new URLSearchParams(location.search).get('note_client') || '' }); }
    async function del(id) {
      if (!await confirmModal('Supprimer cette note ?', 'Elle sera définitivement effacée.', { confirm: 'Supprimer', cancel: 'Annuler' })) return;
      try { await api(`/lawyer/notes/${id}`, { method: 'DELETE' }); toast('Note supprimée.'); loaders.notes(); } catch (e) { toast(e.message, 'error'); }
    }
  },
  // Jurisprudence de la Cour de District : estimer une sanction d'après les jugements comparables
  async calculateur() { const { calculateurPanel } = await import('./calculateur.mjs'); await calculateurPanel(panel('calculateur')); },
  async jurisprudence() { const { jurisprudencePanel } = await import('./jurisprudence.mjs'); await jurisprudencePanel(panel('jurisprudence'), me); },
  async veille() {
    const p = panel('veille');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { types, items, team = [], me: meId } = await api('/lawyer/legal-news');
    api('/lawyer/legal-news/seen', { method: 'POST' }).catch(() => null);
    let type = '', q = '', unread = false;
    const first = n => n.split(' ')[0];
    // Suivi de l'équipe : publications lues par chacun
    const board = () => team.length ? `<details class="news-team"${items.some(n => !n.read) ? '' : ''}><summary>Suivi de l’équipe : qui est à jour ? <span class="muted">(${team.filter(t => items.every(n => n.read_by.some(r => r.id === t.id))).length}/${team.length} à jour)</span></summary>
        <ul class="list-plain">${team.map(t => { const k = items.filter(n => n.read_by.some(r => r.id === t.id)).length, ok = k === items.length;
          return `<li><span>${esc(t.name)}${t.id === meId ? ' <span class="muted">(vous)</span>' : ''}</span><span class="news-bar" aria-hidden="true"><i style="width:${items.length ? Math.round(100 * k / items.length) : 100}%"></i></span><b class="${ok ? 'ok' : 'late'}">${ok ? '✔ à jour' : `${k}/${items.length} lues`}</b></li>`; }).join('')}</ul></details>` : '';
    const day = d => d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    p.innerHTML = `<div class="lib news">
      <div class="lib-head"><p class="lib-eyebrow">Veille juridique</p><h3>Nouveautés du droit</h3>
        <p class="muted">Chaque jour, les nouvelles publications de LégiFrat sont relevées ici et annoncées sur Discord : textes, décrets, Journal officiel, jurisprudence et glossaire. Vérifiez toujours le texte officiel avant de le citer.</p></div>
      <label class="lib-search"><span class="sr-only">Rechercher</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="nw-q" placeholder="Titre, article, mot-clé…" autocomplete="off"></label>
      <div class="lib-chips" role="tablist"><button data-nt="" aria-selected="true">Tout</button>${Object.entries(types).map(([k, l]) => `<button data-nt="${k}" aria-selected="false">${esc(l)}</button>`).join('')}</div>
      <label class="check" style="margin:4px 0 10px"><input type="checkbox" id="nw-unread"> Seulement ce que je n’ai pas encore lu <span class="muted" id="nw-left"></span></label>
      <div id="nw-team"></div>
      <div id="nw-list"></div></div>`;
    const draw = () => {
      $('#nw-team', p).innerHTML = board();
      const left = items.filter(n => !n.read).length; $('#nw-left', p).textContent = left ? `(${left} à lire)` : '(tout est lu ✔)';
      const shown = items.filter(n => (!type || n.type === type) && (!unread || !n.read) && (!q || `${n.title} ${n.summary} ${n.impact}`.toLowerCase().includes(q)));
      $('#nw-list', p).innerHTML = shown.map(n => `<article class="news-item${n.unseen && !n.read ? ' is-new' : ''}">
          <div class="news-meta"><span class="arch-cat">${esc(n.type_label)}</span>${n.unseen && !n.read ? ' <span class="pill s-attente_docs">Nouveau</span>' : ''}<span class="muted">${esc(day(n.date))}${n.found_at && n.found_at !== n.date ? ` · relevé le ${esc(day(n.found_at))}` : ''}</span></div>
          <h4>${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a>` : esc(n.title)}</h4>
          ${n.summary ? `<p>${esc(n.summary)}</p>` : ''}
          ${n.impact ? `<p class="reg-warn"><b>Pour le cabinet :</b> ${esc(n.impact)}</p>` : ''}
          <div class="news-read"><label class="check"><input type="checkbox" data-read="${esc(n.id)}"${n.read ? ' checked' : ''}> J’ai lu</label>
            <span class="news-readers">${n.read_by.length ? `Lu par ${n.read_by.map(r => `<span class="news-reader" title="le ${esc(day(r.at))}">✔ ${esc(r.name)}</span>`).join(' ')}` : '<span class="muted">Personne ne l’a encore lu</span>'}${team.length ? ` <span class="muted">· ${n.read_by.length}/${team.length}</span>` : ''}${n.read_by.length < team.length ? `<span class="muted"> · pas encore : ${team.filter(t => !n.read_by.some(r => r.id === t.id)).map(t => esc(first(t.name))).join(', ')}</span>` : ''}</span></div>
        </article>`).join('') || `<div class="empty"><h3>${items.length ? 'Aucune publication ne correspond' : 'Aucune nouveauté relevée pour le moment'}</h3><p>${items.length ? 'Changez le filtre ou la recherche.' : 'La veille passe chaque matin : les nouvelles publications apparaîtront ici et seront annoncées sur Discord.'}</p></div>`;
    };
    $('#nw-q', p).oninput = e => { q = e.target.value.trim().toLowerCase(); draw(); };
    $('#nw-unread', p).onchange = e => { unread = e.target.checked; draw(); };
    $('#nw-list', p).addEventListener('change', async e => {
      const box = e.target.closest('[data-read]'); if (!box) return;
      const n = items.find(x => x.id === box.dataset.read); box.disabled = true;
      try {
        const r = await api(`/lawyer/legal-news/${encodeURIComponent(n.id)}/read`, { method: 'POST', body: { read: box.checked } });
        const mine = team.find(t => t.id === meId) || { id: meId, name: 'Vous' };
        n.read = r.read; n.read_by = n.read_by.filter(x => x.id !== meId); if (r.read) n.read_by.push({ id: meId, name: mine.name, at: r.at });
        toast(r.read ? 'Marqué comme lu.' : 'Marqué comme non lu.'); draw();
      } catch (err) { toast(err.message, 'error'); box.checked = !box.checked; box.disabled = false; }
    });
    $$('[data-nt]', p).forEach(b => b.onclick = () => { type = b.dataset.nt; $$('[data-nt]', p).forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); });
    draw();
  },
  async archives() { await archivesPanel(panel('archives'), { staff: true }); },
  // Entreprises clientes : abonnements actifs, échéances, activation et profil (sans passer par l'administration)
  async entreprises() {
    const p = panel('entreprises');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { companies } = await api('/lawyer/companies');
    const day = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    p.innerHTML = `<p class="muted" style="margin-top:0;max-width:72ch">Activez ou prolongez l’abonnement d’une entreprise cliente, suivez ses échéances et complétez son profil : il sert à adapter ses contrats et son règlement intérieur.</p>
      <input class="input search" type="search" id="co-q" placeholder="Rechercher une entreprise" aria-label="Rechercher une entreprise" style="max-width:360px;margin-bottom:14px">
      <div id="co-list" class="co-subs"></div>`;
    const draw = () => {
      const q = $('#co-q', p).value.trim().toLowerCase();
      const shown = companies.filter(c => !q || c.name.toLowerCase().includes(q));
      $('#co-list', p).innerHTML = shown.map(c => `<div class="card co-sub" data-co="${c.id}">
        <div class="card-head" style="margin-bottom:6px"><h3 style="margin:0">${esc(c.name)}</h3>
          <span>${c.access?.active ? `<span class="pill s-cloture">Abonnée jusqu’au ${day(c.access.until)}</span>` : c.access?.until ? `<span class="pill s-refuse">Expiré le ${day(c.access.until)}</span>` : '<span class="pill s-recue">Sans abonnement</span>'}${c.pending ? ` <span class="pill s-attente_docs">${c.pending} demande${c.pending > 1 ? 's' : ''}</span>` : ''}</span></div>
        <p class="muted" style="margin:0 0 8px;font-size:.88rem">${c.reps.length ? `Représentant${c.reps.length > 1 ? 's' : ''} : ${esc(c.reps.map(r => r.name).join(', '))}` : 'Aucun représentant : ajoutez-le depuis la fiche du client (Administration › Clients).'}</p>
        ${c.active.length ? `<div class="co-mods">${c.active.map(a => `<span class="pill ${a.pack ? 's-cloture' : ''}" title="jusqu’au ${day(a.until)}">${esc(a.label)}${a.premium ? ' · Premium' : ''} · ${day(a.until)}</span>`).join(' ')}</div>` : ''}
        <p class="muted" style="margin:8px 0 0;font-size:.85rem">Profil : ${c.profile?.updated_at ? `complété le ${day(c.profile.updated_at)}` : '<b>à compléter</b> (règlement intérieur et contrats adaptés à l’activité)'}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn btn-sm" data-sub="${c.id}" ${c.reps.length ? '' : 'disabled'}>${c.access?.until ? 'Renouveler' : 'Activer'}</button>
          <button class="btn btn-quiet btn-sm" data-prof="${c.id}">Profil de l’entreprise</button>
          <a class="btn btn-quiet btn-sm" href="#rediger" data-goto-tab="rediger">Rédiger pour elle</a>
        </div></div>`).join('') || '<div class="empty"><h3>Aucune entreprise</h3><p>Les entreprises clientes enregistrées apparaissent ici.</p></div>';
      $$('[data-sub]', p).forEach(b => b.onclick = async () => {
        const c = companies.find(x => x.id === +b.dataset.sub);
        const r = await subscriptionModal({ title: `Abonnement — ${c.name}`, who: c.reps.map(x => x.name).join(', '), url: `/admin/companies/${c.id}/subscription`, renewalUrl: c.access?.until ? `/lawyer/companies/${c.id}/renewal` : null });
        if (r) { toast(subscriptionToast(r, c.name)); loaders.entreprises(); }
      });
      $$('[data-prof]', p).forEach(b => b.onclick = async () => {
        const c = companies.find(x => x.id === +b.dataset.prof);
        if (await profileModal(c)) { toast(`Profil de ${c.name} enregistré.`); loaders.entreprises(); }
      });
    };
    $('#co-q', p).oninput = draw;
    draw();
  },
  // Registre : chaque prestation expliquée, avec ses textes LégiFrat, pour répondre au client
  async registre() {
    const p = panel('registre');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const list = (await loadServices()).map(s => ({ ...s, e: entryFor(s) }));
    const doms = DOMAINS.filter(d => list.some(s => s.domain === d.slug));
    let dom = '';
    const hay = s => `${s.name} ${s.group_name} ${s.e.q} ${s.e.when} ${s.e.d} ${s.e.w} ${s.e.r.map(x => `${codeName(x[0])} ${x[1]} ${x[2]}`).join(' ')}`.toLowerCase();
    const ref = ([c, a, t]) => `<li><a href="${codeUrl(c)}" target="_blank" rel="noopener"><b>${esc(codeName(c))}, art. ${esc(a)}</b></a><span>${esc(t)}</span></li>`;
    const item = s => `<details class="reg-item" data-reg="${esc(s.name)}"><summary><span class="reg-name">${esc(s.name)}</span><span class="reg-price">${esc(fmtPrice(s.price, s.price_unit))}</span></summary>
      <div class="reg-body">
        ${s.e.q ? `<p class="reg-q">${esc(s.e.q)}</p>` : ''}
        ${s.e.when ? `<div class="reg-row"><span class="reg-k">Quand la proposer</span><p>${esc(s.e.when)}</p></div>` : ''}
        ${s.e.d ? `<div class="reg-row"><span class="reg-k">À dire au client</span><blockquote>« ${esc(s.e.d)} »</blockquote></div>` : ''}
        <div class="reg-row"><span class="reg-k">Textes LégiFrat</span>${s.e.r.length ? `<ul class="reg-refs">${s.e.r.map(ref).join('')}</ul>` : '<p class="muted">Aucun article applicable.</p>'}</div>
        ${s.e.w ? `<p class="reg-warn">${esc(s.e.w)}</p>` : ''}
      </div></details>`;
    const draw = () => {
      const q = $('#reg-q', p).value.trim().toLowerCase();
      const shown = list.filter(s => (!dom || s.domain === dom) && (!q || hay(s).includes(q)));
      $('#reg-n', p).textContent = `${shown.length} prestation${shown.length > 1 ? 's' : ''}`;
      const out = [];
      for (const d of doms) {
        const ds = shown.filter(s => s.domain === d.slug); if (!ds.length) continue;
        const groups = [...new Set(ds.map(s => s.group_name))];
        out.push(`<h3 class="reg-dom">${esc(d.name)}</h3>${groups.map(g => `<p class="reg-group">${esc(g)}</p>${ds.filter(s => s.group_name === g).map(item).join('')}`).join('')}`);
      }
      $('#reg-list', p).innerHTML = out.join('') || '<p class="muted">Aucune prestation ne correspond.</p>';
      if (q && shown.length <= 3) $$('#reg-list details', p).forEach(x => { x.open = true; });
    };
    p.innerHTML = `<div class="lib reg">
      <div class="lib-head"><p class="lib-eyebrow">Registre des prestations</p><h3>Expliquer chaque prestation au client</h3>
        <p class="muted">Ce qu’elle comprend, quand la proposer, la phrase à dire et les articles de LégiFrat qui s’appliquent. Textes vérifiés sur legifrat.fr le ${esc(VERIFIED_ON)}.</p></div>
      <label class="lib-search"><span class="sr-only">Rechercher une prestation</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="reg-q" placeholder="Garde à vue, caution, bail, licenciement, 610-4…" autocomplete="off"></label>
      <div class="lib-chips" role="tablist"><button data-dom="" aria-selected="true">Tout</button>${doms.map(d => `<button data-dom="${d.slug}" aria-selected="false">${esc(d.name)}</button>`).join('')}</div>
      <details class="reg-gaps"><summary>Ce que LégiFrat ne prévoit pas</summary><ul>${GAPS.map(g => `<li>${esc(g)}</li>`).join('')}</ul></details>
      <p class="reg-count" id="reg-n"></p><div id="reg-list"></div></div>`;
    $('#reg-q', p).oninput = draw;
    $$('[data-dom]', p).forEach(b => b.onclick = () => { dom = b.dataset.dom; $$('[data-dom]', p).forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); });
    draw();
  },
  async remuneration() {
    const p = $('[data-panel="remuneration"]');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { current, previous } = await api('/lawyer/compta');
    // Associé (direction) : pas de commission, sa paie est sa part du bénéfice net du cabinet
    const partnerBlock = (w, title) => { const c = w.cabinet, share = w.partner_share || 0;
      const st = w.partner_paid ? (w.partner_paid.status === 'waived' ? '<span class="pill">Laissée au cabinet</span>' : `<span class="pill s-cloture">Versée le ${fmtDate(w.partner_paid.at)}</span>`) : w.closed && share > 0 ? '<span class="pill s-attente_docs">Non versée</span>' : w.closed ? '' : '<span class="pill">En cours</span>';
      return `<div class="card pay-card"><div class="card-head"><div><h2 style="margin:0">${title}</h2><span class="muted" style="font-size:.85rem">${esc(w.label)}</span></div>${st}</div>
        <div class="big">${dollars(share)}</div><p class="muted" style="margin:4px 0 16px">Votre part d’associé : le bénéfice net du cabinet, après impôt, paies et réserve, partagé ${c.partners ? `entre ${c.partners} associé${c.partners > 1 ? 's' : ''}` : 'entre les associés'}. Les associés ne touchent pas de commission.</p>
        <dl class="recap" style="border:0;margin:0">
          <div><dt>Chiffre d’affaires</dt><dd>${dollars(c.revenue)} <span class="muted">(honoraires ${dollars(c.fees)} · abonnements ${dollars(c.subs)})</span></dd></div>
          <div><dt>Dépenses</dt><dd>− ${dollars(c.expenses)}</dd></div>
          <div><dt>Impôt</dt><dd>${c.exempt ? '0 $ <span class="muted">(première semaine exonérée)</span>' : `− ${dollars(c.tax)}`}</dd></div>
          <div><dt>Paies des avocats</dt><dd>− ${dollars(c.payroll)}</dd></div>
          <div><dt>Bénéfice net</dt><dd><b>${dollars(c.net)}</b></dd></div>
          <div><dt>Réserve du cabinet</dt><dd>− ${dollars(c.reserve)}</dd></div>
          <div><dt>À partager entre associés</dt><dd><b>${dollars(Math.max(0, c.net - c.reserve))}</b></dd></div></dl>
        ${w.partner_share == null ? '<p class="cf-note" style="margin-top:14px">Aucune part calculée : seuls les membres de la direction qui ont une fiche avocat (onglet « Ma fiche ») sont comptés comme associés. Sans associé, le bénéfice reste dans la trésorerie du cabinet.</p>' : ''}
        ${c.revenue ? '' : '<p class="cf-note" style="margin-top:14px">Aucune recette cette semaine. Un abonnement « offert » ne compte pas : il n’y a pas d’argent encaissé.</p>'}</div>`; };
    const block = (w, title) => {
      const l = w.line || { fees: 0, subs: 0, commission: 0, total: 0, fixe: 0, prime: 0, rate_fees: 0, rate_subs: 0 };
      return `<div class="card pay-card"><div class="card-head"><div><h2 style="margin:0">${title}</h2><span class="muted" style="font-size:.85rem">${esc(w.label)}</span></div>
        ${w === previous ? (l.paid ? `<span class="pill s-cloture">Versée le ${fmtDate(l.paid.at)}</span>` : (l.total ?? l.commission) ? '<span class="pill s-attente_docs">À verser</span>' : '') : '<span class="pill">En cours</span>'}</div>
        <div class="big">${dollars(l.total ?? l.commission)}</div><p class="muted" style="margin:4px 0 16px">Paie de la semaine (commission${l.fixe ? ' + fixe' : ''}${l.prime ? ' + primes' : ''})${w.partner_share != null ? ` · part d’associé : <b>${dollars(w.partner_share)}</b>` : ''}</p>
        <dl class="recap" style="border:0;margin:0">
          <div><dt>Honoraires de vos dossiers</dt><dd>${dollars(l.fees)} × ${l.rate_fees} %</dd></div>
          <div><dt>Abonnements de vos clients</dt><dd>${dollars(l.subs)} × ${l.rate_subs} %</dd></div>
          ${l.fixe ? `<div><dt>Salaire fixe</dt><dd>${dollars(l.fixe)}</dd></div>` : ''}
          ${l.prime ? `<div><dt>Primes</dt><dd>${dollars(l.prime)}${(l.primes || []).length ? ` <span class="muted">(${l.primes.map(x => esc(x.motif)).join(', ')})</span>` : ''}</dd></div>` : ''}</dl>
        ${w.fees.length + w.subs.length ? `<ul class="list-plain fee-list" style="margin-top:14px">${[...w.fees.map(f => ({ at: f.at, amount: f.amount, t: `${f.case_number} · ${f.label}` })), ...w.subs.map(s => ({ at: s.at, amount: s.amount, t: s.label }))]
          .sort((a, b) => b.at.localeCompare(a.at)).map(x => `<li><span>${esc(x.t)}<br><span class="muted" style="font-size:.8rem">${fmtDate(x.at)}</span></span><b>${dollars(x.amount)}</b></li>`).join('')}</ul>` : '<p class="muted" style="margin-top:14px">Aucune recette.</p>'}
      </div>`;
    };
    const pick = (w, t) => (w.cabinet && !(w.line && (w.line.commission || w.line.fixe)) ? partnerBlock(w, t) : block(w, t));
    p.innerHTML = `<div class="grid-2">${pick(current, 'Cette semaine')}${pick(previous, 'Semaine précédente')}</div>
      <p class="hint" style="margin-top:16px">Vos honoraires se saisissent dans chaque dossier (« Honoraires encaissés »). La semaine se clôt le dimanche à 12 h ; la direction verse ensuite les commissions.</p>`;
  },
  // Contrats et documents : valider ceux de mes clients (et des autres), relancer les salariés
  // Rédiger pour une entreprise cliente : l'acte part ensuite à la signature de son représentant
  async rediger() {
    const p = panel('rediger');
    p.innerHTML = `<p class="muted" style="margin-top:0;max-width:72ch">Préparez n’importe quel modèle pour une entreprise cliente. L’acte n’est pas signé par vous : il part au représentant de l’entreprise, qui le relit et le signe dans son espace client ; l’autre partie signe ensuite, puis l’acte revient en validation.</p><div id="rd-panel"></div>`;
    await contractsPanel($('#rd-panel', p));
  },
  async libre() { await redactionPanel(panel('libre'), me); },
  async contrats() {
    const p = panel('contrats');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { contracts: allC } = await api('/lawyer/contracts');
    setCount('contrats', allC.filter(c => c.status === 'validation').length);
    // Recherche (référence, entreprise, client, salarié, type) et filtre entreprise / particulier — les documents déjà validés n'apparaissent plus ici (ils sont dans les Archives documentaires)
    const f = loaders.contrats.f || (loaders.contrats.f = { q: '', kind: '' });
    const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const contracts = allC.filter(c => (!f.kind || (f.kind === 'entreprise' ? !!c.company_id : !c.company_id))
      && (!f.q || norm(`${c.ref} ${c.company} ${c.employer_name} ${c.employee_name} ${c.type} ${c.type_label} ${c.position || ''} ${c.case_number || ''}`).includes(norm(f.q))));
    const todo = contracts.filter(c => c.status === 'validation').sort((a, b) => b.mine - a.mine);
    const wait = contracts.filter(c => c.status === 'signature').sort((a, b) => b.mine - a.mine);
    const held = contracts.filter(c => c.status === 'entreprise').sort((a, b) => b.mine - a.mine);
    const nValid = allC.filter(c => c.status === 'valide').length;
    const row = c => `<tr><td data-label="Référence"><b>${esc(c.ref)}</b>${c.mine ? ' <span class="pill s-cloture">Votre client</span>' : ''}${c.tier === 'premium' ? ' <span class="pill tier-premium">Premium</span>' : ''}<br><span class="muted" style="font-size:.82rem">${esc(c.type)} · ${fmtDate(c.created_at)}${c.case_number ? ` · ${esc(c.case_number)}` : ''}</span></td>
      <td data-label="Entreprise">${esc(c.company)}<br><span class="muted" style="font-size:.82rem">${esc(c.employer_name || '')}</span></td>
      <td data-label="Salarié">${c.employee_name ? esc(c.employee_name) : '<span class="muted">—</span>'}${c.position ? `<br><span class="muted" style="font-size:.82rem">${esc(c.position)}</span>` : ''}</td>
      <td><div style="display:flex;gap:6px;flex-wrap:wrap">${c.status === 'validation' ? `<button class="btn btn-sm" data-validate="${c.id}">Valider</button>` : ''}${c.status === 'entreprise' ? `<button class="btn btn-ghost btn-sm" data-off="${c.id}" data-party="entreprise">${offlineLabel('entreprise')}</button>` : ''}${c.status === 'signature' && !c.signatures?.employee ? `<button class="btn btn-ghost btn-sm" data-off="${c.id}" data-party="autre">${offlineLabel('autre')}</button>` : ''}${c.can_send ? `<button class="btn btn-ghost btn-sm" data-send="${c.id}">${c.has_discord ? 'Renvoyer au salarié' : 'Envoyer au salarié'}</button>` : ''}${c.sign_link ? `<button class="btn btn-ghost btn-sm" data-link="${esc(c.sign_link)}">Lien de signature</button>` : ''}<a class="btn btn-ghost btn-sm" href="/api/admin/contracts/${c.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-ghost btn-sm" data-print-gta="${c.id}" title="Une image par page, à coller dans l’imprimante du jeu">Impression GTA</button>${c.can_edit ? `<button type="button" class="btn btn-ghost btn-sm" data-modify="${c.id}" data-kind="${esc(c.edit_kind)}">Modifier</button>` : ''}${c.company_id ? `<button class="btn btn-ghost btn-sm" data-share="${c.id}">Envoyer au salon</button>` : ''}</div></td></tr>`;
    const tbl = (list, empty) => list.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Référence</th><th>Entreprise</th><th>Salarié / destinataire</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<p class="muted">${empty}</p>`;
    p.innerHTML = `<div class="conv-bar card"><div><b>Conventions d’honoraires</b><br><span class="muted" style="font-size:.88rem">Les prestations du cabinet, signées par vous puis par l’entreprise.</span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm" id="new-conv">Entreprise</button><button class="btn btn-sm" id="new-conv-p">Client particulier</button></div></div><p class="muted" style="margin-top:0;max-width:72ch">Les contrats de vos clients (dont vous êtes l’avocat référent, ou joints à vos dossiers) sont en tête. Validez-les une fois signés par l’entreprise et le salarié : chacun reçoit la version définitive.</p>
      <div class="ct-filter"><input type="search" class="input" id="ct-q" placeholder="Rechercher : référence, entreprise, client, salarié, type d’acte…" value="${esc(f.q)}" autocomplete="off" aria-label="Rechercher un document">
        <div class="nd-chips" role="tablist" aria-label="Type de client">${[['', 'Tous'], ['entreprise', 'Entreprises'], ['particulier', 'Particuliers']].map(([k, l]) => `<button type="button" data-ctk="${k}" aria-selected="${f.kind === k}">${l}</button>`).join('')}</div></div>
      ${f.q || f.kind ? `<p class="muted" style="margin:-6px 0 14px">${todo.length + held.length + wait.length} document${todo.length + held.length + wait.length > 1 ? 's' : ''} correspondant${todo.length + held.length + wait.length > 1 ? 's' : ''}.</p>` : ''}
      <h2 style="font-size:1.6rem">À valider (${todo.length})</h2>${tbl(todo, f.q || f.kind ? 'Aucun document à valider ne correspond.' : 'Aucun contrat à valider.')}
      ${held.length ? `<h2 style="font-size:1.6rem;margin-top:36px">À signer par le client (${held.length})</h2><p class="muted" style="margin-top:-6px">Préparés par le cabinet. Si le client ne veut pas signer sur le site, recueillez sa signature en jeu et attestez-la ici.</p>${tbl(held, 'Aucun.')}` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:36px"><h2 style="font-size:1.6rem;margin:0">En attente de signature (${wait.length})</h2>${wait.some(c => c.has_discord) ? '<button class="btn btn-sm" id="remind-all">Relancer tous les salariés sur Discord</button>' : ''}</div><p class="muted" style="margin-top:-6px">Le salarié n’a pas encore signé : renvoyez-lui le contrat ou son lien.</p>${tbl(wait, 'Aucun.')}
      <p class="muted" style="margin-top:36px">Les documents signés et validés (${nValid}) ne sont plus listés ici : retrouvez-les dans <a href="#archives" data-go-archives>Archives documentaires</a>.</p>`;
    const qi = $('#ct-q', p); let qt;
    qi.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { f.q = qi.value.trim(); loaders.contrats().then(() => { const x = $('#ct-q', panel('contrats')); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }); }, 250); };
    $$('[data-ctk]', p).forEach(b => b.onclick = () => { f.kind = b.dataset.ctk; loaders.contrats(); });
    $('#new-conv', p).onclick = async () => { if (await conventionModal()) loaders.contrats(); };
    // Modifier avant la signature de l'entreprise ou du client : conventions ici, autres actes dans le formulaire de rédaction
    $$('[data-modify]', p).forEach(b => b.onclick = async () => {
      const k = b.dataset.kind;
      if (k === 'convention' || k === 'convention_particulier') { try { const { editConvention } = await import('./convention.mjs'); if (await editConvention(+b.dataset.modify)) loaders.contrats(); } catch (e) { toast(e.message, 'error'); } return; }
      location.href = `/espace-client.html?modifier=${b.dataset.modify}&type=${k}#contrats`;
    });
    $('#new-conv-p', p).onclick = async () => { if (await conventionParticulierModal()) loaders.contrats(); };
    $$('[data-validate]', p).forEach(b => b.onclick = async () => {
      const k = contracts.find(x => x.id === +b.dataset.validate);
      if (!await confirmModal(`Valider ${k.ref} ?`, `Vous validez pour le cabinet ${k.type_label}${k.employee_name ? ` de ${k.employee_name}` : ''} chez ${k.company}. La version définitive est envoyée aux parties.`, { confirm: 'Valider' })) return;
      try { await api(`/admin/contracts/${k.id}/validate`, { method: 'POST' }); toast('Contrat validé.'); loaders.contrats(); } catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-send]', p).forEach(b => b.onclick = async () => { if (await sendToEmployee(contracts.find(x => x.id === +b.dataset.send))) loaders.contrats(); });
    $$('[data-share]', p).forEach(b => b.onclick = async () => { try { await api(`/contracts/${b.dataset.share}/share-company`, { method: 'POST' }); toast('Document envoyé dans le salon de l’entreprise.'); } catch (e) { toast(e.message, 'error'); } });
    const ra = $('#remind-all', p);
    if (ra) ra.onclick = async () => {
      ra.disabled = true;
      try {
        const r = await api('/lawyer/contracts/remind-all', { method: 'POST' });
        toast(`${r.sent} rappel${r.sent > 1 ? 's' : ''} envoyé${r.sent > 1 ? 's' : ''} en message privé.${r.failed.length ? ` ${r.failed.length} échec${r.failed.length > 1 ? 's' : ''} : ${r.failed.map(f => `${f.name} (${f.reason})`).join(' ; ')}` : ''}${r.without_discord ? ` ${r.without_discord} sans identifiant Discord : copiez leur lien.` : ''}`, r.failed.length ? 'error' : undefined);
      } catch (e) { toast(e.message, 'error'); }
      ra.disabled = false;
    };
    $$('[data-off]', p).forEach(b => b.onclick = async () => {
      if (await offlineSign(contracts.find(x => x.id === +b.dataset.off), b.dataset.party)) loaders.contrats();
    });
    $$('[data-link]', p).forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.link); toast('Lien copié : envoyez-le au salarié.'); } catch { prompt('Lien de signature :', b.dataset.link); } });
  },
  // Paiements du service documentaire : vérifier la preuve, valider ou refuser avec un motif
  async paiements() {
    const p = panel('paiements');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { payments, methods } = await api('/lawyer/payments');
    setPayCount(payments.filter(x => ['attente', 'infos'].includes(x.status)).length);
    const f = { status: '', q: '' };
    p.innerHTML = `<p class="muted" style="margin-top:0;max-width:70ch">Les clients déclarent ici le paiement de leur abonnement au service de rédaction, avec une capture en preuve. Vérifiez le montant et le destinataire sur la capture : la validation ouvre aussitôt la rédaction des contrats. Un refus doit être motivé, le client reçoit le motif.</p>
      <div class="toolbar"><select class="input" name="status" aria-label="Statut" style="width:auto"><option value="">Tous</option><option value="attente">En attente</option><option value="infos">Informations demandées</option><option value="valide">Validés</option><option value="refuse">Refusés</option><option value="">Tous</option></select>
        <input class="input search" type="search" name="q" placeholder="Rechercher : client, entreprise, référence" aria-label="Rechercher un paiement"></div>
      <div id="pay-list"></div>`;
    const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const draw = () => {
      const shown = payments.filter(x => (!f.status || x.status === f.status) && norm([x.user_name, x.company, x.reference, x.items_label].join(' ')).includes(norm(f.q)));
      $('#pay-list', p).innerHTML = shown.length ? shown.map(x => `<div class="card pay-card">
        ${x.manual ? '<div class="pay-proof" style="display:grid;place-items:center;cursor:default;font-size:.82rem;color:var(--muted);text-align:center;padding:10px">Enregistré par l’administration</div>' : `<button class="pay-proof" data-proof="${x.id}" title="Agrandir la preuve"><img src="/api/payments/${x.id}/proof" alt="Preuve du paiement de ${esc(x.user_name)}" loading="lazy"></button>`}
        <div class="pay-body">
          <div class="card-head" style="margin-bottom:8px"><h3 style="margin:0">${money(x.amount)} <span class="muted" style="font:400 .95rem var(--sans)">· ${esc(x.items_label)} · ${esc(x.period_label)}</span></h3><span class="pill ${PAY_PILL[x.status]}">${esc(x.status_label)}</span></div>
          <p style="margin:0 0 4px"><b>${esc(x.user_name)}</b>${x.company ? ` · ${esc(x.company)}` : ''}</p>
          <p class="muted" style="margin:0;font-size:.88rem">${esc(methods[x.method] || x.method)}${x.reference ? ` · réf. ${esc(x.reference)}` : ''} · déclaré le ${fmtDateTime(x.created_at)}</p>
          ${(x.exchanges || []).map(m => `<p style="margin:6px 0 0;font-size:.88rem"><b>${esc(m.from === 'cabinet' ? m.by : `${x.user_name} (client)`)} :</b> ${esc(m.text)}</p>`).join('')}
          ${x.status === 'infos' ? '<p class="cf-note" style="margin:8px 0 0">En attente de la réponse du client.</p>' : ''}
          ${(x.corrections || []).map(k => `<p class="muted" style="margin:6px 0 0;font-size:.85rem">Corrigé par ${esc(k.by)} le ${fmtDateTime(k.at)} : ${esc(methods[k.from.method] || k.from.method)} ${dollars(k.from.amount)} → ${esc(methods[k.to.method] || k.to.method)} ${dollars(k.to.amount)} — <i>${esc(k.motif)}</i></p>`).join('')}
          ${!['attente', 'infos'].includes(x.status) ? `<p class="muted" style="margin:8px 0 0;font-size:.88rem">${x.status === 'valide' ? 'Validé' : 'Refusé'} par ${esc(x.decided_by)} le ${fmtDateTime(x.decided_at)}${x.reason ? ` — <i>${esc(x.reason)}</i>` : ''}</p>${x.status === 'valide' && me.role >= 2 ? `<button class="btn btn-quiet btn-sm" style="margin-top:8px" data-fix="${x.id}">Corriger le règlement…</button>` : ''}`
            : `<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn btn-sm" data-ok="${x.id}">Valider le paiement</button><button class="btn btn-quiet btn-sm" data-ask="${x.id}">Demander des informations…</button><button class="btn btn-quiet btn-sm" data-no="${x.id}">Refuser…</button></div>`}
        </div></div>`).join('') : '<div class="empty"><h3>Aucun paiement</h3><p>Les paiements déclarés par les clients apparaissent ici.</p></div>';
      $$('[data-proof]', p).forEach(b => b.onclick = () => zoom(`/api/payments/${b.dataset.proof}/proof`));
      $$('[data-ok]', p).forEach(b => b.onclick = async () => {
        const x = payments.find(y => y.id === +b.dataset.ok);
        if (!await confirmModal(`Valider ${money(x.amount)} ?`, `${x.user_name} : ${x.items_label}, ${x.period_label}. La rédaction de contrats s’ouvre aussitôt pour ce client.`, { confirm: 'Valider le paiement' })) return;
        try { await api(`/lawyer/payments/${x.id}/decide`, { method: 'POST', body: { decision: 'valide' } }); toast('Paiement validé.'); loaders.paiements(); } catch (e) { toast(e.message, 'error'); }
      });
      $$('[data-fix]', p).forEach(b => b.onclick = async () => {
        const x = payments.find(y => y.id === +b.dataset.fix);
        const r = await modal({ title: `Corriger le règlement — ${x.company || x.user_name}`, confirm: 'Enregistrer la correction',
          body: `<p class="muted" style="margin:0 0 10px">Actuellement : ${esc(methods[x.method] || x.method)}, ${dollars(x.amount)}. L’ancienne valeur reste dans l’historique ; la recette compte dans la semaine de la validation (${fmtDateTime(x.decided_at)}).</p>
            <div class="field"><label for="fx-m">Règlement</label><select class="input" id="fx-m" name="method">${Object.entries(methods).map(([k, l]) => `<option value="${k}" ${k === (x.method === 'offert' ? 'especes' : x.method) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
            <div class="field"><label for="fx-a">Montant encaissé ($)</label><input class="input" id="fx-a" name="amount" inputmode="numeric" value="${x.amount || ''}" placeholder="705000"></div>
            <div class="field"><label for="fx-r">Référence (facultatif)</label><input class="input" id="fx-r" name="reference" maxlength="120" value="${esc(x.reference || '')}"></div>
            <div class="field"><label for="fx-w">Motif</label><input class="input" id="fx-w" name="motif" required minlength="5" maxlength="300" placeholder="Saisi « offert » par erreur : payé en espèces"></div>`,
          onSubmit: d => api(`/lawyer/payments/${x.id}/correct`, { method: 'POST', body: d }) });
        if (r) { toast(r.closed_week ? 'Correction enregistrée. Attention : la semaine de ce paiement est déjà clôturée, ses chiffres figés ne changent pas.' : `Règlement corrigé : ${dollars(r.amount)} comptés dans la comptabilité.`); loaders.paiements(); }
      });
      $$('[data-ask]', p).forEach(b => b.onclick = async () => {
        const x = payments.find(y => y.id === +b.dataset.ask);
        const r = await modal({ title: `Demander des informations à ${x.user_name}`, confirm: 'Envoyer la demande',
          body: `<div class="field"><label for="pay-q">Votre question (envoyée au client sur Discord et dans son espace)</label><textarea class="input" id="pay-q" name="reason" required minlength="5" maxlength="500" rows="3" placeholder="Ex. : la capture ne montre pas le montant, merci d’en joindre une lisible."></textarea></div>`,
          onSubmit: d => api(`/lawyer/payments/${x.id}/decide`, { method: 'POST', body: { decision: 'infos', reason: d.reason } }) });
        if (r) { toast('Demande envoyée au client.'); loaders.paiements(); }
      });
      $$('[data-no]', p).forEach(b => b.onclick = async () => {
        const x = payments.find(y => y.id === +b.dataset.no);
        const r = await modal({ title: `Refuser le paiement de ${x.user_name}`, confirm: 'Refuser le paiement', danger: true,
          body: `<div class="field"><label for="pay-r">Motif du refus (envoyé au client)</label><textarea class="input" id="pay-r" name="reason" required minlength="5" maxlength="500" rows="3" placeholder="Ex. : la capture ne montre ni le montant ni le destinataire."></textarea></div>`,
          onSubmit: d => api(`/lawyer/payments/${x.id}/decide`, { method: 'POST', body: { decision: 'refuse', reason: d.reason } }) });
        if (r) { toast('Paiement refusé, le client est prévenu.'); loaders.paiements(); }
      });
    };
    $$('.toolbar [name]', p).forEach(el => el.addEventListener(el.type === 'search' ? 'input' : 'change', () => { f[el.name] = el.value; draw(); }));
    draw();
  },
  async portefeuille() {
    const p = panel('portefeuille');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { clients } = await api('/lawyer/portfolio');
    const open = clients.reduce((n, c) => n + c.cases_open, 0);
    p.innerHTML = `
      <div class="kpi-cards">${kpiCard('users', clients.length, clients.length > 1 ? 'Clients suivis' : 'Client suivi', true)}${kpiCard('folder', open, 'Dossiers ouverts')}</div>
      <p class="muted" style="max-width:70ch">Vos clients restent avec vous : leurs nouveaux dossiers vous sont confiés automatiquement et ils ne peuvent prendre rendez-vous qu’avec vous. Seule l’administration peut transférer un client à un autre avocat.</p>
      ${clients.length ? clients.map(c => `<div class="portfolio-client">
        <div class="head"><div><h3>${esc(c.name)}</h3><span class="muted" style="font-size:.85rem">@${esc(c.username)}${c.phone ? ` · 📞 <a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>` : ' · numéro non renseigné'}</span>
          <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn btn-ghost btn-sm" data-fiche-client="${c.id}">Fiche client</button><button type="button" class="btn btn-ghost btn-sm" data-nc-client="${c.id}">Ouvrir un dossier</button></div></div>
          <div class="muted" style="font-size:.88rem;text-align:right">${c.cases_open} dossier${c.cases_open > 1 ? 's' : ''} ouvert${c.cases_open > 1 ? 's' : ''} · ${c.cases_total} au total<br>${c.next_appointment ? `Prochain RDV : ${esc(fmtDay(c.next_appointment.slice(0, 10)))} à ${esc(c.next_appointment.slice(11))}` : 'Aucun rendez-vous prévu'}</div></div>
        ${c.cases.length ? `<ul>${c.cases.map(k => `<li><a class="num" href="/dossier.html?n=${encodeURIComponent(k.number)}">${esc(k.number)}</a><span style="flex:1;min-width:140px">${esc(k.title)}</span>${statusPill(k.status)}</li>`).join('')}</ul>` : ''}
      </div>`).join('') : '<div class="empty"><h3>Aucun client pour le moment</h3><p>Un citoyen rejoint votre portefeuille à son premier rendez-vous avec vous ou à la première attribution d’un de ses dossiers.</p></div>'}`;
  },

  async dossiers() {
    const p = panel('dossiers');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const [{ cases }, { profile }] = await Promise.all([api('/lawyer/cases'), api('/lawyer/profile')]);
    const pending = cases.filter(c => c.lawyer_accepted === null);
    const active = cases.filter(c => c.lawyer_accepted !== null);
    const suivis = active.filter(c => c.category === 'contrat'), affaires = active.filter(c => c.category !== 'contrat');
    p.innerHTML = `
      <div class="kpi-cards">
        ${kpiCard('inbox', pending.length, 'À accepter', true)}
        ${kpiCard('folder', affaires.length, 'Affaires en cours')}
        ${kpiCard('briefcase', suivis.length, 'Contrats de suivi')}
        ${kpiCard('clock', active.filter(c => c.status === 'attente_docs').length, 'En attente de documents')}
        ${kpiCard('check', profile.closed, 'Dossiers clôturés')}
      </div>
      <div class="card-head" style="margin:6px 0 18px"><p class="muted" style="margin:0">Un client vous expose son affaire en jeu ? Ouvrez son dossier vous-même, il est prévenu sur Discord.</p><button class="btn btn-sm" id="nc-open">Ouvrir un dossier</button><button class="btn btn-ghost btn-sm" id="pb-open" title="Défense rémunérée par le DOJ, sans client">Pro bono (DOJ)</button></div>
      ${pending.length ? `<h2 style="font-size:1.6rem">Nouvelles attributions</h2><p class="muted">Ouvrez le dossier pour accepter ou refuser la prise en charge.</p>${table(pending)}<div style="height:40px"></div>` : ''}
      <h2 style="font-size:1.6rem">Affaires en cours</h2>
      ${affaires.length ? table(affaires) : '<div class="empty"><h3>Aucune affaire en cours</h3><p>Les dossiers qui vous sont attribués apparaissent ici.</p></div>'}
      ${suivis.length ? `<h2 style="font-size:1.6rem;margin-top:40px">Contrats de suivi</h2><p class="muted" style="margin-top:-6px">Entreprises clientes accompagnées en continu (contrats, documents) : ces dossiers restent ouverts.</p>${table(suivis)}` : ''}`;
    $('#pb-open', p).onclick = () => proBonoModal();
    $('#nc-open', p).onclick = async () => { const r = await newCaseModal(); if (r?.case) location.href = `/dossier.html?n=${r.case.number}`; };
  },

  async calendrier() {
    const p = panel('calendrier');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { appointments } = await api('/lawyer/appointments');
    const today = new Date().toISOString().slice(0, 10);
    const LIVE = ['confirme', 'convocation', 'report_demande'];
    const upcoming = appointments.filter(a => LIVE.includes(a.status) && a.date >= today);
    const pending = appointments.filter(a => a.status === 'report_demande');
    const past = appointments.filter(a => !(LIVE.includes(a.status) && a.date >= today)).reverse().slice(0, 30);
    const isPast = a => !(LIVE.includes(a.status) && a.date >= today);
    const byDay = upcoming.reduce((m, a) => ((m[a.date] ||= []).push(a), m), {});
    const row = (a, actions) => `<div class="appt"><div class="t">${esc(a.time)}</div>
      <div class="w"><b>${esc(a.client_name)}</b>${a.case_number ? ` · <a href="/dossier.html?n=${a.case_number}">${esc(a.case_number)}</a>` : ''}<small>${(a.domains || [a.domain]).map(domainName).map(esc).join(' + ')}${a.service ? ` · ${esc(a.service)}` : ''} — ${esc(a.reason)}${placeOf(a) ? ` · 📍 ${esc(placeOf(a))}` : ''}${a.status === 'report_demande' && a.report ? `<br>🔁 Report demandé : « ${esc(a.report.motif || '')} »${a.report.date ? ` · propose le ${esc(fmtDay(a.report.date))} à ${esc(a.report.time)}` : a.report.text ? ` · ${esc(a.report.text)}` : ''}` : ''}${a.status === 'refuse' && a.response ? `<br>Motif du refus : ${esc(a.response)}` : ''}</small></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${a.kind === 'convocation' ? `<a class="btn btn-quiet btn-sm" href="/api/appointments/${a.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-quiet btn-sm" data-print-gta="A${a.id}">Impression GTA</button>` : ''}${actions && a.status !== 'confirme' ? rdvPill(a.status) : ''}${actions && a.status === 'confirme' ? `<button class="btn btn-ghost btn-sm" data-done="${a.id}">Terminé</button>` : ''}${actions && !isPast(a) ? `<button class="btn ${a.status === 'report_demande' ? '' : 'btn-ghost '}btn-sm" data-resched="${a.id}">${a.status === 'report_demande' ? 'Répondre au report' : 'Reporter'}</button>` : ''}${actions && !isPast(a) ? `<button class="btn btn-quiet btn-sm" data-cancel="${a.id}">Annuler</button>` : ''}${!actions ? (a.status === 'confirme' ? '<span class="pill s-confirme">Non clôturé</span>' : rdvPill(a.status)) : ''}${isPast(a) ? `<button class="btn btn-quiet btn-sm" data-erase="${a.id}" aria-label="Effacer ce rendez-vous">Effacer</button>` : ''}</div></div>`;
    p.innerHTML = `<div id="ag" class="agenda"></div>
      <div class="grid-main" style="margin-top:40px"><div>
        <h2 style="font-size:1.6rem">Mes rendez-vous et convocations à venir</h2>
        ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<div class="agenda-day"><h4>${esc(fmtDay(d))}</h4>${list.map(a => row(a, true)).join('')}</div>`).join('') : '<p class="muted">Aucun rendez-vous à venir.</p>'}
        <div class="card-head" style="margin-top:40px;align-items:center"><h2 style="font-size:1.6rem;margin:0">Passés</h2>${past.length ? '<button class="btn btn-quiet btn-sm" id="erase-all">Tout effacer</button>' : ''}</div>${past.length ? past.map(a => `<div style="opacity:.75">${row(a, a.status === 'confirme')}</div>`).join('') : '<p class="muted">Aucun.</p>'}
      </div>
      <aside class="card"><h3>Convoquer un client</h3><p class="muted">Choisissez le client, la date, l’heure et le lieu : il accepte, refuse ou demande un report, sur le site ou avec les boutons Discord. Vous pouvez reporter à tout moment.</p><button class="btn btn-sm" id="cv-new">Convoquer un client</button>${pending.length ? `<p class="cf-note" style="margin:14px 0 0">${pending.length} demande${pending.length > 1 ? 's' : ''} de report à traiter.</p>` : ''}</aside></div>`;
    renderAgenda($('#ag', p));
    $('#cv-new', p).onclick = async () => { if (await convocationModal()) loaders.calendrier(); };
    $$('[data-resched]', p).forEach(b => b.onclick = () => rescheduleModal(appointments.find(x => x.id === +b.dataset.resched)));
    if (!window.__rdvHook) { window.__rdvHook = true; document.addEventListener('rdv:changed', () => { if (location.hash === '#calendrier') loaders.calendrier(); }); }
    $$('[data-done]', p).forEach(b => b.onclick = async () => { try { await api(`/appointments/${b.dataset.done}/complete`, { method: 'POST' }); toast('Rendez-vous marqué comme terminé.'); loaders.calendrier(); } catch (e) { toast(e.message, 'error'); } });
    const erase = async ids => { for (const id of ids) await api(`/appointments/${id}`, { method: 'DELETE' }); };
    $$('[data-erase]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Effacer ce rendez-vous ?', 'Il disparaît de votre calendrier et de l’historique du site. Cette action est définitive.', { confirm: 'Effacer', cancel: 'Garder', danger: true })) return;
      try { await erase([b.dataset.erase]); toast('Rendez-vous effacé.'); loaders.calendrier(); } catch (e) { toast(e.message, 'error'); }
    });
    $('#erase-all', p)?.addEventListener('click', async () => {
      if (!await confirmModal(`Effacer les ${past.length} rendez-vous passés ?`, 'Ils disparaissent de votre calendrier et de l’historique du site. Les rendez-vous à venir sont conservés.', { confirm: 'Tout effacer', cancel: 'Garder', danger: true })) return;
      try { await erase(past.map(a => a.id)); toast('Rendez-vous passés effacés.'); loaders.calendrier(); } catch (e) { toast(e.message, 'error'); loaders.calendrier(); }
    });
    $$('[data-cancel]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Annuler ce rendez-vous ?', 'Le client sera prévenu sur Discord.', { confirm: 'Annuler le rendez-vous', cancel: 'Garder', danger: true })) return;
      try { await api(`/appointments/${b.dataset.cancel}/cancel`, { method: 'POST' }); toast('Rendez-vous annulé.'); loaders.calendrier(); } catch (e) { toast(e.message, 'error'); }
    });
  },

  async historique() {
    const p = panel('historique');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { cases } = await api('/lawyer/cases?history=1');
    p.innerHTML = cases.length ? table(cases) : '<div class="empty"><h3>Aucun dossier clôturé</h3></div>';
  },

  async disponibilites() {
    const p = panel('disponibilites');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { availability, profile } = await api('/lawyer/profile');
    const rows = availability.length ? availability : [];
    const rowHtml = r => `<div class="avail-row">
      <select class="input" name="weekday" aria-label="Jour">${WEEKDAYS.map((w, i) => `<option value="${i}" ${+r.weekday === i ? 'selected' : ''}>${w}</option>`).join('')}</select>
      <input class="input" type="time" name="start" value="${r.start}" aria-label="Début">
      <input class="input" type="time" name="end" value="${r.end}" aria-label="Fin">
      <select class="input" name="slot_minutes" aria-label="Durée d'un créneau">${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${+r.slot_minutes === m ? 'selected' : ''}>${m} min</option>`).join('')}</select>
      <button type="button" class="btn btn-quiet btn-sm" data-del aria-label="Supprimer cette plage">×</button></div>`;
    p.innerHTML = `<div class="grid-main"><form class="card" id="avail-form">
        <div class="card-head"><h2>Plages de réception</h2><button type="button" class="btn btn-ghost btn-sm" id="add-row">Ajouter une plage</button></div>
        <p class="muted">Les citoyens réservent dans ces plages, découpées en créneaux. Un créneau réservé n'est plus proposé.</p>
        <div class="avail-grid" id="avail-rows">${rows.map(rowHtml).join('') || ''}</div>
        <p class="muted" id="avail-empty" ${rows.length ? 'hidden' : ''}>Aucune plage : vous n'apparaissez pas dans la prise de rendez-vous.</p>
        <label class="check" style="margin:20px 0"><input type="checkbox" id="accepts" ${profile.accepts_appointments ? 'checked' : ''}> J'accepte les rendez-vous en ligne</label>
        <button class="btn" type="submit">Enregistrer les disponibilités</button></form>
      <aside class="card"><h3>Exemple</h3><p class="muted">Mardi, 19:00 à 22:00, créneaux de 30 min : six rendez-vous possibles. Les heures sont celles du cabinet.</p></aside></div>`;
    const box = $('#avail-rows');
    $('#add-row').onclick = () => { box.insertAdjacentHTML('beforeend', rowHtml({ weekday: 1, start: '19:00', end: '22:00', slot_minutes: 30 })); $('#avail-empty').hidden = true; };
    box.onclick = e => { if (e.target.closest('[data-del]')) e.target.closest('.avail-row').remove(); };
    $('#avail-form').onsubmit = async e => {
      e.preventDefault();
      const slots = $$('.avail-row', box).map(r => ({ weekday: +$('[name=weekday]', r).value, start: $('[name=start]', r).value, end: $('[name=end]', r).value, slot_minutes: +$('[name=slot_minutes]', r).value }));
      await withLoading($('button[type=submit]', e.target), async () => {
        try {
          await api('/lawyer/availability', { method: 'PUT', body: { slots } });
          const prof = (await api('/lawyer/profile')).profile;
          await api('/lawyer/profile', { method: 'PUT', body: { ...prof, photo: undefined, accepts_appointments: $('#accepts').checked } });
          toast('Disponibilités enregistrées.');
        } catch (err) { toast(err.message, 'error'); }
      });
    };
  },

  async fiche() {
    const p = panel('fiche');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { profile: l } = await api('/lawyer/profile');
    p.innerHTML = `<div class="grid-main"><form class="card" id="fiche-form" novalidate>
        <h2>Fiche professionnelle</h2>
        <p class="muted">Affichée sur les pages Accueil, Équipe et Prise de rendez-vous.</p>
        ${lawyerFields(l)}
        <div style="margin-top:22px"><button class="btn" type="submit">Enregistrer ma fiche</button></div></form>
      <aside class="card"><h3>Statistiques</h3>
        <div class="kpi-cards" style="grid-template-columns:1fr;margin:12px 0 0">${kpiCard('folder', l.active, 'Dossiers en cours')}${kpiCard('check', l.closed, 'Dossiers traités', true)}</div>
        <p class="muted" style="margin-top:16px">Rendez-vous en ligne : ${l.accepts_appointments ? 'ouverts' : 'fermés'} (onglet Disponibilités).</p></aside></div>`;
    const form = $('#fiche-form');
    const photo = bindPhoto(form);
    form.onsubmit = async e => {
      e.preventDefault();
      await withLoading($('button[type=submit]', form), async () => {
        try {
          await api('/lawyer/profile', { method: 'PUT', body: { ...readLawyerForm(form, photo), accepts_appointments: l.accepts_appointments } });
          toast('Fiche enregistrée.'); loaders.fiche();
        } catch (err) { toast(err.message, 'error'); }
      });
    };
  }
};

document.addEventListener('click', e => { const b = e.target.closest?.('[data-nc-client]'); if (b) newCaseModal({ clientId: +b.dataset.ncClient }).then(r => { if (r?.case) location.href = `/dossier.html?n=${r.case.number}`; }); });

// Pro bono : saisie rapide de la rémunération versée par le DOJ (aucun client à indiquer), écrite aussitôt en comptabilité
async function proBonoModal() {
  const { default_amount, entries } = await api('/lawyer/pro-bono');
  const list = () => entries.length ? `<p class="label" style="margin:6px 0 4px">Dernières saisies</p><ul class="list-plain fee-list">${entries.map(f => `<li><span><b>${dollars(f.amount)}</b> · ${esc(f.label.replace(/^Pro bono — rémunération DOJ( · )?/, '') || 'Pro bono')}<br><span class="muted" style="font-size:.8rem">${fmtDate(f.at)} · ${esc(f.lawyer_name)}</span></span>${f.mine || me.role >= 2 ? `<button type="button" class="btn btn-quiet btn-sm" data-pb-del="${f.id}">Annuler</button>` : ''}</li>`).join('')}</ul>` : '';
  const r = await modal({ title: 'Pro bono — rémunération DOJ', confirm: 'Encaisser',
    body: `<div class="form" style="gap:14px">
      <p class="muted" style="margin:0">Défense pro bono payée par le DOJ : pas de client à indiquer. Le montant est enregistré tout de suite dans la comptabilité de la semaine, à votre nom (commission habituelle sur les honoraires).</p>
      <div class="field"><label for="pb-a">Montant reçu ($)</label><input class="input" id="pb-a" name="amount" data-money inputmode="numeric" value="${fmtDots(default_amount)}" required></div>
      <div class="field"><label for="pb-d">Date du paiement</label><input class="input" type="date" id="pb-d" name="date" value="${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })}" max="${new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })}" required></div>
      <div class="field"><label for="pb-l">Objet (facultatif)</label><input class="input" id="pb-l" name="label" maxlength="100" placeholder="Ex. : audience du 31/12, commis d’office"></div>
      <div id="pb-list">${list()}</div></div>`,
    onOpen: d => {
      bindMoney(d); $('#pb-a', d).select();
      d.addEventListener('click', async e => { const b = e.target.closest('[data-pb-del]'); if (!b) return;
        try { await api(`/lawyer/pro-bono/${b.dataset.pbDel}`, { method: 'DELETE' }); entries.splice(entries.findIndex(x => x.id === +b.dataset.pbDel), 1); $('#pb-list', d).innerHTML = list(); toast('Saisie annulée.'); } catch (ex) { toast(ex.message, 'error'); } });
    },
    onSubmit: d => api('/lawyer/pro-bono', { method: 'POST', body: { amount: String(d.amount).replace(/\D/g, ''), label: d.label, date: d.date } }) });
  if (r?.fee) toast(`Pro bono : ${dollars(r.fee.amount)} enregistrés dans la comptabilité.`);
}
