// Administration du cabinet (responsable juridique et direction)
import './print-gta.mjs';
import './preview.mjs';
import { ficheClientInline, ficheValues, ficheCompany } from './fiche.mjs';
import { api, $, $$, esc, toast, resizeImage, tabs, requireRole, roleName, statusPill, domainName, fmtDate, fmtDateTime, fmtDay, fmtShort, withLoading, modal, confirmModal, dashShell, discordBadge, kpiCard, initials, ICONS, sendToEmployee, dollars, bindMoney, fmtDots } from './app.mjs';
import { offlineSign, offlineLabel, offlineParty } from './offline-sign.mjs';
import { conventionModal, conventionParticulierModal } from './convention.mjs';
import { subscriptionModal, subscriptionToast } from './subscription.mjs';
import { lawyerFields, bindPhoto, readLawyerForm } from './lawyer-form.mjs';
import { DOMAINS, STATUSES, WEEKDAYS, ROLES, PRICE_UNITS, PRICE_DISPLAY, fmtPrice, SITE_PHOTOS, CASE_CATEGORIES, categoryPill } from './domains.mjs';
import { SECTORS, SECTOR_BY_KEY } from './sectors.mjs';

const app = $('#app');
const me = await requireRole(2, app);

const TABS = [['tableau', 'Tableau de bord', 'dashboard'], ['dossiers', 'Dossiers', 'folder'], ['clotures', 'Dossiers clôturés', 'check'], ['rendez-vous', 'Rendez-vous', 'calendar'], ['avocats', 'Avocats', 'scales'], ['prestations', 'Prestations', 'briefcase'], ['entreprises', 'Entreprises', 'building'], ['contrats', 'Contrats', 'pen'], ['comptabilite', 'Comptabilité', 'coins'],
  ['clients', 'Clients', 'users'], ['candidatures', 'Candidatures', 'inbox'], ['avis', 'Avis', 'message'], ['actualites', 'Actualités', 'news'], ['photos', 'Photos du site', 'camera'],
  ...(me?.role >= 3 ? [['parametres', 'Paramètres', 'settings']] : [])];
// Menu rangé par thème (même logique que l'espace avocat), pour retrouver chaque outil sans chercher
const GROUPS = [['Pilotage', ['tableau', 'comptabilite']], ['Activité du cabinet', ['dossiers', 'clotures', 'rendez-vous', 'clients', 'avis', 'entreprises', 'contrats']],
  ['Équipe', ['avocats', 'candidatures']], ['Site et catalogue', ['prestations', 'actualites', 'photos']], ['Réglages', ['parametres']]];

function render() {
  app.innerHTML = dashShell({
    label: 'Administration',
    title: 'Tableau de bord',
    sub: `Vue d'ensemble du cabinet · ${esc(roleName(me.role))}`,
    actions: `${discordBadge()}<a class="btn btn-ghost btn-sm" href="/espace-avocat.html">Espace avocat</a>`,
    nav: [...GROUPS.map(([group, keys]) => ({ group, items: TABS.filter(t => keys.includes(t[0])).map(([key, label, icon]) => ({ key, label, icon })) })).filter(g => g.items.length),
      { sep: true }, { href: '/espace-avocat.html', icon: 'scales', label: 'Espace avocat' }, { href: '/espace-avocat.html#contact', icon: 'message', label: 'Demandes de contact' }]
  });
  const titles = Object.fromEntries(TABS.map(([k, l]) => [k, l]));
  const subs = { tableau: "Vue d'ensemble du cabinet", dossiers: 'Recherche, filtres et attribution', clotures: 'Liste et envoi dans le salon Discord des archives', 'rendez-vous': 'Agenda de tous les avocats', avocats: 'Fiches, coordonnées, photos et accès', prestations: 'Catalogue et tarifs, par module',
    avis: 'Notes et commentaires laissés sur Discord', clients: 'Comptes citoyens et historique', candidatures: 'Candidatures reçues depuis la page Recrutement', messages: 'Messages du formulaire de contact', actualites: 'Articles publiés sur le site', comptabilite: 'Semaine fiscale du dimanche 12 h au dimanche 12 h : recettes, impôt au barème, paies, bénéfice net', contrats: 'Contrats de travail rédigés sur le site ou sur Discord (/contrat)', entreprises: 'Entreprises clientes, secteur d’activité et représentants', photos: 'Locaux, bureaux, tribunal : vos propres photos', parametres: 'Salons et rôles Discord' };
  tabs(app, name => { $('.dash-head h1').textContent = titles[name]; $('.dash-head .sub').textContent = subs[name]; return loaders[name](); });
}

const panel = n => $(`[data-panel="${n}"]`);
const setCount = (k, n) => { const el = $(`[data-count="${k}"]`); if (el) { el.textContent = n; el.hidden = !n; } };
document.addEventListener('click', e => { const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a,button,select,input')) location.href = tr.dataset.href; });

// ── Graphiques (une seule série : teinte bronze unique, valeurs étiquetées, info-bulle au survol)
const bars = (rows, label) => {
  const max = Math.max(1, ...rows.map(r => r.n));
  return rows.length ? rows.map(r => `<div class="bar-row" title="${esc(label(r))} : ${r.n}"><span>${esc(label(r))}</span><div class="track"><div class="fill" style="width:${(r.n / max) * 100}%"></div></div><b>${r.n}</b></div>`).join('') : '<p class="muted">Pas encore de données.</p>';
};
function lineChart(weeks) {
  const W = 680, H = 230, L = 34, R = 16, T = 18, B = 30;
  const max = Math.max(4, ...weeks.map(w => w.n));
  const step = Math.ceil(max / 4), top = step * 4;
  const x = i => L + (i * (W - L - R)) / (weeks.length - 1);
  const y = v => T + (H - T - B) * (1 - v / top);
  const pts = weeks.map((w, i) => [x(i), y(w.n)]);
  const curve = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const peak = weeks.reduce((m, w, i) => (w.n > weeks[m].n ? i : m), 0);
  const label = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `<svg class="chart line-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Nouvelles demandes par semaine, 12 dernières semaines">
    <defs><linearGradient id="area-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C5A16B" stop-opacity=".32"/><stop offset="1" stop-color="#C5A16B" stop-opacity="0"/></linearGradient></defs>
    <g class="grid">${[0, 1, 2, 3, 4].map(k => `<line x1="${L}" x2="${W - R}" y1="${y(k * step)}" y2="${y(k * step)}"/><text x="${L - 8}" y="${y(k * step) + 4}" text-anchor="end">${k * step}</text>`).join('')}</g>
    <path class="area" d="${curve} L${x(weeks.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z"/>
    <path class="curve" d="${curve}"/>
    ${weeks.map((w, i) => `<g><title>Semaine du ${label(w.week)} : ${w.n} demande${w.n > 1 ? 's' : ''}</title>
      <rect class="hit" x="${x(i) - 22}" y="${T}" width="44" height="${H - T - B}" fill="transparent"/>
      <circle class="pt" cx="${pts[i][0]}" cy="${pts[i][1]}" r="4"/>
      ${(i === peak && w.n) || i === weeks.length - 1 ? `<text class="val" x="${pts[i][0]}" y="${pts[i][1] - 10}" text-anchor="middle">${w.n}</text>` : ''}
      ${i % 2 === 1 || weeks.length < 8 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${label(w.week)}</text>` : ''}</g>`).join('')}
  </svg>`;
}

const face = (photo, name) => `<span class="face">${photo ? `<img src="${esc(photo)}" alt="">` : esc(initials(name))}</span>`;

let lawyersCache = null;
const getLawyers = async (fresh) => (lawyersCache && !fresh) ? lawyersCache : (lawyersCache = (await api('/admin/lawyers')).lawyers);

let compSub = 'bilan';
const brRow = b => `<div class="cp-br"><input class="input" data-money inputmode="numeric" value="${b.from === '' ? '' : fmtDots(b.from)}" aria-label="De"><input class="input" data-money inputmode="numeric" value="${b.to == null ? '' : fmtDots(b.to)}" placeholder="au-delà" aria-label="À"><input class="input" inputmode="decimal" value="${b.rate}" aria-label="Taux %"><button type="button" class="btn btn-quiet btn-sm" data-br-del aria-label="Supprimer la tranche">×</button></div>`;
const loaders = {
  async tableau() {
    const p = panel('tableau');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const [s, { appointments }, { cases }, lawyers] = await Promise.all([api('/admin/stats'), api('/lawyer/appointments?all=1'), api('/admin/cases'), getLawyers(true)]);
    setCount('dossiers', s.totals.unassigned);
    const photos = Object.fromEntries(lawyers.map(l => [l.user_id, l.photo]));
    const today = new Date().toISOString().slice(0, 10);
    const next = appointments.filter(a => a.status === 'confirme' && a.date >= today).slice(0, 5);
    p.innerHTML = `
      <div class="kpi-cards">
        ${kpiCard('folder', s.totals.total, 'Total dossiers')}
        ${kpiCard('clock', s.totals.pending, 'En attente', true)}
        ${kpiCard('play', s.totals.active, 'En cours')}
        ${kpiCard('check', s.totals.closed, 'Terminés')}
        ${kpiCard('calendar', s.appointments.upcoming, 'Rendez-vous à venir')}
      </div>
      ${s.totals.unassigned ? `<div class="card" style="border-color:var(--bronze-lo);margin-bottom:24px"><div class="card-head" style="margin:0"><span><b>${s.totals.unassigned} dossier${s.totals.unassigned > 1 ? 's' : ''}</b> sans avocat attribué.</span><button class="btn btn-sm" data-unassigned>Attribuer les dossiers</button></div></div>` : ''}
      <div class="grid-main">
        <div>
          <div class="card"><div class="card-head"><h3>Activité du cabinet</h3><span class="muted" style="font-size:.85rem">Nouvelles demandes, 12 dernières semaines</span></div>${lineChart(s.weekly)}</div>
          <div class="card"><div class="card-head"><h3>Dernières demandes</h3><a class="link-more" style="margin:0" href="#dossiers">Voir tout${ICONS.arrow}</a></div>
            ${cases.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Dossier</th><th>Domaine</th><th>Client</th><th>Statut</th><th>Mise à jour</th></tr></thead><tbody>
            ${cases.slice(0, 6).map(c => `<tr class="clickable" data-href="/dossier.html?n=${encodeURIComponent(c.number)}"><td data-label="Dossier"><a class="num" href="/dossier.html?n=${encodeURIComponent(c.number)}">${esc(c.number)}</a></td><td data-label="Domaine">${esc(domainName(c.domain))}</td><td data-label="Client">${c.client_name ? esc(c.client_name) : '<span class="muted">—</span>'}</td><td data-label="Statut">${statusPill(c.status)}</td><td data-label="Mise à jour" class="nowrap">${fmtShort(c.updated_at)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucune demande pour le moment.</p>'}
          </div>
        </div>
        <div class="card"><div class="card-head"><h3>Prochains rendez-vous</h3><a class="link-more" style="margin:0" href="#rendez-vous">Voir tout${ICONS.arrow}</a></div>
          ${next.length ? `<ul class="upnext">${next.map(a => `<li>${face(photos[a.lawyer_id], a.lawyer_name)}<div><span class="when">${esc(a.date === today ? "Aujourd'hui" : fmtDay(a.date))} · ${esc(a.time)}</span><b style="display:block">${esc(a.lawyer_name)}</b><small>${esc(a.client_name)} — ${esc(domainName(a.domain))}</small></div></li>`).join('')}</ul>` : '<p class="muted">Aucun rendez-vous à venir.</p>'}
        </div>
      </div>
      <div class="grid-2" style="margin-top:24px">
        <div class="card"><h3>Dossiers par statut</h3>${bars(STATUSES.map(st => ({ label: st.label, n: s.byStatus.find(b => b.status === st.key)?.n || 0 })).filter(r => r.n), r => r.label)}</div>
        <div class="card"><h3>Dossiers par domaine</h3>${bars(s.byDomain, r => domainName(r.domain))}</div>
      </div>
      <div class="card" style="margin-top:24px"><h3>Activité des avocats</h3>
        ${s.lawyers.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Avocat</th><th>En cours</th><th>Clôturés</th><th>Rendez-vous</th></tr></thead><tbody>
          ${s.lawyers.map(l => `<tr><td data-label="Avocat"><span class="lawyer-row">${face(photos[l.user_id], l.display_name).replace('class="face"', 'class="face" style="width:34px;height:42px"')}${esc(l.display_name)}${l.active ? '' : ' <span class="pill neutral">Inactif</span>'}</span></td><td data-label="En cours">${l.active_cases}</td><td data-label="Clôturés">${l.closed_cases}</td><td data-label="RDV">${l.appointments}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aucun avocat enregistré.</p>'}</div>`;
    $('[data-unassigned]', p)?.addEventListener('click', () => { filters.lawyer = 'none'; location.hash = 'dossiers'; });
  },

  async 'rendez-vous'() {
    const p = panel('rendez-vous');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { appointments } = await api('/lawyer/appointments?all=1');
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = appointments.filter(a => a.status === 'confirme' && a.date >= today);
    const past = appointments.filter(a => !(a.status === 'confirme' && a.date >= today)).reverse().slice(0, 40);
    const byDay = upcoming.reduce((m, a) => ((m[a.date] ||= []).push(a), m), {});
    const row = (a, act) => `<div class="appt"><div class="t">${esc(a.time)}</div>
      <div class="w"><b>${esc(a.client_name)}</b> avec ${esc(a.lawyer_name)}${a.case_number ? ` · <a href="/dossier.html?n=${a.case_number}">${esc(a.case_number)}</a>` : ''}<small>${(a.domains || [a.domain]).map(domainName).map(esc).join(' + ')}${a.service ? ` · ${esc(a.service)}` : ''} — ${esc(a.reason)}</small></div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${act ? `<button class="btn btn-ghost btn-sm" data-done="${a.id}">Terminé</button><button class="btn btn-quiet btn-sm" data-cancel="${a.id}">Annuler</button>` : `<span class="pill s-${a.status}">${{ confirme: 'Non clôturé', annule: 'Annulé', termine: 'Terminé' }[a.status]}</span>`}<button class="btn btn-quiet btn-sm" data-del-appt="${a.id}" title="Supprimer définitivement" aria-label="Supprimer le rendez-vous">Supprimer</button></div></div>`;
    p.innerHTML = `<div class="card"><h2>À venir</h2>${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<div class="agenda-day"><h4>${esc(d === today ? "Aujourd'hui" : fmtDay(d))}</h4>${list.map(a => row(a, true)).join('')}</div>`).join('') : '<p class="muted">Aucun rendez-vous à venir.</p>'}</div>
      <div class="card"><h2>Passés et annulés</h2>${past.length ? past.map(a => row(a, false)).join('') : '<p class="muted">Aucun.</p>'}</div>`;
    $$('[data-done]', p).forEach(b => b.onclick = async () => { try { await api(`/appointments/${b.dataset.done}/complete`, { method: 'POST' }); toast('Rendez-vous marqué comme terminé.'); loaders['rendez-vous'](); } catch (e) { toast(e.message, 'error'); } });
    $$('[data-cancel]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Annuler ce rendez-vous ?', 'Le client sera prévenu sur Discord.', { confirm: 'Annuler le rendez-vous', cancel: 'Garder', danger: true })) return;
      try { await api(`/appointments/${b.dataset.cancel}/cancel`, { method: 'POST' }); toast('Rendez-vous annulé.'); loaders['rendez-vous'](); } catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-del-appt]', p).forEach(b => b.onclick = async () => {
      const a = appointments.find(x => x.id === +b.dataset.delAppt);
      if (!await confirmModal('Supprimer ce rendez-vous ?', `${a ? `${a.client_name} avec ${a.lawyer_name}, le ${fmtDay(a.date)} à ${a.time}. ` : ''}Il disparaît de l’agenda et des statistiques, sans message au client. Pour prévenir le client, utilisez plutôt « Annuler ».`, { confirm: 'Supprimer définitivement', cancel: 'Garder', danger: true })) return;
      try { await api(`/appointments/${b.dataset.delAppt}`, { method: 'DELETE' }); toast('Rendez-vous supprimé.'); loaders['rendez-vous'](); } catch (e) { toast(e.message, 'error'); }
    });
  },

  async dossiers() {
    const p = panel('dossiers');
    const lawyers = await getLawyers();
    if (!p.dataset.ready) {
      p.dataset.ready = '1';
      p.innerHTML = `<div class="toolbar">
        <input class="input search" type="search" name="q" placeholder="Rechercher : numéro, objet, client, identifiant Discord" aria-label="Rechercher un dossier">
        <select class="input" name="category" aria-label="Catégorie"><option value="">Toutes les catégories</option>${CASE_CATEGORIES.map(c => `<option value="${c.key}">${esc(c.label)}</option>`).join('')}</select>
        <select class="input" name="domain" aria-label="Domaine"><option value="">Tous les domaines</option>${DOMAINS.map(d => `<option value="${d.slug}">${esc(d.name)}</option>`).join('')}</select>
        <select class="input" name="status" aria-label="Statut"><option value="">Tous les statuts</option>${STATUSES.map(s => `<option value="${s.key}">${esc(s.label)}</option>`).join('')}</select>
        <select class="input" name="lawyer" aria-label="Avocat"><option value="">Tous les avocats</option><option value="none">Non attribués</option>${lawyers.map(l => `<option value="${l.user_id}">${esc(l.display_name)}</option>`).join('')}</select>
        <select class="input" name="archived" aria-label="Archives"><option value="">Dossiers actifs</option><option value="1">Archives</option></select>
      </div><div id="case-results"></div>`;
      let t;
      $$('.toolbar [name]', p).forEach(el => el.addEventListener(el.type === 'search' ? 'input' : 'change', () => { clearTimeout(t); t = setTimeout(() => { filters[el.name] = el.value; loadCases(); }, 250); }));
    }
    for (const [k, v] of Object.entries(filters)) { const el = $(`.toolbar [name=${k}]`, p); if (el) el.value = v; }
    loadCases();
  },

  // Dossiers clôturés : le salon Discord qui les reçoit, et l'état de chaque dossier
  async avis() {
    const p = panel('avis');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { reviews, count, average, min, reasons } = await api('/admin/reviews');
    const total = reviews.filter(r => !r.removed).length;
    const stars = n => `<span role="img" aria-label="${n} sur 5" style="color:var(--gold);white-space:nowrap;letter-spacing:1px">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
    const cards = reviews.map(r => `<article class="card" data-review="${r.id}" style="margin:0 0 12px${r.removed ? ';opacity:.65' : ''}">
        <div style="display:flex;gap:12px;justify-content:space-between;align-items:baseline;flex-wrap:wrap">${stars(r.rating)}<span class="muted">${fmtDate(r.at)}</span></div>
        <p style="margin:10px 0;overflow-wrap:anywhere">${r.comment ? esc(r.comment) : '<span class="muted">Sans commentaire.</span>'}</p>
        <p class="muted" style="margin:0">${esc(r.client)} (${r.named ? 'nom affiché' : 'publié anonymement'}) · ${r.case_number ? `<a href="/dossier.html?n=${encodeURIComponent(r.case_number)}">${esc(r.case_number)}</a> ${esc(r.about)}` : esc(r.about)}${r.recorded_by ? ` · recueilli par ${esc(r.recorded_by)}` : r.lawyer ? ` · ${esc(r.lawyer)}` : ''}</p>
        ${r.removed ? `<p class="muted" style="margin:10px 0 0"><b>Retiré</b> par ${esc(r.removed.by || '—')} : ${esc(r.removed.reason)}</p>` : me.role >= 3 ? `<button class="btn btn-ghost btn-sm" style="margin-top:12px" data-rm-review="${r.id}">Retirer</button>` : ''}</article>`).join('');
    p.innerHTML = `<div class="card" style="margin:0 0 20px"><h3 style="margin:0 0 6px">${total} avis${average === null ? '' : ` · moyenne ${average.toFixed(1).replace('.', ',')} / 5`}</h3>
        ${total ? `<p class="muted" style="margin:0 0 6px">${count} ${count > 1 ? 'laissés' : 'laissé'} par les clients (${count > 1 ? 'comptent' : 'compte'} dans la moyenne) · ${total - count} ${total - count > 1 ? 'recueillis' : 'recueilli'} en jeu (hors moyenne)</p>` : ''}
        <p class="muted" style="margin:0">${count < min ? `La moyenne s’affichera en public à partir de ${min} avis laissés par les clients. ` : ''}Pour demander un avis à une personne conseillée en jeu : commande <b>/avis</b> sur Discord.</p>
        <button class="btn btn-sm" id="rv-add" style="margin-top:14px">Ajouter un avis recueilli en jeu</button></div>${cards}`;
    $('#rv-add', p).onclick = async () => {
      const ok = await modal({ title: 'Avis recueilli en jeu', confirm: 'Publier', body: `<p class="muted" style="margin:0 0 14px">Notez ce que la personne vous a dit, avec ses mots. L’avis est publié avec la mention « recueilli en jeu » et votre nom. Il ne compte pas dans la moyenne.</p>
          <div class="field"><label for="ra-name">Nom RP de la personne</label><input class="input" id="ra-name" name="name" maxlength="60" autocomplete="off"></div>
          <div class="field"><label for="ra-rating">Sa note</label><select class="input" id="ra-rating" name="rating"><option value="">Choisir…</option>${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${n} / 5</option>`).join('')}</select></div>
          <div class="field"><label for="ra-comment">Son commentaire (facultatif)</label><textarea class="input" id="ra-comment" name="comment" rows="3" maxlength="800"></textarea></div>
          <label class="check"><input type="checkbox" name="agreed"> <span>Elle est d’accord pour que son avis soit publié</span></label>
          <label class="check"><input type="checkbox" name="named"> <span>Elle accepte que son nom soit affiché</span></label>`,
        onSubmit: f => api('/admin/reviews', { method: 'POST', body: { name: f.name, rating: Number(f.rating), comment: f.comment, agreed: !!f.agreed, named: !!f.named } }) });
      if (!ok) return;
      toast(ok.discord ? 'Avis publié sur Discord.' : 'Avis enregistré, mais pas publié : vérifiez le salon des avis.', ok.discord ? undefined : 'error'); loaders.avis();
    };
    $$('[data-rm-review]', p).forEach(b => b.onclick = async () => {
      const ok = await modal({ title: 'Retirer cet avis', confirm: 'Retirer', danger: true, body: `<p>L’avis disparaît de Discord et de la moyenne. Il reste visible ici avec le motif. Une mauvaise note d’un vrai client n’est pas un motif : contactez-le plutôt.</p>
          <div class="field"><label for="rv-reason">Motif</label><select class="input" id="rv-reason" name="reason"><option value="">Choisir…</option>${Object.entries(reasons).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>`,
        onSubmit: async f => { const reason = (f.querySelector ? f : document).querySelector('#rv-reason').value; if (!reason) throw new Error('Choisissez un motif.'); return api(`/admin/reviews/${b.dataset.rmReview}/remove`, { method: 'POST', body: { reason } }); } });
      if (!ok) return;
      toast(ok.discord ? 'Avis retiré du site et de Discord.' : 'Avis retiré. S’il est encore dans le salon Discord, supprimez-le à la main.'); loaders.avis();
    });
  },

  async clotures() {
    const p = panel('clotures');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { channel, channels, cases } = await api('/admin/closed-cases');
    const cur = channels.find(c => c.id === channel), todo = cases.filter(c => !c.discord_at).length, groups = [...new Set(channels.map(c => c.category))];
    p.innerHTML = `<div class="card" id="cl-channel"><h3>Salon Discord des dossiers clôturés</h3>
        <p class="muted" style="margin:0 0 14px">${channel ? `À chaque clôture, la fiche du dossier part dans <b>#${esc(cur?.name || channel)}</b>.` : '<b>Aucun salon choisi.</b> Les dossiers clôturés ne partent pas sur Discord.'}</p>
        ${me.role >= 3 ? (channels.length ? `<form class="toolbar" id="cl-form" style="margin:0"><select class="input" name="channel" required aria-label="Salon Discord"><option value="">Choisir un salon…</option>${groups.map(g => `<optgroup label="${esc(g || 'Sans catégorie')}">${channels.filter(c => c.category === g).map(c => `<option value="${c.id}" ${c.id === channel ? 'selected' : ''}>#${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}</select>
          <button class="btn" type="submit">Enregistrer</button></form>` : '<p class="form-error">La liste des salons n’a pas pu être lue sur Discord. Rechargez la page.</p>') : '<p class="muted" style="margin:0">Seule la direction peut changer ce salon.</p>'}
        <p class="form-error" id="cl-err" hidden></p></div>
      <div class="card-head" style="margin:26px 0 14px"><h3 style="margin:0">${cases.length} dossier${cases.length > 1 ? 's' : ''} clôturé${cases.length > 1 ? 's' : ''}</h3>
        ${channel && todo && me.role >= 3 ? `<button class="btn btn-sm" id="cl-all">Envoyer les ${todo} manquant${todo > 1 ? 's' : ''} sur Discord</button>` : ''}</div>
      ${cases.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Dossier</th><th>Client</th><th>Avocat</th><th>Clôturé le</th><th>Discord</th></tr></thead><tbody>
        ${cases.map(c => `<tr class="clickable" data-href="/dossier.html?n=${encodeURIComponent(c.number)}"><td data-label="Dossier"><a class="num" href="/dossier.html?n=${encodeURIComponent(c.number)}">${esc(c.number)}</a><br><span class="muted">${esc(c.title)}</span></td><td data-label="Client">${esc(c.client)}</td><td data-label="Avocat">${esc(c.lawyer || '—')}</td><td data-label="Clôturé le">${fmtDate(c.closed_at)}</td>
          <td data-label="Discord">${c.discord_at ? '<span style="color:var(--ok)">Envoyé</span>' : channel ? `<button class="btn btn-ghost btn-sm" data-cl="${esc(c.number)}">Envoyer</button>` : '<span class="muted">Non envoyé</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><h3>Aucun dossier clôturé</h3><p>Un dossier apparaît ici dès que son statut passe à « Dossier clôturé ».</p></div>'}`;
    const err = m => { const e = $('#cl-err', p); e.textContent = m; e.hidden = !m; };
    const form = $('#cl-form', p);
    if (form) form.onsubmit = async e => {
      e.preventDefault(); err('');
      const id = form.channel.value;
      await withLoading($('button', form), async () => {
        try {
          const save = force => api('/admin/closed-cases/channel', { method: 'PUT', body: { channel: id, force } });
          let r = await save(false);
          if (r.open) {
            if (!await confirmModal('Salon visible par des clients', `Ce salon est visible par : ${r.open.join(', ')}. Les dossiers sont couverts par le secret professionnel. Choisissez plutôt un salon réservé au cabinet.`, { confirm: 'Utiliser quand même' })) return;
            r = await save(true);
          }
          toast(`Enregistré : les dossiers clôturés partent dans #${r.name}.`); loaders.clotures();
        } catch (x) { err(x.message); }
      });
    };
    const all = $('#cl-all', p);
    if (all) all.onclick = () => withLoading(all, async () => {
      try { const r = await api('/admin/discord/case-archives', { method: 'POST' });
        await loaders.clotures();
        if (r.error) { const e = $('#cl-err', p); e.textContent = `${r.done} envoyé(s). Arrêt : ${r.error}.`; e.hidden = false; } else toast(`${r.done} dossier(s) envoyé(s)${r.left ? `, encore ${r.left} : cliquez à nouveau` : ''}.`); }
      catch (x) { err(x.message); }
    });
    $$('[data-cl]', p).forEach(b => b.onclick = () => withLoading(b, async () => {
      try { await api(`/admin/closed-cases/${encodeURIComponent(b.dataset.cl)}/copy`, { method: 'POST' }); toast('Dossier envoyé sur Discord.'); loaders.clotures(); } catch (x) { err(x.message); }
    }));
  },

  async prestations() {
    const p = panel('prestations');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { services } = await api('/admin/services');
    serviceCache = services;
    const shown = svcFilter ? services.filter(s => s.domain === svcFilter) : services;
    const byDomain = DOMAINS.filter(d => shown.some(s => s.domain === d.slug));
    p.innerHTML = `<div class="toolbar" style="align-items:center">
        <select class="input" id="svc-filter" aria-label="Module" style="flex:0 1 280px"><option value="">Tous les modules (${services.length})</option>
          ${DOMAINS.map(d => `<option value="${d.slug}" ${svcFilter === d.slug ? 'selected' : ''}>${esc(d.name)} (${services.filter(s => s.domain === d.slug).length})</option>`).join('')}</select>
        <span style="flex:1"></span><button class="btn" id="add-svc">${ICONS.plus}Ajouter une prestation</button></div>
      ${byDomain.map(d => `<div class="card"><div class="card-head"><h2>Module ${esc(d.name.replace(/^Droit /, '').replace(/^d'/, ''))}</h2>
          <button class="btn btn-ghost btn-sm" data-add-in="${d.slug}">${ICONS.plus}Ajouter dans ce module</button></div>
        <div class="table-wrap"><table class="data stack"><thead><tr><th>Prestation</th><th>Rubrique</th><th>Prix</th><th>Utilisée</th><th>État</th><th></th></tr></thead><tbody>
        ${shown.filter(s => s.domain === d.slug).map(s => `<tr${s.active ? '' : ' style="opacity:.55"'}>
          <td data-label="Prestation"><b style="font-weight:500">${esc(s.name)}</b>${s.description ? `<br><span class="muted" style="font-size:.84rem">${esc(s.description)}</span>` : ''}</td>
          <td data-label="Rubrique" style="font-size:.88rem">${esc(s.group_name)}</td>
          <td data-label="Prix"><span class="price-tag${s.price === 0 ? ' free' : ''}">${esc(fmtPrice(s.price, s.price_unit))}</span>${s.shown === 'masque' ? '<br><span class="muted" style="font-size:.8rem">Masqué (affichage à la semaine)</span>' : s.shown ? `<br><span class="muted" style="font-size:.8rem" data-shown>Affiché : ${esc(fmtPrice(s.shown.price, s.shown.price_unit))}</span>` : ''}</td>
          <td data-label="Utilisée" class="nowrap" style="font-size:.85rem">${s.cases} dossier${s.cases > 1 ? 's' : ''} · ${s.appointments} RDV</td>
          <td data-label="État"><label class="check" style="font-size:.85rem"><input type="checkbox" data-toggle="${s.id}" ${s.active ? 'checked' : ''}> Visible</label></td>
          <td class="nowrap"><button class="btn btn-ghost btn-sm" data-edit-svc="${s.id}">Modifier</button> <button class="btn btn-quiet btn-sm" data-del-svc="${s.id}" aria-label="Supprimer ${esc(s.name)}">Supprimer</button></td></tr>`).join('')}
        </tbody></table></div></div>`).join('') || '<div class="empty"><h3>Aucune prestation</h3><p>Ajoutez la première prestation du catalogue.</p></div>'}`;
    $('#svc-filter').onchange = e => { svcFilter = e.target.value; loaders.prestations(); };
    $('#add-svc').onclick = () => serviceModal(null, svcFilter);
    $$('[data-add-in]', p).forEach(b => b.onclick = () => serviceModal(null, b.dataset.addIn));
    $$('[data-edit-svc]', p).forEach(b => b.onclick = () => serviceModal(services.find(s => s.id === +b.dataset.editSvc)));
    $$('[data-toggle]', p).forEach(c => c.onchange = async () => {
      const s = services.find(x => x.id === +c.dataset.toggle);
      try { await api(`/admin/services/${s.id}`, { method: 'PATCH', body: { ...s, active: c.checked } }); toast(c.checked ? 'Prestation visible.' : 'Prestation masquée du site.'); loaders.prestations(); }
      catch (e) { toast(e.message, 'error'); c.checked = !c.checked; }
    });
    $$('[data-del-svc]', p).forEach(b => b.onclick = async () => {
      const s = services.find(x => x.id === +b.dataset.delSvc);
      if (!await confirmModal(`Supprimer « ${s.name} » ?`, s.cases || s.appointments ? 'Les dossiers et rendez-vous existants gardent cet intitulé. Pour seulement la retirer du site, décochez plutôt « Visible ».' : 'La prestation sera retirée du catalogue.', { confirm: 'Supprimer', danger: true })) return;
      try { await api(`/admin/services/${s.id}`, { method: 'DELETE' }); toast('Prestation supprimée.'); loaders.prestations(); } catch (e) { toast(e.message, 'error'); }
    });
  },

  async avocats() {
    const p = panel('avocats');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const lawyers = await getLawyers(true);
    p.innerHTML = `<div class="card-head"><p class="muted" style="margin:0;max-width:60ch">Ajoutez un avocat avec son nom, ses coordonnées et sa photo. Il apparaît aussitôt sur le site et peut recevoir des dossiers.</p><button class="btn" id="add-lawyer">${ICONS.plus}Ajouter un avocat</button></div>
      ${lawyers.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Avocat</th><th>Coordonnées</th><th>Spécialités</th><th>Discord</th><th>Portefeuille</th><th>Dossiers</th><th>État</th><th></th></tr></thead><tbody>
      ${lawyers.map(l => `<tr>
        <td data-label="Avocat"><span class="lawyer-row">${face(l.photo, l.display_name)}<span><b>${esc(l.display_name)}</b><br><span class="muted" style="font-size:.82rem">${esc(l.title)} · ${esc(roleName(l.role))}</span></span></span></td>
        <td data-label="Coordonnées" style="font-size:.88rem">${l.phone ? esc(l.phone) : '<span class="muted">—</span>'}${l.email ? `<br><span class="muted">${esc(l.email)}</span>` : ''}</td>
        <td data-label="Spécialités" style="font-size:.88rem">${l.specialties.map(domainName).map(esc).join(', ') || '—'}</td>
        <td data-label="Discord">${l.discord_linked ? '<span class="pill s-cloture">Lié</span>' : '<span class="pill neutral">Non lié</span>'}</td>
        <td data-label="Portefeuille" class="nowrap">${l.portfolio} client${l.portfolio > 1 ? 's' : ''}</td>
        <td data-label="Dossiers" class="nowrap">${l.active_cases} en cours<br><span class="muted">${l.closed_cases} clôturé${l.closed_cases > 1 ? 's' : ''}</span></td>
        <td data-label="État">${l.active ? '<span class="pill s-cloture">Actif</span>' : '<span class="pill neutral">Désactivé</span>'}</td>
        <td><button class="btn btn-ghost btn-sm" data-edit="${l.user_id}">Modifier</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty"><h3>Aucun avocat</h3><p>Ajoutez le premier avocat du cabinet.</p></div>'}`;
    $('#add-lawyer').onclick = addLawyer;
    $$('[data-edit]', p).forEach(b => b.onclick = () => editLawyer(lawyers.find(l => l.user_id === +b.dataset.edit)));
  },

  async clients() {
    const p = panel('clients');
    if (!p.dataset.ready) {
      p.dataset.ready = '1';
      p.innerHTML = `<div class="toolbar"><input class="input search" type="search" id="client-q" placeholder="Rechercher : pseudo Discord, nom RP, identifiant" aria-label="Rechercher un citoyen">
        <button class="btn btn-ghost" id="members-sync" title="Crée un compte sur le site pour chaque membre du serveur Discord">Synchroniser le serveur Discord</button></div>
        <p class="muted" style="margin:-6px 0 14px;font-size:.88rem">Chaque membre du serveur Discord qui a le badge « Client » ou « Entreprise » a un compte sur le site, même sans s’être connecté : vous pouvez l’ajouter à une entreprise, lui attribuer un contrat ou un abonnement. La liste se met à jour toute seule.</p>
        <div id="client-results"></div>`;
      let t; $('#client-q').oninput = () => { clearTimeout(t); t = setTimeout(loadClients, 250); };
      $('#members-sync').onclick = async e => {
        e.target.disabled = true;
        try { const r = await api('/admin/members/sync', { method: 'POST' }); toast(`${r.members} membres : ${r.created} compte${r.created > 1 ? 's' : ''} créé${r.created > 1 ? 's' : ''}, ${r.updated} mis à jour${r.left ? `, ${r.left} parti${r.left > 1 ? 's' : ''} du serveur` : ''}.`); loadClients(); }
        catch (err) { toast(err.message, 'error'); } finally { e.target.disabled = false; }
      };
    }
    loadClients();
  },

  async entreprises() {
    const p = panel('entreprises');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { companies, users } = await api('/admin/companies');
    const U = new Map(users.map(u => [u.id, u]));
    p.innerHTML = `<div class="toolbar" style="justify-content:space-between"><p class="muted" style="margin:0;max-width:62ch">Le secteur d’activité fixe les postes et les clauses proposés dans les contrats, et ajoute d’office les clauses imposées par la loi (alcool, jeux, armes). Les représentants rédigent les contrats de l’entreprise depuis leur espace client.</p>
      <button class="btn" id="co-new">Ajouter une entreprise</button></div>
      ${companies.filter(c => c.channel_problem).map(c => `<p class="form-error" style="margin:0 0 10px"><b>${esc(c.name)}</b> : les notifications n’arrivent pas dans son salon. ${esc(c.channel_problem)}</p>`).join('')}
      ${companies.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Entreprise</th><th>Secteur d’activité</th><th>Représentants</th><th>Contrats</th><th></th></tr></thead><tbody>
      ${companies.map(c => `<tr><td data-label="Entreprise"><b>${esc(c.name)}</b>${c.internal ? ' <span class="pill s-cloture">Le cabinet · c’est nous</span>' : ''}${c.address ? `<br><span class="muted" style="font-size:.82rem">${esc(c.address)}</span>` : ''}</td>
        <td data-label="Secteur"><span class="pill">${esc(c.sector_label)}</span>${c.activity ? `<br><span class="muted" style="font-size:.82rem">${esc(c.activity)}</span>` : ''}</td>
        <td data-label="Représentants">${c.internal ? '<span class="muted">Direction et responsables (gratuit)</span>' : c.reps.length ? c.reps.map(r => `${esc(r.name)}${r.waiting ? ' <span class="muted" style="font-size:.78rem">(jamais connecté)</span>' : ''}<br><span class="muted" style="font-size:.78rem">${r.documents_access ? 'Accès offert (tout)' : r.access_until ? `Abonné jusqu’au ${fmtDate(r.access_until)} · ${r.modules.length <= 4 ? r.modules.map(m => `${esc(m.key)}${m.premium ? ' ★' : ''}`).join(', ') : `${r.modules.length} modules`}` : 'Aucun abonnement'}</span>`).join('<br>') : '<span class="muted">Aucun</span>'}</td>
        <td data-label="Contrats">${c.contracts}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${c.internal ? '' : `<button class="btn btn-sm" data-co-sub="${c.id}">Abonnement</button><button class="btn btn-ghost btn-sm" data-co-conv="${c.id}">Convention</button>${c.channel_id ? `${c.channel_problem ? `<span class="pill s-refuse" title="${esc(c.channel_problem)}">Salon : envoi refusé</span>` : '<span class="pill s-cloture" title="Salon Discord lié">Salon Discord</span>'}<button class="btn btn-ghost btn-sm" data-co-test="${c.id}">Tester le salon</button><button class="btn btn-ghost btn-sm" data-co-head="${c.id}" title="Publie ou met à jour le message épinglé « Espace » avec les dossiers">En-tête du salon</button>` : `<button class="btn btn-ghost btn-sm" data-co-chan="${c.id}">Créer le salon Discord</button>`}`}${c.internal ? '' : `<button class="btn btn-ghost btn-sm" data-co-fiche="${c.id}">Fiche</button>`}<button class="btn btn-ghost btn-sm" data-co-edit="${c.id}">Modifier</button><button class="btn btn-quiet btn-sm" data-co-del="${c.id}">Supprimer</button></div></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty"><h3>Aucune entreprise</h3><p>Ajoutez les entreprises clientes avec leur secteur d’activité (par exemple : PDM, Automobile, vente de véhicules).</p></div>'}`;
    const form = (c = {}) => `<div class="form" style="gap:16px">
      <div class="field"><label for="co-n">Nom de l’entreprise</label><input class="input" id="co-n" name="name" required maxlength="80" value="${esc(c.name || '')}" placeholder="Ex. : Premium Deluxe Motorsport"></div>
      <div class="field-row" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label for="co-s">Secteur d’activité</label><select class="input" id="co-s" name="sector" required><option value="">Choisir…</option>${SECTORS.map(x => `<option value="${x.key}" ${c.sector === x.key ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="co-a">Activité précise</label><input class="input" id="co-a" name="activity" maxlength="140" value="${esc(c.activity || '')}" placeholder="${esc(SECTOR_BY_KEY[c.sector]?.example || 'Ex. : vente de véhicules')}"></div></div>
      <p class="hint" id="co-note" style="margin:-6px 0 0;font-size:.82rem;color:var(--muted)">${esc(SECTOR_BY_KEY[c.sector]?.note || '')}</p>
      <details class="field" ${c.sectors_extra?.length ? 'open' : ''}><summary style="cursor:pointer;font-weight:600">Activités secondaires${c.sectors_extra?.length ? ` (${c.sectors_extra.length})` : ''}</summary>
        <p class="hint" style="margin:6px 0">Si l’entreprise exerce aussi une autre activité (ex. casino qui fait restaurant), cochez-la : ses clauses obligatoires et ses postes s’ajoutent aux contrats. 3 au maximum.</p>
        <div id="co-x" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:4px 12px">${SECTORS.filter(x => x.key !== 'autre').map(x => `<label class="check" data-x="${x.key}" ${x.key === c.sector ? 'hidden' : ''}><input type="checkbox" value="${x.key}" ${(c.sectors_extra || []).includes(x.key) ? 'checked' : ''}> ${esc(x.label)}</label>`).join('')}</div></details>
      <div class="field"><label for="co-ad">Adresse (facultatif)</label><input class="input" id="co-ad" name="address" maxlength="160" value="${esc(c.address || '')}" placeholder="Ex. : Eclipse Boulevard, angle Spanish Avenue"></div>
      ${c.id && me.role >= 3 ? `<label class="check"><input type="checkbox" id="co-in" ${c.internal ? 'checked' : ''}> C’est notre cabinet (Dominion Law Firm)</label>` : ''}
      ${c.internal ? '' : `<div class="field"><label for="co-ch">Salon Discord de l’entreprise (facultatif)</label><input class="input" id="co-ch" name="channel_id" inputmode="numeric" maxlength="22" value="${esc(c.channel_id || '')}" placeholder="Identifiant d’un salon existant, ou laissez vide et utilisez « Créer le salon »">
        <p class="hint">Ses contrats, documents et abonnements y sont envoyés automatiquement.</p></div>`}
      <div class="field"><label for="co-rq">Représentants autorisés à rédiger les contrats</label>
        <input class="input" id="co-rq" type="search" placeholder="Nom RP, pseudo ou identifiant Discord (même s’il ne s’est jamais connecté)" aria-label="Rechercher un client">
        <div id="co-reps" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>
        <div id="co-hits" style="display:grid;gap:4px;margin-top:6px"></div>
        <p class="hint" style="margin:4px 0 0">Le représentant doit aussi avoir un abonnement validé au service de rédaction (ou un accès offert dans sa fiche client).</p></div></div>`;
    const open = async (c = {}) => {
      let reps = [...(c.rep_ids || [])], fresh = [];
      const r = await modal({ title: c.id ? `Modifier ${c.name}` : 'Ajouter une entreprise', confirm: 'Enregistrer', wide: true, body: form(c),
        onOpen: d => {
          const drawReps = () => { $('#co-reps', d).innerHTML = reps.map(id => `<span class="rep-tag">${esc(U.get(id)?.name || `#${id}`)}${U.get(id)?.waiting ? ' <span class="muted" style="font-size:.75rem">(jamais connecté)</span>' : ''}<button type="button" data-unrep="${id}" aria-label="Retirer ${esc(U.get(id)?.name || '')}">×</button></span>`).join('')
              + fresh.map((n, i) => `<span class="rep-tag">${esc(n.name || `Discord ${n.discord_id}`)} <span class="muted" style="font-size:.75rem">(rattaché à sa 1re connexion)</span><button type="button" data-unfresh="${i}" aria-label="Retirer">×</button></span>`).join('') || '<span class="muted" style="font-size:.85rem">Aucun représentant</span>';
            $$('[data-unrep]', d).forEach(b => b.onclick = () => { reps = reps.filter(x => x !== +b.dataset.unrep); drawReps(); });
            $$('[data-unfresh]', d).forEach(b => b.onclick = () => { fresh.splice(+b.dataset.unfresh, 1); drawReps(); }); };
          drawReps();
          $('#co-s', d).onchange = e => { const x = SECTOR_BY_KEY[e.target.value]; $('#co-note', d).textContent = x?.note || ''; $('#co-a', d).placeholder = x?.example || ''; d.querySelectorAll('#co-x [data-x]').forEach(l => { l.hidden = l.dataset.x === e.target.value; if (l.hidden) l.querySelector('input').checked = false; }); };
          d.querySelectorAll('#co-x input').forEach(i => i.onchange = () => { if (d.querySelectorAll('#co-x input:checked').length > 3) { i.checked = false; toast('3 activités secondaires au maximum.', 'error'); } });
          $('#co-rq', d).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-addrep]', d)?.click(); } };
          $('#co-rq', d).oninput = e => {
            const q = e.target.value.trim().toLowerCase();
            const hits = q.length < 2 ? [] : users.filter(u => !reps.includes(u.id) && (!u.staff || c.internal) && `${u.name} ${u.username || ''} ${u.discord_id || ''}`.toLowerCase().includes(q)).slice(0, 6);
            // Identifiant Discord inconnu du site : on l'ajoute quand même, le compte sera rattaché à sa première connexion
            const did = /^\d{15,22}$/.test(q) && !users.some(u => u.discord_id === q) && !fresh.some(n => n.discord_id === q) ? q : null;
            $('#co-hits', d).innerHTML = hits.map(u => `<button type="button" class="btn btn-ghost btn-sm" style="justify-content:flex-start" data-addrep="${u.id}">+ ${esc(u.name)} <span class="muted">${u.username ? `@${esc(u.username)}` : ''}${u.waiting ? ' · jamais connecté' : ''}</span></button>`).join('')
              + (did ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input class="input" id="co-rn" maxlength="60" placeholder="Son nom RP (facultatif)" style="flex:1;min-width:160px"><button type="button" class="btn btn-sm" data-addid="${did}">+ Ajouter l’identifiant ${did}</button></div><p class="hint" style="margin:0">Pas encore de compte sur le site : il sera représentant dès sa première connexion avec Discord.</p>` : '');
            $('[data-addid]', d)?.addEventListener('click', ev => { fresh.push({ discord_id: ev.currentTarget.dataset.addid, name: $('#co-rn', d)?.value.trim() || '' }); e.target.value = ''; $('#co-hits', d).innerHTML = ''; drawReps(); });
            $$('[data-addrep]', d).forEach(b => b.onclick = () => { reps.push(+b.dataset.addrep); e.target.value = ''; $('#co-hits', d).innerHTML = ''; drawReps(); });
          };
        },
        onSubmit: data => api(c.id ? `/admin/companies/${c.id}` : '/admin/companies', { method: c.id ? 'PUT' : 'POST', body: { name: data.name, sector: data.sector, sectors_extra: [...document.querySelectorAll('#co-x input:checked')].map(i => i.value), activity: data.activity, address: data.address, rep_ids: reps, rep_new: fresh, ...(document.getElementById('co-in') ? { internal: document.getElementById('co-in').checked } : {}), ...(c.internal ? {} : { channel_id: data.channel_id || '' }) } }) });
      if (r) { toast(r.dropped?.length ? `Enregistré. Retiré des représentants (membre du cabinet) : ${r.dropped.join(', ')}.` : c.id ? 'Entreprise mise à jour.' : 'Entreprise ajoutée.'); loaders.entreprises(); }
    };
    $('#co-new', p).onclick = () => open();
    $$('[data-co-edit]', p).forEach(b => b.onclick = () => open(companies.find(c => c.id === +b.dataset.coEdit)));
    $$('[data-co-fiche]', p).forEach(b => b.onclick = () => ficheCompany(+b.dataset.coFiche));
    $$('[data-co-chan]', p).forEach(b => b.onclick = async () => {
      const c = companies.find(x => x.id === +b.dataset.coChan);
      if (!await confirmModal(`Créer le salon Discord de ${c.name} ?`, `Le bot crée un salon privé dans la catégorie « Entreprises », visible seulement par ${c.reps.length ? c.reps.map(r => r.name).join(', ') : 'l’équipe du cabinet (ajoutez ensuite les représentants)'} et l’équipe du cabinet. Contrats, documents et abonnements y arriveront automatiquement.`, { confirm: 'Créer le salon' })) return;
      try { await api(`/admin/companies/${c.id}/channel`, { method: 'POST' }); toast(`Salon de ${c.name} créé.`); loaders.entreprises(); } catch (e) { toast(e.message, 'error'); }
    });
    // Abonnement activé par l'administration (payé au cabinet en main propre, ou offert) pour les représentants de l'entreprise
    $$('[data-co-test]', p).forEach(b => b.onclick = () => withLoading(b, async () => {
      try { const r = await api(`/admin/companies/${b.dataset.coTest}/test-channel`, { method: 'POST' });
        if (r.ok) { toast('Message de test envoyé : les notifications arrivent bien dans ce salon.'); loaders.entreprises(); }
        else await modal({ title: 'Le salon ne reçoit pas les notifications', body: `<p>${esc(r.reason)}</p>`, confirm: 'Compris', cancel: 'Fermer' });
      } catch (e) { toast(e.message, 'error'); }
    }));
    $$('[data-co-head]', p).forEach(b => b.onclick = () => withLoading(b, async () => {
      try { const r = await api(`/admin/companies/${b.dataset.coHead}/header`, { method: 'POST' }); toast(r.results[0]?.ok ? 'En-tête du salon à jour (épinglé).' : 'Discord a refusé le message : vérifiez les droits du bot sur ce salon.', r.results[0]?.ok ? undefined : 'error'); } catch (e) { toast(e.message, 'error'); }
    }));
    $$('[data-co-conv]', p).forEach(b => b.onclick = async () => { if (await conventionModal(+b.dataset.coConv)) toast('Convention envoyée : elle apparaît dans l’onglet Contrats.'); });
    $$('[data-co-sub]', p).forEach(b => b.onclick = async () => {
      const c = companies.find(x => x.id === +b.dataset.coSub);
      if (!c.reps.length) { toast('Ajoutez d’abord un représentant à cette entreprise (bouton Modifier).', 'error'); return; }
      const r = await subscriptionModal({ title: `Abonnement — ${c.name}`, who: c.reps.map(x => x.name).join(', '), url: `/admin/companies/${c.id}/subscription`, renewalUrl: `/lawyer/companies/${c.id}/renewal` });
      if (r) { toast(subscriptionToast(r, c.name)); loaders.entreprises(); }
    });
    $$('[data-co-del]', p).forEach(b => b.onclick = async () => {
      const c = companies.find(x => x.id === +b.dataset.coDel);
      if (!await confirmModal(`Supprimer ${c.name} ?`, 'Ses représentants ne pourront plus rédiger de contrats pour elle. Les contrats déjà rédigés sont conservés.', { confirm: 'Supprimer', danger: true })) return;
      try { await api(`/admin/companies/${c.id}`, { method: 'DELETE' }); toast('Entreprise supprimée.'); loaders.entreprises(); } catch (e) { toast(e.message, 'error'); }
    });
  },

  async candidatures() {
    const p = panel('candidatures');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { applications } = await api('/admin/applications');
    setCount('candidatures', applications.filter(a => a.status === 'nouvelle').length);
    const labels = { nouvelle: 'Nouvelle', entretien: 'Entretien prévu', acceptee: 'Acceptée', refusee: 'Refusée' };
    p.innerHTML = applications.length ? applications.map(a => `<div class="card">
      <div class="card-head"><div><h3 style="margin:0">${esc(a.rp_name)} <span class="muted" style="font-family:var(--sans);font-size:.9rem">· ${esc(a.position)}</span></h3>
        <span class="muted" style="font-size:.85rem">${esc(a.contact)}${a.discord_id ? ` · Discord ${esc(a.discord_id)}` : ''} · ${fmtDateTime(a.created_at)}</span></div>
        <select class="input" style="width:auto" data-app="${a.id}" aria-label="Statut de la candidature">${Object.entries(labels).map(([k, l]) => `<option value="${k}" ${a.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${a.experience ? `<p style="white-space:pre-wrap;color:var(--paper-dim)"><b style="color:var(--paper)">Expérience.</b> ${esc(a.experience)}</p>` : ''}
      <p style="white-space:pre-wrap;color:var(--paper-dim);margin:0"><b style="color:var(--paper)">Motivation.</b> ${esc(a.motivation)}</p></div>`).join('') : '<div class="empty"><h3>Aucune candidature</h3><p>Les candidatures envoyées depuis la page Recrutement apparaissent ici.</p></div>';
    $$('[data-app]', p).forEach(s => s.onchange = async () => { try { await api(`/admin/applications/${s.dataset.app}`, { method: 'PATCH', body: { status: s.value } }); toast('Candidature mise à jour.'); } catch (e) { toast(e.message, 'error'); } });
  },

  async messages() {
    const p = panel('messages');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { messages } = await api('/admin/messages');
    setCount('messages', messages.filter(m => !m.handled).length);
    p.innerHTML = messages.length ? messages.map(m => `<div class="card" style="${m.handled ? 'opacity:.6' : ''}">
      <div class="card-head"><div><h3 style="margin:0">${esc(m.subject)}</h3><span class="muted" style="font-size:.85rem">${esc(m.name)} · ${esc(m.contact)} · ${fmtDateTime(m.created_at)}</span></div>
        <label class="check"><input type="checkbox" data-msg="${m.id}" ${m.handled ? 'checked' : ''}> Traité</label></div>
      <p style="white-space:pre-wrap;color:var(--paper-dim);margin:0">${esc(m.message)}</p></div>`).join('') : '<div class="empty"><h3>Aucun message</h3></div>';
    $$('[data-msg]', p).forEach(c => c.onchange = async () => { await api(`/admin/messages/${c.dataset.msg}`, { method: 'PATCH', body: { handled: c.checked } }).catch(e => toast(e.message, 'error')); loaders.messages(); });
  },

  async photos() {
    const p = panel('photos');
    const { photos } = await api('/admin/site-photos');
    p.innerHTML = `<p class="muted" style="margin:0 0 20px">Remplacez les illustrations par vos captures en jeu. Les images sont réduites automatiquement avant l'envoi. Format paysage conseillé.</p>
      <div class="site-photos">${photos.map(ph => `<div class="site-photo-card" data-key="${ph.key}">
        <div class="prev"><img src="${esc(ph.url)}" alt=""></div>
        <div class="body"><h3>${esc(ph.label)}</h3><p class="muted" style="margin:0;font-size:.85rem">${esc(ph.where)}</p>
          <p style="margin:0;font-size:.8rem;color:${ph.custom ? 'var(--ok)' : 'var(--muted)'}">${ph.custom ? 'Votre photo' : 'Illustration par défaut'}</p>
          <div class="actions"><input type="file" accept="image/png,image/jpeg,image/webp" hidden>
            <button class="btn btn-sm" data-pick>${ph.custom ? 'Remplacer' : 'Mettre ma photo'}</button>
            ${ph.custom ? '<button class="btn btn-quiet btn-sm" data-reset>Remettre l’illustration</button>' : ''}</div></div></div>`).join('')}</div>
      <div class="card" style="margin-top:28px" id="gal-card"><div class="card-head"><h3 style="margin:0">Autres lieux — page « Le cabinet »</h3><a class="btn btn-ghost btn-sm" href="/cabinet.html" target="_blank">Voir la page</a></div>
        <p class="muted" style="margin-top:0">Ajoutez d’autres photos (salle d’attente, parking, toit…) : chacune s’affiche dans « Les lieux » avec son titre en grand et sa légende.</p>
        <form id="gal-form" class="cf-grid" style="align-items:end"><div class="field"><label for="gal-t">Titre</label><input class="input" id="gal-t" name="title" required minlength="2" maxlength="60" placeholder="Ex. : Salle d’attente"></div>
          <div class="field"><label for="gal-c">Légende (facultative)</label><input class="input" id="gal-c" name="caption" maxlength="120" placeholder="Ex. : Accueil des clients avant leur rendez-vous"></div>
          <div class="field" style="grid-column:1/-1;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><input type="file" id="gal-f" accept="image/png,image/jpeg,image/webp" hidden><button type="button" class="btn btn-ghost btn-sm" id="gal-pick">Choisir la photo</button><span class="muted" id="gal-n">Aucune photo</span><button class="btn" type="submit" style="margin-left:auto">Ajouter à la page</button></div></form>
        <div id="gal-list" class="gal-list"></div></div>`;
    // Galerie : ajout, titre et légende modifiables, ordre, suppression
    let galImg = null;
    const galDraw = async () => {
      const { items } = await api('/admin/gallery');
      $('#gal-list', p).innerHTML = items.length ? items.map((g, i) => `<div class="gal-item" data-g="${g.id}"><img src="${esc(g.url)}" alt="">
        <div class="gal-fields"><input class="input" data-gt value="${esc(g.title)}" maxlength="60" aria-label="Titre"><input class="input" data-gc value="${esc(g.caption)}" maxlength="120" placeholder="Légende" aria-label="Légende"></div>
        <div class="gal-actions"><button type="button" class="btn btn-quiet btn-sm" data-up ${i ? '' : 'disabled'} title="Monter">↑</button><button type="button" class="btn btn-quiet btn-sm" data-down ${i < items.length - 1 ? '' : 'disabled'} title="Descendre">↓</button><button type="button" class="btn btn-ghost btn-sm" data-save>Enregistrer</button><button type="button" class="btn btn-quiet btn-sm" data-del>Supprimer</button></div></div>`).join('') : '<p class="muted" style="margin:14px 0 0">Aucune photo ajoutée pour l’instant.</p>';
      $$('.gal-item', p).forEach((row, i) => {
        const id = row.dataset.g, put = body => api(`/admin/gallery/${id}`, { method: 'PUT', body });
        $('[data-save]', row).onclick = async () => { try { await put({ title: $('[data-gt]', row).value, caption: $('[data-gc]', row).value }); toast('Titre et légende enregistrés.'); galDraw(); } catch (e) { toast(e.message, 'error'); } };
        $('[data-del]', row).onclick = async () => { if (!await confirmModal('Retirer cette photo ?', 'Elle disparaît de la page Le cabinet.', { confirm: 'Retirer', danger: true })) return; try { await api(`/admin/gallery/${id}`, { method: 'DELETE' }); toast('Photo retirée.'); galDraw(); } catch (e) { toast(e.message, 'error'); } };
        const swap = async j => { const o = items[j]; try { await put({ order: o.order }); await api(`/admin/gallery/${o.id}`, { method: 'PUT', body: { order: items[i].order } }); galDraw(); } catch (e) { toast(e.message, 'error'); } };
        $('[data-up]', row).onclick = () => swap(i - 1); $('[data-down]', row).onclick = () => swap(i + 1);
      });
    };
    $('#gal-pick', p).onclick = () => $('#gal-f', p).click();
    $('#gal-f', p).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const img = await resizeImage(f); galImg = { mime: img.mime, data: img.data }; $('#gal-n', p).textContent = f.name; } catch (ex) { toast(ex.message, 'error'); } };
    $('#gal-form', p).onsubmit = e => { e.preventDefault(); if (!galImg) return toast('Choisissez une photo.', 'error');
      withLoading($('#gal-form button[type=submit]', p), async () => { try { await api('/admin/gallery', { method: 'POST', body: { title: $('#gal-t', p).value, caption: $('#gal-c', p).value, image: galImg } }); galImg = null; $('#gal-form', p).reset(); $('#gal-n', p).textContent = 'Aucune photo'; toast('Photo ajoutée à la page Le cabinet.'); galDraw(); } catch (ex) { toast(ex.message, 'error'); } }); };
    galDraw();
    $$('.site-photo-card', p).forEach(card => {
      const key = card.dataset.key, input = $('input', card);
      $('[data-pick]', card).onclick = () => input.click();
      input.onchange = () => withLoading($('[data-pick]', card), async () => {
        const f = input.files[0]; input.value = '';
        if (!f) return;
        try { const img = await resizeImage(f); await api(`/admin/site-photos/${key}`, { method: 'PUT', body: { image: { mime: img.mime, data: img.data } } }); toast('Photo mise en ligne sur le site.'); loaders.photos(); }
        catch (e) { toast(e.message, 'error'); }
      });
      const reset = $('[data-reset]', card);
      if (reset) reset.onclick = async () => {
        if (!await confirmModal('Remettre l’illustration', 'Votre photo sera supprimée et l’illustration d’origine reviendra sur le site.', { confirm: 'Remettre', danger: true })) return;
        try { await api(`/admin/site-photos/${key}`, { method: 'DELETE' }); toast('Illustration d’origine remise.'); loaders.photos(); } catch (e) { toast(e.message, 'error'); }
      };
    });
  },

  async comptabilite(week, part) {
    const p = panel('comptabilite');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const d = await api(`/admin/compta${week ? `?week=${week}` : ''}`);
    const r = d.report, pv = d.prev, cfg = d.config, closed = !d.is_current, T = d.treasury, locked = !!r.closed;
    const sub = part || compSub || 'bilan'; compSub = sub;
    const pc = n => `${String(Math.round(n * 10) / 10).replace('.', ',')} %`;
    const vs = (a, b, invert) => { const df = a - b, cls = df === 0 ? 'flat' : ((invert ? df < 0 : df > 0) ? 'up' : 'down');
      return b || a ? `<span class="evo ${cls}">${df > 0 ? '▲ +' : df < 0 ? '▼ ' : '= '}${dollars(df).replace('−', '')}${b ? ` (${df > 0 ? '+' : ''}${pc((df / Math.abs(b)) * 100)})` : ''} vs S-1</span>` : '<span class="muted">— vs S-1</span>'; };
    const kpi = (lbl, a, b, extra, invert) => `<div class="cp-kpi"><small>${lbl}</small><b>${dollars(a)}</b>${vs(a, b, invert)}${extra ? `<span class="muted">${extra}</span>` : ''}</div>`;
    const varCells = (a, b, invert) => { const df = a - b; if (!a && !b) return '<td class="num muted">—</td><td class="num muted">—</td>'; const cls = df === 0 ? 'flat' : ((invert ? df < 0 : df > 0) ? 'up' : 'down');
      return `<td class="num evo ${cls}">${df > 0 ? '+' : ''}${dollars(df)}</td><td class="num evo ${cls}">${b ? `${df > 0 ? '+' : ''}${pc((df / Math.abs(b)) * 100)}` : '—'}</td>`; };
    const row = (lbl, a, b, cls = '', invert) => `<tr class="${cls}"><td>${lbl}</td><td class="num">${dollars(a)}</td><td class="num muted">${dollars(b)}</td>${varCells(a, b, invert)}</tr>`;
    const alerts = [...(locked ? [{ kind: 'ok', text: `🔒 Semaine clôturée le ${fmtDateTime(r.closed.at)} par ${r.closed.by}. Les chiffres, paies et primes sont figés, même si les règles changent.` }] : closed ? [{ kind: 'warn', text: d.can_close ? 'Semaine terminée mais pas encore clôturée : vérifiez les recettes et les dépenses, puis clôturez-la pour figer les paies et pouvoir les verser.' : 'Semaine terminée, en attente de clôture par la direction.' }] : []), ...r.alerts, ...(d.is_current ? [{ kind: 'info', text: 'Semaine en cours : clôture le dimanche à 12 h (ce qui est encaissé le dimanche après-midi compte pour la semaine suivante). Déclaration le dimanche entre 12 h et 23 h 59, impôt à payer le lundi avant 23 h 59 (art. 110-4).' }] : [])];
    const TABS = [['bilan', 'Bilan'], ['paies', 'Paies'], ['recettes', 'Recettes'], ['depenses', 'Dépenses'], ...(me.role >= 3 ? [['reglages', 'Réglages']] : [])];
    const bilan = `
      <div class="cp-kpis">
        ${kpi('Chiffre d’affaires', r.revenue.total, pv.revenue, `${r.entries.fees.length} honoraire${r.entries.fees.length > 1 ? 's' : ''} · ${r.entries.subs.length} abonnement${r.entries.subs.length > 1 ? 's' : ''}`)}
        ${kpi('Paies (dont primes)', r.payroll, pv.payroll, r.primes ? `Primes : ${dollars(r.primes)}` : '', true)}
        ${kpi('Impôt', r.tax, pv.tax, r.before_tax > 0 ? `Taux effectif ${pc(r.effective_rate)}` : 'Pas d’impôt (déficit)', true)}
        ${kpi(r.net >= 0 ? 'Bénéfice net' : 'Perte nette', r.net, pv.net)}
        <div class="cp-kpi accent"><small>Trésorerie du cabinet</small><b>${dollars(T.total)}</b><span class="evo ${T.change > 0 ? 'up' : T.change < 0 ? 'down' : 'flat'}">${T.change > 0 ? '▲ +' : T.change < 0 ? '▼ ' : '= '}${dollars(T.change).replace('−', '')} cette semaine</span><span class="muted">Base financière ${dollars(T.capital)}</span>${T.owed_total ? `<span class="muted" style="color:#D9A55B">${dollars(T.owed_total)} encore à verser · solde bancaire attendu ${dollars(T.bank_expected)}</span>` : ''}</div>
      </div>
      ${alerts.map(a => `<p class="cp-alert ${a.kind}">${a.kind === 'warn' ? '⚠️ ' : ''}${esc(a.text)}</p>`).join('')}
      <div class="card" style="margin-top:18px"><div class="card-head"><h2>Compte de résultat</h2></div>
        <div class="table-wrap"><table class="data compta"><thead><tr><th></th><th class="num">S${r.number}</th><th class="num">S-1</th><th class="num">Écart</th><th class="num">Écart %</th></tr></thead><tbody>
          ${row('Honoraires encaissés sur les dossiers', r.revenue.fees, pv.fees)}
          ${row('+ Abonnements du service documentaire', r.revenue.subs, pv.subs)}
          ${row('<b>= Chiffre d’affaires</b>', r.revenue.total, pv.revenue, 'sub')}
          ${r.expenses_total || pv.expenses ? row('− Dépenses hors salaires', r.expenses_total, pv.expenses, '', true) : ''}
          ${row('<b>= Bénéfice imposable</b> <small class="muted">(art. 220-1)</small>', r.before_tax, pv.before_tax, 'sub')}
          ${row(`− Impôt sur les sociétés <small class="muted">(barème${r.adj ? `, ${r.adj > 0 ? '+' : ''}${r.adj} pt` : ''})</small>`, r.tax, pv.tax, '', true)}
          ${row('<b>= Reste pour les paies</b> <small class="muted">(art. 220-4)</small>', r.after_tax, pv.after_tax, 'sub')}
          ${row('− Commissions', r.commissions, pv.commissions, '', true)}
          ${r.fixes || pv.fixes ? row('− Salaires fixes', r.fixes, pv.fixes, '', true) : ''}
          ${r.primes || pv.primes ? row('− Primes', r.primes, pv.primes, '', true) : ''}
          ${row(`<b>= ${r.net >= 0 ? 'BÉNÉFICE NET' : 'PERTE NETTE'}</b>`, r.net, pv.net, 'total')}
        </tbody></table></div>
        <p class="muted" style="margin:14px 0 0;font-size:.9rem">Trésorerie : base financière <b>${dollars(T.capital)}</b> ${T.results >= 0 ? '+' : '−'} résultats nets cumulés ${dollars(Math.abs(T.results))}${T.distributed ? ` − parts des associés ${dollars(T.distributed)}` : ''} = <b>${dollars(T.total)}</b>${r.bank != null ? ` · solde bancaire déclaré ${dollars(r.bank)}${r.bank !== T.total ? ` (écart ${dollars(r.bank - T.total)})` : ' (identique)'}` : ''}.</p>
        ${r.net > 0 ? `<p class="muted" style="margin:14px 0 0;font-size:.9rem">Répartition du bénéfice net : réserve du cabinet ${pc(r.reserve_rate)} = <b>${dollars(r.reserve)}</b>, part des associés <b>${dollars(r.partners_total)}</b>${r.partners.length ? ` (${r.partners.map(x => `${esc(x.name)} : ${dollars(x.share)}`).join(' · ')})` : ' (aucun associé : rôle Direction avec une fiche avocat)'}.</p>` : ''}
      </div>
      <div class="grid-2" style="margin-top:22px">
        <div class="card"><h2>Déclaration hebdomadaire à l’IRS <small class="muted" style="font-size:.8rem">(art. 220-5)</small></h2>
          <dl class="recap" style="border:0;margin:0 0 14px">
            <div><dt>Chiffre d’affaires</dt><dd>${dollars(r.revenue.total)}</dd></div><div><dt>Dépenses hors salaires</dt><dd>${dollars(r.expenses_total)}</dd></div>
            <div><dt>Bénéfice imposable</dt><dd>${dollars(r.before_tax)}</dd></div><div><dt>Impôt (barème IRS)</dt><dd><b>${dollars(r.tax)}</b></dd></div>
            <div><dt>Reste pour les paies</dt><dd>${dollars(r.after_tax)}</dd></div><div><dt>Paies versées</dt><dd>${dollars(r.payroll)}</dd></div></dl>
          ${locked ? `<p class="muted" style="margin:0">Solde bancaire déclaré : ${r.bank != null ? dollars(r.bank) : '—'} · ajustement IRS : ${r.adj || 0} pt</p>` : `<form class="form" id="wk-form" style="gap:12px"><div class="cf-grid">
            <div class="field"><label for="wk-b">Solde bancaire en fin de semaine ($)</label><input class="input" id="wk-b" name="bank" data-money inputmode="numeric" value="${r.bank != null ? fmtDots(r.bank) : ''}" placeholder="Ex. : 24.500.000"></div>
            <div class="field"><label for="wk-a">Ajustement IRS de la semaine (points)</label><input class="input" id="wk-a" name="adj" type="number" min="-5" max="5" step="1" value="${r.adj || ''}" placeholder="0"></div></div>
            <button class="btn btn-sm" type="submit" style="justify-self:start">Enregistrer</button></form>`}</div>
        <div class="card"><h2>Chiffre d’affaires — 8 semaines</h2>
          <div class="compta-bars">${d.history.map(h => `<div class="cb${h.week === r.week ? ' on' : ''}" title="S${h.number} : ${dollars(h.revenue)} de chiffre d’affaires, ${dollars(h.net)} de résultat net">
            <span class="v">${h.revenue ? dollars(h.revenue).replace(' $', '') : ''}</span><div class="bar" style="height:${Math.max(2, (Math.max(h.revenue, 0) / Math.max(1, ...d.history.map(x => x.revenue))) * 100)}%"></div><span class="w">S${h.number}</span></div>`).join('')}</div></div>
      </div>
      <p class="cp-note">À respecter : un registre des recettes et des dépenses avec justificatifs, conservé 8 semaines (art. 220-3). L’enveloppe des salaires ne doit pas dépasser le bénéfice brut moins l’impôt (art. 220-4). Sanctions : jusqu’à +5 points en cas de retard ou de dépassement, jusqu’à −5 points pour une entreprise exemplaire (art. 220-6), 500 000 $ d’amende si les papiers ne sont pas présentés (art. 610-4). Source : legifrat.fr.</p>`;
    const paies = `
      <div class="card"><div class="card-head"><h2>Paies de la semaine</h2><span class="muted">${locked ? 'Semaine clôturée : à verser' : closed ? 'À clôturer avant de verser' : 'Provisoire jusqu’à dimanche 12 h'}</span></div>
        <div class="table-wrap"><table class="data stack"><thead><tr><th>Avocat</th><th>Honoraires · abonnements</th><th>Commission</th><th>Fixe</th><th>Primes</th><th>Total</th><th>Versement</th></tr></thead><tbody>
          ${r.lawyers.map(l => `<tr><td data-label="Avocat"><b>${esc(l.name)}</b>${l.partner ? ' <span class="pill">Associé</span>' : ''}</td>
            <td data-label="Honoraires · abonnements">${dollars(l.fees)} · ${dollars(l.subs)}<br><span class="muted" style="font-size:.8rem">${l.rate_fees} % · ${l.rate_subs} %</span></td>
            <td data-label="Commission">${dollars(l.commission)}</td><td data-label="Fixe">${dollars(l.fixe)}</td>
            <td data-label="Primes">${l.primes.map(x => `<span class="prime-chip" title="${esc(x.motif)} — ${esc(x.by || '')}">${dollars(x.amount)} · ${esc(x.motif)} ${locked ? '' : `<button class="btn-x" data-del-prime="${x.id}" aria-label="Retirer la prime">×</button>`}</span>`).join('') || '<span class="muted">—</span>'}
              ${locked ? '' : `<button class="btn btn-quiet btn-sm" data-prime="${l.id}">+ Prime</button>`}</td>
            <td data-label="Total"><b>${dollars(l.total)}</b></td>
            <td data-label="Versement">${l.paid ? `<span class="pill s-cloture">Versée</span> <span class="muted" style="font-size:.8rem">${dollars(l.paid.amount)} · ${esc(l.paid.by)}</span> <button class="btn btn-quiet btn-sm" data-unpay="${l.id}">Annuler</button>`
              : locked && l.total > 0 ? `<button class="btn btn-sm" data-pay="${l.id}">Marquer versée</button>` : '<span class="muted">—</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Aucun avocat.</td></tr>'}
          <tr class="total"><td><b>Total</b></td><td>${dollars(r.revenue.fees)} · ${dollars(r.revenue.subs)}</td><td>${dollars(r.commissions)}</td><td>${dollars(r.fixes)}</td><td>${dollars(r.primes)}</td><td><b>${dollars(r.payroll)}</b></td><td></td></tr>
        </tbody></table></div>
        <p class="hint" style="margin:12px 0 0">Commission = honoraires de ses dossiers × taux + abonnements de ses clients × taux. Les associés n’ont ni commission ni fixe par défaut : ils se partagent le bénéfice net. Une prime demande un motif (justificatif, art. 220-3).</p></div>
      ${r.partners.length ? `<div class="card" style="margin-top:18px"><div class="card-head"><h2>Parts des associés</h2><span class="muted">${locked ? 'Semaine clôturée' : 'À clôturer avant de verser'}</span></div>
        <div class="table-wrap"><table class="data stack"><thead><tr><th>Associé</th><th>Part de la semaine</th><th>Versement</th></tr></thead><tbody>
          ${r.partners.map(x => `<tr><td data-label="Associé"><b>${esc(x.name)}</b></td><td data-label="Part"><b>${dollars(x.share)}</b></td>
            <td data-label="Versement">${x.paid ? `<span class="pill ${x.paid.status === 'waived' ? '' : 's-cloture'}">${x.paid.status === 'waived' ? 'Laissée au cabinet' : 'Versée'}</span> <span class="muted" style="font-size:.8rem">${fmtDate(x.paid.at)} · ${esc(x.paid.by)}</span> <button class="btn btn-quiet btn-sm" data-unpay-p="${x.id}">Annuler</button>`
              : locked && x.share > 0 ? `<span class="pill s-attente_docs">Non versée</span> <button class="btn btn-sm" data-pay-p="${x.id}">Marquer versée</button> <button class="btn btn-ghost btn-sm" data-waive-p="${x.id}">Laisser au cabinet</button>` : '<span class="muted">—</span>'}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="hint" style="margin:12px 0 0">« Non versée » : la part est due à l’associé et l’argent est encore sur le compte du cabinet. « Laisser au cabinet » : l’associé renonce à sa part de la semaine, elle reste dans la trésorerie.</p></div>` : ''}
      ${T.owed.length ? `<div class="card" style="margin-top:18px"><div class="card-head"><h2>Encore à verser</h2><span class="muted">${dollars(T.owed_total)} sur les semaines clôturées</span></div>
        <div class="table-wrap"><table class="data stack"><thead><tr><th>Semaine</th><th>Bénéficiaire</th><th>Montant</th><th></th></tr></thead><tbody>
          ${T.owed.map(o => `<tr><td data-label="Semaine">S${o.number} <span class="muted" style="font-size:.8rem">${esc(o.label)}</span></td><td data-label="Bénéficiaire">${esc(o.name)} <span class="pill">${o.kind === 'associe' ? 'Part d’associé' : 'Paie'}</span></td>
            <td data-label="Montant"><b>${dollars(o.amount)}</b></td><td><button class="btn btn-sm" data-owed="${o.week}|${o.id}|${o.kind}">Marquer versée</button>${o.kind === 'associe' ? ` <button class="btn btn-ghost btn-sm" data-owed-w="${o.week}|${o.id}">Laisser au cabinet</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div></div>` : ''}`;
    const recettes = `<div class="card"><h2>Recettes de la semaine</h2>
      ${r.entries.fees.length + r.entries.subs.length ? `<ul class="list-plain fee-list">${[...r.entries.fees.map(f => f.pro_bono ? ({ ...f, t: 'Pro bono (DOJ)', sub: `crédité à ${f.lawyer}` }) : f.case_number ? ({ ...f, t: 'Honoraires', href: `/dossier.html?n=${encodeURIComponent(f.case_number)}`, sub: `${f.case_number} · ${f.lawyer}` }) : ({ ...f, t: 'Honoraires hors dossier', sub: `${f.client || 'client'} · ${f.lawyer}` })), ...r.entries.subs.map(s_ => ({ ...s_, t: 'Abonnement', sub: `crédité à ${s_.lawyer}` }))]
        .sort((a, b) => b.at.localeCompare(a.at)).map(x => `<li><span>${x.href ? `<a href="${x.href}">${esc(x.label)}</a>` : esc(x.label)}<br><span class="muted" style="font-size:.8rem">${x.t} · ${esc(x.sub)} · ${fmtDate(x.at)}${x.proof ? ` · <a href="/api/fees/${x.id}/proof" target="_blank" rel="noopener" data-preview="/api/fees/${x.id}/proof" data-pv-title="Facture — ${esc(x.label)}">facture</a>` : ''}</span></span><b>${dollars(x.amount)}</b></li>`).join('')}</ul>`
        : '<p class="muted">Aucune recette cette semaine. Les honoraires se saisissent dans chaque dossier (« Honoraires encaissés »), les abonnements arrivent seuls quand un paiement est validé.</p>'}</div>`;
    const depenses = `<div class="grid-2">
      ${locked ? '<div class="card"><h2>Semaine clôturée</h2><p class="muted">Les dépenses de cette semaine sont figées. Rouvrez-la pour en ajouter ou en supprimer.</p></div>' : `<div class="card"><h2>Ajouter une dépense</h2><p class="hint" style="margin-top:0">Dépenses <b>hors salaires</b> (loyer, véhicules de service, licences, fournitures…). Elles réduisent le bénéfice imposable ; les salaires et les primes ne le réduisent pas (art. 220-1).</p>
        <form class="form" id="exp-form" style="gap:12px"><div class="cf-grid">
          <div class="field"><label for="ex-l">Libellé</label><input class="input" id="ex-l" name="label" required maxlength="120" placeholder="Ex. : loyer des locaux"></div>
          <div class="field"><label for="ex-c">Catégorie</label><select class="input" id="ex-c" name="category">${['Loyer / locaux', 'Véhicules de service', 'Licences / taxes', 'Fournitures', 'Frais de procédure', 'Communication', 'Autre'].map(x => `<option>${x}</option>`).join('')}</select></div>
          <div class="field"><label for="ex-a">Montant ($)</label><input class="input" id="ex-a" name="amount" data-money inputmode="numeric" required placeholder="Ex. : 50.000"></div>
          <div class="field"><label for="ex-p">Justificatif (facultatif)</label><input class="input" id="ex-p" name="proof" maxlength="120" placeholder="N° de facture, lien…"></div></div>
          <button class="btn btn-sm" type="submit" style="justify-self:start">Ajouter la dépense</button></form></div>`}
      <div class="card"><h2>Dépenses de la semaine</h2>
        ${r.entries.expenses.length ? `<ul class="list-plain fee-list">${r.entries.expenses.map(x => `<li><span>${esc(x.label)}<br><span class="muted" style="font-size:.8rem">${esc(x.category || '')}${x.proof ? ` · ${esc(x.proof)}` : ''} · ${esc(x.by || '')} · ${fmtDate(x.at)}</span></span><span><b>${dollars(x.amount)}</b>${locked ? '' : ` <button class="btn btn-quiet btn-sm" data-del-exp="${x.id}">Supprimer</button>`}</span></li>`).join('')}</ul>` : '<p class="muted">Aucune dépense cette semaine.</p>'}</div></div>`;
    const br = cfg.brackets?.length ? cfg.brackets : d.official;
    const reglages = me.role >= 3 ? `<form class="form" id="cfg-form" style="gap:22px">
      <div class="card"><h2>Rémunération des avocats</h2><div class="cf-grid">
        <div class="field"><label for="cg-f">Commission sur honoraires (%)</label><input class="input" id="cg-f" name="rate_fees" inputmode="decimal" value="${cfg.rate_fees}"></div>
        <div class="field"><label for="cg-s">Commission sur abonnements (%)</label><input class="input" id="cg-s" name="rate_subs" inputmode="decimal" value="${cfg.rate_subs}"></div>
        <div class="field"><label for="cg-r">Réserve sur le bénéfice net (%)</label><input class="input" id="cg-r" name="reserve" inputmode="decimal" value="${cfg.reserve}"></div>
        <label class="check" style="grid-column:1/-1"><input type="checkbox" id="cg-ex" ${cfg.exempt_first_week !== false ? 'checked' : ''}> Première semaine d’activité du cabinet exonérée d’impôt</label>
        <p class="hint" style="grid-column:1/-1;margin:0">Abonnements : chacun compte <b>en entier</b> sur la semaine où il est payé (impôt sur l’encaissement). L’étalement des Premium sur 3 semaines est arrêté depuis la semaine du 27 décembre 2026 ; les abonnements payés avant gardent leurs parts restantes.</p>
        <div class="field"><span class="label">Qui peut clôturer la semaine</span><div class="cf-checks">${d.lawyers.filter(l => l.partner).map(l => `<label class="check"><input type="checkbox" data-closer="${l.id}" ${(cfg.closer_ids || []).includes(l.id) ? 'checked' : ''}> ${esc(l.name)}</label>`).join('') || '<span class="muted">Aucun membre de la direction</span>'}</div><p class="hint" style="margin:4px 0 0">Aucune case cochée = toute la direction.</p></div>
        <div class="field"><label for="cg-c">Base financière du cabinet ($)</label><input class="input" id="cg-c" name="capital" data-money inputmode="numeric" value="${fmtDots(cfg.capital ?? 800000)}"></div></div>
        <span class="label" style="display:block;font-size:.85rem;margin:18px 0 8px">Par avocat <span class="muted">(vide = taux du cabinet ; associés : 0 % par défaut)</span></span>
        <div class="table-wrap"><table class="data stack"><thead><tr><th>Avocat</th><th>Honoraires (%)</th><th>Abonnements (%)</th><th>Salaire fixe / semaine ($)</th></tr></thead><tbody>
        ${d.lawyers.map(l => `<tr><td data-label="Avocat">${esc(l.name)}${l.partner ? ' <span class="pill">Associé</span>' : ''}</td>
          <td data-label="Honoraires (%)"><input class="input" style="max-width:110px" data-lf="${l.id}" inputmode="decimal" value="${l.rate_fees ?? ''}" placeholder="${l.partner ? 0 : cfg.rate_fees}"></td>
          <td data-label="Abonnements (%)"><input class="input" style="max-width:110px" data-ls="${l.id}" inputmode="decimal" value="${l.rate_subs ?? ''}" placeholder="${l.partner ? 0 : cfg.rate_subs}"></td>
          <td data-label="Salaire fixe / semaine ($)"><input class="input" style="max-width:150px" data-lx="${l.id}" data-money inputmode="numeric" value="${l.fixe ? fmtDots(l.fixe) : ''}" placeholder="0"></td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><h2>Impôt sur les sociétés — barème</h2>
        <p class="hint" style="margin-top:0">Code général des impôts de Fratworld : calcul par semaine fiscale (art. 110-4), sur le bénéfice brut = CA − dépenses hors salaires (art. 220-1, 220-5), au barème progressif (art. 220-2). Les salaires et les primes ne réduisent pas l’impôt. Pas d’impôt en cas de déficit (art. 220-1). L’IRS peut ajuster les taux de ±5 points (art. 220-6).</p>
        <div class="cp-br head"><span>De ($)</span><span>À ($, vide = au-delà)</span><span>Taux %</span><span></span></div>
        <div id="cg-br">${br.map(b => brRow(b)).join('')}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button type="button" class="btn btn-ghost btn-sm" id="cg-br-add">+ Ajouter une tranche</button><button type="button" class="btn btn-ghost btn-sm" id="cg-br-reset">Remettre le barème officiel</button></div>
        <p class="muted" style="margin:10px 0 0;font-size:.85rem">${cfg.brackets?.length ? 'Barème personnalisé.' : 'Barème officiel (art. 220-2), le même que PDM Management.'}</p></div>
      <button class="btn" type="submit" style="justify-self:start">Enregistrer les réglages</button></form>` : '';
    p.innerHTML = `
      <div class="compta-nav card">
        <button class="btn btn-ghost btn-sm" data-week="${d.previous}">◂ Semaine précédente</button>
        <div><b>Semaine ${r.number} · ${esc(r.label)}</b><br><span class="muted" style="font-size:.85rem">${locked ? `🔒 Clôturée par ${esc(r.closed.by)}` : closed ? 'Semaine terminée, non clôturée' : 'Semaine fiscale en cours — clôture dimanche à 12 h'}</span></div>
        <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">${d.next ? `<button class="btn btn-ghost btn-sm" data-week="${d.next}">Semaine suivante ▸</button>` : ''}${closed ? `<button class="btn btn-ghost btn-sm" data-week="${d.current}">Cette semaine</button>` : ''}${d.can_close && closed ? `<button class="btn btn-sm" id="cp-close">${locked ? '🔓 Rouvrir la semaine' : '🔒 Clôturer la semaine'}</button>` : ''}</div>
      </div>
      <div class="cp-tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" class="${k === sub ? 'on' : ''}" data-cp="${k}" aria-selected="${k === sub}">${l}</button>`).join('')}</div>
      <div class="cp-part">${{ bilan, paies, recettes, depenses, reglages }[sub] || bilan}</div>`;
    const reload = (s2 = sub) => loaders.comptabilite(r.week, s2);
    $$('[data-week]', p).forEach(b => b.onclick = () => loaders.comptabilite(b.dataset.week, sub));
    $$('[data-cp]', p).forEach(b => b.onclick = () => reload(b.dataset.cp));
    $('#cp-close', p)?.addEventListener('click', async e => {
      const ok = locked ? await confirmModal('Rouvrir la semaine ?', 'Les paies seront recalculées avec les règles actuelles.', { confirm: 'Rouvrir', cancel: 'Annuler' })
        : await confirmModal(`Clôturer la semaine ${r.number} ?`, 'Les recettes, dépenses, l’impôt, les paies et les primes seront figés. Le bilan est publié dans le salon d’administration.', { confirm: 'Clôturer', cancel: 'Annuler' });
      if (!ok) return;
      try { await api('/admin/compta/close', { method: 'POST', body: { week: r.week, action: locked ? 'reopen' : 'close' } }); toast(locked ? 'Semaine rouverte.' : 'Semaine clôturée.'); reload(); } catch (err) { toast(err.message, 'error'); }
    });
    bindMoney(p);
    $('#wk-form', p)?.addEventListener('submit', e => { e.preventDefault(); const f = e.currentTarget; withLoading(f.querySelector('[type=submit]'), async () => {
      try { await api('/admin/compta/week', { method: 'PUT', body: { week: r.week, bank: f.bank.value, adj: f.adj.value || 0 } }); toast('Déclaration enregistrée.'); reload(); } catch (err) { toast(err.message, 'error'); } }); });
    // Versement : date réelle du virement (par défaut aujourd'hui)
    const payOut = async (week, id, kind, status = 'paid') => {
      let paid_at = null;
      if (status === 'paid') {
        const today = new Date().toISOString().slice(0, 10);
        const ok = await modal({ title: kind === 'partner' ? 'Part d’associé versée' : 'Paie versée', confirm: 'Enregistrer', body: `<div class="field"><label for="po-d">Date du versement</label><input class="input" id="po-d" name="paid_at" type="date" value="${today}" max="${today}"></div>` });
        if (!ok) return; paid_at = ok.paid_at || today;
      } else if (!await confirmModal('Laisser cette part au cabinet ?', 'L’associé renonce à sa part de la semaine : elle reste dans la trésorerie du cabinet.', { confirm: 'Laisser au cabinet', cancel: 'Annuler' })) return;
      try { const x = await api('/admin/compta/payouts', { method: 'POST', body: { week, lawyer_id: id, kind, status, paid_at } }); toast(status === 'waived' ? 'Part laissée au cabinet.' : `${dollars(x.amount)} marqués versés.`); reload(); } catch (e) { toast(e.message, 'error'); }
    };
    $$('[data-pay]', p).forEach(b => b.onclick = () => payOut(r.week, +b.dataset.pay, 'paie'));
    $$('[data-pay-p]', p).forEach(b => b.onclick = () => payOut(r.week, +b.dataset.payP, 'partner'));
    $$('[data-waive-p]', p).forEach(b => b.onclick = () => payOut(r.week, +b.dataset.waiveP, 'partner', 'waived'));
    $$('[data-owed]', p).forEach(b => b.onclick = () => { const [w, id, k] = b.dataset.owed.split('|'); payOut(w, +id, k === 'associe' ? 'partner' : 'paie'); });
    $$('[data-owed-w]', p).forEach(b => b.onclick = () => { const [w, id] = b.dataset.owedW.split('|'); payOut(w, +id, 'partner', 'waived'); });
    $$('[data-unpay-p]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Annuler ?', 'La part redevient « non versée ».', { confirm: 'Annuler', cancel: 'Garder' })) return;
      try { await api(`/admin/compta/payouts?week=${r.week}&lawyer_id=${b.dataset.unpayP}&kind=partner`, { method: 'DELETE' }); toast('Annulé.'); reload(); } catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-unpay]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Annuler ce versement ?', 'La paie redevient « à verser ».', { confirm: 'Annuler le versement', cancel: 'Garder' })) return;
      try { await api(`/admin/compta/payouts?week=${r.week}&lawyer_id=${b.dataset.unpay}`, { method: 'DELETE' }); toast('Versement annulé.'); reload(); } catch (e) { toast(e.message, 'error'); }
    });
    $$('[data-prime]', p).forEach(b => b.onclick = async () => {
      const l = r.lawyers.find(x => x.id === +b.dataset.prime);
      const ok = await modal({ title: `Prime — ${l.name}`, confirm: 'Ajouter la prime', body: `<div class="form" style="gap:14px"><div class="field"><label for="pr-a">Montant ($)</label><input class="input" id="pr-a" name="amount" data-money inputmode="numeric" required placeholder="Ex. : 200.000"></div>
        <div class="field"><label for="pr-m">Motif (obligatoire, justificatif art. 220-3)</label><input class="input" id="pr-m" name="motif" required maxlength="120" placeholder="Ex. : affaire gagnée, meilleur avocat de la semaine"></div></div>`,
        onOpen: dlg => bindMoney(dlg), onSubmit: x => api('/admin/compta/primes', { method: 'POST', body: { week: r.week, lawyer_id: l.id, amount: x.amount, motif: x.motif } }) });
      if (ok) { toast('Prime ajoutée.'); reload(); }
    });
    $$('[data-del-prime]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Retirer cette prime ?', 'Elle disparaît des paies de la semaine.', { confirm: 'Retirer', cancel: 'Garder', danger: true })) return;
      try { await api(`/admin/compta/primes/${b.dataset.delPrime}`, { method: 'DELETE' }); toast('Prime retirée.'); reload(); } catch (e) { toast(e.message, 'error'); }
    });
    const ef = $('#exp-form', p);
    if (ef) ef.onsubmit = e => { e.preventDefault(); withLoading(ef.querySelector('[type=submit]'), async () => {
      try { await api('/admin/compta/expenses', { method: 'POST', body: { label: ef.label.value, category: ef.category.value, amount: ef.amount.value, proof: ef.proof.value, ...(closed ? { date: r.week } : {}) } }); toast('Dépense ajoutée.'); reload(); } catch (err) { toast(err.message, 'error'); }
    }); };
    $$('[data-del-exp]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Supprimer cette dépense ?', 'Elle sera retirée du compte de résultat.', { confirm: 'Supprimer', cancel: 'Garder', danger: true })) return;
      try { await api(`/admin/compta/expenses/${b.dataset.delExp}`, { method: 'DELETE' }); toast('Dépense supprimée.'); reload(); } catch (e) { toast(e.message, 'error'); }
    });
    const cf = $('#cfg-form', p);
    if (cf) {
      const bindDel = () => $$('[data-br-del]', cf).forEach(b => b.onclick = () => b.closest('.cp-br').remove());
      bindDel();
      $('#cg-br-add', cf).onclick = () => { const last = $$('#cg-br .cp-br', cf).at(-1); const to = last ? $$('input', last)[1].value : ''; $('#cg-br', cf).insertAdjacentHTML('beforeend', brRow({ from: to ? Number(to.replace(/\./g, '')) : '', to: null, rate: '' })); bindDel(); };
      $('#cg-br-reset', cf).onclick = async () => {
        if (!await confirmModal('Remettre le barème officiel ?', 'Barème de l’article 220-2 : 20 %, 25 %, 30 %, 35 %, 40 %.', { confirm: 'Remettre', cancel: 'Garder' })) return;
        try { await api('/admin/compta/config', { method: 'PUT', body: { brackets: null } }); toast('Barème officiel rétabli.'); reload(); } catch (e) { toast(e.message, 'error'); }
      };
      cf.onsubmit = e => { e.preventDefault(); withLoading(cf.querySelector('[type=submit]'), async () => {
        const lawyers = Object.fromEntries(d.lawyers.map(l => [l.id, { rate_fees: $(`[data-lf="${l.id}"]`, cf).value.trim(), rate_subs: $(`[data-ls="${l.id}"]`, cf).value.trim(), fixe: $(`[data-lx="${l.id}"]`, cf).value.trim() }]));
        const brackets = $$('#cg-br .cp-br', cf).map(x => { const [a, b, c] = $$('input', x).map(i => i.value.trim()); return { from: a, to: b === '' ? null : b, rate: c }; });
        try { await api('/admin/compta/config', { method: 'PUT', body: { rate_fees: cf.rate_fees.value, rate_subs: cf.rate_subs.value, reserve: cf.reserve.value, capital: cf.capital.value, exempt_first_week: $('#cg-ex', cf).checked, closer_ids: $$('[data-closer]:checked', cf).map(x => +x.dataset.closer), lawyers, brackets } }); toast('Réglages enregistrés.'); reload(); } catch (err) { toast(err.message, 'error'); }
      }); };
    }
  },
  async contrats() {
    const p = panel('contrats');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { contracts } = await api('/admin/contracts');
    const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const STATES = [['entreprise', 'À signer par l’entreprise'], ['signature', 'En attente des signatures'], ['validation', 'À valider'], ['valide', 'Validés'], ['refuse', 'Refusés']];
    const companies = [...new Set(contracts.map(c => c.company).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    const types = [...new Set(contracts.map(c => c.type).filter(Boolean))].sort();
    const pill = c => `<span class="pill s-${{ signature: 'attente', validation: 'attribue', valide: 'cloture', refuse: 'refuse' }[c.status] || 'recue'}">${esc(c.status_label || c.status)}</span>`;
    const row = c => `<tr><td data-label="Référence"><b>${esc(c.ref)}</b><br><span class="muted" style="font-size:.82rem">${fmtDate(c.created_at)}</span></td><td data-label="Contrat">${esc(c.type)}</td><td data-label="Dossier">${c.case_number ? `<a href="/dossier.html?n=${encodeURIComponent(c.case_number)}">${esc(c.case_number)}</a>` : '<span class="muted">—</span>'}</td>
        <td data-label="Entreprise">${esc(c.company)}<br><span class="muted" style="font-size:.82rem">${esc(c.employer_name)}${c.sector_label ? ` · ${esc(c.sector_label)}` : ''}${c.source === 'site' ? ' · site' : ''}</span></td><td data-label="Salarié">${esc(c.employee_name)}<br><span class="muted" style="font-size:.82rem">${esc(c.position)}</span></td>
        <td data-label="Signatures">${['employer', 'employee', 'cabinet'].map(k => `${c.signatures[k] ? '✔' : '○'} ${{ employer: 'Entreprise', employee: 'Salarié', cabinet: 'Cabinet' }[k]}`).join('<br>')}</td>
        <td data-label="État">${pill(c)}${c.refused_by ? `<br><span class="muted" style="font-size:.82rem">par ${esc(c.refused_by)}</span>` : ''}${c.status === 'signature' ? `<br><span class="muted" style="font-size:.82rem">${c.signatures.employer ? `Attend la signature ${c.doc ? 'de l’autre partie' : 'du salarié'}${c.sign_link ? ' (lien)' : ' (Discord)'}` : 'Attend la signature de l’entreprise'} : la validation s’ouvre ensuite.</span>` : ''}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${c.status === 'validation' ? `<button class="btn btn-sm" data-validate="${c.id}">Valider</button>` : ''}${offlineParty(c) ? `<button class="btn btn-sm" data-off="${c.id}" data-party="${offlineParty(c)}">${esc(offlineLabel(offlineParty(c)))}</button>` : ''}${!c.doc && c.status !== 'refuse' ? `<a class="btn btn-ghost btn-sm" href="/espace-client.html?modifier=${c.id}#contrats">Modifier</a>` : ''}${c.company_id ? `<button class="btn btn-ghost btn-sm" data-share="${c.id}">Envoyer au salon</button>` : ''}${me.role >= 2 ? `<button class="btn btn-ghost btn-sm" data-assign="${c.id}">${c.client_ids?.length ? `Attribué (${c.client_ids.length})` : 'Attribuer à un client'}</button>` : ''}${c.can_send ? `<button class="btn btn-sm" data-send="${c.id}">${c.has_discord ? 'Renvoyer au salarié' : 'Envoyer au salarié'}</button>` : ''}${c.sign_link ? `<button class="btn btn-ghost btn-sm" data-sign-link="${esc(c.sign_link)}">Lien de signature</button>` : ''}<a class="btn btn-ghost btn-sm" href="/api/admin/contracts/${c.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-ghost btn-sm" data-print-gta="${c.id}" title="Une image par page, à coller dans l’imprimante du jeu">Impression GTA</button><button class="btn btn-quiet btn-sm" data-del-ct="${c.id}">Supprimer</button></div></td></tr>`;
    const hay = contracts.map(c => norm([c.ref, c.type, c.company, c.employer_name, c.employee_name, c.position, c.case_number, c.status_label, c.status, c.refused_by, c.sector_label].join(' ')));
    p.innerHTML = `<div class="conv-bar card"><div><b>Conventions d’honoraires</b><br><span class="muted" style="font-size:.88rem">Prestations du catalogue, honoraires, durée, avocat référent : signée par le cabinet, puis par l’entreprise.</span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm" id="new-conv">Entreprise</button><button class="btn btn-sm" id="new-conv-p">Client particulier</button></div></div><p class="muted" style="margin-top:0">Les représentants des entreprises abonnées rédigent leurs contrats dans leur espace client (onglet Contrats) ou avec <b>/contrat</b> sur Discord. Après les deux signatures, un avocat valide le contrat ici ou depuis le salon des nouvelles demandes.</p>
      ${contracts.length ? `<div class="toolbar">
        <input class="input search" type="search" name="q" placeholder="Rechercher : référence, entreprise, gérant, salarié, poste, dossier" aria-label="Rechercher un contrat">
        <select class="input" name="type" aria-label="Type"><option value="">Tous les types</option>${types.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>
        <select class="input" name="company" aria-label="Entreprise"><option value="">Toutes les entreprises</option>${companies.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
        <select class="input" name="status" aria-label="État"><option value="">Tous les états</option>${STATES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <select class="input" name="case" aria-label="Dossier"><option value="">Avec ou sans dossier</option><option value="with">Joints à un dossier</option><option value="without">Sans dossier</option></select>
      </div>
      <p class="muted" id="ct-count" style="font-size:.88rem;margin:8px 0"></p>
      <div class="table-wrap"><table class="data stack"><thead><tr><th>Référence</th><th>Contrat</th><th>Dossier</th><th>Entreprise</th><th>Salarié</th><th>Signatures</th><th>État</th><th></th></tr></thead><tbody id="ct-body"></tbody></table></div>
      <div class="empty" id="ct-empty" hidden><h3>Aucun contrat ne correspond</h3><p>Modifiez la recherche ou les filtres.</p></div>`
      : '<div class="empty"><h3>Aucun contrat</h3><p>Les contrats rédigés avec /contrat sur Discord apparaîtront ici.</p></div>'}`;
    if (!contracts.length) return;
    const f = { q: '', type: '', company: '', status: '', case: '' };
    const render = () => {
      const words = norm(f.q).split(/\s+/).filter(Boolean);
      const shown = contracts.filter((c, i) => words.every(w => hay[i].includes(w))
        && (!f.type || c.type === f.type) && (!f.company || c.company === f.company) && (!f.status || c.status === f.status)
        && (!f.case || (f.case === 'with' ? !!c.case_number : !c.case_number)));
      $('#ct-body', p).innerHTML = shown.map(row).join('');
      $$('[data-del-ct]', p).forEach(b => b.onclick = async () => {
        const k = contracts.find(x => x.id === +b.dataset.delCt);
        if (!await confirmModal(`Supprimer le contrat ${k.ref} ?`, `${k.employee_name} (${k.position}) chez ${k.company}. Le contrat disparaît définitivement, pour l’entreprise comme pour le salarié.`, { confirm: 'Supprimer', danger: true })) return;
        try { await api(`/contracts/${k.id}`, { method: 'DELETE' }); toast('Contrat supprimé.'); loaders.contrats(); } catch (e) { toast(e.message, 'error'); }
      });
      $$('[data-send]', p).forEach(b => b.onclick = async () => { if (await sendToEmployee(contracts.find(x => x.id === +b.dataset.send))) loaders.contrats(); });
      $$('[data-off]', p).forEach(b => b.onclick = async () => { if (await offlineSign(contracts.find(x => x.id === +b.dataset.off), b.dataset.party)) loaders.contrats(); });
      $$('[data-share]', p).forEach(b => b.onclick = async () => { try { await api(`/contracts/${b.dataset.share}/share-company`, { method: 'POST' }); toast('Document envoyé dans le salon de l’entreprise.'); } catch (e) { toast(e.message, 'error'); } });
      $('#new-conv', p).onclick = async () => { if (await conventionModal()) loaders.contrats(); };
    $('#new-conv-p', p).onclick = async () => { if (await conventionParticulierModal()) loaders.contrats(); };
      $$('[data-assign]', p).forEach(b => b.onclick = async () => { const { users } = await api('/admin/companies'); if (await assignModal(contracts.find(x => x.id === +b.dataset.assign), users)) { toast('Contrat attribué : le client le retrouve dans son espace.'); loaders.contrats(); } });
      $$('[data-sign-link]', p).forEach(b => b.onclick = async () => {
        try { await navigator.clipboard.writeText(b.dataset.signLink); toast('Lien copié : envoyez-le au salarié.'); } catch { prompt('Lien de signature à envoyer :', b.dataset.signLink); }
      });
      $$('[data-validate]', p).forEach(b => b.onclick = async () => {
        const k = contracts.find(x => x.id === +b.dataset.validate);
        if (!await confirmModal(`Valider le contrat ${k.ref} ?`, `Vous validez pour le cabinet le contrat de ${k.employee_name} (${k.position}) chez ${k.company}. La version définitive est envoyée aux deux parties.`, { confirm: 'Valider le contrat' })) return;
        try { await api(`/admin/contracts/${k.id}/validate`, { method: 'POST' }); toast('Contrat validé.'); loaders.contrats(); } catch (e) { toast(e.message, 'error'); }
      });
      $('.table-wrap', p).hidden = !shown.length;
      $('#ct-empty', p).hidden = !!shown.length;
      $('#ct-count', p).textContent = shown.length === contracts.length ? `${contracts.length} contrat${contracts.length > 1 ? 's' : ''}` : `${shown.length} sur ${contracts.length} contrats`;
    };
    let t;
    $$('.toolbar [name]', p).forEach(el => el.addEventListener(el.type === 'search' ? 'input' : 'change', () => { clearTimeout(t); t = setTimeout(() => { f[el.name] = el.value; render(); }, el.type === 'search' ? 200 : 0); }));
    render();
  },

  async actualites() {
    const p = panel('actualites');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { news } = await api('/admin/news');
    const missing = news.filter(n => n.published && !n.on_discord).length;
    p.innerHTML = `<div class="card-head"><h2 style="margin:0;font-size:1.6rem">Actualités</h2><button class="btn" id="add-news">Publier un article</button></div>
      <div class="card" style="margin:0 0 20px;display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap"><p class="muted" style="margin:0">Chaque article publié est annoncé dans le salon Discord <b>#actualités</b> : image, résumé et bouton vers l’article complet.</p>${missing ? `<button class="btn btn-ghost btn-sm" id="news-send">Envoyer ${missing > 1 ? `les ${missing} articles manquants` : 'l’article manquant'} sur Discord</button>` : ''}<p class="form-error" id="news-err" hidden style="margin:0;flex-basis:100%"></p></div>
      ${news.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Titre</th><th>Catégorie</th><th>Date</th><th>État</th><th></th></tr></thead><tbody>
      ${news.map(n => `<tr><td data-label="Titre"><a href="/actualites.html?a=${encodeURIComponent(n.slug)}" target="_blank">${esc(n.title)}</a></td><td data-label="Catégorie">${esc(n.category)}</td><td data-label="Date">${fmtDate(n.created_at)}</td>
        <td data-label="État">${n.published ? '<span class="pill s-cloture">Publié</span>' : '<span class="pill neutral">Brouillon</span>'}${n.on_discord ? '<br><span class="muted" style="font-size:.85rem">Sur Discord</span>' : ''}</td>
        <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-edit-news="${n.id}">Modifier</button> <button class="btn btn-quiet btn-sm" data-del-news="${n.id}">Supprimer</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><h3>Aucun article</h3></div>'}`;
    // Actualités automatiques de la veille : publiées d'office, masquables
    const auto = await api('/admin/auto-news').then(r => r.news).catch(() => []);
    p.insertAdjacentHTML('beforeend', `<div class="card" style="margin-top:24px"><div class="card-head"><h3 style="margin:0">Actualités automatiques (veille)</h3><span class="muted" style="font-size:.85rem">${auto.length} article${auto.length > 1 ? 's' : ''}</span></div>
      <p class="muted" style="margin-top:0">Rédigées chaque matin par la veille à partir des publications officielles (LégiFrat, DOJ), avec une illustration générée par IA. Elles sont publiées d’office ; « Masquer » les retire du site.</p>
      ${auto.length ? `<ul class="list-plain fee-list">${auto.map(n => `<li><span><a href="/actualites.html?a=${encodeURIComponent(n.slug)}" target="_blank">${esc(n.title)}</a><br><span class="muted" style="font-size:.8rem">${esc(n.category)} · ${fmtDate(n.created_at)}${n.hidden ? ' · <b>masqué</b>' : ''}</span></span>
        <button class="btn btn-ghost btn-sm" data-auto-hide="${esc(n.slug)}" data-hidden="${n.hidden ? 1 : 0}">${n.hidden ? 'Afficher' : 'Masquer'}</button></li>`).join('')}</ul>` : '<p class="muted">Aucun article automatique pour le moment : le premier paraîtra à la prochaine veille.</p>'}</div>`);
    $$('[data-auto-hide]', p).forEach(b => b.onclick = async () => {
      try { await api(`/admin/auto-news/${b.dataset.autoHide}`, { method: 'PATCH', body: { hidden: b.dataset.hidden !== '1' } }); toast(b.dataset.hidden === '1' ? 'Article de nouveau visible.' : 'Article masqué du site.'); loaders.actualites(); }
      catch (e) { toast(e.message, 'error'); }
    });
    $('#add-news').onclick = () => newsModal();
    const send = $('#news-send', p);
    if (send) send.onclick = () => withLoading(send, async () => {
      try { const r = await api('/admin/news/discord', { method: 'POST' }); await loaders.actualites();
        if (r.error) { const e = $('#news-err', p); e.textContent = `${r.done} envoyé(s). Arrêt : ${r.error}.`; e.hidden = false; } else toast(`${r.done} article(s) envoyé(s) sur Discord${r.left ? `, encore ${r.left} : cliquez à nouveau` : ''}.`); }
      catch (x) { toast(x.message, 'error'); }
    });
    $$('[data-edit-news]', p).forEach(b => b.onclick = () => newsModal(news.find(n => n.id === +b.dataset.editNews)));
    $$('[data-del-news]', p).forEach(b => b.onclick = async () => {
      if (!await confirmModal('Supprimer cet article ?', 'Cette action est définitive. Son annonce sur Discord est retirée aussi.', { confirm: 'Supprimer', danger: true })) return;
      try { await api(`/admin/news/${b.dataset.delNews}`, { method: 'DELETE' }); toast('Article supprimé.'); loaders.actualites(); } catch (e) { toast(e.message, 'error'); }
    });
  },

  async parametres() {
    const p = panel('parametres');
    p.innerHTML = '<span class="loader">Chargement</span>';
    const { settings, status, price_display } = await api('/admin/settings');
    const ok = b => b ? '<span class="pill s-cloture">Configuré</span>' : '<span class="pill s-refuse">Manquant</span>';
    p.innerHTML = `<form class="card form" id="price-form" style="margin-bottom:22px">
        <h2 style="margin:0">Affichage des tarifs documentaires</h2>
        <p class="muted" style="margin:0">Modules des entreprises et actes des particuliers, sur le site (honoraires, calculateur, prise de rendez-vous, registre). Les prix saisis dans Prestations ne changent pas.</p>
        <div class="seg" role="radiogroup">${Object.entries(PRICE_DISPLAY).map(([k, l]) => `<label class="check"><input type="radio" name="price_display" value="${k}" ${price_display === k ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
        <p class="hint" style="margin:0">Par semaine : un CDI saisi à 59.900 $ / mois s’affiche 15.000 $ / semaine, un bail d’habitation 20.000 $ / acte (ce que le client paie vraiment). Par mois : les tarifs s’affichent tels qu’ils sont saisis.</p>
      </form>
      <div class="grid-main">
      <form class="card form" id="settings-form" novalidate>
        <h2 style="margin:0">Salons et rôles Discord</h2>
        <p class="muted" style="margin:0">Collez les identifiants (mode développeur de Discord, clic droit puis « Copier l'identifiant »). Plusieurs rôles possibles, séparés par des virgules. Laissez vide pour reprendre la valeur de l'environnement.</p>
        <h3 style="margin:12px 0 0;font-size:1.2rem">Salons de notification</h3>
        <p class="hint" style="margin:0">Dossiers clôturés : le salon se choisit dans la page <a href="#clotures">Dossiers clôturés</a>.</p>
        ${settings.filter(s => (s.key.startsWith('channel_') || s.key.startsWith('category_')) && !['channel_closed', 'channel_archives'].includes(s.key)).map(field).join('')}
        <h3 style="margin:12px 0 0;font-size:1.2rem">Rôles et accès</h3>
        ${settings.filter(s => s.key.startsWith('role_')).map(field).join('')}
        <div><button class="btn" type="submit">Enregistrer les paramètres</button></div>
      </form>
      <aside class="card"><h3>État de la connexion Discord</h3>
        <dl class="recap" style="border:0">
          <div><dt>Connexion OAuth2</dt><dd>${ok(status.oauth)}</dd></div>
          <div><dt>Bot (notifications)</dt><dd>${ok(status.bot)}</dd></div>
          <div><dt>Commandes slash</dt><dd>${ok(status.interactions)}</dd></div>
          <div><dt>Serveur Discord</dt><dd>${ok(status.guild)}</dd></div>
        </dl>
        <div style="border-top:1px solid var(--line);margin-top:14px;padding-top:14px"><h3 style="margin:0 0 8px">Permissions du bot</h3><div id="bot-perms"><span class="loader">Vérification</span></div></div>
        <p class="muted" style="font-size:.88rem">Les secrets (token du bot, secret OAuth2) se règlent uniquement dans les variables d'environnement Vercel, jamais ici.</p>
        <p class="muted" style="font-size:.88rem">Correspondance des rôles : Citoyen (aucun rôle), ${ROLES.slice(1).map(esc).join(', ')}. Les rôles Discord sont relus à chaque connexion.</p>
        <div style="border-top:1px solid var(--line);margin-top:18px;padding-top:18px;display:grid;grid-template-columns:minmax(0,1fr);gap:10px" class="tools-col">
          <h3 style="margin:0">Outils</h3>
          <button class="btn btn-sm" id="install-bienvenue">👋 Installer le message de bienvenue</button>
          <button class="btn btn-sm" id="install-reviews">⭐ Installer les avis</button>
          <button class="btn btn-sm" id="install-tickets">🎫 Installer les tickets</button>
          <button class="btn btn-ghost btn-sm" id="install-cmds">Installer les commandes Discord</button>
          <button class="btn btn-ghost btn-sm" id="test-channels">Tester les salons</button>
          <button class="btn btn-ghost btn-sm" id="post-welcome">Publier le message d'accueil</button>
          <button class="btn btn-ghost btn-sm" id="post-archives">Installer l’en-tête des archives</button>
          <button class="btn btn-ghost btn-sm" id="assistant-diag">Diagnostic de l’assistant (le bot répond-il aux messages ?)</button>
          <button class="btn btn-ghost btn-sm" id="post-doc-archives">Installer le salon « Mes archives » (documents des entreprises)</button>
          <p class="hint" style="margin:0">Publie dans le salon d'accueil un message avec des boutons vers la prise de rendez-vous, les demandes et l'espace client. Pensez à l'épingler.</p>
          <div id="tools-out" class="muted" style="font-size:.88rem"></div></div></aside></div>`;
    // Permissions du bot : liste cochée et bouton pour les lui donner en un clic (nouvelle autorisation Discord)
    const drawPerms = async () => {
      const box = $('#bot-perms');
      try {
        const r = await api('/admin/discord/permissions');
        const miss = r.perms.filter(x => !x.ok);
        box.innerHTML = !r.in_guild ? `<p class="form-error" style="margin:0 0 8px">Le bot n’est pas sur le serveur Discord.</p>`
          : `<ul class="list-plain perm-list">${r.perms.map(x => `<li><span aria-hidden="true">${x.ok ? '✅' : '❌'}</span> ${esc(x.label)}</li>`).join('')}
            <li><span aria-hidden="true">${r.members_intent ? '✅' : '❌'}</span> Liste des membres (Developer Portal › Bot › Server Members Intent)</li></ul>`;
        if (r.invite_url && (!r.in_guild || miss.length)) box.innerHTML += `<a class="btn btn-sm" href="${esc(r.invite_url)}" target="_blank" rel="noopener">${r.in_guild ? 'Donner les permissions au bot' : 'Ajouter le bot au serveur'}</a> <button class="btn btn-ghost btn-sm" id="perm-again">Revérifier</button>`;
        $('#perm-again', box)?.addEventListener('click', drawPerms);
      } catch (err) { box.innerHTML = `<p class="form-error" style="margin:0">${esc(err.message)}</p>`; }
    };
    drawPerms();
    $('#install-bienvenue').onclick = e => withLoading(e.currentTarget, async () => {
      let msg;
      try { const r = await api('/admin/discord/bienvenue', { method: 'POST' }); const p = await api('/admin/discord/permissions').catch(() => null);
        const no = p?.perms?.some(x => x.key === 'MANAGE_NICKNAMES' && !x.ok);
        msg = `<p style="color:var(--ok)">Message de bienvenue ${r.created ? 'publié et épinglé' : 'mis à jour'} dans le salon « bienvenue ».</p>${no ? '<p class="form-error">Il manque au bot la permission « Gérer les pseudos » : cliquez sur « Donner les permissions au bot » ci-dessus.</p>' : ''}`;
        await this.parametres(); }
      catch (err) { msg = `<p class="form-error">${esc(err.message)}</p>`; }
      $('#tools-out').innerHTML = msg;
    });
    $('#install-reviews').onclick = e => withLoading(e.currentTarget, async () => {
      let msg;
      try { const r = await api('/admin/discord/reviews', { method: 'POST' }); msg = `<p style="color:var(--ok)">Message des avis ${r.created ? 'publié et épinglé' : 'mis à jour'} dans le salon « avis ». Les demandes d’avis et la relance partent toutes seules.</p>`; await this.parametres(); }
      catch (err) { msg = `<p class="form-error">${esc(err.message)}</p>`; }
      $('#tools-out').innerHTML = msg;
    });
    $('#install-tickets').onclick = e => withLoading(e.currentTarget, async () => {
      let msg;
      try { const r = await api('/admin/discord/tickets', { method: 'POST' }); toast('Tickets installés.');
        msg = `<p style="color:var(--ok)">Tickets ${r.created ? 'installés : le panneau est publié et épinglé' : 'mis à jour'} dans le salon « ouvrir-un-ticket ».${r.command ? ' La commande /ticket fonctionne aussi.' : ''}</p>${r.command ? '' : '<p class="form-error">La commande /ticket n’a pas pu être ajoutée : cliquez sur « Installer les commandes Discord ».</p>'}`;
        await this.parametres(); }
      catch (err) { msg = `<p class="form-error">${esc(err.message)}</p>`; }
      $('#tools-out').innerHTML = msg;
    });
    $('#install-cmds').onclick = e => withLoading(e.currentTarget, async () => {
      try { const r = await api('/admin/discord/commands', { method: 'POST' }); $('#tools-out').innerHTML = `<p style="color:var(--ok)">Commandes installées : ${esc(r.commands.join(', '))}.</p>`; toast('Commandes Discord installées.'); }
      catch (err) { $('#tools-out').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
    });
    $('#post-archives').onclick = e => withLoading(e.currentTarget, async () => {
      try { const r = await api('/admin/archives/header', { method: 'POST' }); $('#tools-out').innerHTML = `<p style="color:var(--ok)">En-tête des archives ${r.created ? 'publié et épinglé' : 'mis à jour'} dans le salon des archives.</p>`; } catch (err) { $('#tools-out').innerHTML = `<p style="color:var(--danger)">${esc(err.message)}</p>`; }
    });
    $('#assistant-diag').onclick = e => withLoading(e.currentTarget, async () => {
      try { const r = await api('/admin/assistant/scan', { method: 'POST' });
        $('#tools-out').innerHTML = `<p style="margin:0 0 6px">${r.app_id ? '' : '<b>DISCORD_APPLICATION_ID manquant dans Vercel.</b> '}${r.last_run ? `Dernier passage de la tâche planifiée : ${esc(new Date(r.last_run).toLocaleString('fr-FR'))}.` : '<b>La tâche planifiée n’est jamais passée</b> : vérifiez cron-job.org.'}${r.configured ? '' : ' Aucun « Salon de l’assistant » renseigné ci-dessus (les salons d’entreprise et des clients sont surveillés d’office).'}</p>
          <ul class="list-plain">${r.channels.map(c => `<li style="display:block"><b>${esc(c.name)}</b> <span class="muted">${esc(c.id)}</span><br><span style="color:${c.ok ? 'var(--ok)' : '#D9A55B'}">${esc(c.text)}</span>${c.detail ? `<br><span class="muted" style="font-size:.8rem">Discord : ${c.detail.status}${c.detail.code ? ` · code ${c.detail.code}` : ''} · ${c.detail.messages.length} message(s) visibles par le bot</span>${c.detail.messages.map(m => `<br><span style="font-size:.8rem">• ${esc(new Date(m.at).toLocaleTimeString('fr-FR'))} · ${esc(m.author)}${m.bot ? ' (bot)' : ''} : ${m.empty ? '<b style="color:#D9A55B">texte invisible</b>' : `« ${esc(m.text)} »`} → ${m.bot ? 'ignoré (bot)' : m.intent ? `demande reconnue : ${esc(m.intent)}` : 'pas une demande'}${m.seen ? ' · déjà lu' : ' · pas encore lu'}</span>`).join('')}` : ''}</li>`).join('') || '<li>Aucun salon surveillé.</li>'}</ul>`;
      } catch (err) { $('#tools-out').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
    });
    $('#post-doc-archives').onclick = e => withLoading(e.currentTarget, async () => {
      try { const r = await api('/admin/doc-archives/panel', { method: 'POST' }); $('#tools-out').innerHTML = `<p style="color:var(--ok)">Salon « Mes archives » ${r.created ? 'installé : message publié et épinglé' : 'mis à jour'}. Chaque patron y clique sur « Voir mes archives » et voit, lui seul, les documents de ses entreprises.</p>`; }
      catch (err) { $('#tools-out').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
    });
    $('#post-welcome').onclick = e => withLoading(e.currentTarget, async () => {
      try { await api('/admin/discord/welcome', { method: 'POST' }); $('#tools-out').innerHTML = '<p style="color:var(--ok)">Message d’accueil publié. Épinglez-le dans le salon (clic droit → Épingler).</p>'; toast('Message d’accueil publié.'); }
      catch (err) { $('#tools-out').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
    });
    $('#test-channels').onclick = e => withLoading(e.currentTarget, async () => {
      try { const { results } = await api('/admin/discord/test', { method: 'POST' });
        $('#tools-out').innerHTML = `<ul class="list-plain">${results.map(r => `<li><span>${esc(r.label)}</span><span class="pill ${r.ok ? 's-cloture' : 's-refuse'}">${r.ok ? 'Reçu' : esc(r.error)}</span></li>`).join('')}</ul>`;
      } catch (err) { $('#tools-out').innerHTML = `<p class="form-error">${esc(err.message)}</p>`; }
    });
    $$('#price-form input', p).forEach(r => r.onchange = async () => {
      try { await api('/admin/settings/price-display', { method: 'PUT', body: { mode: r.value } }); toast(`Tarifs affichés : ${PRICE_DISPLAY[r.value].toLowerCase()}.`); } catch (err) { toast(err.message, 'error'); }
    });
    $('#settings-form').onsubmit = async e => {
      e.preventDefault();
      await withLoading($('button[type=submit]', e.target), async () => {
        try { await api('/admin/settings', { method: 'PUT', body: { settings: Object.fromEntries(new FormData(e.target)) } }); toast('Paramètres enregistrés.'); }
        catch (err) { toast(err.message, 'error'); }
      });
    };
  }
};

const field = s => `<div class="field"><label for="set-${s.key}">${esc(s.label)}</label><input class="input" id="set-${s.key}" name="${s.key}" value="${esc(s.value)}" inputmode="numeric" placeholder="Identifiant Discord"><p class="hint">Variable d'environnement : ${esc(s.env)}</p></div>`;

let serviceCache = [];
let svcFilter = '';

async function serviceModal(svc, domain = '') {
  const dom = svc?.domain || domain || 'penal';
  const groupsOf = d => [...new Set(serviceCache.filter(s => s.domain === d).map(s => s.group_name))];
  const unitLabel = u => u ? u.replace('/ ', 'par ') : 'forfait (prix unique)';
  const r = await modal({ title: svc ? 'Modifier la prestation' : 'Ajouter une prestation', confirm: svc ? 'Enregistrer' : 'Ajouter la prestation',
    body: `<div class="form" style="gap:16px">
      <div class="form-row">
        <div class="field"><label for="sv-dom">Module</label><select class="input" id="sv-dom" name="domain">${DOMAINS.map(d => `<option value="${d.slug}" ${d.slug === dom ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="sv-grp">Rubrique</label><input class="input" id="sv-grp" name="group_name" list="sv-groups" maxlength="80" value="${esc(svc?.group_name || groupsOf(dom)[0] || '')}" placeholder="Ex. : Représentation et défense">
          <datalist id="sv-groups">${groupsOf(dom).map(g => `<option value="${esc(g)}">`).join('')}</datalist><p class="hint">Choisissez une rubrique existante ou tapez-en une nouvelle.</p></div>
      </div>
      <div class="field"><label for="sv-name">Intitulé</label><input class="input" id="sv-name" name="name" required minlength="3" maxlength="140" value="${esc(svc?.name || '')}" placeholder="Ex. : Défense pour délit majeur"></div>
      <div class="field"><label for="sv-desc">Description (facultatif)</label><input class="input" id="sv-desc" name="description" maxlength="400" value="${esc(svc?.description || '')}"></div>
      <div class="form-row">
        <div class="field"><label for="sv-price">Prix ($)</label><input class="input" id="sv-price" name="price" inputmode="numeric" value="${svc?.price ?? ''}" placeholder="Ex. : 24900"><p class="hint">Vide = sur devis · 0 = offert</p></div>
        <div class="field"><label for="sv-unit">Facturation</label><select class="input" id="sv-unit" name="price_unit">${PRICE_UNITS.map(u => `<option value="${esc(u)}" ${(svc?.price_unit ?? '/ mois') === u ? 'selected' : ''}>${esc(unitLabel(u))}</option>`).join('')}</select></div>
      </div>
      <div class="form-row">
        <div class="field"><label for="sv-sort">Ordre d'affichage (facultatif)</label><input class="input" id="sv-sort" name="sort_order" type="number" value="${svc?.sort_order ?? ''}"></div>
        <div class="field"><span class="label">Aperçu</span><p id="sv-preview" style="margin:8px 0 0"></p></div>
      </div>
      <label class="check"><input type="checkbox" name="active" ${svc?.active === false ? '' : 'checked'}> Visible sur le site et à la prise de rendez-vous</label></div>`,
    onOpen: d => {
      const upd = () => { const v = $('#sv-price', d).value.trim(); $('#sv-preview', d).innerHTML = `<span class="price-tag${v === '0' ? ' free' : ''}">${esc(fmtPrice(v === '' ? null : Number(v.replace(/[\s$]/g, '')) || 0, $('#sv-unit', d).value))}</span>`; };
      $('#sv-price', d).oninput = upd; $('#sv-unit', d).onchange = upd; upd();
      $('#sv-dom', d).onchange = e => { $('#sv-groups', d).innerHTML = groupsOf(e.target.value).map(g => `<option value="${esc(g)}">`).join(''); };
    },
    onSubmit: (data, form) => {
      const body = { ...data, active: form.querySelector('[name=active]').checked, price: data.price.trim() === '' ? null : data.price, sort_order: data.sort_order === '' ? undefined : +data.sort_order };
      return api(svc ? `/admin/services/${svc.id}` : '/admin/services', { method: svc ? 'PATCH' : 'POST', body });
    } });
  if (r) { toast(svc ? 'Prestation enregistrée.' : 'Prestation ajoutée au catalogue.'); loaders.prestations(); }
}

const filters = { q: '', category: '', domain: '', status: '', lawyer: '', archived: '' };
async function loadCases() {
  const box = $('#case-results');
  box.innerHTML = '<span class="loader">Recherche</span>';
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
  try {
    const { cases } = await api(`/admin/cases?${qs}`);
    const lawyers = await getLawyers();
    box.innerHTML = cases.length ? `<p class="muted" style="font-size:.88rem">${cases.length} dossier${cases.length > 1 ? 's' : ''}</p><div class="table-wrap"><table class="data stack"><thead><tr><th>Dossier</th><th>Client</th><th>Objet</th><th>Domaine</th><th>Statut</th><th>Avocat</th><th>Mise à jour</th></tr></thead><tbody>
      ${cases.map(c => `<tr class="clickable" data-href="/dossier.html?n=${encodeURIComponent(c.number)}">
        <td data-label="Dossier"><a class="num" href="/dossier.html?n=${encodeURIComponent(c.number)}">${esc(c.number)}</a></td>
        <td data-label="Client">${c.client_name ? esc(c.client_name) : '<span class="muted">—</span>'}</td><td data-label="Objet">${esc(c.title)}<br>${categoryPill(c.category)}</td><td data-label="Domaine">${esc(domainName(c.domain))}</td>
        <td data-label="Statut">${statusPill(c.status)}</td>
        <td data-label="Avocat"><select class="input" style="padding:7px 34px 7px 10px;font-size:.88rem;min-width:150px" data-assign="${esc(c.number)}" aria-label="Attribuer ${esc(c.number)}" ${['cloture', 'refuse'].includes(c.status) ? 'disabled' : ''}>
          <option value="">Non attribué</option>${lawyers.filter(l => l.active || l.user_id === c.lawyer_id).map(l => `<option value="${l.user_id}" ${l.user_id === c.lawyer_id ? 'selected' : ''} ${c.client_referent_id && l.user_id !== c.client_referent_id ? 'disabled' : ''}>${esc(l.display_name)}${l.user_id === c.client_referent_id ? ' (référent)' : ''}</option>`).join('')}</select>
          ${c.lawyer_id && c.lawyer_accepted === null ? '<div class="muted" style="font-size:.75rem;margin-top:4px">En attente de réponse</div>' : ''}</td>
        <td data-label="Mise à jour">${fmtDate(c.updated_at)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><h3>Aucun dossier ne correspond</h3><p>Modifiez la recherche ou les filtres.</p></div>';
    $$('[data-assign]', box).forEach(s => s.onchange = async () => {
      if (!s.value) { toast("Pour retirer un avocat, attribuez le dossier à un autre avocat.", 'error'); return loadCases(); }
      try { const r = await api(`/cases/${encodeURIComponent(s.dataset.assign)}/assign`, { method: 'POST', body: { lawyer_id: +s.value } }); toast(`${s.dataset.assign} attribué à ${r.case.lawyer_name}.`); loadCases(); }
      catch (e) { toast(e.message, 'error'); loadCases(); }
    });
  } catch (e) { box.innerHTML = `<p class="form-error">${esc(e.message)}</p>`; }
}

// Qualité du client : particulier (personne physique) et, en plus, représentant d'entreprises (personnes morales)
const kindPills = c => c.role >= 1 ? `<span class="pill s-cloture">${esc(roleName(c.role))}</span>`
  : `<span class="pill" data-kind="pp">Particulier</span>${(c.companies || []).map(x => ` <span class="pill s-cloture" data-kind="pm">Entreprise · ${esc(x.name)}</span>`).join('')}${c.badges?.entreprise && !(c.companies || []).length ? ' <span class="pill s-attente_docs" data-kind="todo" title="Badge « Entreprise » sur Discord : rattachez-le à son entreprise depuis sa fiche">Badge Entreprise · à rattacher</span>' : ''}`;

async function loadClients() {
  const box = $('#client-results');
  box.innerHTML = '<span class="loader">Recherche</span>';
  const q = $('#client-q').value.trim();
  const { clients } = await api(`/admin/clients${q ? '?q=' + encodeURIComponent(q) : ''}`);
  box.innerHTML = clients.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Compte</th><th>Identifiant Discord</th><th>Avocat référent</th><th>Dossiers</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
    ${clients.map(c => `<tr><td data-label="Compte"><b>${esc(c.rp_name || c.global_name || c.username)}</b> ${kindPills(c)}<br><span class="muted" style="font-size:.82rem">@${esc(c.username)}</span>${c.disabled ? ' <span class="pill s-refuse">Désactivé</span>' : ''}${c.in_guild ? '' : ' <span class="pill s-recue">A quitté le serveur</span>'}</td>
      <td data-label="Discord" class="muted">${esc(c.discord_id)}</td><td data-label="Référent">${c.referent_name ? esc(c.referent_name) : '<span class="muted">—</span>'}</td>
      <td data-label="Dossiers">${c.cases_count} (${c.open_cases} en cours)</td><td data-label="Connexion">${c.last_login ? fmtDateTime(c.last_login) : '<span class="muted">Jamais (membre Discord)</span>'}</td>
      <td><button class="btn btn-ghost btn-sm" data-client="${c.id}">Fiche</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><h3>Aucun compte trouvé</h3></div>';
  $$('[data-client]', box).forEach(b => b.onclick = () => clientModal(+b.dataset.client));
}

// Abonnement enregistré directement par l'administration (entreprise ou client) : formule, modules, règlement

// Attribuer un contrat à des clients : ils le retrouvent dans leur espace
async function assignModal(k, users) {
  let ids = [...(k.client_ids || [])];
  const U = new Map(users.map(u => [u.id, u]));
  return modal({ title: `Attribuer ${k.ref}`, confirm: 'Enregistrer', wide: true,
    body: `<p class="muted" style="margin-top:0">${esc(k.type_label)} · ${esc(k.company || '')}${k.employee_name ? ` · ${esc(k.employee_name)}` : ''}. Les clients choisis le retrouvent dans leur espace (onglet Contrats) et sont prévenus sur Discord. Les représentants de l’entreprise le voient déjà.</p>
      <input class="input" id="as-q" type="search" placeholder="Rechercher un client (pseudo Discord, nom RP)" aria-label="Rechercher un client">
      <div id="as-sel" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px"></div><div id="as-hits" style="display:grid;gap:4px;margin-top:6px"></div>`,
    onOpen: d => {
      const draw = () => { $('#as-sel', d).innerHTML = ids.map(id => `<span class="rep-tag">${esc(U.get(id)?.name || `#${id}`)}<button type="button" data-unas="${id}" aria-label="Retirer">×</button></span>`).join('') || '<span class="muted" style="font-size:.88rem">Aucun client choisi.</span>';
        $$('[data-unas]', d).forEach(b => b.onclick = () => { ids = ids.filter(x => x !== +b.dataset.unas); draw(); }); };
      draw();
      $('#as-q', d).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-as]', d)?.click(); } };
      $('#as-q', d).oninput = e => {
        const q = e.target.value.trim().toLowerCase();
        const hits = q.length < 2 ? [] : users.filter(u => !ids.includes(u.id) && `${u.name} ${u.username}`.toLowerCase().includes(q)).slice(0, 6);
        $('#as-hits', d).innerHTML = hits.map(u => `<button type="button" class="btn btn-ghost btn-sm" style="justify-content:flex-start" data-as="${u.id}">+ ${esc(u.name)} <span class="muted">@${esc(u.username || '')}</span></button>`).join('');
        $$('[data-as]', d).forEach(b => b.onclick = () => { ids.push(+b.dataset.as); e.target.value = ''; $('#as-hits', d).innerHTML = ''; draw(); });
      };
    },
    onSubmit: () => api(`/admin/contracts/${k.id}/clients`, { method: 'PUT', body: { user_ids: ids } }) });
}

async function clientModal(id) {
  const [{ client: c, cases, appointments, rights: R, contracts, all_companies: allCos = [] }, lawyers] = await Promise.all([api(`/admin/clients/${id}`), getLawyers(true)]);
  const canManage = me.role >= 3 || c.site_role < 2;
  const openCases = cases.filter(k => !['cloture', 'refuse'].includes(k.status)).length;
  const r = await modal({ title: c.rp_name || c.global_name || c.username, confirm: 'Enregistrer', cancel: 'Fermer', wide: true,
    onOpen: d => {
      // Personne morale : rattacher ou détacher une entreprise représentée
      const link = async (company_id, action) => { try { const r = await api(`/admin/clients/${c.id}/companies`, { method: 'POST', body: { company_id, action } }); toast(action === 'remove' ? `Détaché de ${r.company.name}.` : `Rattaché à ${r.company.name} : il la représente maintenant.`); d.close(); d.remove(); clientModal(c.id); loadClients(); } catch (e) { toast(e.message, 'error'); } };
      $$('[data-unlink]', d).forEach(x => x.onclick = () => link(+x.dataset.unlink, 'remove'));
      const cb = $('#cl-channel', d); if (cb) cb.onclick = async () => { try { await api(`/admin/clients/${c.id}/channel`, { method: 'POST' }); toast('Salon Discord du client créé.'); d.close(); d.remove(); clientModal(c.id); } catch (e) { toast(e.message, 'error'); } };
      ficheClientInline($('#cl-fiche-box', d), c.id, { saveButton: false }).catch(e => { $('#cl-fiche-box', d).innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
      $('#cl-nc', d).onclick = () => import('./case-new.mjs').then(m => m.newCaseModal({ clientId: c.id })).then(r => { if (r?.case) location.href = `/dossier.html?n=${r.case.number}`; });
      const cv = $('#cl-conv', d); if (cv) cv.onclick = () => conventionParticulierModal({ clientId: c.id });
      const chs = $('#cl-ch-save', d); if (chs) chs.onclick = async () => { try { const r = await api(`/admin/clients/${c.id}/channel`, { method: 'PUT', body: { channel_id: $('#cl-ch', d).value } });
        toast(!r.channel_id ? 'Salon détaché : le client reçoit ses documents en message privé.' : r.test?.ok ? 'Salon lié : un message de confirmation y a été publié.' : `Salon enregistré, mais le bot ne peut pas y écrire : ${r.test?.reason || ''}`, r.channel_id && !r.test?.ok ? 'error' : undefined);
        d.close(); d.remove(); clientModal(c.id); } catch (e) { toast(e.message, 'error'); } };
      const cht = $('#cl-ch-test', d); if (cht) cht.onclick = async () => { const r = await api(`/admin/clients/${c.id}/channel/test`, { method: 'POST' }).catch(e => ({ reason: e.message })); toast(r.ok ? 'Test publié dans le salon du client.' : r.reason, r.ok ? undefined : 'error'); };
      const lb = $('#cl-link', d); if (lb) lb.onclick = () => { const v = +$('#cl-co', d).value; if (v) link(v, 'add'); else toast('Choisissez l’entreprise.', 'error'); };
      const b = $('#cl-sub', d); if (b) b.onclick = async () => {
      const name = c.rp_name || c.global_name || c.username;
      const { companies } = await api('/admin/companies');
      const sr = await subscriptionModal({ title: `Abonnement — ${name}`, who: name, url: `/admin/users/${c.id}/subscription`, companies: companies.filter(x => x.reps.some(r => r.id === c.id)).map(x => x.name) });
      if (sr) {
        toast(subscriptionToast(sr, name)); d.close(); d.remove(); clientModal(c.id); } }; },
    body: `<p class="muted" style="margin-top:0">@${esc(c.username)} · Discord ${esc(c.discord_id)}${c.phone ? ` · Tél. ${esc(c.phone)}` : ''}<br>Inscrit le ${fmtDate(c.created_at)}</p>
      <p style="margin:-4px 0 18px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-ghost btn-sm" id="cl-nc">Ouvrir un dossier</button>${c.role >= 1 ? '' : '<button type="button" class="btn btn-ghost btn-sm" id="cl-conv">Convention d’honoraires</button>'}</p>
      <h3 class="nd-h" style="margin:4px 0 10px">Renseignements</h3><div id="cl-fiche-box" style="margin-bottom:24px"><span class="loader">Chargement de la fiche</span></div>
      <h3 class="nd-h" style="margin:4px 0 10px">Suivi au cabinet</h3>
      <div class="form" style="gap:12px;padding:16px;border:1px solid var(--bronze-lo);margin-bottom:22px">
        <div class="field"><label for="cl-ref">Avocat référent (portefeuille)</label>
          <select class="input" id="cl-ref" name="referent"><option value="">Aucun</option>${lawyers.filter(l => l.active || l.user_id === c.referent_lawyer_id).map(l => `<option value="${l.user_id}" ${l.user_id === c.referent_lawyer_id ? 'selected' : ''}>${esc(l.display_name)}${l.active ? '' : ' (inactif)'}</option>`).join('')}</select>
          <p class="hint">Le client ne prend rendez-vous qu'avec cet avocat, et ses nouveaux dossiers lui sont confiés automatiquement.</p></div>
        ${openCases ? `<label class="check"><input type="checkbox" name="transfer" checked> Transférer aussi ses ${openCases} dossier${openCases > 1 ? 's' : ''} en cours au nouvel avocat</label>` : ''}
      </div>
      ${c.role >= 1 ? '' : `<h4 style="font-family:var(--sans);font-size:.9rem;color:var(--bronze)">Qualité du client</h4>
      <div class="client-kind" id="cl-kind">
        <p style="margin:0 0 8px">${kindPills(c)}</p>
        <p class="muted" style="margin:0 0 10px;font-size:.88rem">Toujours <b>particulier</b> pour ses affaires personnelles (pénal, civil…). Rattaché à une entreprise, il la <b>représente</b> aussi : dossiers, contrats et signatures au nom de l’entreprise. Il choisit « pour moi » ou « pour l’entreprise » à chaque demande.</p>
        ${(c.companies || []).length ? `<ul class="list-plain">${c.companies.map(x => `<li><span>Représentant de <b>${esc(x.name)}</b></span><button type="button" class="btn btn-quiet btn-sm" data-unlink="${x.id}">Détacher</button></li>`).join('')}</ul>` : ''}
        ${allCos.filter(x => !(c.companies || []).some(y => y.id === x.id)).length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><select class="input" id="cl-co" style="flex:1;min-width:200px"><option value="">Rattacher à une entreprise…</option>${allCos.filter(x => !(c.companies || []).some(y => y.id === x.id)).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button type="button" class="btn btn-sm" id="cl-link">Rattacher</button></div>` : ''}
        <div class="cl-chan" style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)">
          <div class="field" style="margin:0"><label for="cl-ch">ID du salon « espace client » <span class="muted" style="font-weight:400">(facultatif)</span></label>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="input" id="cl-ch" inputmode="numeric" maxlength="120" style="flex:1;min-width:200px" placeholder="Clic droit sur le salon › Copier l’identifiant du salon" value="${esc(c.channel_id || '')}">
              <button type="button" class="btn btn-ghost btn-sm" id="cl-ch-save">Lier le salon</button>${c.channel ? '<button type="button" class="btn btn-quiet btn-sm" id="cl-ch-test">Tester</button>' : '<button type="button" class="btn btn-quiet btn-sm" id="cl-channel">Créer un salon</button>'}</div>
            <p class="hint" style="margin:6px 0 0">Seulement s’il a un espace client chez nous sur Discord. Ses documents (PDF), contrats à signer, rendez-vous et le suivi de ses demandes y sont copiés automatiquement. Vide : il les reçoit seulement en message privé.</p>
            ${c.channel_error ? `<p class="cf-note" style="margin:8px 0 0">⚠️ Dernier envoi refusé : ${esc(c.channel_error)}</p>` : c.channel ? '<p class="hint" style="margin:6px 0 0;color:var(--ok, #6fbf73)">✓ Salon lié : les envois arrivent.</p>' : ''}</div></div>
        ${c.badges?.entreprise && !(c.companies || []).length ? '<p class="cf-note" style="margin:10px 0 0">Il a le badge « Entreprise » sur Discord mais n’est rattaché à aucune entreprise : choisissez la sienne ci-dessus.</p>' : ''}
      </div>`}
      <h4 style="font-family:var(--sans);font-size:.9rem;color:var(--bronze)${c.role >= 1 ? '' : ';margin-top:20px'}">Dossiers (${cases.length})</h4>
      ${cases.length ? `<ul class="list-plain">${cases.map(k => `<li><a href="/dossier.html?n=${k.number}">${esc(k.number)}</a><span style="flex:1;margin:0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k.title)}</span>${statusPill(k.status)}</li>`).join('')}</ul>` : '<p class="muted">Aucun dossier.</p>'}
      <h4 style="font-family:var(--sans);font-size:.9rem;color:var(--bronze);margin-top:20px">Rendez-vous (${appointments.length})</h4>
      ${appointments.length ? `<ul class="list-plain">${appointments.slice(0, 8).map(a => `<li><span>${esc(fmtDay(a.date))} à ${esc(a.time)} · ${esc(a.lawyer_name)}</span><span class="pill s-${a.status}">${{ confirme: 'Confirmé', annule: 'Annulé', termine: 'Terminé' }[a.status]}</span></li>`).join('')}</ul>` : '<p class="muted">Aucun rendez-vous.</p>'}
      ${canManage && c.id !== me.id ? `<div style="border-top:1px solid var(--line);margin-top:20px;padding-top:18px" class="form">
        <div class="field"><label for="cl-role">Rôle attribué par le site</label><select class="input" id="cl-role" name="site_role">${ROLES.map((l, i) => `<option value="${i}" ${c.site_role === i ? 'selected' : ''} ${i >= 2 && me.role < 3 ? 'disabled' : ''}>${esc(l)}</option>`).join('')}</select>
          <p class="hint">Le rôle effectif est le plus élevé entre celui-ci et le rôle Discord (actuellement ${esc(roleName(c.discord_role))}).</p></div>
        <label class="check"><input type="checkbox" name="disabled" ${c.disabled ? 'checked' : ''}> Compte désactivé (connexion bloquée)</label></div>` : ''}
      <h4 style="font-family:var(--sans);font-size:.9rem;color:var(--bronze);margin-top:20px">Service de rédaction</h4>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span>${R.offered ? 'Accès offert : tous les modules' : R.access_until ? `Abonné jusqu’au ${fmtDate(R.access_until)} · ${R.modules.map(m => `${esc(m.key)}${m.premium ? ' ★' : ''}`).join(', ') || 'aucun module'}` : '<span class="muted">Aucun abonnement</span>'}</span>
        ${me.role >= 2 ? '<button type="button" class="btn btn-sm" id="cl-sub">Enregistrer un paiement / abonnement</button>' : ''}</div>
      <h4 style="font-family:var(--sans);font-size:.9rem;color:var(--bronze);margin-top:20px">Contrats et documents (${contracts.length})</h4>
      ${contracts.length ? `<ul class="list-plain">${contracts.map(k => `<li><a href="/api/admin/contracts/${k.id}/pdf" target="_blank" rel="noopener">${esc(k.ref)}</a><span style="flex:1;margin:0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k.type_label)} · ${esc(k.company || '')}${k.employee_name ? ` · ${esc(k.employee_name)}` : ''}</span><span class="muted" style="font-size:.82rem">${esc(k.status_label)}</span></li>`).join('')}</ul>` : '<p class="muted">Aucun. Attribuez un contrat depuis l’onglet Contrats (bouton « Attribuer à un client »).</p>'}
      <label class="check" style="margin-top:16px"><input type="checkbox" name="documents_access" ${c.documents_access ? 'checked' : ''}> Accès offert au service de rédaction (sans paiement) : tous les contrats, sur le site et avec /contrat. Sinon, le client paie son abonnement et un avocat valide le paiement.</label>`,
    onSubmit: async (d, form) => {
      // Renseignements (fiche client) : enregistrés avec le reste
      const fb = form.querySelector('#cl-fiche-box .fiche-inline');
      if (fb) await api(`/fiches/client/${c.id}`, { method: 'PUT', body: ficheValues(fb) });
      const newRef = d.referent ? +d.referent : null;
      if (newRef !== (c.referent_lawyer_id ?? null)) {
        const res = await api(`/admin/clients/${c.id}/referent`, { method: 'PUT', body: { lawyer_id: newRef, transfer: !!form.querySelector('[name=transfer]')?.checked } });
        if (res.moved.length) toast(`${res.moved.length} dossier(s) transféré(s) : ${res.moved.join(', ')}.`);
      }
      if (canManage && c.id !== me.id) {
        await api(`/admin/users/${c.id}`, { method: 'PATCH', body: { site_role: +d.site_role, disabled: !!form.querySelector('[name=disabled]').checked } });
      }
      const access = !!form.querySelector('[name=documents_access]').checked;
      if (access !== !!c.documents_access) await api(`/admin/users/${c.id}`, { method: 'PATCH', body: { documents_access: access } });
      return 'saved';
    } });
  if (r === 'saved') { toast('Fiche client enregistrée.'); lawyersCache = null; loadClients(); }
}

const roleOptions = (cur, name = 'role', withNone = false) => `<div class="field"><label for="lf-role">Rôle sur le site</label><select class="input" id="lf-role" name="${name}">
  ${withNone ? `<option value="0" ${cur === 0 ? 'selected' : ''}>Aucun (rôle Discord seul)</option>` : ''}
  ${ROLES.slice(1).map((l, i) => `<option value="${i + 1}" ${cur === i + 1 ? 'selected' : ''} ${i + 1 >= 2 && me.role < 3 ? 'disabled' : ''}>${esc(l)}</option>`).join('')}</select></div>`;

async function addLawyer() {
  let photo;
  const r = await modal({ title: 'Ajouter un avocat', confirm: "Ajouter l'avocat", wide: true,
    body: lawyerFields({}, { discord: true, roleSelect: roleOptions(1) }),
    onOpen: d => { photo = bindPhoto(d); },
    onSubmit: (_, form) => api('/admin/lawyers', { method: 'POST', body: readLawyerForm(form, photo) }) });
  if (r) { toast('Avocat ajouté.'); lawyersCache = null; loaders.avocats(); }
}

async function editLawyer(l) {
  let photo;
  const self = l.user_id === me.id;
  const r = await modal({ title: `Modifier ${l.display_name}`, confirm: 'Enregistrer', wide: true,
    body: lawyerFields(l, { discord: true, adminFields: true, roleSelect: self ? '<div></div>' : roleOptions(l.site_role, 'site_role', true) })
      + `<p class="hint" style="margin-top:14px">Rôle Discord actuel : ${esc(roleName(l.discord_role))}. Le rôle effectif est le plus élevé des deux.</p>`,
    onOpen: d => { photo = bindPhoto(d); },
    onSubmit: (_, form) => api(`/admin/lawyers/${l.user_id}`, { method: 'PATCH', body: readLawyerForm(form, photo) }) });
  if (r) { toast('Fiche avocat enregistrée.'); lawyersCache = null; loaders.avocats(); }
}

async function newsModal(n) {
  let image; // undefined = inchangée, null = retirée, objet = nouvelle
  const r = await modal({ title: n ? "Modifier l'article" : 'Publier un article', confirm: n ? 'Enregistrer' : 'Publier',
    body: `<div class="form" style="gap:16px">
      <div class="field"><label for="nw-t">Titre</label><input class="input" id="nw-t" name="title" required maxlength="160" value="${esc(n?.title || '')}"></div>
      <div class="field"><label for="nw-c">Catégorie</label><input class="input" id="nw-c" name="category" required maxlength="60" value="${esc(n?.category || 'Actualité')}"></div>
      <div class="field"><label for="nw-e">Résumé</label><input class="input" id="nw-e" name="excerpt" required maxlength="300" value="${esc(n?.excerpt || '')}"></div>
      <div class="field"><label for="nw-b">Contenu</label><textarea class="input" id="nw-b" name="body" required maxlength="20000">${esc(n?.body || '')}</textarea><p class="hint">Séparez les paragraphes par une ligne vide.</p></div>
      <div class="field"><span class="label">Image (facultative)</span><div class="img-pick">
        <div class="prev" id="nw-prev">${n?.image ? `<img src="${esc(n.image)}" alt="">` : 'Aucune image'}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><input type="file" id="nw-file" accept="image/png,image/jpeg,image/webp" hidden>
          <button type="button" class="btn btn-ghost btn-sm" id="nw-choose">${n?.image ? 'Changer l’image' : 'Ajouter une image'}</button>
          <button type="button" class="btn btn-quiet btn-sm" id="nw-remove" ${n?.image ? '' : 'hidden'}>Retirer</button></div></div></div>
      <label class="check"><input type="checkbox" name="published" ${n?.published === false ? '' : 'checked'}> Publié</label></div>`,
    onOpen: d => {
      const input = $('#nw-file', d), prev = $('#nw-prev', d), rm = $('#nw-remove', d);
      $('#nw-choose', d).onclick = () => input.click();
      input.onchange = async () => {
        const f = input.files[0]; input.value = '';
        if (!f) return;
        try { const img = await resizeImage(f, 1600); image = { mime: img.mime, data: img.data }; prev.innerHTML = `<img src="${img.preview}" alt="">`; rm.hidden = false; }
        catch (e) { toast(e.message, 'error'); }
      };
      rm.onclick = () => { image = null; prev.textContent = 'Aucune image'; rm.hidden = true; };
    },
    onSubmit: (d, form) => api(n ? `/admin/news/${n.id}` : '/admin/news', { method: n ? 'PATCH' : 'POST', body: { ...d, published: form.querySelector('[name=published]').checked, ...(image !== undefined ? { image } : {}) } }) });
  if (r) { toast(r.discord?.sent ? 'Article publié sur le site et sur Discord.' : n ? 'Article enregistré.' : 'Article publié.'); if (r.discord && !r.discord.ok) toast(`Discord : ${r.discord.why}.`, 'error'); loaders.actualites(); }
}

if (me) render();
