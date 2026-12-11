// Espace client › Contrats : générateur de contrats de travail pour les entreprises clientes, et suivi des contrats
import './print-gta.mjs';
import { fmtDots, bindMoney, api, $, $$, esc, toast, fmtDate, fmtDateTime, resizeImage, confirmModal, sendToEmployee } from './app.mjs';
import { SECTOR_BY_KEY, suggestedClauses, requiredClauses, ageAt, sectorsOf, positionsOf } from './sectors.mjs';
import { DOCS, DOC_BY_KEY, FAMILIES, PREMIUM_CLAUSES } from './documents.mjs';
import { ASSIST, tokens, fill, suggestionsFor } from './doc-assist.mjs';
import { offlineSign, offlineLabel, offlineParty } from './offline-sign.mjs';

const STD_MAX = 3;
// Montants saisis avec un point entre les milliers : 2.500.000
const tierPill = premium => premium ? '<span class="pill tier-premium">Premium</span>' : '<span class="pill tier-std">Standard</span>';

const TYPES = { CDI: 'CDI — durée indéterminée', CDD: 'CDD — durée déterminée', CTT: 'CTT — travail temporaire' };
const STATUS = { entreprise: ['À signer par l’entreprise', 's-attente_docs'], signature: ['En attente de signature', 's-attente'], validation: ['À valider par le cabinet', 's-attribue'], valide: ['Validé', 's-cloture'], refuse: ['Refusé', 's-refuse'] };
const pill = c => { const [l, k] = STATUS[c.status] || [c.status_label, 's-recue']; return `<span class="pill ${k}">${esc(l)}</span>`; };
const today = () => new Date().toISOString().slice(0, 10);
// Membre du cabinet qui prépare l'acte d'une entreprise cliente : son représentant le signe ensuite depuis son espace client
function behalf(f, co, ids, key, prices = {}) {
  const on = !!co?.on_behalf, en = $(ids.en, f), lab = en && f.querySelector(`label[for="${en.id}"]`), note = $(ids.note, f);
  if (lab) lab.textContent = on ? 'Représentant qui signera pour l’entreprise' : 'Signataire pour l’entreprise';
  if (en && on && (!en.dataset.touched)) en.value = co.reps?.[0] || '';
  if (en) en.oninput = () => { en.dataset.touched = '1'; };
  if (note) { note.hidden = !on; note.innerHTML = on ? (co.reps?.length ? `Vous préparez cet acte pour <b>${esc(co.name)}</b>. Il part d’abord à son représentant (${co.reps.map(esc).join(', ')}), qui le relit et le signe dans son espace client ; l’autre partie reçoit ensuite son lien de signature.`
    : `<b>${esc(co.name)}</b> n’a aucun représentant enregistré : ajoutez-en un dans Administration › Entreprises, sinon personne ne pourra signer l’acte pour elle.`)
    + (key ? (co.subscribed?.includes(key) ? '<br><b>Compris dans l’abonnement de l’entreprise.</b>' : prices[key]?.['3semaines'] ? `<br><b>À facturer : ${fmtDots(prices[key]['3semaines'])} $</b> (entreprise non abonnée à ce modèle).` : '') : '') : ''; }
  const ok = $(ids.ok, f)?.closest('label');
  if (ok) ok.lastChild.textContent = on ? ' J’ai relu l’acte : je l’envoie à l’entreprise pour signature.' : ok.dataset.text || ok.lastChild.textContent;
  return on;
}
// « Envoyer au salarié », « Envoyer au locataire », « Renvoyer à l’acquéreur »…
const sendLabel = c => { const who = (c.doc && c.party_label ? c.party_label : 'Le salarié').replace(/^Le /, 'au ').replace(/^La /, 'à la ').replace(/^L’/, 'à l’'); return `${c.has_discord ? 'Renvoyer' : 'Envoyer'} ${who}`; };

// Contrats de travail présentés comme des modèles de la bibliothèque
const WORK = [['CDI', 'Contrat à durée indéterminée (CDI)'], ['CDD', 'Contrat à durée déterminée (CDD)'], ['CTT', 'Contrat de travail temporaire (CTT)']];
const POPULAR = ['CDI', 'bail_habitation', 'vente_vehicule', 'prestation_services', 'reconnaissance_dette', 'mise_en_demeure', 'nda', 'contrat_sur_mesure'];
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SHOWN = 6;

export async function contractsPanel(p) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  const [ctx, { contracts }, pay] = await Promise.all([api('/contracts/context'), api('/contracts/mine'), api('/payments')]);
  ctx.prices = pay.prices || {};
  const canNew = !!(ctx.access && ctx.companies.length);
  const M = ctx.rights.modules || {}, SOLO = ctx.rights.solo || {};
  // Chaque modèle : peut-on le rédiger maintenant, et à quel titre (entreprise ou en son nom propre)
  const tiles = [
    ...WORK.map(([k, title]) => ({ k, title, fam: 'travail', work: true, co: canNew && !!M[k]?.active, solo: false, individual: false })),
    ...DOCS.map(d => ({ k: d.key, title: d.title, fam: d.family, work: false, co: canNew && !!M[d.key]?.active, solo: !!d.individual && !!SOLO[d.key]?.active, individual: !!d.individual, service: d.service }))
  ];
  tiles.forEach(t => { t.ready = t.co || t.solo; t.hay = norm(`${t.title} ${t.service || ''} ${FAMILIES[t.fam] || ''}`); });
  const ready = tiles.filter(t => t.ready);
  const weekPrice = k => pay.prices?.[k]?.semaine;
  const famChips = Object.entries(FAMILIES).filter(([k]) => tiles.some(t => t.fam === k));

  p.innerHTML = `<section class="card lib" aria-labelledby="lib-title">
      <div class="lib-head"><div><p class="lib-eyebrow">Bibliothèque d’actes · ${tiles.length} modèles</p><h3 id="lib-title">Que voulez-vous rédiger ?</h3>
        <p class="muted">Rédigé en ligne en quelques minutes, signé électroniquement par les parties, validé par un avocat du cabinet.</p></div></div>
      <label class="lib-search"><span class="sr-only">Rechercher un modèle</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="lib-q" placeholder="Bail, vente de véhicule, licenciement, devis…" autocomplete="off"></label>
      <div class="lib-chips" role="tablist" aria-label="Catégories">
        <button type="button" role="tab" data-cat="pop" aria-selected="true">Populaires</button>
        ${ready.length ? `<button type="button" role="tab" data-cat="ready" aria-selected="false">Mes modules <span>${ready.length}</span></button>` : ''}
        ${famChips.map(([k, l]) => `<button type="button" role="tab" data-cat="${k}" aria-selected="false">${esc(l)}</button>`).join('')}
        <button type="button" role="tab" data-cat="all" aria-selected="false">Tout</button>
      </div>
      <div class="lib-grid" id="lib-grid"></div>
      <p class="lib-foot muted">Votre acte n’existe pas dans la liste ? Choisissez <button type="button" class="linklike" data-pick="contrat_sur_mesure">Contrat sur mesure</button> : vous écrivez vos articles, un avocat les relit et valide l’acte.</p>
    </section>
    <div id="ct-form"></div>
    <section class="card" aria-labelledby="docs-title">
      <div class="card-head"><h3 id="docs-title">Mes contrats et documents${contracts.length ? ` <span class="muted" style="font-family:var(--sans);font-size:.9rem;font-weight:400">${contracts.length}</span>` : ''}</h3></div>
      ${contracts.length ? `<div class="doc-list">${contracts.map((c, i) => docRow(c, i >= SHOWN)).join('')}</div>
        ${contracts.length > SHOWN ? `<button class="btn btn-ghost btn-sm" id="docs-more" style="margin-top:14px">Afficher les ${contracts.length - SHOWN} autres</button>` : ''}`
      : '<p class="muted" style="margin:0">Aucun contrat pour le moment : choisissez un modèle dans la bibliothèque.</p>'}
    </section>
    ${subscriptionCard(pay)}
    ${pay.payments.length ? paymentsCard(pay) : ''}`;

  // Bibliothèque : recherche, catégories, tuiles
  const grid = $('#lib-grid', p);
  let cat = 'pop';
  const tile = t => {
    const wp = weekPrice(t.k);
    return `<button type="button" class="lib-tile${t.ready ? ' is-ready' : ''}" data-pick="${t.k}">
      <span class="lib-fam">${esc(FAMILIES[t.fam] || '')}</span><b>${esc(t.title)}</b>
      <span class="lib-state">${t.ready ? '<i class="dot"></i>Prêt à rédiger' : `Activer${wp ? ` · ${fmtDots(wp)} $ / sem.` : ''}`}${t.individual ? '<em>Particuliers</em>' : ''}</span></button>`;
  };
  const draw = () => {
    const q = norm($('#lib-q', p).value.trim());
    let list = q ? tiles.filter(t => q.split(/\s+/).every(w => t.hay.includes(w)))
      : cat === 'pop' ? POPULAR.map(k => tiles.find(t => t.k === k)).filter(Boolean)
      : cat === 'ready' ? ready : cat === 'all' ? tiles : tiles.filter(t => t.fam === cat);
    grid.innerHTML = list.length ? list.map(tile).join('') : `<p class="muted lib-empty">Aucun modèle ne correspond. Essayez un autre mot, ou choisissez <button type="button" class="linklike" data-pick="contrat_sur_mesure">Contrat sur mesure</button>.</p>`;
  };
  $$('[data-cat]', p).forEach(b => b.onclick = () => { cat = b.dataset.cat; $('#lib-q', p).value = ''; $$('[data-cat]', p).forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); });
  let qt; $('#lib-q', p).oninput = () => { clearTimeout(qt); qt = setTimeout(draw, 120); };
  draw();

  const formBox = $('#ct-form', p), reload = () => contractsPanel(p);
  const show = () => formBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const needCompany = t => {
    formBox.innerHTML = `<div class="card cf-guide"><div class="card-head" style="margin-bottom:8px"><h3>${esc(t.title)}</h3><button type="button" class="btn btn-quiet btn-sm" data-close>Fermer</button></div>
      <p>Ce modèle se rédige au nom d’une entreprise. Le cabinet doit d’abord enregistrer votre entreprise et son secteur d’activité, avec vous comme représentant : c’est fait en quelques minutes.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="/rendez-vous.html">Prendre rendez-vous</a><a class="btn btn-ghost" href="/contact.html">Écrire au cabinet</a></div></div>`;
    $('[data-close]', formBox).onclick = () => { formBox.innerHTML = ''; }; show();
  };
  const payFor = (t, solo) => {
    openPayment(formBox, pay, reload);
    if (solo) { const r = $('input[name=payas][value=solo]', formBox); if (r) { r.checked = true; r.dispatchEvent(new Event('change')); } }
    // Seul le modèle choisi est coché (l'accès, obligatoire, reste coché d'office)
    $$('[data-item]:checked:not([disabled])', formBox).forEach(x => { if (x.dataset.item !== t.k) x.checked = false; });
    const c = $(`[data-item="${t.k}"]`, formBox); if (c) { c.checked = true; c.dispatchEvent(new Event('change')); }
    const fam = $(`[data-item="${t.k}"]`, formBox)?.closest('details'); $$('details[data-fam]', formBox).forEach(d => { d.open = d === fam; }); show();
  };
  const pick = k => {
    const t = tiles.find(x => x.k === k); if (!t) return;
    if (t.work && t.co) { openForm(formBox, ctx, reload); const r = $(`input[name=type][value="${k}"]`, formBox); if (r && !r.disabled) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } return show(); }
    if (!t.work && t.ready) { openDocForm(formBox, ctx, reload, k, !t.co); return show(); }
    if (ctx.rights.staff || ctx.rights.offered) return toast('Ce modèle n’est pas disponible.', 'error');
    // À activer : un particulier paie l'acte seul ; une entreprise passe par l'accès au service
    // Représentant d'une entreprise (même sans accès encore payé) → paiement entreprise ; sinon particulier
    const hasCo = ctx.companies.length || ctx.represents;
    if (t.individual && !hasCo) return payFor(t, true);
    if (!hasCo) return needCompany(t);
    payFor(t, false);
  };
  // onclick (et non addEventListener) : le panneau est redessiné à chaque rechargement, un seul écouteur à la fois
  p.onclick = e => { const b = e.target.closest('[data-pick]'); if (b && p.contains(b)) pick(b.dataset.pick); };

  // Mes documents
  $('#docs-more', p)?.addEventListener('click', e => { $$('.doc-row[hidden]', p).forEach(r => { r.hidden = false; }); e.currentTarget.remove(); });
  $('#pay-new', p)?.addEventListener('click', () => { openPayment(formBox, pay, reload); show(); });
  $$('[data-pay-cancel]', p).forEach(b => b.onclick = async () => { try { await api(`/payments/${b.dataset.payCancel}`, { method: 'DELETE' }); toast('Déclaration annulée.'); reload(); } catch (e) { toast(e.message, 'error'); } });
  $$('[data-reply]', p).forEach(b => b.onclick = async () => {
    const text = $(`[data-reply-text="${b.dataset.reply}"]`, p).value.trim();
    if (text.length < 2) return toast('Écrivez votre réponse.', 'error');
    try { await api(`/payments/${b.dataset.reply}/reply`, { method: 'POST', body: { text } }); toast('Réponse envoyée au cabinet.'); reload(); } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-copy]', p).forEach(b => b.onclick = () => copy(b.dataset.copy));
  const openEdit = async (id, kind = 'travail') => {
    try {
      if (kind === 'convention' || kind === 'convention_particulier') {
        const { editConvention } = await import('./convention.mjs');
        if (await editConvention(id)) reload();
        return;
      }
      if (kind === 'document') { const { document: d } = await api(`/documents/${id}/edit`); openDocForm(formBox, ctx, reload, d.doc, d.solo, { company_id: d.company_id, fields: d.fields, edit: d }); return show(); }
      const { contract } = await api(`/contracts/${id}/edit`); openForm(formBox, ctx, reload, contract); show();
    } catch (e) { toast(e.message, 'error'); }
  };
  $$('[data-edit-ct]', p).forEach(b => b.onclick = () => openEdit(+b.dataset.editCt, b.dataset.kind));
  { const q = new URLSearchParams(location.search), m = q.get('modifier'); if (m && (ctx.access || ctx.rights.staff || q.get('type'))) { history.replaceState(null, '', location.pathname + location.hash); openEdit(+m, q.get('type') || 'travail'); } }
  $$('[data-send]', p).forEach(b => b.onclick = async () => { if (await sendToEmployee(contracts.find(x => x.id === +b.dataset.send))) reload(); });
  $$('[data-off]', p).forEach(b => b.onclick = async () => { if (await offlineSign(contracts.find(x => x.id === +b.dataset.off), b.dataset.party)) reload(); });
  $$('[data-csign]', p).forEach(b => b.onclick = async () => {
    if (!await confirmModal(`Signer ${b.dataset.ref} pour ${b.dataset.co} ?`, `Vous signez électroniquement, en votre nom (${ctx.me_name}), comme représentant de l’entreprise. Relisez le PDF avant de signer : l’autre partie recevra ensuite son lien de signature.`, { confirm: 'Signer' })) return;
    try {
      const r = await api(`/contracts/${b.dataset.csign}/company-sign`, { method: 'POST', body: { action: 'sign' } });
      toast('Signé pour l’entreprise.'); await reload();
      if (r.sign_link) { formBox.innerHTML = ''; const nb = document.getElementById('ct-form'); if (nb) { nb.innerHTML = `<div class="card cf-done"><h3 style="margin-top:0">${esc(r.contract.ref)} signé pour l’entreprise</h3><p>Envoyez ce lien à <b>${esc(r.contract.employee_name)}</b> : il relit le document et le signe en recopiant son nom.</p><div class="cf-link"><input class="input" readonly value="${esc(r.sign_link)}" aria-label="Lien de signature"><button class="btn" data-copy="${esc(r.sign_link)}">Copier le lien</button></div></div>`; $('[data-copy]', nb).onclick = () => copy(r.sign_link); nb.scrollIntoView({ behavior: 'smooth' }); } }
    } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-crefuse]', p).forEach(b => b.onclick = async () => {
    if (!await confirmModal(`Refuser ${b.dataset.ref} ?`, 'L’acte ne sera pas signé et ne vaudra rien. Le cabinet est prévenu ; écrivez-lui si une correction suffit.', { confirm: 'Refuser', danger: true })) return;
    try { await api(`/contracts/${b.dataset.crefuse}/company-sign`, { method: 'POST', body: { action: 'refuse' } }); toast('Acte refusé.'); reload(); } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-del-ct]', p).forEach(b => b.onclick = async () => {
    if (!await confirmModal(`Supprimer le contrat ${b.dataset.ref} ?`, 'Il disparaît définitivement du site, pour vous comme pour l’autre partie. Le lien de signature ne fonctionnera plus.', { confirm: 'Supprimer', danger: true })) return;
    try { await api(`/contracts/${b.dataset.delCt}`, { method: 'DELETE' }); toast('Contrat supprimé.'); reload(); } catch (e) { toast(e.message, 'error'); }
  });

  // Liens directs (recherche « établir un contrat », « bail »…) : le bon formulaire, ou ce qui manque pour y arriver
  const qs = new URLSearchParams(location.search), wantDoc = DOC_BY_KEY[qs.get('document')], wantWork = qs.get('contrat') === 'nouveau', wantPay = qs.get('payer') === '1';
  if (wantWork || wantDoc || wantPay) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (wantPay && !ctx.rights.offered && !ctx.rights.staff) { openPayment(formBox, pay, reload); show(); }
    else pick(wantDoc ? wantDoc.key : (WORK.find(([k]) => M[k]?.active)?.[0] || 'CDI'));
  }
}

// Une ligne de « Mes contrats et documents » : type, référence, parties, état, actions
function docRow(c, hidden) {
  const who = [c.company, c.employee_name].filter(Boolean).map(esc).join(' <span aria-hidden="true">→</span> ');
  return `<article class="doc-row"${hidden ? ' hidden' : ''}>
    <div class="doc-main"><p class="doc-type">${esc(c.type)}${c.tier === 'premium' ? ' ' + tierPill(true) : ''}</p>
      <p class="doc-meta"><b>${esc(c.ref)}</b> · ${fmtDate(c.created_at)}</p>
      <p class="doc-who">${who || '<span class="muted">—</span>'}${c.role === 'salarie' ? ' <span class="muted">(vous)</span>' : ''}</p>
      ${c.drafted_by && c.status === 'entreprise' ? `<p class="doc-meta">Préparé par le cabinet (${esc(c.drafted_by)}) : relisez le PDF, puis signez.</p>` : ''}</div>
    <div class="doc-state">${pill(c)}</div>
    <div class="doc-actions">${c.can_offline && offlineParty(c) ? `<button class="btn btn-ghost btn-sm" data-off="${c.id}" data-party="${offlineParty(c)}">${esc(offlineLabel(offlineParty(c)))}</button>` : ''}${c.can_sign_company ? `<button class="btn btn-sm" data-csign="${c.id}" data-ref="${esc(c.ref)}" data-co="${esc(c.company)}">Signer pour l’entreprise</button><button class="btn btn-quiet btn-sm" data-crefuse="${c.id}" data-ref="${esc(c.ref)}">Refuser</button>` : ''}${c.can_send ? `<button class="btn btn-sm" data-send="${c.id}">${sendLabel(c)}</button>` : ''}${c.sign_link ? `<button class="btn btn-ghost btn-sm" data-copy="${esc(c.sign_link)}">Copier le lien</button>` : ''}<a class="btn btn-ghost btn-sm" href="/api/contracts/${c.id}/pdf" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-ghost btn-sm" data-print-gta="${c.id}" title="Une image par page, à coller dans l’imprimante du jeu">Impression GTA</button>${c.can_edit ? `<button class="btn btn-ghost btn-sm" data-edit-ct="${c.id}" data-kind="${esc(c.edit_kind || 'travail')}">Modifier</button>` : ''}${c.can_delete ? `<button class="btn btn-quiet btn-sm" data-del-ct="${c.id}" data-ref="${esc(c.ref)}">Supprimer</button>` : ''}</div>
  </article>`;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Lien copié : envoyez-le à l’autre partie.'); }
  catch { prompt('Copiez ce lien et envoyez-le à l’autre partie :', text); }
}

function openForm(box, ctx, done, edit = null) {
  const st = { company: ctx.companies.length === 1 ? ctx.companies[0] : null, posts: [] };
  const firstType = Object.keys(TYPES).find(k => ctx.rights?.types?.[k] !== false) || 'CDI';
  box.innerHTML = `<form class="card form contract-form" id="cf" novalidate>
    <div class="card-head" style="margin-bottom:0"><h3>${edit ? `Modifier le contrat ${esc(edit.ref)}` : 'Nouveau contrat de travail'}</h3><button type="button" class="btn btn-quiet btn-sm" id="cf-close">Fermer</button></div>

    <fieldset class="cf-step"><legend><span class="n">1</span>Entreprise et contrat</legend>
      <div class="field"><label for="cf-co">Entreprise</label><select class="input" id="cf-co" name="company_id" required>
        ${ctx.companies.length > 1 ? '<option value="">Choisir l’entreprise…</option>' : ''}${ctx.companies.map(c => `<option value="${c.id}">${esc(c.name)}${c.internal ? ' (notre cabinet)' : ''}</option>`).join('')}</select>
        <div id="cf-sector" class="cf-sector"></div></div>
      <div class="field"><span class="label">Type de contrat</span><div class="chips">${Object.entries(TYPES).map(([k, l]) => `<label class="chip${ctx.rights?.types?.[k] === false ? ' off' : ''}"><input type="radio" name="type" value="${k}" ${k === firstType ? 'checked' : ''} ${ctx.rights?.types?.[k] === false ? 'disabled' : ''}><span>${l}${ctx.rights?.types?.[k] === false ? ' · module non souscrit' : ''}</span></label>`).join('')}</div></div>
      <div class="cf-grid">
        <div class="field" id="cf-dur" ${firstType === 'CDI' ? 'hidden' : ''}><label for="cf-d">Durée</label><input class="input" id="cf-d" name="duration" maxlength="60" placeholder="Ex. : 3 mois"></div>
        <div class="field"><label for="cf-en">Signataire pour l’entreprise (employeur)</label><input class="input" id="cf-en" name="employer_name" maxlength="80" value="${esc(ctx.me_name || '')}" placeholder="Ex. : Tony Castellano"></div>
        <div class="field"><label for="cf-et">Sa fonction dans l’entreprise</label><input class="input" id="cf-et" name="employer_title" maxlength="60" value="Gérant"></div>
      </div><p class="hint cf-behalf" id="cf-behalf" hidden></p>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">2</span>Le salarié</legend>
      <div class="cf-grid">
        <div class="field"><label for="cf-ln">Nom</label><input class="input" id="cf-ln" name="last_name" required maxlength="60"></div>
        <div class="field"><label for="cf-fn">Prénom</label><input class="input" id="cf-fn" name="first_name" required maxlength="60"></div>
        <div class="field"><label for="cf-bd">Date de naissance</label><input class="input" type="date" id="cf-bd" name="birth_date" required></div>
        <div class="field"><label for="cf-bp">Lieu de naissance</label><input class="input" id="cf-bp" name="birth_place" required maxlength="80" placeholder="Ex. : Los Santos"></div>
      </div>
      <div class="field"><label for="cf-dc">Identifiant Discord du salarié (facultatif)</label><input class="input" id="cf-dc" name="discord_id" inputmode="numeric" maxlength="22" placeholder="Ex. : 512345678901234567">
        <p class="hint">Laissé vide, il est retrouvé d’après son nom s’il est sur le site ou sur le serveur Discord, et reçoit le contrat en message privé. Sinon, envoyez-lui le lien de signature.</p></div>
      <p class="cf-warn" id="cf-age" hidden></p>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">3</span>Poste(s) et missions</legend>
      <div id="cf-posts"></div>
      <div class="cf-addp"><button type="button" class="btn btn-ghost btn-sm" id="cf-addp">+ Ajouter un autre poste</button>
        <span class="hint" style="margin:0">Le salarié peut occuper plusieurs postes dans l’entreprise (4 au maximum), chacun avec ses missions.</span></div>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">4</span>Conditions de travail</legend>
      <div class="cf-grid">
        <div class="field"><label for="cf-sm">Rémunération</label><select class="input" id="cf-sm" name="salary_mode"><option value="fixe">Salaire fixe</option><option value="mixte">Fixe + commissions</option><option value="commission">Commissions uniquement</option><option value="ca">Variable selon le chiffre d’affaires</option></select></div>
        <div class="field"><label for="cf-sa" id="cf-sa-l">Salaire ($)</label><input class="input" type="text" inputmode="numeric" data-money id="cf-sa" name="salary" required placeholder="Ex. : 2.500"></div>
        <div class="field" data-com hidden><label for="cf-cr">Commission (%)</label><input class="input" type="number" min="0.01" max="100" step="0.01" id="cf-cr" name="commission_rate" placeholder="Ex. : 10"></div>
        <div class="field wide" data-com hidden><label for="cf-cb">Calculée sur</label><input class="input" id="cf-cb" name="commission_base" maxlength="160"></div>
        <div class="field" data-ca hidden><label for="cf-ct">Calcul</label><select class="input" id="cf-ct" name="ca_type"><option value="pourcentage">Pourcentage du chiffre d’affaires</option><option value="paliers">Paliers de chiffre d’affaires</option></select></div>
        <div class="field" data-ca="pourcentage" hidden><label for="cf-cp">Part du chiffre d’affaires (%)</label><input class="input" type="number" min="0.01" max="100" step="0.01" id="cf-cp" name="ca_rate" placeholder="Ex. : 5"></div>
        <div class="field wide" data-ca="paliers" hidden><label for="cf-tiers">Paliers : une ligne « chiffre d’affaires à partir de : rémunération »</label><textarea class="input" id="cf-tiers" name="ca_tiers" rows="4" placeholder="0 : 50.000&#10;1.000.000 : 150.000&#10;5.000.000 : 600.000"></textarea></div>
        <div class="field" data-ca hidden><label for="cf-cap">Plafond ($, facultatif)</label><input class="input" type="text" inputmode="numeric" data-money id="cf-cap" name="salary_cap" placeholder="Ex. : 6.000.000"></div>
        <div class="field"><label for="cf-sp">Versé par</label><select class="input" id="cf-sp" name="salary_period"><option value="semaine">semaine</option><option value="mois">mois</option></select></div>
        <div class="field"><label for="cf-hm">Temps de travail</label><select class="input" id="cf-hm" name="hours_mode"><option value="fixe">Heures fixes</option><option value="variable">Horaires variables (cadre)</option></select></div>
        <div class="field" id="cf-h-f"><label for="cf-h">Heures par semaine</label><input class="input" type="number" min="1" max="80" id="cf-h" name="hours" value="40"></div>
        <div class="field"><label for="cf-tr">Période d’essai (jours)</label><input class="input" type="number" min="0" max="365" id="cf-tr" name="trial_days" value="14"></div>
        <div class="field"><label for="cf-sd">Prise de fonction</label><input class="input" type="date" id="cf-sd" name="start_date" required value="${today()}"></div>
        <div class="field"><label for="cf-wp">Lieu de travail</label><input class="input" id="cf-wp" name="workplace" maxlength="120"></div>
      </div>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">5</span>Clauses</legend>
      <div id="cf-req"></div>
      <p class="cf-tier" id="cf-tier"></p>
      <div class="field"><span class="label">Clauses proposées <span class="muted" style="font-weight:400" id="cf-cl-hint"></span></span><div id="cf-clauses" class="cf-clauses"></div></div>
      <div class="field" id="cf-x-f"><label for="cf-x">Clause libre (facultatif)</label><textarea class="input" id="cf-x" name="extra_clauses" maxlength="1500" rows="3" placeholder="Une clause par ligne"></textarea></div>
    </fieldset>

    ${ctx.cases.some(k => k.company) ? `<fieldset class="cf-step"><legend><span class="n">6</span>Dossier du cabinet (facultatif)</legend>
      <div class="field"><label for="cf-case">Joindre le contrat à un dossier</label><select class="input" id="cf-case" name="case_number"><option value="">Aucun dossier</option>${ctx.cases.filter(k => k.company).map(k => `<option value="${esc(k.number)}" data-company="${esc(k.company)}">${esc(k.number)} — ${esc(k.company)} · ${esc(k.title)}</option>`).join('')}</select></div>
    </fieldset>` : ''}

    ${edit ? `<p class="cf-warn">Le contrat garde sa référence ${esc(edit.ref)}, mais les signatures sont annulées : ${ctx.rights.staff && !ctx.companies.find(c => c.id === edit.company_id)?.internal ? 'l’entreprise relit et signe la nouvelle version dans son espace client' : 'vous re-signez pour l’entreprise'}, puis le salarié signe la nouvelle version${edit.status === 'valide' ? ' et un avocat la valide à nouveau' : ''}. L’ancienne version reste dans l’historique.</p>` : ''}
    <label class="check"><input type="checkbox" id="cf-ok" required> J’ai relu le contrat et je le signe électroniquement pour l’entreprise.</label>
    <div class="cf-actions"><button type="button" class="btn btn-ghost" id="cf-prev">Aperçu du contrat (PDF)</button><button type="submit" class="btn" id="cf-send">${edit ? 'Enregistrer et renvoyer pour signature' : 'Signer et envoyer au salarié'}</button></div>
    <p class="hint" style="margin:0">Après votre signature, le salarié signe en ligne, puis un avocat du cabinet valide le contrat. Chacun reçoit ensuite la version définitive.</p>
  </form>`;
  const f = $('#cf', box);
  $('#cf-close', f).onclick = () => { box.innerHTML = ''; };

  // Secteur principal, avec les postes de toutes les activités de l'entreprise (ex. casino + restauration)
  const sector = () => { const x = SECTOR_BY_KEY[st.company?.sector]; return x && { ...x, positions: positionsOf(st.company) }; };
  // Postes : un ou plusieurs, chacun avec ses missions (le premier garde les identifiants historiques du formulaire)
  const MAX_POSTS = 4;
  const newPost = idx => { const pos = sector()?.positions?.[idx]; return pos ? { idx, title: pos.title, missions: pos.missions.map(text => ({ text, on: true })) } : { idx: 'autre', title: '', missions: [] }; };
  const pid = (base, i) => i ? `${base}-${i}` : base;
  const autoHours = () => { $('#cf-hm', f).value = st.posts.some(p => /g[ée]rant|directeur|directrice|responsable|manager|associ[ée]|cadre|chef/i.test(p.title)) ? 'variable' : 'fixe'; hoursMode(); };
  const renderPosts = () => {
    const opts = sector()?.positions || [], many = st.posts.length > 1;
    $('#cf-posts', f).innerHTML = st.posts.map((p, i) => `<div class="cf-post${many ? ' many' : ''}" data-post="${i}">
      ${many ? `<div class="cf-post-head"><b>Poste ${i + 1}</b><button type="button" class="btn btn-quiet btn-sm" data-rmp="${i}">Retirer ce poste</button></div>` : ''}
      <div class="cf-grid">
        <div class="field"><label for="${pid('cf-pp', i)}">Poste proposé pour ce secteur</label><select class="input" id="${pid('cf-pp', i)}" data-pp="${i}">${opts.map((o, k) => `<option value="${k}" ${p.idx === k ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}<option value="autre" ${p.idx === 'autre' ? 'selected' : ''}>Autre poste…</option></select></div>
        <div class="field"><label for="${pid('cf-p', i)}">Intitulé du poste</label><input class="input" id="${pid('cf-p', i)}" data-pt="${i}" ${i ? '' : 'name="position"'} required maxlength="80" value="${esc(p.title)}"></div>
      </div>
      <div class="field"><span class="label">Missions${many ? ` — ${esc(p.title || `poste ${i + 1}`)}` : ''} <span class="muted" style="font-weight:400">(décochez celles qui ne s’appliquent pas)</span></span>
        <div class="cf-checks" id="${pid('cf-missions', i)}">${p.missions.map((m, k) => `<label class="check"><input type="checkbox" data-m="${i}:${k}" ${m.on ? 'checked' : ''}> ${esc(m.text)}</label>`).join('') || '<p class="muted" style="margin:0;font-size:.9rem">Aucune mission : ajoutez-en ci-dessous.</p>'}</div>
        <div style="display:flex;gap:8px;margin-top:10px"><input class="input" id="${pid('cf-addm', i)}" data-am="${i}" maxlength="160" placeholder="Ajouter une mission"><button type="button" class="btn btn-ghost btn-sm" id="${pid('cf-addm-b', i)}" data-amb="${i}">Ajouter</button></div></div>
    </div>`).join('');
    $('#cf-addp', f).hidden = st.posts.length >= MAX_POSTS;
    $$('[data-pp]', f).forEach(el => el.onchange = () => { const i = +el.dataset.pp; st.posts[i] = newPost(el.value === 'autre' ? 'autre' : +el.value); renderPosts(); autoHours(); if (el.value === 'autre') $(`#${pid('cf-p', i)}`, f).focus(); });
    $$('[data-pt]', f).forEach(el => { el.oninput = () => { st.posts[+el.dataset.pt].title = el.value; }; el.onchange = autoHours; });
    $$('[data-m]', f).forEach(c => c.onchange = () => { const [i, k] = c.dataset.m.split(':').map(Number); st.posts[i].missions[k].on = c.checked; });
    const add = i => { const el = $(`[data-am="${i}"]`, f), v = el.value.trim(); if (!v) return; st.posts[i].missions.push({ text: v, on: true }); renderPosts(); $(`[data-am="${i}"]`, f).focus(); };
    $$('[data-amb]', f).forEach(b => b.onclick = () => add(+b.dataset.amb));
    $$('[data-am]', f).forEach(el => el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(+el.dataset.am); } });
    $$('[data-rmp]', f).forEach(b => b.onclick = () => { st.posts.splice(+b.dataset.rmp, 1); renderPosts(); autoHours(); });
  };
  const pickPosition = () => { const opts = sector()?.positions || []; st.posts = [newPost(opts.length ? 0 : 'autre')]; renderPosts(); autoHours(); };
  const renderRequired = () => {
    const emp = { birth_date: $('#cf-bd', f).value };
    const req = st.company ? requiredClauses(sectorsOf(st.company), emp, $('#cf-sd', f).value) : [];
    $('#cf-req', f).innerHTML = req.length ? `<div class="cf-required"><b>Clauses imposées par la loi pour cette activité</b> <span class="muted">— ajoutées d’office</span>
      ${req.map(c => `<p><span class="cf-lock" aria-hidden="true">●</span><b>${esc(c.title)}.</b> ${esc(c.text)}</p>`).join('')}</div>` : '';
    const age = ageAt(emp.birth_date, $('#cf-sd', f).value);
    const w = $('#cf-age', f);
    w.hidden = !(age !== null && (age < 18 || req.some(c => c.id === 'moins21')));
    w.textContent = age !== null && age < 18 ? `Le salarié aura ${age} ans à sa prise de fonction. Vérifiez cette date de naissance.`
      : `Le salarié aura ${age} ans : moins de 21 ans, il ne pourra ni vendre ni servir d’alcool ou de tabac (Code pénal, art. 430-3 et 430-4). Une clause est ajoutée d’office.`;
  };
  const renderCompany = () => {
    const okl = $('#cf-ok', f).closest('label'); okl.dataset.text ||= okl.lastChild.textContent;
    if (!edit) $('#cf-send', f).textContent = behalf(f, st.company, { en: '#cf-en', note: '#cf-behalf', ok: '#cf-ok' }, $('input[name=type]:checked', f)?.value, ctx.prices) ? 'Envoyer à l’entreprise pour signature' : 'Signer et envoyer au salarié';
    const s = sector();
    const all = st.company ? sectorsOf(st.company).map(k => SECTOR_BY_KEY[k]) : [];
    $('#cf-sector', f).innerHTML = st.company ? `${(all.length ? all : [s]).map(x => `<span class="pill">${esc(x?.label || 'Autre activité')}</span>`).join(' ')} <span class="muted">${esc(st.company.activity || s?.example || '')}</span>${all.filter(x => x.note).map(x => `<p class="cf-note">${esc(x.note)}</p>`).join('')}` : '';
    if (!$('#cf-wp', f).value || $('#cf-wp', f).dataset.auto) { $('#cf-wp', f).value = st.company?.address || ''; $('#cf-wp', f).dataset.auto = '1'; }
    $('#cf-clauses', f).innerHTML = st.company ? suggestedClauses(sectorsOf(st.company)).map(c => `<div class="cf-clause"><label class="check"><input type="checkbox" data-cl="${esc(c.id)}"> <span><b>${esc(c.title)}</b></span></label>
      <textarea class="input" data-clt="${esc(c.id)}" data-title="${esc(c.title)}" rows="3" maxlength="900" hidden>${esc(c.text)}</textarea></div>`).join('') : '';
    $$('[data-cl]', f).forEach(c => c.onchange = () => { $(`[data-clt="${c.dataset.cl}"]`, f).hidden = !c.checked; applyTier(); });
    applyTier();
    $$('#cf-case option[data-company]', f).forEach(o => { o.hidden = st.company && o.dataset.company.toLowerCase() !== st.company.name.toLowerCase(); });
    pickPosition(); renderRequired();
  };
  // Pour le compte d'une entreprise : le prix à facturer suit le type de contrat choisi
  f.addEventListener('change', e => { if (e.target.name === 'type' && st.company?.on_behalf) renderCompany(); });
  $('#cf-co', f).onchange = e => { st.company = ctx.companies.find(c => c.id === +e.target.value) || null; renderCompany(); };
  $('#cf-addp', f).onclick = () => {
    const opts = sector()?.positions || [], used = new Set(st.posts.map(p => p.idx));
    const next = opts.findIndex((_, k) => !used.has(k));
    st.posts.push(newPost(next >= 0 ? next : 'autre')); renderPosts(); autoHours();
    $(`#${pid('cf-pp', st.posts.length - 1)}`, f).focus();
  };
  $('#cf-wp', f).oninput = e => { delete e.target.dataset.auto; };
  // Rémunération variable : commission en %, base proposée selon le secteur
  const COM_BASE = { automobile: 'le prix de vente de chaque véhicule vendu par le Salarié', garage: 'le montant de chaque intervention facturée par le Salarié', immobilier: 'les honoraires de chaque transaction conclue par le Salarié', nautique: 'le prix de vente de chaque bateau ou aéronef vendu par le Salarié' };
  const salaryMode = () => {
    const m = $('#cf-sm', f).value, sa = $('#cf-sa', f);
    $$('[data-com]', f).forEach(x => { x.hidden = m === 'fixe' || m === 'ca'; });
    const ct = $('#cf-ct', f).value;
    $$('[data-ca]', f).forEach(x => { x.hidden = m !== 'ca' || (x.dataset.ca && x.dataset.ca !== ct); });
    $('#cf-sa-l', f).textContent = m === 'commission' || m === 'ca' ? 'Minimum garanti ($, facultatif)' : m === 'mixte' ? 'Salaire fixe ($)' : 'Salaire ($)';
    sa.required = m !== 'commission' && m !== 'ca';
    if (m !== 'fixe' && m !== 'ca' && !$('#cf-cb', f).value) $('#cf-cb', f).value = COM_BASE[st.company?.sector] || 'le chiffre d’affaires réalisé par le Salarié';
  };
  $('#cf-sm', f).onchange = salaryMode; $('#cf-ct', f).onchange = salaryMode;
  // Cadres : horaires variables (proposé d'office pour un poste de direction)
  const hoursMode = () => { $('#cf-h-f', f).hidden = $('#cf-hm', f).value === 'variable'; };
  $('#cf-hm', f).onchange = hoursMode;
  bindMoney(f);
  // Formule du module choisi : Standard (3 clauses au texte du cabinet) ou Premium (tout, modifiable, clause libre, fiche de poste)
  const premium = () => !!ctx.rights?.modules?.[$('input[name=type]:checked', f)?.value]?.premium;
  function applyTier() {
    const pr = premium(), boxes = $$('[data-cl]', f), n = boxes.filter(b => b.checked).length;
    if (!pr && n > STD_MAX) boxes.filter(b => b.checked).slice(STD_MAX).forEach(b => { b.checked = false; $(`[data-clt="${b.dataset.cl}"]`, f).hidden = true; });
    boxes.forEach(b => { b.disabled = !pr && !b.checked && boxes.filter(x => x.checked).length >= STD_MAX; });
    $$('[data-clt]', f).forEach(t => { t.readOnly = !pr; });
    $('#cf-x', f).disabled = !pr; $('#cf-x-f', f).classList.toggle('off', !pr);
    $('#cf-x', f).placeholder = pr ? 'Une clause par ligne' : 'Réservée à la formule Premium (3 semaines)';
    $('#cf-cl-hint', f).textContent = pr ? '(cochez puis adaptez le texte si besoin)' : `(${STD_MAX} au maximum, texte du cabinet)`;
    $('#cf-tier', f).innerHTML = pr ? `${tierPill(true)} Toutes les clauses, modifiables, clause libre et fiche de poste en annexe.`
      : `${tierPill(false)} ${STD_MAX} clauses proposées au maximum. Passez ce module en Premium (3 semaines) pour toutes les clauses, la clause libre et la fiche de poste.`;
  }
  $$('input[name=type]', f).forEach(r => r.onchange = () => { $('#cf-dur', f).hidden = $('input[name=type]:checked', f).value === 'CDI'; applyTier(); });
  ['#cf-bd', '#cf-sd'].forEach(s => $(s, f).addEventListener('change', renderRequired));
  renderCompany();
  // Modification : formulaire prérempli avec le contrat existant
  if (edit) {
    const set = (sel, v) => { const el = $(sel, f); if (el && v != null) el.value = v; };
    if (ctx.companies.some(c => c.id === edit.company_id)) { $('#cf-co', f).value = String(edit.company_id); st.company = ctx.companies.find(c => c.id === edit.company_id); renderCompany(); }
    const r = $(`input[name=type][value="${edit.type}"]`, f); if (r) { r.disabled = false; r.checked = true; $('#cf-dur', f).hidden = edit.type === 'CDI'; }
    set('#cf-d', edit.duration); set('#cf-et', edit.employer_title); set('#cf-en', edit.employer_name);
    set('#cf-ln', edit.employee?.last_name); set('#cf-fn', edit.employee?.first_name); set('#cf-bd', edit.employee?.birth_date); set('#cf-bp', edit.employee?.birth_place); set('#cf-dc', edit.employee?.discord_id);
    const posts = edit.positions?.length ? edit.positions : [{ title: edit.position, missions: edit.missions || [] }];
    st.posts = posts.map(p => { const idx = (sector()?.positions || []).findIndex(o => o.title === p.title); return { idx: idx >= 0 ? idx : 'autre', title: p.title, missions: (p.missions || []).map(text => ({ text, on: true })) }; });
    renderPosts();
    set('#cf-sm', edit.salary_mode || 'fixe'); set('#cf-sa', edit.salary); set('#cf-cr', edit.commission_rate); set('#cf-cb', edit.commission_base); set('#cf-ct', edit.ca_type || 'pourcentage'); set('#cf-cp', edit.ca_rate); set('#cf-tiers', (edit.ca_tiers || []).map(t => `${fmtDots(t.from)} : ${fmtDots(t.pay)}`).join('\n')); set('#cf-cap', edit.salary_cap ? fmtDots(edit.salary_cap) : ''); salaryMode();
    set('#cf-sp', edit.salary_period); set('#cf-h', edit.hours ?? 40); set('#cf-hm', edit.hours_mode || 'fixe'); hoursMode(); set('#cf-sa', fmtDots(edit.salary)); set('#cf-tr', edit.trial_days); set('#cf-sd', edit.start_date);
    set('#cf-wp', edit.workplace); delete $('#cf-wp', f).dataset.auto;
    for (const k of edit.clause_list || []) {
      const t = $$('[data-clt]', f).find(x => x.dataset.title === k.title); if (!t) continue;
      const box_ = $(`[data-cl="${t.dataset.clt}"]`, f); box_.checked = true; t.hidden = false; t.value = k.text;
    }
    set('#cf-x', edit.clauses || ''); set('#cf-case', edit.case_number);
    applyTier(); renderRequired();
  }

  const body = () => {
    const v = n => f.elements[n]?.value ?? '';
    return {
      company_id: +v('company_id'), type: $('input[name=type]:checked', f).value, duration: v('duration'), employer_title: v('employer_title'), employer_name: v('employer_name'),
      employee: { last_name: v('last_name'), first_name: v('first_name'), birth_date: v('birth_date'), birth_place: v('birth_place'), discord_id: v('discord_id').trim() },
      positions: st.posts.map(p => ({ title: p.title.trim(), missions: p.missions.filter(m => m.on).map(m => m.text) })),
      salary: Number(String(v('salary') || 0).replace(/\./g, '')), hours_mode: v('hours_mode'), salary_mode: v('salary_mode'), commission_rate: v('commission_rate'), commission_base: v('commission_base'), ca_type: v('ca_type'), ca_rate: v('ca_rate'), ca_tiers: v('ca_tiers'), salary_cap: v('salary_cap'), salary_period: v('salary_period'), hours: Number(v('hours')), trial_days: Number(v('trial_days')), start_date: v('start_date'), workplace: v('workplace'),
      clauses: $$('[data-cl]:checked', f).map(c => { const t = $(`[data-clt="${c.dataset.cl}"]`, f); return { id: c.dataset.cl, title: t.dataset.title, text: t.value }; }),
      extra_clauses: premium() ? v('extra_clauses') : '', case_number: v('case_number')
    };
  };
  const check = () => {
    for (const el of $$('[required]', f).filter(x => x.id !== 'cf-ok' && !x.closest('[hidden]')))
      if (!el.value.trim()) { el.focus(); toast(`Complétez : ${el.labels?.[0]?.textContent || 'ce champ'}.`, 'error'); return false; }
    if ($('#cf-sm', f).value === 'ca') {
      if ($('#cf-ct', f).value === 'pourcentage' && !(Number($('#cf-cp', f).value) > 0)) { $('#cf-cp', f).focus(); toast('Indiquez la part du chiffre d’affaires (%).', 'error'); return false; }
      if ($('#cf-ct', f).value === 'paliers' && !/\d.*:.*\d/.test($('#cf-tiers', f).value)) { $('#cf-tiers', f).focus(); toast('Indiquez au moins un palier, par exemple « 1.000.000 : 150.000 ».', 'error'); return false; }
    } else if ($('#cf-sm', f).value !== 'fixe' && !(Number($('#cf-cr', f).value) > 0)) { $('#cf-cr', f).focus(); toast('Indiquez le pourcentage de commission.', 'error'); return false; }
    if ($('input[name=type]:checked', f).value !== 'CDI' && !$('#cf-d', f).value.trim()) { $('#cf-d', f).focus(); toast('Indiquez la durée du contrat.', 'error'); return false; }
    return true;
  };
  $('#cf-prev', f).onclick = async () => {
    if (!check()) return;
    const w = window.open('', '_blank');
    try {
      const r = await fetch('/api/contracts/preview', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Aperçu impossible.');
      const url = URL.createObjectURL(await r.blob());
      if (w) w.location = url; else location.href = url;
    } catch (e) { w?.close(); toast(e.message, 'error'); }
  };
  f.onsubmit = async e => {
    e.preventDefault();
    if (!check()) return;
    if (!$('#cf-ok', f).checked) { toast('Cochez la case de signature pour envoyer le contrat.', 'error'); $('#cf-ok', f).focus(); return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const r = await api(edit ? `/contracts/${edit.id}` : '/contracts', { method: edit ? 'PUT' : 'POST', body: body() });
      if (r.awaiting_company) {
        box.innerHTML = `<div class="card cf-done"><h3 style="margin-top:0">Contrat ${esc(r.contract.ref)} envoyé à ${esc(r.contract.company)}</h3>
          <p>Son représentant le reçoit dans son espace client (onglet Contrats) et par message privé Discord. Dès qu’il l’a signé, le salarié reçoit son lien, puis le contrat revient au cabinet pour validation.</p>
          ${ctx.rights.staff ? `<p class="muted" style="margin:10px 0 6px">Le client a signé devant vous en jeu et ne signera pas sur le site ?</p><button type="button" class="btn btn-ghost btn-sm" data-off-new="${r.contract.id}">${offlineLabel('entreprise')}</button>` : ''}
        ${r.fee_due ? `<p><b>Honoraires à facturer : ${fmtDots(r.fee_due)} $</b> (sans abonnement). Noté dans le dossier ; enregistrez l’encaissement dans le dossier une fois payé.</p>` : ''}</div>`;
        toast('Envoyé à l’entreprise pour signature.'); const keep = box.innerHTML; await done(); const nb = document.getElementById('ct-form'); if (nb) nb.innerHTML = keep;
        const ob = $('[data-off-new]', nb || box); if (ob) ob.onclick = async () => { if (await offlineSign(r.contract, 'entreprise')) { ob.disabled = true; ob.textContent = 'Signature du client attestée'; await done(); } };
        return;
      }
      box.innerHTML = `<div class="card cf-done"><h3 style="margin-top:0">Contrat ${esc(r.contract.ref)} ${edit ? 'modifié et re-signé' : 'signé'} pour l’entreprise</h3>
        <p>Envoyez ce lien à <b>${esc(r.contract.employee_name)}</b> : il ouvre le lien (sans compte ni Discord), relit le contrat et le signe en recopiant son prénom et son nom.${r.dm ? ' Il l’a aussi reçu en message privé Discord.' : r.dm === false ? ' <span class="muted">(Message privé Discord impossible : envoyez-lui le lien.)</span>' : ''}</p>
        <div class="cf-link"><input class="input" readonly value="${esc(r.sign_link)}" aria-label="Lien de signature"><button class="btn" data-copy="${esc(r.sign_link)}">Copier le lien</button></div>
        ${r.case_number ? `<p class="muted">Joint au dossier ${esc(r.case_number)}.</p>` : ''}
        <p class="muted" style="margin-bottom:0">Après sa signature, un avocat du cabinet valide le contrat. Vous suivez son état dans « Mes contrats ».</p></div>`;
      $('[data-copy]', box).onclick = ev => copy(ev.target.dataset.copy);
      toast('Contrat signé et envoyé.');
      const keep = box.innerHTML; await done(); const nb = document.getElementById('ct-form'); if (nb) { nb.innerHTML = keep; $('[data-copy]', nb).onclick = ev => copy(ev.target.dataset.copy); }
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
}

// ── Abonnement au service de rédaction (payé, puis validé par un avocat)
const money = n => `${Number(n).toLocaleString('fr-FR')} $`;
const PAY_PILL = { attente: 's-attente_docs', infos: 's-attribue', valide: 's-cloture', refuse: 's-refuse' };
const dayFr = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function subscriptionCard(pay) {
  const R = pay.rights;
  if (R.staff) return '';
  const pending = pay.payments.filter(x => x.status === 'attente');
  const asked = pay.payments.filter(x => x.status === 'infos');
  const state = s => s.active ? `${tierPill(s.premium)} <span class="muted">jusqu’au ${dayFr(s.until)} · ${s.days_left} j</span>`
    : s.until ? `<span class="pill s-refuse">Expiré le ${dayFr(s.until)}</span>` : '<span class="pill s-recue">Non souscrit</span>';
  const acc = pay.offers.find(o => o.required), mods = pay.offers.filter(o => !o.required);
  const acts = Object.entries(R.solo || {}).map(([k, v]) => [k, v.credits || { std: 0, prem: 0 }]).filter(([, c]) => c.std + c.prem > 0);
  const inPack = new Set(mods.filter(o => o.pack && R.subs[o.key]?.active).flatMap(o => o.covers));
  const mine = mods.filter(o => R.subs[o.key]?.until && !inPack.has(o.key));
  const rows = R.offered ? '<div class="sub-row"><span>Tous les modules</span><span><span class="pill s-cloture">Offert par le cabinet</span> <span class="pill tier-premium">Premium</span></span></div>'
    : `<div class="sub-row"><span>${esc(acc.label)} <span class="muted">(obligatoire pour les entreprises)</span></span><span>${R.subs[acc.key].active ? `<span class="pill s-cloture">Actif</span> <span class="muted">jusqu’au ${dayFr(R.subs[acc.key].until)}</span>` : state(R.subs[acc.key])}</span></div>
      ${mine.map(o => `<div class="sub-row"><span>${esc(o.label.replace(/^Module /, ''))}</span><span>${state(R.subs[o.key])}</span></div>`).join('')}
      ${mine.length < mods.length ? `<p class="muted" style="margin:10px 0 0;font-size:.88rem">${mods.length - mine.length} autres modules disponibles : RH, rupture du contrat, activité commerciale, vie des sociétés, actes immobiliers.</p>` : ''}
      <p class="muted" style="margin:6px 0 0;font-size:.88rem">Particulier ? Les actes immobiliers (bail, état des lieux, vente…), les actes entre particuliers et les actes sur mesure se paient à l’acte, sans l’accès au service.</p>
      ${acts.length ? `<div class="sub-acts">${acts.map(([k, c]) => `<div class="sub-row" data-acts="${k}"><span>${esc(pay.offers.find(o => o.key === k)?.short || k)} <span class="muted">(en mon nom)</span></span><span><span class="pill s-cloture">${c.std + c.prem} acte${c.std + c.prem > 1 ? 's' : ''} disponible${c.std + c.prem > 1 ? 's' : ''}</span>${c.prem ? ` ${tierPill(true)}` : ''}</span></div>`).join('')}</div>` : ''}`;
  return `<div class="card"><div class="card-head"><h3>Mon abonnement au service de rédaction</h3>${R.offered ? '' : '<button class="btn" id="pay-new">Payer ou renouveler</button>'}</div>
    <div class="sub-rows">${rows}</div>
    ${asked.length ? `<p class="cf-note" style="margin-top:14px;border-color:var(--bronze)">Le cabinet vous demande des informations sur ${asked.length > 1 ? `${asked.length} souscriptions` : 'une souscription'} : répondez dans « Mes paiements » ci-dessous.</p>` : ''}
    ${pending.length ? `<p class="cf-note" style="margin-top:14px">${pending.length} paiement${pending.length > 1 ? 's' : ''} en attente de validation par un avocat du cabinet. Vous serez prévenu sur Discord.</p>` : ''}
    ${!R.access && !pending.length ? '<p class="muted" style="margin:14px 0 0;font-size:.9rem">Pour rédiger, payez l’accès au service et le module de chaque document voulu, en formule Standard (1 semaine) ou Premium (3 semaines), puis déclarez le paiement ici avec sa preuve. Un avocat le valide et le générateur s’ouvre aussitôt.</p>' : ''}
  </div>`;
}

function paymentsCard(pay) {
  return `<div class="card"><h3 style="margin-top:0">Mes paiements</h3><div class="table-wrap"><table class="data stack"><thead><tr><th>Date</th><th>Formule</th><th>Montant</th><th>État</th><th></th></tr></thead><tbody>
    ${pay.payments.map(x => `<tr><td data-label="Date">${fmtDateTime(x.created_at)}</td><td data-label="Formule">${esc(x.items_label)}<br><span class="muted" style="font-size:.82rem">${esc(x.period_label)}${x.company ? ` · ${esc(x.company)}` : ''}</span></td>
      <td data-label="Montant">${money(x.amount)}</td><td data-label="État"><span class="pill ${PAY_PILL[x.status]}">${esc(x.status_label)}</span>${x.reason && x.status === 'refuse' ? `<br><span class="muted" style="font-size:.82rem">Motif : ${esc(x.reason)}</span>` : ''}${x.decided_by ? `<br><span class="muted" style="font-size:.82rem">par ${esc(x.decided_by)}</span>` : ''}${(x.exchanges || []).map(m => `<p class="pay-msg ${m.from}" style="margin:6px 0 0;font-size:.85rem"><b>${esc(m.from === 'cabinet' ? `${m.by} (cabinet)` : 'Vous')} :</b> ${esc(m.text)}</p>`).join('')}${x.status === 'infos' ? `<div class="pay-reply" style="margin-top:8px;display:grid;gap:6px"><textarea class="input" rows="2" maxlength="800" data-reply-text="${x.id}" placeholder="Votre réponse au cabinet"></textarea><button type="button" class="btn btn-sm" data-reply="${x.id}">Répondre</button></div>` : ''}</td>
      <td><div style="display:flex;gap:6px;flex-wrap:wrap">${x.manual ? '<span class="muted" style="font-size:.82rem">Enregistré par le cabinet</span>' : `<a class="btn btn-ghost btn-sm" href="/api/payments/${x.id}/proof" target="_blank" rel="noopener">Preuve</a>`}${x.status === 'attente' ? `<button class="btn btn-quiet btn-sm" data-pay-cancel="${x.id}">Annuler</button>` : ''}</div></td></tr>`).join('')}
  </tbody></table></div></div>`;
}

function openPayment(box, pay, done) {
  const R = pay.rights;
  let proof = null;
  box.innerHTML = `<form class="card form contract-form" id="pf" novalidate>
    <div class="card-head" style="margin-bottom:0"><h3>Déclarer un paiement</h3><button type="button" class="btn btn-quiet btn-sm" id="pf-close">Fermer</button></div>
    <fieldset class="cf-step"><legend><span class="n">1</span>Formule</legend>
      <div class="field"><span class="label">Vous payez</span><div class="seg" role="radiogroup">
        <label class="check"><input type="radio" name="payas" value="co" checked> Pour une entreprise (service de rédaction complet)</label>
        <label class="check"><input type="radio" name="payas" value="solo"> En mon nom, comme particulier (à l’acte : immobilier, actes entre particuliers, sur mesure)</label></div></div>
      <div class="tier-pick">${Object.entries(pay.periods).map(([k, v], i) => `<label class="tier-card${v.premium ? ' premium' : ''}"><input type="radio" name="period" value="${k}" ${i ? '' : 'checked'}>
        <span class="tier-name">${esc(v.tier)} <span class="muted" data-plabel="${k}">· ${esc(v.label)}</span></span>
        <ul>${pay.features[v.premium ? 'premium' : 'standard'].map(x => `<li>${esc(x)}</li>`).join('')}</ul></label>`).join('')}</div>
      <div class="field"><span class="label">Ce que vous payez</span><div class="pay-items" id="pf-items"></div></div>
      <p class="pay-total">Total à payer au cabinet : <b id="pf-total">0 $</b></p>
    </fieldset>
    <fieldset class="cf-step"><legend><span class="n">2</span>Paiement</legend>
      <div class="cf-grid">
        <div class="field"><label for="pf-m">Moyen de paiement</label><select class="input" id="pf-m" name="method">${Object.entries(pay.methods).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="pf-r">Référence (facultatif)</label><input class="input" id="pf-r" name="reference" maxlength="120" placeholder="Ex. : n° de virement"></div>
        ${pay.companies.length ? `<div class="field"><label for="pf-c">Pour l’entreprise (facultatif)</label><select class="input" id="pf-c" name="company_id"><option value="">—</option>${pay.companies.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>` : ''}
      </div>
      <div class="field"><span class="label">Preuve du paiement (obligatoire)</span>
        <label class="pay-drop" id="pf-drop" tabindex="0"><input type="file" accept="image/png,image/jpeg,image/webp" hidden id="pf-file">
          <img id="pf-prev" alt="" hidden><span id="pf-drop-t">Capture du virement ou du reçu, montrant le montant et le destinataire. Cliquez, glissez une image ici, ou collez-la (Ctrl + V).</span></label></div>
    </fieldset>
    <div class="cf-actions"><button type="submit" class="btn">Envoyer pour validation</button></div>
    <p class="hint" style="margin:0">Un avocat du cabinet vérifie la preuve. Une fois le paiement validé, la rédaction s’ouvre pour les formules payées. Si la preuve est refusée, vous recevez le motif et pouvez en déclarer une nouvelle.</p>
  </form>`;
  const f = $('#pf', box);
  $('#pf-close', f).onclick = () => { box.innerHTML = ''; };
  const period = () => $('input[name=period]:checked', f).value;
  const drawItems = () => {
    const keep = new Set($$('[data-item]:checked', f).map(c => c.dataset.item));
    const open = new Set($$('details[data-fam][open]', f).map(d => d.dataset.fam));
    // Un pack comprend l'accès et ses modèles : ils ne sont pas payés en plus
    const covered = new Set(pay.offers.filter(o => o.pack && keep.has(o.key)).flatMap(o => [...o.covers, 'acces']));
    const line = o => {
      const price = pay.prices[o.key][period()], s = R.subs[o.key];
      if (covered.has(o.key)) return `<label class="check pay-item off"><input type="checkbox" data-item="${o.key}" disabled><span>${esc(o.label.replace(/^Module /, ''))} <span class="muted">· compris dans le pack</span></span><b>—</b></label>`;
      const short = o.required && s.active && Date.parse(s.until) < Date.now() + (pay.periods[period()].days - 1) * 864e5;
      const locked = o.required && (!s.active || short), on = locked || keep.has(o.key) || (!keep.size && (o.key === 'CDI' || locked));
      return `<label class="check pay-item${price == null ? ' off' : ''}"><input type="checkbox" data-item="${o.key}" ${on && price != null ? 'checked' : ''} ${locked || price == null ? 'disabled' : ''}>
        <span>${o.best ? '<b class="pack-best">Recommandé</b> ' : ''}${esc(o.label.replace(/^Module /, ''))}${o.perk ? `<br><span class="pack-perk">${esc(o.perk.replace(/^Recommandé · /, ''))}</span>` : ''}${locked ? ` <span class="muted">(obligatoire${short ? ' : votre accès expire avant la fin de la formule' : ''})</span>` : ''}${$('input[name=payas]:checked', f)?.value === 'solo' ? (R.solo[o.key]?.credits?.std + R.solo[o.key]?.credits?.prem ? ` <span class="muted">· ${R.solo[o.key].credits.std + R.solo[o.key].credits.prem} acte(s) déjà disponible(s)</span>` : '') : s.active ? ` <span class="muted">· actif jusqu’au ${dayFr(s.until)}, prolongé</span>` : ''}</span><b>${price == null ? 'Prix non fixé' : money(price)}${price == null ? '' : `<span class="muted" style="font-weight:400"> / ${$('input[name=payas]:checked', f)?.value === 'solo' ? 'acte' : period() === 'semaine' ? 'semaine' : '3 semaines'}</span>`}</b></label>`;
    };
    const solo = $('input[name=payas]:checked', f)?.value === 'solo';
    $$('[data-plabel]', f).forEach(x => { x.textContent = `· ${solo ? `${pay.solo_periods[x.dataset.plabel].label} par modèle` : pay.periods[x.dataset.plabel].label}`; });
    const fams = Object.entries(pay.families).map(([k, label]) => [k, label, pay.offers.filter(o => o.family === k && (!solo || o.individual))]).filter(x => x[2].length);
    const cf = $('#pf-c', f)?.closest('.field'); if (cf) cf.hidden = solo;
    $('#pf-items', f).innerHTML = (solo ? '' : pay.offers.filter(o => o.required).map(line).join(''))
      + fams.map(([k, label, list]) => { const n = list.filter(o => keep.has(o.key) || (!keep.size && o.key === 'CDI')).length;
        return `<details class="pay-fam" data-fam="${k}" ${open.has(k) || list.some(o => keep.has(o.key)) || (!open.size && k === (solo ? 'immobilier' : 'packs')) ? 'open' : ''}><summary>${esc(label)} <span class="muted">· ${list.length} modules${n ? ` · ${n} choisi${n > 1 ? 's' : ''}` : ''}</span></summary>${list.map(line).join('')}</details>`; }).join('');
    $$('[data-item]', f).forEach(c => c.onchange = () => { drawItems(); });
    total();
  };
  const items = () => $$('[data-item]', f).filter(c => c.checked).map(c => c.dataset.item);
  const total = () => { $('#pf-total', f).textContent = money(items().reduce((t, k) => t + (pay.prices[k][period()] || 0), 0)); };
  $$('input[name=period]', f).forEach(r => r.onchange = drawItems);
  $$('input[name=payas]', f).forEach(r => r.onchange = () => { $$('[data-item]', f).forEach(c => { c.checked = false; }); drawItems(); });
  drawItems();
  const take = async file => {
    if (!file) return;
    try { proof = await resizeImage(file, 1600, 0.8); $('#pf-prev', f).src = proof.preview; $('#pf-prev', f).hidden = false; $('#pf-drop-t', f).textContent = '✓ Preuve ajoutée. Cliquez pour la remplacer.'; $('#pf-drop', f).classList.add('has'); }
    catch (e) { toast(e.message, 'error'); }
  };
  $('#pf-file', f).onchange = e => take(e.target.files[0]);
  const drop = $('#pf-drop', f);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); };
  const onPaste = e => { if (!document.body.contains(f)) return document.removeEventListener('paste', onPaste); const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (it) take(it.getAsFile()); };
  document.addEventListener('paste', onPaste);
  f.onsubmit = async e => {
    e.preventDefault();
    if (!items().length) return toast('Choisissez au moins une formule.', 'error');
    if (!proof) return toast('Ajoutez la preuve du paiement (capture).', 'error');
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      await api('/payments', { method: 'POST', body: { period: period(), items: items(), method: f.elements.method.value, reference: f.elements.reference.value, company_id: $('input[name=payas]:checked', f)?.value === 'solo' ? null : f.elements.company_id?.value || null, proof: { mime: proof.mime, data: proof.data } } });
      toast('Paiement envoyé : un avocat va le vérifier.');
      document.removeEventListener('paste', onPaste);
      done();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
}

// ── Autres documents (RH, rupture, commercial, sociétés) : formulaire construit depuis le modèle du document
// solo : acte signé en son nom propre (particulier) — seuls les actes immobiliers et entre particuliers, sans entreprise
function openDocForm(box, ctx, done, preselect = null, solo = false, preset = null) {
  // Modification avant signature : le modèle reste celui du document, sans nouveau paiement
  const E = preset?.edit || null;
  const M = { ...((solo ? ctx.rights.solo : ctx.rights.modules) || {}) };
  if (E) M[E.doc] = { ...(M[E.doc] || {}), active: true, premium: !!(M[E.doc]?.premium || E.tier === 'premium'), unlimited: true, credits: null };
  const fams = Object.entries(FAMILIES).map(([k, l]) => [k, l, DOCS.filter(d => d.family === k && (!solo || d.individual))]).filter(x => x[2].length);
  const first = (preselect && M[preselect]?.active && DOC_BY_KEY[preselect]) || DOCS.find(d => M[d.key]?.active);
  box.innerHTML = `<form class="card form contract-form" id="df" novalidate>
    <div class="card-head" style="margin-bottom:0"><h3>${E ? `Modifier le document ${esc(E.ref)}` : 'Nouveau document'}</h3><button type="button" class="btn btn-quiet btn-sm" id="df-close">Fermer</button></div>
    <fieldset class="cf-step"><legend><span class="n">1</span>${solo ? 'Vous et le document' : 'Entreprise et document'}</legend>
      ${solo ? `<div class="cf-grid">
        <div class="field"><span class="label">Vous signez en votre nom propre</span><p style="margin:6px 0 0"><b>${esc(ctx.me_name || '')}</b></p></div>
        <div class="field"><label for="df-ad">Votre adresse <span class="muted" style="font-weight:400">(facultatif)</span></label><input class="input" id="df-ad" maxlength="120" placeholder="Ex. : 12 Grove Street"></div>
      </div>` : `<div class="cf-grid">
        <div class="field"><label for="df-co">Entreprise</label><select class="input" id="df-co" name="company_id">${ctx.companies.length > 1 ? '<option value="">Choisir l’entreprise…</option>' : ''}${ctx.companies.map(c => `<option value="${c.id}">${esc(c.name)}${c.internal ? ' (notre cabinet)' : ''}</option>`).join('')}</select></div>
        <div class="field"><label for="df-en">Signataire pour l’entreprise</label><input class="input" id="df-en" maxlength="80" value="${esc(ctx.me_name || '')}" placeholder="Ex. : Tony Castellano"></div>
        <div class="field"><label for="df-et">Sa fonction dans l’entreprise</label><input class="input" id="df-et" name="employer_title" maxlength="60" value="Gérant"></div>
      </div><p class="hint cf-behalf" id="df-behalf" hidden></p>`}
      <div class="field"><label for="df-doc">Document</label><select class="input" id="df-doc">${fams.map(([k, l, list]) => `<optgroup label="${esc(l)}">${list.map(d => `<option value="${d.key}" ${M[d.key]?.active ? '' : 'disabled'} ${d === first ? 'selected' : ''}>${esc(d.title)}${M[d.key]?.active ? (M[d.key].premium ? ' · Premium' : '') : ' · module non souscrit'}</option>`).join('')}</optgroup>`).join('')}</select>
        <div id="df-info" class="cf-sector"></div></div>
    </fieldset>
    <fieldset class="cf-step" id="df-party-s"><legend><span class="n">2</span><span id="df-party-t">L’autre partie</span></legend><div id="df-party"></div></fieldset>
    <fieldset class="cf-step"><legend><span class="n" id="df-n3">3</span>Contenu</legend><div id="df-scen" class="da-scenarios"></div><div class="cf-grid" id="df-fields"></div></fieldset>
    <fieldset class="cf-step"><legend><span class="n" id="df-n4">4</span>Clauses</legend><div id="df-clauses"></div></fieldset>
    ${ctx.cases.some(k => solo ? !k.company : k.company) ? `<fieldset class="cf-step"><legend><span class="n" id="df-n5">5</span>Dossier du cabinet (facultatif)</legend>
      <div class="field"><label for="df-case">Joindre le document à un dossier</label><select class="input" id="df-case" name="case_number"><option value="">Aucun dossier</option>${ctx.cases.filter(k => solo ? !k.company : k.company).map(k => `<option value="${esc(k.number)}">${esc(k.number)} — ${k.company ? `${esc(k.company)} · ` : ''}${esc(k.title)}</option>`).join('')}</select></div></fieldset>` : ''}
    ${E ? `<p class="cf-warn">Le document garde sa référence ${esc(E.ref)}. L’ancienne version est conservée dans l’historique, mais elle n’est plus valable : les signatures repartent de zéro et la nouvelle version est renvoyée pour signature.</p>` : ''}
    <label class="check"><input type="checkbox" id="df-ok"> J’ai relu le document et je le signe électroniquement ${solo ? 'en mon nom' : 'pour l’entreprise'}.</label>
    <div class="cf-actions"><button type="button" class="btn btn-ghost" id="df-prev">Aperçu (PDF)</button><button type="submit" class="btn" id="df-send">Signer et envoyer</button></div>
    <p class="hint" style="margin:0" id="df-after"></p>
  </form>`;
  const f = $('#df', box);
  $('#df-close', f).onclick = () => { box.innerHTML = ''; };
  const doc = () => DOC_BY_KEY[$('#df-doc', f).value];
  const company = () => solo ? null : ctx.companies.find(c => c.id === +$('#df-co', f).value);
  const input = fl => {
    const id = `df-f-${fl.k}`, req = fl.required ? '' : ' <span class="muted" style="font-weight:400">(facultatif)</span>';
    const attrs = `class="input" id="${id}" data-f="${fl.k}" ${fl.placeholder ? `placeholder="${esc(fl.placeholder)}"` : ''}`;
    const ctl = fl.type === 'textarea' ? `<textarea ${attrs} rows="3" maxlength="2000"></textarea>`
      : fl.type === 'select' ? `<select ${attrs}>${fl.required ? '' : '<option value="">—</option>'}${fl.options.map(o => `<option ${fl.value === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : fl.type === 'date' ? `<input ${attrs} type="date" value="${today()}">`
      : fl.type === 'money' ? `<input ${attrs} type="text" inputmode="numeric" data-money>`
      : fl.type === 'number' ? `<input ${attrs} type="number" step="1" ${fl.min != null ? `min="${fl.min}"` : 'min="0"'} ${fl.max != null ? `max="${fl.max}"` : ''}>`
      : `<input ${attrs} maxlength="200">`;
    const help = ASSIST[doc().key]?.help?.[fl.k] || fl.hint;
    return `<div class="field${fl.type === 'textarea' ? ' wide' : ''}"><label for="${id}">${esc(fl.label)}${req}</label>${ctl}${help ? `<p class="hint da-help">${esc(help)}</p>` : ''}<div class="da-sug" data-sug="${fl.k}"></div></div>`;
  };
  // ── Assistant de rédaction : situations types, suggestions par champ, pré-remplissage depuis la fiche de l'entreprise
  const tk = () => tokens({ company: company(), signataire: $('#df-en', f)?.value.trim() || ctx.me_name || '', fonction: $('#df-et', f)?.value.trim(), partie: $('#df-pn', f)?.value.trim(), adresse: $('#df-ad', f)?.value.trim() });
  const setField = (k, v) => {
    const el = $(`[data-f="${k}"]`, f); if (!el || v == null || v === '') return;
    if (el.tagName === 'SELECT') { if ([...el.options].some(o => o.value === v || o.text === v)) el.value = v; }
    else el.value = el.matches('[data-money]') ? String(v).replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.') : v;
    delete el.dataset.auto; el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const assist = () => {
    const d = doc(), A = ASSIST[d.key] || {}, t = tk();
    for (const [k, v] of Object.entries(A.auto || {})) { const el = $(`[data-f="${k}"]`, f), val = fill(v, t); if (el && (!el.value || el.dataset.auto) && val && !/\{\w+\}/.test(val)) { el.value = val; el.dataset.auto = '1'; } }
    const sc = A.scenarios || [];
    $('#df-scen', f).innerHTML = sc.length ? `<p class="da-title">Situations types <span class="muted">— un clic pré-remplit le document ; complétez ensuite les passages [entre crochets]</span></p>
      <div class="da-chips">${sc.map((x, i) => `<button type="button" class="da-chip da-scen" data-scen="${i}">${esc(x.label)}</button>`).join('')}</div>` : '';
    $$('[data-scen]', f).forEach(b => b.onclick = () => {
      const x = sc[+b.dataset.scen], t2 = tk();
      for (const [k, v] of Object.entries(x.set)) setField(k, fill(v, t2));
      $$('[data-scen]', f).forEach(o => o.classList.toggle('on', o === b));
      markHoles(); toast(`« ${x.label} » appliqué : relisez et complétez les passages entre crochets.`);
    });
    for (const fl of d.fields) {
      const box2 = $(`[data-sug="${fl.k}"]`, f); if (!box2) continue;
      const list = fl.type === 'textarea' || fl.type === 'text' ? suggestionsFor(d.key, fl.k, t).slice(0, 8) : [];
      box2.innerHTML = list.length ? `<div class="da-chips">${list.map((x, i) => `<button type="button" class="da-chip" data-add="${i}" title="${esc(x)}">${fl.type === 'textarea' ? '+ ' : ''}${esc(x.length > 70 ? `${x.slice(0, 68)}…` : x)}</button>`).join('')}</div>` : '';
      $$('[data-add]', box2).forEach(b => b.onclick = () => {
        const el = $(`[data-f="${fl.k}"]`, f), v = list[+b.dataset.add];
        if (fl.type === 'textarea') { if (!el.value.split('\n').map(x => x.trim()).includes(v)) el.value = el.value.trim() ? `${el.value.trim()}\n${v}` : v; } else el.value = v;
        delete el.dataset.auto; el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); markHoles();
      });
    }
    markHoles();
  };
  // Passages à compléter : signalés sous le champ, et bloquants à l'envoi
  const HOLE = /\[[^\]\n]{1,60}\]/g;
  const markHoles = () => $$('[data-f]', f).forEach(el => {
    if (el.tagName === 'TEXTAREA') el.rows = Math.min(14, Math.max(3, Math.ceil(el.value.length / 95) + el.value.split('\n').length));
    const n = (String(el.value).match(HOLE) || []).length; el.classList.toggle('da-hole', n > 0);
    let w = el.parentElement.querySelector('.da-warn');
    if (n && !w) { w = document.createElement('p'); w.className = 'hint da-warn'; el.after(w); }
    if (w) { w.hidden = !n; w.textContent = n ? `${n} passage${n > 1 ? 's' : ''} entre crochets à compléter.` : ''; }
  });
  const render = () => {
    const d = doc(), m = M[d.key] || {}, pr = !!m.premium, co = company();
    const s = co && SECTOR_BY_KEY[co.sector];
    const left = solo && m.credits && !m.unlimited ? m.credits : null;
    $('#df-info', f).innerHTML = `${tierPill(pr)} <span class="muted">${esc(FAMILIES[d.family])}${co ? ` · ${esc(s?.label || 'Autre activité')}` : ''}</span>`
      + (left ? `<p class="cf-note" id="df-credits" style="margin:8px 0 0">Actes disponibles pour ce modèle : <b>${left.std} Standard</b>${left.prem ? ` et <b>${left.prem} Premium</b>` : ''}. La signature en consomme un${left.prem ? ' (Premium si vous ajoutez des clauses)' : ''}.</p>` : '');
    const pt = d.party;
    $('#df-party-s', f).hidden = !pt;
    ['n3', 'n4', 'n5'].forEach((n, i) => { const el = $(`#df-${n}`, f); if (el) el.textContent = String(i + (pt ? 3 : 2)); });
    if (pt) {
      $('#df-party-t', f).textContent = pt.kind === 'salarie' ? 'Le salarié' : pt.who;
      $('#df-party', f).innerHTML = `<div class="cf-grid">
        <div class="field"><label for="df-pn">${pt.kind === 'salarie' ? 'Prénom et nom du salarié' : 'Nom (personne ou entreprise)'}</label><input class="input" id="df-pn" maxlength="80"></div>
        <div class="field"><label for="df-pt">${pt.kind === 'salarie' ? 'Poste' : 'Représenté(e) par'} <span class="muted" style="font-weight:400">(facultatif)</span></label><input class="input" id="df-pt" maxlength="80"></div>
        ${pt.kind === 'tiers' ? '<div class="field"><label for="df-pa">Adresse <span class="muted" style="font-weight:400">(facultatif)</span></label><input class="input" id="df-pa" maxlength="120"></div>' : ''}
        ${pt.countersign ? '<div class="field"><label for="df-pd">Identifiant Discord <span class="muted" style="font-weight:400">(facultatif)</span></label><input class="input" id="df-pd" inputmode="numeric" maxlength="22" placeholder="Ex. : 512345678901234567"></div>' : ''}</div>
        ${pt.countersign ? `<p class="hint">${pt.ack ? 'Le salarié signe pour accuser réception du document, pas pour l’approuver.' : 'L’autre partie signe en ligne avec le lien que vous recevrez ; avec son identifiant Discord, elle reçoit aussi le document en message privé.'}</p>` : '<p class="hint">Document remis à l’intéressé : il ne le signe pas.</p>'}`;
    }
    $('#df-fields', f).innerHTML = d.fields.map(input).join('');
    $$('[data-f]', f).forEach(el => el.addEventListener('input', () => { delete el.dataset.auto; markHoles(); }));
    const extra = PREMIUM_CLAUSES[d.family] || [];
    const sector = d.sectorRules && co ? requiredClauses(sectorsOf(co)) : [];
    $('#df-clauses', f).innerHTML = `${sector.length ? `<div class="cf-required"><b>Obligations imposées par la loi pour cette activité</b> <span class="muted">— ajoutées d’office</span>${sector.map(c => `<p><span class="cf-lock" aria-hidden="true">●</span><b>${esc(c.title)}.</b> ${esc(c.text)}</p>`).join('')}</div>` : ''}
      <p class="cf-tier">${pr ? `${tierPill(true)} Clauses avancées et clause libre incluses.` : `${tierPill(false)} Le document est complet. Les clauses avancées et la clause libre sont réservées à la formule Premium (module payé pour 3 semaines).`}</p>
      <div class="cf-clauses">${extra.map(c => `<div class="cf-clause"><label class="check"><input type="checkbox" data-dcl="${c.id}" ${pr ? '' : 'disabled'}> <span><b>${esc(c.title)}</b></span></label>
        <textarea class="input" data-dclt="${c.id}" rows="3" maxlength="900" hidden>${esc(c.text)}</textarea></div>`).join('')}</div>
      <div class="field${pr ? '' : ' off'}"><label for="df-x">Clause libre (facultatif)</label><textarea class="input" id="df-x" maxlength="1500" rows="3" ${pr ? 'placeholder="Une clause par ligne"' : 'disabled placeholder="Réservée à la formule Premium (3 semaines)"'}></textarea></div>`;
    $$('[data-dcl]', f).forEach(c => c.onchange = () => { $(`[data-dclt="${c.dataset.dcl}"]`, f).hidden = !c.checked; });
    const okl = $('#df-ok', f).closest('label'); okl.dataset.text ||= okl.lastChild.textContent;
    const ob = behalf(f, co, { en: '#df-en', note: '#df-behalf', ok: '#df-ok' }, d.key, ctx.prices);
    $('#df-send', f).textContent = ob ? 'Envoyer à l’entreprise pour signature' : pt?.countersign ? `Signer et envoyer ${pt.kind === 'salarie' ? 'au salarié' : 'à l’autre partie'}` : 'Signer et envoyer au cabinet';
    $('#df-after', f).textContent = ob ? 'L’entreprise relit et signe l’acte dans son espace client, puis l’autre partie signe en ligne, puis un avocat du cabinet le valide.' : pt?.countersign ? 'Après votre signature, l’autre partie signe en ligne, puis un avocat du cabinet valide le document.' : 'Après votre signature, un avocat du cabinet valide le document. Vous recevez ensuite la version définitive.';
    assist();
  };
  $('#df-doc', f).onchange = render; if (!solo) $('#df-co', f).onchange = render;
  ['#df-en', '#df-ad'].forEach(sel => $(sel, f)?.addEventListener('change', assist));
  bindMoney(f);
  render();
  // Document qui suit un autre (ex. procès-verbal après la convocation), ou document à modifier : entreprise et champs repris
  if (preset) {
    if (!solo && preset.company_id && $(`#df-co option[value="${preset.company_id}"]`, f)) { $('#df-co', f).value = String(preset.company_id); render(); }
    for (const [k, v] of Object.entries(preset.fields || {})) setField(k, v);
    if (E) {
      const set = (sel, v) => { const el = $(sel, f); if (el && v != null) el.value = v; };
      set('#df-en', E.employer_name); set('#df-et', E.employer_title); set('#df-ad', E.address);
      if (E.party) { set('#df-pn', E.party.name); set('#df-pt', E.party.title); set('#df-pa', E.party.address); set('#df-pd', E.party.discord_id); }
      for (const k of E.clause_list || []) {
        const c = (PREMIUM_CLAUSES[DOC_BY_KEY[E.doc].family] || []).find(x => x.title === k.title); if (!c) continue;
        const box2 = $(`[data-dcl="${c.id}"]`, f); if (!box2) continue;
        box2.disabled = false; box2.checked = true; const t = $(`[data-dclt="${c.id}"]`, f); t.hidden = false; t.value = k.text;
      }
      set('#df-x', E.clauses || '');
      // Ni l'entreprise, ni le modèle, ni le dossier ne changent : on modifie le contenu de cet acte
      ['#df-co', '#df-doc', '#df-case'].forEach(sel => { const el = $(sel, f); if (el) el.disabled = true; });
      if (E.case_number) set('#df-case', E.case_number);
      $('#df-send', f).textContent = 'Enregistrer et renvoyer pour signature';
    }
    markHoles();
  }

  const body = () => {
    const d = doc(), val = id => $(id, f)?.value?.trim() || '';
    return { doc: d.key, ...(solo ? { as: 'particulier', address: val('#df-ad') } : { company_id: +$('#df-co', f).value, employer_title: val('#df-et'), employer_name: val('#df-en') }), case_number: val('#df-case'),
      fields: Object.fromEntries($$('[data-f]', f).map(el => [el.dataset.f, el.matches('[data-money]') ? el.value.replace(/\./g, '') : el.value])),
      party: d.party ? { name: val('#df-pn'), title: val('#df-pt'), address: val('#df-pa'), discord_id: val('#df-pd') } : null,
      clauses: $$('[data-dcl]:checked', f).map(c => ({ id: c.dataset.dcl, text: $(`[data-dclt="${c.dataset.dcl}"]`, f).value })),
      extra_clauses: M[d.key]?.premium ? val('#df-x') : '' };
  };
  const check = () => {
    if (!solo && !$('#df-co', f).value) { $('#df-co', f).focus(); toast('Choisissez l’entreprise.', 'error'); return false; }
    const d = doc();
    if (d.party && $('#df-pn', f).value.trim().length < 2) { $('#df-pn', f).focus(); toast('Indiquez le nom de l’autre partie.', 'error'); return false; }
    for (const fl of d.fields) { const el = $(`[data-f="${fl.k}"]`, f); if (fl.required && !el.value.trim()) { el.focus(); toast(`Complétez : ${fl.label}.`, 'error'); return false; } }
    return true;
  };
  $('#df-prev', f).onclick = async () => {
    if (!check()) return;
    const w = window.open('', '_blank');
    try {
      const r = await fetch('/api/documents/preview', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Aperçu impossible.');
      const url = URL.createObjectURL(await r.blob());
      if (w) w.location = url; else location.href = url;
    } catch (e) { w?.close(); toast(e.message, 'error'); }
  };
  f.onsubmit = async e => {
    e.preventDefault();
    if (!check()) return;
    const hole = $$('[data-f]', f).find(el => HOLE.test(el.value) && !(HOLE.lastIndex = 0)); HOLE.lastIndex = 0;
    if (hole) { hole.focus(); toast('Complétez les passages entre crochets avant d’envoyer (ou supprimez-les).', 'error'); return; }
    if (!$('#df-ok', f).checked) { toast('Cochez la case de signature pour envoyer le document.', 'error'); $('#df-ok', f).focus(); return; }
    const btn = $('#df-send', f); btn.disabled = true;
    if (E) {
      try {
        const r = await api(`/documents/${E.id}`, { method: 'PUT', body: body() });
        const html = `<div class="card cf-done"><h3 style="margin-top:0">${esc(r.contract.type_label)} ${esc(r.contract.ref)} modifié</h3>
          <p>${r.awaiting_company ? `La nouvelle version est envoyée à <b>${esc(r.contract.company)}</b> : son représentant la relit et la signe dans son espace client (et la reçoit en message privé Discord).`
            : r.sign_link ? `Nouvelle version signée. <b>${esc(r.contract.employee_name || 'L’autre partie')}</b> la signe avec le même lien${r.dm ? ' ; il l’a aussi reçue en message privé Discord' : ''}.` : 'Nouvelle version signée : elle part en validation auprès d’un avocat du cabinet.'}</p>
          ${r.sign_link ? `<div class="cf-link"><input class="input" readonly value="${esc(r.sign_link)}" aria-label="Lien de signature"><button class="btn" data-copy="${esc(r.sign_link)}">Copier le lien</button></div>` : ''}
          <p class="muted" style="margin-bottom:0">L’ancienne version reste consultable dans l’historique du document (Archives documentaires).</p></div>`;
        toast('Document modifié et renvoyé pour signature.');
        await done(); const nb = document.getElementById('ct-form') || box; nb.innerHTML = html; $('[data-copy]', nb)?.addEventListener('click', ev => copy(ev.target.dataset.copy));
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
      return;
    }
    try {
      const r = await api('/documents', { method: 'POST', body: body() });
      const c = r.contract, sent = body(), nexts = (ASSIST[sent.doc]?.next || []).filter(n => (!n.when || n.when(sent.fields)) && M[n.doc]?.active);
      const nextHtml = nexts.length ? `<div class="da-next"><p class="da-title">Et ensuite ?</p><div class="da-chips">${nexts.map((n, i) => `<button type="button" class="btn btn-sm" data-next="${i}">${esc(n.label)}</button>`).join('')}</div></div>` : '';
      const bindOff = root => { const ob = $('[data-off-new]', root); if (ob) ob.onclick = async () => { if (await offlineSign(c, 'entreprise')) { ob.disabled = true; ob.textContent = 'Signature du client attestée'; await done(); } }; };
      const bindNext = root => $$('[data-next]', root).forEach(b => b.onclick = () => { const n = nexts[+b.dataset.next]; openDocForm(root, ctx, done, n.doc, solo, { company_id: sent.company_id, fields: n.map(sent.fields) }); root.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      box.innerHTML = r.awaiting_company ? `<div class="card cf-done"><h3 style="margin-top:0">${esc(c.type_label)} ${esc(c.ref)} envoyé à ${esc(c.company)}</h3>
        <p>Son représentant le reçoit dans son espace client (onglet Contrats) et par message privé Discord. Dès qu’il l’a signé, l’autre partie reçoit son lien, puis l’acte revient au cabinet pour validation.</p>
        ${ctx.rights.staff ? `<p class="muted" style="margin:10px 0 6px">Le client a signé devant vous en jeu et ne signera pas sur le site ?</p><button type="button" class="btn btn-ghost btn-sm" data-off-new="${c.id}">${offlineLabel('entreprise')}</button>` : ''}
        ${r.fee_due ? `<p><b>Honoraires à facturer : ${fmtDots(r.fee_due)} $</b> (sans abonnement). Noté dans le dossier ; enregistrez l’encaissement dans le dossier une fois payé.</p>` : ''}
        ${r.case_number ? `<p class="muted">Joint au dossier ${esc(r.case_number)}.</p>` : ''}${nextHtml}</div>`
        : `<div class="card cf-done"><h3 style="margin-top:0">${esc(c.type_label)} ${esc(c.ref)} signé ${solo ? 'en votre nom' : 'pour l’entreprise'}</h3>
        ${r.sign_link ? `<p>Envoyez ce lien à <b>${esc(c.employee_name)}</b> : il ouvre le lien (sans compte ni Discord), relit le document et le signe en recopiant son nom.${r.dm ? ' Il l’a aussi reçu en message privé Discord.' : r.dm === false ? ' <span class="muted">(Message privé Discord impossible : envoyez-lui le lien.)</span>' : ''}</p>
        <div class="cf-link"><input class="input" readonly value="${esc(r.sign_link)}" aria-label="Lien de signature"><button class="btn" data-copy="${esc(r.sign_link)}">Copier le lien</button></div>`
        : '<p>Le document part directement en validation auprès d’un avocat du cabinet.</p>'}
        ${r.case_number ? `<p class="muted">Joint au dossier ${esc(r.case_number)}.</p>` : ''}
        <p class="muted" style="margin-bottom:0">Vous suivez son état dans « Mes contrats et documents ».</p>${nextHtml}</div>`;
      toast(r.awaiting_company ? 'Envoyé à l’entreprise pour signature.' : 'Document signé et envoyé.');
      const keep = box.innerHTML; await done(); const nb = document.getElementById('ct-form');
      if (nb) { nb.innerHTML = keep; $('[data-copy]', nb)?.addEventListener('click', ev => copy(ev.target.dataset.copy)); bindNext(nb); bindOff(nb); } else { bindNext(box); bindOff(box); }
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
}
