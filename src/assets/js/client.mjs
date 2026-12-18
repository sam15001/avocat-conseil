import './print-gta.mjs';
// Espace client (citoyen)
import './fiche.mjs';
import { respondModal, rdvPill, placeOf } from './convocation.mjs';
import { api, $, $$, esc, toast, tabs, requireRole, avatar, roleName, statusPill, domainName, fmtDate, fmtDay, withLoading, confirmModal, dropzone, uploadFiles, dashShell, discordBadge, kpiCard, firstName, fmtShort, ICONS , loadServices, groupServices } from './app.mjs';
import { DOMAINS, DOMAIN_BY_SLUG, OTHER_SERVICE, fmtPrice, categoryPill } from './domains.mjs';
import { contractsPanel } from './contrats.mjs';
import { profileModal } from './profile.mjs';
import { archivesPanel } from './doc-archives.mjs';

const app = $('#app');
let preDomain = null;
const me = await requireRole(0, app);
// Représentant d'une entreprise : ses dossiers, reconnus grâce à son compte Discord
const companyData = me ? await api('/company/dossiers').catch(() => ({ companies: [] })) : { companies: [] };
if (me) render();

function render() {
  const params = new URLSearchParams(location.search);
  app.innerHTML = dashShell({
    label: 'Espace client',
    title: `Bonjour ${esc(firstName(me))},`,
    sub: `Voici un aperçu de votre espace client. <button type="button" class="btn btn-quiet btn-sm" data-goto-tab="profil" id="edit-name">Modifier mon nom</button>`,
    actions: `${discordBadge()}<button class="btn" data-goto="nouvelle">Nouvelle demande${ICONS.plus}</button>`,
    nav: [
      { key: 'tableau', icon: 'home', label: 'Mon espace' },
      { key: 'dossiers', icon: 'folder', label: 'Mes dossiers' },
      ...(companyData.companies.length ? [{ key: 'entreprise', icon: 'building', label: companyData.companies.length === 1 ? companyData.companies[0].name : 'Mes entreprises' }] : []),
      { key: 'nouvelle', icon: 'plusCircle', label: 'Nouvelle demande' },
      { key: 'rendez-vous', icon: 'calendar', label: 'Mes rendez-vous' },
      { key: 'contrats', icon: 'pen', label: 'Contrats' },
      { key: 'archives', icon: 'archive', label: 'Archives documentaires' },
      { key: 'profil', icon: 'user', label: 'Mon profil' },
      { sep: true },
      { href: '/contact.html', icon: 'mail', label: 'Nous contacter' },
      ...(me.role >= 1 ? [{ href: '/espace-avocat.html', icon: 'scales', label: 'Espace avocat' }] : []),
      ...(me.role >= 2 ? [{ href: '/administration.html', icon: 'settings', label: 'Administration' }] : [])
    ]
  });
  preDomain = params.get('nouvelle');
  if (preDomain) history.replaceState(null, '', location.pathname + '#nouvelle');
  const show = tabs(app, name => loaders[name]?.());
  $$('[data-goto]').forEach(b => b.onclick = () => show(b.dataset.goto));
  app.addEventListener('click', e => { const g = e.target.closest('[data-goto-tab]'); if (g) { e.preventDefault(); show(g.dataset.gotoTab); } });
}

const panel = n => $(`[data-panel="${n}"]`);
const caseRow = c => `<tr class="clickable" data-href="/dossier.html?n=${encodeURIComponent(c.number)}">
  <td data-label="Dossier"><a class="num" href="/dossier.html?n=${encodeURIComponent(c.number)}">${esc(c.number)}</a></td>
  <td data-label="Objet">${esc(c.title)} ${categoryPill(c.category)}${c.client_kind === 'entreprise' ? `<br><span class="muted" style="font-size:.82rem">${esc(c.company)}</span>` : ''}</td>
  <td data-label="Domaine">${esc(domainName(c.domain))}</td>
  <td data-label="Avocat">${esc(c.lawyer_name || '—')}</td>
  <td data-label="Statut">${statusPill(c.status)}</td>
  <td data-label="Mise à jour">${fmtDate(c.updated_at)}</td></tr>`;
const compactTable = list => `<div class="table-wrap"><table class="data stack"><thead><tr><th>N° dossier</th><th>Domaine</th><th>Statut</th><th>Mise à jour</th></tr></thead><tbody>${list.map(c => `<tr class="clickable" data-href="/dossier.html?n=${encodeURIComponent(c.number)}">
  <td data-label="Dossier"><a class="num" href="/dossier.html?n=${encodeURIComponent(c.number)}">${esc(c.number)}</a></td><td data-label="Domaine">${esc(domainName(c.domain))}</td>
  <td data-label="Statut">${statusPill(c.status)}</td><td data-label="Mise à jour" class="nowrap">${fmtShort(c.updated_at)}</td></tr>`).join('')}</tbody></table></div>`;
const caseTable = list => `<div class="table-wrap"><table class="data stack"><thead><tr><th>Dossier</th><th>Objet</th><th>Domaine</th><th>Avocat</th><th>Statut</th><th>Mise à jour</th></tr></thead><tbody>${list.map(caseRow).join('')}</tbody></table></div>`;
document.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a,button')) location.href = tr.dataset.href; });

const loaders = {
  contrats: () => contractsPanel(panel('contrats')),
  async tableau() {
    const p = panel('tableau');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const [{ cases }, { appointments }] = await Promise.all([api('/cases'), api('/appointments')]);
    const open = cases.filter(c => !['cloture', 'refuse'].includes(c.status));
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = appointments.filter(a => a.status === 'confirme' && a.date >= today).reverse();
    const waitingDocs = cases.filter(c => c.status === 'attente_docs');
    p.innerHTML = `
      <div class="kpi-cards">
        ${kpiCard('folder', open.length, open.length > 1 ? 'Dossiers en cours' : 'Dossier en cours', true)}
        ${kpiCard('calendar', upcoming.length, upcoming.length > 1 ? 'Rendez-vous à venir' : 'Rendez-vous à venir')}
        ${kpiCard('check', cases.length - open.length, cases.length - open.length > 1 ? 'Dossiers clôturés' : 'Dossier clôturé')}
      </div>
      ${waitingDocs.length ? `<div class="card" style="border-color:#5b4a2e;margin-bottom:24px"><b>Documents demandés.</b> Votre avocat attend des pièces pour ${waitingDocs.map(c => `<a href="/dossier.html?n=${c.number}">${esc(c.number)}</a>`).join(', ')}. Ajoutez-les depuis la page du dossier.</div>` : ''}
      <div class="grid-main">
        <div class="card"><div class="card-head"><h2>Mes derniers dossiers</h2></div>
          ${cases.length ? compactTable(cases.slice(0, 5)) + `<a class="link-more" href="#dossiers" data-goto-tab="dossiers">Voir tous mes dossiers${ICONS.arrow}</a>` : `<div class="empty"><h3>Aucun dossier pour le moment</h3><p>Exposez votre situation : un numéro de dossier vous sera attribué.</p><button class="btn" data-goto-tab="nouvelle">Déposer une demande</button></div>`}
        </div>
        <div>
        ${me.referent ? `<div class="card"><div class="card-head" style="margin-bottom:10px"><h2>Mon avocat</h2></div>
          <p class="ref-badge" style="margin:0 0 6px">${ICONS.scales}${esc(me.referent.name)}</p>
          <p class="muted" style="margin:0;font-size:.9rem">${me.referent.active ? 'Votre avocat référent suit tous vos dossiers et vos rendez-vous.' : "Votre avocat n'exerce plus au cabinet : un nouvel avocat va vous être attribué."}</p></div>` : ''}
        <div class="card"><div class="card-head"><h2>Prochains rendez-vous</h2></div>
          ${upcoming.length ? `<ul class="upnext">${upcoming.slice(0, 4).map(a => `<li><span class="face">${ICONS.calendar}</span><div><span class="when">${esc(fmtDay(a.date))} · ${esc(a.time)}</span><b style="display:block">${esc(a.lawyer_name)}</b><small>${esc(a.reason)}</small></div></li>`).join('')}</ul>` : '<p class="muted">Aucun rendez-vous prévu.</p>'}
          <a class="link-more" href="/rendez-vous.html">Prendre rendez-vous${ICONS.arrow}</a>
        </div></div>
      </div>`;
  },

  async dossiers() {
    const p = panel('dossiers');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { cases } = await api('/cases');
    const open = cases.filter(c => !['cloture', 'refuse'].includes(c.status));
    const closed = cases.filter(c => ['cloture', 'refuse'].includes(c.status));
    p.innerHTML = !cases.length ? `<div class="empty"><h3>Vous n'avez encore déposé aucune demande</h3><button class="btn" data-goto-tab="nouvelle">Déposer une demande</button></div>` : `
      <h2 style="font-size:1.6rem">En cours</h2>${open.length ? caseTable(open) : '<p class="muted">Aucun dossier en cours.</p>'}
      <h2 style="font-size:1.6rem;margin-top:48px">Historique</h2>${closed.length ? caseTable(closed) : '<p class="muted">Aucun dossier clôturé.</p>'}`;
  },

  async entreprise() {
    const p = panel('entreprise');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { companies } = await api('/company/dossiers');
    const D = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`;
    p.innerHTML = companies.map(co => `
      <div class="card co-head"><div><span class="eyebrow">Espace entreprise</span><h2 style="margin:4px 0 6px">${esc(co.name)}</h2>
        <p class="muted" style="margin:0">Vous êtes reconnu comme représentant de ${esc(co.name)} grâce à votre compte Discord. Tous les représentants de l’entreprise voient ces dossiers.${co.channel ? ' Le suivi arrive aussi dans votre salon privé sur le Discord du cabinet.' : ''}</p></div>
        <div class="co-stats"><div><b>${co.open}</b><small>en cours</small></div><div><b>${co.closed}</b><small>clôturé${co.closed > 1 ? 's' : ''}</small></div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm" data-goto-tab="nouvelle">Nouvelle demande pour l’entreprise</button><button class="btn btn-ghost btn-sm" data-goto-tab="archives">Archives documentaires</button><button class="btn btn-ghost btn-sm" data-co-prof="${co.id}">${co.profile?.updated_at ? 'Profil de l’entreprise' : 'Compléter le profil de l’entreprise'}</button></div></div>
      <div class="arch-list" style="margin:22px 0 44px">${co.cases.map(k => `<article class="arch-card">
        <div class="arch-top"><span class="arch-date">${esc(fmtDate(k.updated_at))}</span>${statusPill(k.status)}${categoryPill(k.category)}</div>
        <p class="arch-meta">${[k.domain, k.lawyer ? `avocat : ${k.lawyer}` : 'avocat en cours d’attribution'].filter(Boolean).map(esc).join(' · ')}</p>
        <h3 class="arch-name" style="font-size:1.4rem">${esc(k.title)} <span>${esc(k.number)}</span></h3>
        ${k.archive ? `<p class="arch-meta">${esc(k.archive.outcome)} · ${esc(k.archive.jurisdiction)}</p>
          <div class="arch-foot"><div><small>💵 Amende</small><b>${k.archive.fine ? D(k.archive.fine) : 'Aucune'}</b></div><div><small>🔒 Prison</small><b>${esc(k.archive.prison || 'Aucune')}</b></div></div>` : '<div style="height:18px"></div>'}
        <div class="arch-actions"><span class="muted">${k.mine ? 'Déposé par vous' : 'Dossier de l’entreprise'}${k.archive ? ` · code ${esc(k.archive.code)}` : ''}</span><a class="btn btn-ghost btn-sm" href="/dossier.html?n=${encodeURIComponent(k.number)}">Ouvrir le dossier</a></div>
      </article>`).join('') || '<p class="muted">Aucun dossier pour cette entreprise pour le moment.</p>'}</div>`).join('');
    $$('[data-co-prof]', p).forEach(b => b.onclick = async () => {
      const co = companies.find(x => x.id === +b.dataset.coProf);
      if (await profileModal(co)) { toast('Profil enregistré : vos prochains documents en tiendront compte.'); loaders.entreprise(); }
    });
  },

  async archives() {
    await archivesPanel(panel('archives'));
    // Membre du cabinet dans son espace client : ici, seulement ses propres documents ; tous les clients sont dans l'espace avocat
    if (me.role >= 1) panel('archives').insertAdjacentHTML('afterbegin', '<p class="cf-note" style="margin:0 0 14px">Ici, vous voyez uniquement <b>vos propres</b> documents, comme n’importe quel client. Les archives de tous les clients sont dans <a href="/espace-avocat.html#archives">Espace avocat › Archives documentaires</a>.</p>');
  },

  async nouvelle() {
    const catalog = await loadServices();
    const p = panel('nouvelle');
    if (p.dataset.ready) return;
    p.dataset.ready = '1';
    const pre = preDomain;
    const myCos = companyData.companies || [];
    p.innerHTML = `<div class="grid-main">
      <form class="card form" id="new-case" novalidate>
        <h2 style="margin:0">Déposer une demande juridique</h2>
        <div class="field"><span class="label">Vous consultez pour</span>
          <div class="chips"><label class="chip"><input type="radio" name="client_kind" value="particulier" checked><span>Vous-même (particulier)</span></label>${myCos.length ? myCos.map(c => `<label class="chip"><input type="radio" name="client_kind" value="entreprise" data-co="${esc(c.name)}"><span>${esc(c.name)}</span></label>`).join('') : '<label class="chip"><input type="radio" name="client_kind" value="entreprise"><span>Une entreprise que vous représentez</span></label>'}</div><p class="hint" style="margin:6px 0 0">Pénal, civil ou affaire personnelle : « vous-même ». Au nom de votre société : choisissez l’entreprise.</p></div>
        <div class="field" id="n-company-f" hidden><label for="n-company">Nom de l'entreprise</label><input class="input" id="n-company" name="company" minlength="2" maxlength="120" placeholder="Ex. : Bean Machine"><p class="hint">Les contrats de travail rédigés pour cette entreprise avec /contrat sur Discord seront joints à ce dossier.</p></div>
        <div class="field"><span class="label">Domaine concerné</span>
          <div class="chips">${DOMAINS.map(d => `<label class="chip"><input type="radio" name="domain" value="${d.slug}" ${pre === d.slug ? 'checked' : ''} required><span>${esc(d.name)}</span></label>`).join('')}</div></div>
        <div class="field"><label for="n-service">Prestation</label><select class="input" id="n-service" name="service" disabled><option value="">Choisissez d'abord un domaine</option></select></div>
        <div class="field"><label for="n-title">Objet de la demande</label><input class="input" id="n-title" name="title" required minlength="5" maxlength="140" placeholder="Ex. : Contestation d'une amende pour excès de vitesse"></div>
        <div class="field"><label for="n-desc">Votre situation</label><textarea class="input" id="n-desc" name="description" required minlength="30" maxlength="6000" style="min-height:200px" placeholder="Les faits, les dates, les personnes impliquées, ce que vous attendez du cabinet."></textarea><p class="hint"><span id="n-count">0</span> / 6000 caractères · 30 minimum</p></div>
        <div class="field"><span class="label">Documents et preuves</span><div id="n-files"></div></div>
        <div><button class="btn" type="submit">Envoyer la demande</button></div>
      </form>
      <aside class="card"><h3>Ce qui se passe ensuite</h3>
        ${me.referent?.active ? `<p class="ref-badge">${ICONS.scales}Votre avocat référent : ${esc(me.referent.name)}</p>
        <ol class="muted" style="padding-left:18px;margin:0;line-height:1.7">
          <li>Votre dossier reçoit un numéro.</li>
          <li>Il est confié directement à votre avocat référent, qui connaît déjà votre situation.</li>
          <li>Vous suivez chaque étape ici et sur Discord.</li>
        </ol>` : `<ol class="muted" style="padding-left:18px;margin:0;line-height:1.7">
          <li>Votre dossier reçoit un numéro et le statut « Demande reçue ».</li>
          <li>Le cabinet l'attribue à un avocat du domaine, qui devient votre avocat référent.</li>
          <li>L'avocat accepte le dossier et vous propose un rendez-vous.</li>
          <li>Vous suivez chaque étape ici et sur Discord.</li>
        </ol>`}</aside></div>`;
    const svc = $('#n-service');
    const fillServices = slug => {
      const d = DOMAIN_BY_SLUG[slug];
      svc.disabled = !d;
      svc.innerHTML = d ? `<option value="">Choisir une prestation (facultatif)</option>${groupServices(catalog, d.slug).map(g => `<optgroup label="${esc(g.group)}">${g.items.map(x => `<option value="${esc(x.name)}">${esc(x.name)} — ${esc(fmtPrice(x.price, x.price_unit))}</option>`).join('')}</optgroup>`).join('')}<option>${OTHER_SERVICE}</option>` : '<option value="">Choisissez d\'abord un domaine</option>';
    };
    $$('input[name=domain]').forEach(r => r.onchange = () => fillServices(r.value));
    $$('input[name=client_kind]').forEach(r => r.onchange = () => { const x = $('input[name=client_kind]:checked'), on = x.value === 'entreprise' && !x.dataset.co; if (x.dataset.co) $('#n-company').value = x.dataset.co; else if (x.value === 'entreprise') $('#n-company').value = ''; $('#n-company-f').hidden = !on; $('#n-company').required = on; });
    if (pre && DOMAIN_BY_SLUG[pre]) fillServices(pre);
    const dz = dropzone($('#n-files'));
    const form = $('#new-case'), desc = $('#n-desc');
    desc.oninput = () => $('#n-count').textContent = desc.value.length;
    form.onsubmit = async e => {
      e.preventDefault();
      $$('[aria-invalid]', form).forEach(el => el.removeAttribute('aria-invalid'));
      const data = Object.fromEntries(new FormData(form));
      if (!data.domain) return toast('Choisissez le domaine concerné.', 'error');
      const bad = [$('#n-company'), $('#n-title'), desc].filter(el => !el.checkValidity());
      if (bad.length) { bad.forEach(el => el.setAttribute('aria-invalid', 'true')); bad[0].focus(); return toast(desc.value.length < 30 ? 'Décrivez votre situation en 30 caractères minimum.' : 'Complétez les champs obligatoires.', 'error'); }
      await withLoading($('button[type=submit]', form), async () => {
        try {
          const { case: c } = await api('/cases', { method: 'POST', body: data });
          if (dz.files.length) {
            try { await uploadFiles(c.number, dz.files); }
            catch (err) { toast(`Dossier créé, mais un document n'a pas pu être envoyé : ${err.message}`, 'error'); }
          }
          toast(`Demande enregistrée sous le numéro ${c.number}.`);
          location.href = `/dossier.html?n=${encodeURIComponent(c.number)}&nouveau=1`;
        } catch (err) { toast(err.message, 'error'); }
      });
    };
  },

  async 'rendez-vous'() {
    const p = panel('rendez-vous');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { appointments } = await api('/appointments');
    const today = new Date().toISOString().slice(0, 10);
    const LIVE = ['confirme', 'convocation', 'report_demande'];
    const upcoming = appointments.filter(a => LIVE.includes(a.status) && a.date >= today).reverse();
    const past = appointments.filter(a => !(LIVE.includes(a.status) && a.date >= today));
    const asks = upcoming.filter(a => a.status === 'convocation');
    const acts = a => a.status === 'convocation'
      ? `<button class="btn btn-sm" data-r="accept:${a.id}">Accepter</button><button class="btn btn-ghost btn-sm" data-r="report:${a.id}">Demander un report</button><button class="btn btn-quiet btn-sm" data-r="refuse:${a.id}">Refuser</button>`
      : a.status === 'confirme' ? `<button class="btn btn-ghost btn-sm" data-r="report:${a.id}">Demander un report</button><button class="btn btn-quiet btn-sm" data-cancel="${a.id}">Annuler</button>`
      : `${rdvPill(a.status)}<button class="btn btn-quiet btn-sm" data-cancel="${a.id}">Annuler</button>`;
    const row = (a, live) => `<div class="appt${a.status === 'convocation' ? ' is-ask' : ''}"><div class="t">${esc(a.time)}</div>
      <div class="w"><b>${esc(fmtDay(a.date))}</b> avec ${esc(a.lawyer_name)}${a.case_number ? ` · <a href="/dossier.html?n=${a.case_number}">${esc(a.case_number)}</a>` : ''}${a.kind === 'convocation' ? ' <span class="pill s-attente_docs">Convocation</span>' : ''}
        <small>${placeOf(a) ? `📍 ${esc(placeOf(a))} — ` : ''}${esc(a.reason || '')}${a.status === 'report_demande' ? '<br>Votre demande de report est transmise : votre avocat va vous proposer une autre date.' : ''}</small></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${a.kind === 'convocation' ? `<a class="btn btn-quiet btn-sm" href="/api/appointments/${a.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-quiet btn-sm" data-print-gta="A${a.id}">Impression GTA</button>` : ''}${live ? acts(a) : `<span class="pill ${a.status === 'confirme' ? 's-cloture' : ''}">${{ confirme: 'Passé', annule: 'Annulé', termine: 'Terminé', refuse: 'Refusé' }[a.status] || esc(a.status)}</span>`}</div></div>`;
    p.innerHTML = `${asks.length ? `<div class="cf-note" style="margin:0 0 18px">📨 Vous avez ${asks.length} convocation${asks.length > 1 ? 's' : ''} en attente de réponse : acceptez, demandez un report ou refusez.</div>` : ''}
      <div class="card-head"><h2 style="margin:0;font-size:1.6rem">À venir</h2><a class="btn btn-sm" href="/rendez-vous.html">Nouveau rendez-vous</a></div>
      ${upcoming.length ? upcoming.map(a => row(a, true)).join('') : '<p class="muted">Aucun rendez-vous à venir.</p>'}
      <h2 style="font-size:1.6rem;margin-top:48px">Passés et annulés</h2>
      ${past.length ? past.map(a => row(a, false)).join('') : '<p class="muted">Aucun rendez-vous passé.</p>'}`;
    $$('[data-r]', p).forEach(b => b.onclick = async () => {
      const [action, id] = b.dataset.r.split(':');
      try { if (await respondModal(appointments.find(x => x.id === +id), action)) loaders['rendez-vous'](); } catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-cancel]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Annuler ce rendez-vous ?', "Le créneau sera libéré et l'avocat prévenu.", { confirm: 'Annuler le rendez-vous', cancel: 'Garder', danger: true })) return;
      try { await api(`/appointments/${b.dataset.cancel}/cancel`, { method: 'POST' }); toast('Rendez-vous annulé.'); loaders['rendez-vous'](); }
      catch (e) { toast(e.message, 'error'); }
    });
  },

  profil() {
    const p = panel('profil');
    p.innerHTML = `<div class="grid-2">
      <div class="card"><h2>Compte Discord</h2>
        <div class="who" style="display:flex;gap:16px;align-items:center;margin:20px 0">${avatar(me).replace('<img', '<img style="width:64px;height:64px;border-radius:50%"')}<div><b>${esc(me.name)}</b><div class="muted">@${esc(me.username)}</div><div class="muted" style="font-size:.85rem">ID ${esc(me.discord_id)}</div></div></div>
        <p class="muted">Qualité : <b style="color:var(--paper)">${me.role >= 1 ? esc(roleName(me.role)) : `Particulier${companyData.companies.length ? ` · représentant de ${esc(companyData.companies.map(c => c.name).join(', '))}` : ''}`}</b>.${me.role >= 1 ? ' Déterminé par vos rôles sur le serveur Discord du cabinet.' : ' Le cabinet vous rattache à votre entreprise ; vos affaires personnelles restent à votre nom.'}</p>
        <p class="muted">Avocat référent : <b style="color:var(--paper)">${me.referent ? esc(me.referent.name) : 'pas encore attribué'}</b>.</p>
        <p class="muted">Membre depuis le ${fmtDate(me.created_at)}.</p></div>
      <form class="card form" id="profile-form" novalidate><h2 style="margin:0">Mon nom et mes coordonnées</h2>
        <p class="muted" style="margin:0">Ce nom remplace votre pseudo Discord partout sur le site (dossiers, rendez-vous, notifications). Il est transmis à votre avocat.</p>
        <div class="field"><label for="p-rp">Nom et prénom RP</label><input class="input" id="p-rp" name="rp_name" maxlength="80" placeholder="ex. Michael Castellano" value="${esc(me.rp_name || '')}"></div>
        <div class="field"><label for="p-phone">Téléphone en jeu</label><input class="input" id="p-phone" name="phone" maxlength="30" value="${esc(me.phone || '')}"></div>
        <div><button class="btn" type="submit">Enregistrer</button></div></form></div>
      <div class="card" style="margin-top:22px"><h2 style="margin:0 0 6px">Fiche de renseignement</h2>
        <p class="muted" style="margin:0 0 14px">Vos informations et vos numéros, pour que votre avocat puisse vous joindre rapidement. Elles ne sont visibles que par vous et le cabinet.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-sm" data-fiche-client="me">Ma fiche client</button>${(companyData.companies || []).map(x => `<button type="button" class="btn btn-ghost btn-sm" data-fiche-co="${x.id}">Fiche de ${esc(x.name)}</button>`).join('')}</div></div>`;
    $('#profile-form').onsubmit = async e => {
      e.preventDefault();
      await withLoading($('button', e.target), async () => {
        try {
          const body = Object.fromEntries(new FormData(e.target));
          await api('/me', { method: 'PATCH', body });
          me.rp_name = body.rp_name.trim() || null;
          document.querySelectorAll('.account-name').forEach(n => { n.textContent = me.rp_name || me.name; });
          const h = document.querySelector('.dash-head h1'); if (h) h.textContent = `Bonjour ${firstName(me)},`;
          toast('Profil enregistré. Ce nom est maintenant affiché partout sur le site.');
        }
        catch (err) { toast(err.message, 'error'); }
      });
    };
  }
};
