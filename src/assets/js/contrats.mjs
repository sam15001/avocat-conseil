// Espace client › Contrats : générateur de contrats de travail pour les entreprises clientes, et suivi des contrats
import { api, $, $$, esc, toast, fmtDate } from './app.mjs';
import { SECTOR_BY_KEY, suggestedClauses, requiredClauses, ageAt } from './sectors.mjs';

const TYPES = { CDI: 'CDI — durée indéterminée', CDD: 'CDD — durée déterminée', CTT: 'CTT — travail temporaire' };
const STATUS = { signature: ['En attente du salarié', 's-attente'], validation: ['À valider par le cabinet', 's-attribue'], valide: ['Validé', 's-cloture'], refuse: ['Refusé', 's-refuse'] };
const pill = c => { const [l, k] = STATUS[c.status] || [c.status_label, 's-recue']; return `<span class="pill ${k}">${esc(l)}</span>`; };
const today = () => new Date().toISOString().slice(0, 10);

export async function contractsPanel(p) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  const [ctx, { contracts }] = await Promise.all([api('/contracts/context'), api('/contracts/mine')]);
  const canNew = ctx.access && ctx.companies.length;
  p.innerHTML = `
    <div class="card"><div class="card-head"><h3>Mes contrats</h3>${canNew ? '<button class="btn" id="ct-new">Rédiger un contrat</button>' : ''}</div>
      ${contracts.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Référence</th><th>Entreprise</th><th>Salarié</th><th>État</th><th></th></tr></thead><tbody>
      ${contracts.map(c => `<tr><td data-label="Référence"><b>${esc(c.ref)}</b><br><span class="muted" style="font-size:.82rem">${esc(c.type)} · ${fmtDate(c.created_at)}</span></td>
        <td data-label="Entreprise">${esc(c.company)}${c.sector_label ? `<br><span class="muted" style="font-size:.82rem">${esc(c.sector_label)}</span>` : ''}</td>
        <td data-label="Salarié">${esc(c.employee_name)}<br><span class="muted" style="font-size:.82rem">${esc(c.position)}${c.role === 'salarie' ? ' · vous' : ''}</span></td>
        <td data-label="État">${pill(c)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap">${c.sign_link ? `<button class="btn btn-ghost btn-sm" data-copy="${esc(c.sign_link)}">Copier le lien de signature</button>` : ''}<a class="btn btn-ghost btn-sm" href="/api/contracts/${c.id}/pdf" target="_blank" rel="noopener">PDF</a></div></td></tr>`).join('')}
      </tbody></table></div>` : `<p class="muted" style="margin:0">Aucun contrat pour le moment.</p>`}
    </div>
    ${!ctx.access ? `<div class="card"><h3 style="margin-top:0">Rédiger les contrats de votre entreprise</h3>
      <p class="muted">Le générateur de contrats est réservé aux entreprises abonnées au service documentaire du cabinet : CDI, CDD et CTT adaptés à votre secteur, signature en ligne et validation par un avocat.</p>
      <a class="btn btn-ghost" href="/rendez-vous.html?domaine=affaires">Souscrire au service</a></div>`
    : !ctx.companies.length ? `<div class="card"><h3 style="margin-top:0">Aucune entreprise enregistrée</h3>
      <p class="muted" style="margin:0">Pour rédiger des contrats, le cabinet doit d’abord enregistrer votre entreprise et son secteur d’activité, avec vous comme représentant. Contactez votre avocat ou écrivez-nous.</p></div>` : ''}
    <div id="ct-form"></div>`;
  $$('[data-copy]', p).forEach(b => b.onclick = () => copy(b.dataset.copy));
  $('#ct-new', p)?.addEventListener('click', () => { openForm($('#ct-form', p), ctx, () => contractsPanel(p)); $('#ct-form', p).scrollIntoView({ behavior: 'smooth' }); });
  if (canNew && new URLSearchParams(location.search).get('contrat') === 'nouveau') $('#ct-new', p).click();
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Lien copié : envoyez-le à votre salarié.'); }
  catch { prompt('Copiez ce lien et envoyez-le à votre salarié :', text); }
}

function openForm(box, ctx, done) {
  const st = { company: ctx.companies.length === 1 ? ctx.companies[0] : null, missions: [], positionIdx: '' };
  box.innerHTML = `<form class="card form contract-form" id="cf" novalidate>
    <div class="card-head" style="margin-bottom:0"><h3>Nouveau contrat de travail</h3><button type="button" class="btn btn-quiet btn-sm" id="cf-close">Fermer</button></div>

    <fieldset class="cf-step"><legend><span class="n">1</span>Entreprise et contrat</legend>
      <div class="field"><label for="cf-co">Entreprise</label><select class="input" id="cf-co" name="company_id" required>
        ${ctx.companies.length > 1 ? '<option value="">Choisir l’entreprise…</option>' : ''}${ctx.companies.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
        <div id="cf-sector" class="cf-sector"></div></div>
      <div class="field"><span class="label">Type de contrat</span><div class="chips">${Object.entries(TYPES).map(([k, l], i) => `<label class="chip"><input type="radio" name="type" value="${k}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}</div></div>
      <div class="cf-grid">
        <div class="field" id="cf-dur" hidden><label for="cf-d">Durée</label><input class="input" id="cf-d" name="duration" maxlength="60" placeholder="Ex. : 3 mois"></div>
        <div class="field"><label for="cf-et">Votre fonction dans l’entreprise</label><input class="input" id="cf-et" name="employer_title" maxlength="60" value="Gérant"></div>
      </div>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">2</span>Le salarié</legend>
      <div class="cf-grid">
        <div class="field"><label for="cf-ln">Nom</label><input class="input" id="cf-ln" name="last_name" required maxlength="60"></div>
        <div class="field"><label for="cf-fn">Prénom</label><input class="input" id="cf-fn" name="first_name" required maxlength="60"></div>
        <div class="field"><label for="cf-bd">Date de naissance</label><input class="input" type="date" id="cf-bd" name="birth_date" required></div>
        <div class="field"><label for="cf-bp">Lieu de naissance</label><input class="input" id="cf-bp" name="birth_place" required maxlength="80" placeholder="Ex. : Los Santos"></div>
      </div>
      <div class="field"><label for="cf-dc">Identifiant Discord du salarié (facultatif)</label><input class="input" id="cf-dc" name="discord_id" inputmode="numeric" maxlength="22" placeholder="Ex. : 512345678901234567">
        <p class="hint">Avec son identifiant, le salarié reçoit aussi le contrat en message privé Discord. Sinon, vous lui envoyez le lien de signature. Clic droit sur son profil → « Copier l’identifiant » (mode développeur).</p></div>
      <p class="cf-warn" id="cf-age" hidden></p>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">3</span>Poste et missions</legend>
      <div class="cf-grid">
        <div class="field"><label for="cf-pp">Poste proposé pour ce secteur</label><select class="input" id="cf-pp"></select></div>
        <div class="field"><label for="cf-p">Intitulé du poste</label><input class="input" id="cf-p" name="position" required maxlength="80"></div>
      </div>
      <div class="field"><span class="label">Missions <span class="muted" style="font-weight:400">(décochez celles qui ne s’appliquent pas)</span></span>
        <div id="cf-missions" class="cf-checks"></div>
        <div style="display:flex;gap:8px;margin-top:10px"><input class="input" id="cf-addm" maxlength="160" placeholder="Ajouter une mission"><button type="button" class="btn btn-ghost btn-sm" id="cf-addm-b">Ajouter</button></div></div>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">4</span>Conditions de travail</legend>
      <div class="cf-grid">
        <div class="field"><label for="cf-sa">Salaire ($)</label><input class="input" type="number" min="1" step="1" id="cf-sa" name="salary" required></div>
        <div class="field"><label for="cf-sp">Versé par</label><select class="input" id="cf-sp" name="salary_period"><option value="semaine">semaine</option><option value="mois">mois</option></select></div>
        <div class="field"><label for="cf-h">Heures par semaine</label><input class="input" type="number" min="1" max="80" id="cf-h" name="hours" value="40"></div>
        <div class="field"><label for="cf-tr">Période d’essai (jours)</label><input class="input" type="number" min="0" max="365" id="cf-tr" name="trial_days" value="14"></div>
        <div class="field"><label for="cf-sd">Prise de fonction</label><input class="input" type="date" id="cf-sd" name="start_date" required value="${today()}"></div>
        <div class="field"><label for="cf-wp">Lieu de travail</label><input class="input" id="cf-wp" name="workplace" maxlength="120"></div>
      </div>
    </fieldset>

    <fieldset class="cf-step"><legend><span class="n">5</span>Clauses</legend>
      <div id="cf-req"></div>
      <div class="field"><span class="label">Clauses proposées <span class="muted" style="font-weight:400">(cochez puis adaptez le texte si besoin)</span></span><div id="cf-clauses" class="cf-clauses"></div></div>
      <div class="field"><label for="cf-x">Clause libre (facultatif)</label><textarea class="input" id="cf-x" name="extra_clauses" maxlength="1500" rows="3" placeholder="Une clause par ligne"></textarea></div>
    </fieldset>

    ${ctx.cases.length ? `<fieldset class="cf-step"><legend><span class="n">6</span>Dossier du cabinet (facultatif)</legend>
      <div class="field"><label for="cf-case">Joindre le contrat à un dossier</label><select class="input" id="cf-case" name="case_number"><option value="">Aucun dossier</option>${ctx.cases.map(k => `<option value="${esc(k.number)}" data-company="${esc(k.company)}">${esc(k.number)} — ${esc(k.company)} · ${esc(k.title)}</option>`).join('')}</select></div>
    </fieldset>` : ''}

    <label class="check"><input type="checkbox" id="cf-ok" required> J’ai relu le contrat et je le signe électroniquement pour l’entreprise.</label>
    <div class="cf-actions"><button type="button" class="btn btn-ghost" id="cf-prev">Aperçu du contrat (PDF)</button><button type="submit" class="btn">Signer et envoyer au salarié</button></div>
    <p class="hint" style="margin:0">Après votre signature, le salarié signe en ligne, puis un avocat du cabinet valide le contrat. Chacun reçoit ensuite la version définitive.</p>
  </form>`;
  const f = $('#cf', box);
  $('#cf-close', f).onclick = () => { box.innerHTML = ''; };

  const sector = () => SECTOR_BY_KEY[st.company?.sector];
  const renderMissions = () => {
    $('#cf-missions', f).innerHTML = st.missions.map((m, i) => `<label class="check"><input type="checkbox" data-m="${i}" ${m.on ? 'checked' : ''}> ${esc(m.text)}</label>`).join('') || '<p class="muted" style="margin:0;font-size:.9rem">Aucune mission : ajoutez-en ci-dessous.</p>';
    $$('[data-m]', f).forEach(c => c.onchange = () => { st.missions[+c.dataset.m].on = c.checked; });
  };
  const pickPosition = () => {
    const pos = sector()?.positions?.[st.positionIdx];
    if (pos) { $('#cf-p', f).value = pos.title; st.missions = pos.missions.map(text => ({ text, on: true })); }
    else if (st.positionIdx === 'autre') { $('#cf-p', f).value = ''; st.missions = []; $('#cf-p', f).focus(); }
    renderMissions();
  };
  const renderRequired = () => {
    const emp = { birth_date: $('#cf-bd', f).value };
    const req = st.company ? requiredClauses(st.company.sector, emp, $('#cf-sd', f).value) : [];
    $('#cf-req', f).innerHTML = req.length ? `<div class="cf-required"><b>Clauses imposées par la loi pour cette activité</b> <span class="muted">— ajoutées d’office</span>
      ${req.map(c => `<p><span class="cf-lock" aria-hidden="true">●</span><b>${esc(c.title)}.</b> ${esc(c.text)}</p>`).join('')}</div>` : '';
    const age = ageAt(emp.birth_date, $('#cf-sd', f).value);
    const w = $('#cf-age', f);
    w.hidden = !(age !== null && (age < 18 || req.some(c => c.id === 'moins21')));
    w.textContent = age !== null && age < 18 ? `Le salarié aura ${age} ans à sa prise de fonction. Vérifiez cette date de naissance.`
      : `Le salarié aura ${age} ans : moins de 21 ans, il ne pourra ni vendre ni servir d’alcool ou de tabac (Code pénal, art. 430-3 et 430-4). Une clause est ajoutée d’office.`;
  };
  const renderCompany = () => {
    const s = sector();
    $('#cf-sector', f).innerHTML = st.company ? `<span class="pill">${esc(s?.label || 'Autre activité')}</span> <span class="muted">${esc(st.company.activity || s?.example || '')}</span>${s?.note ? `<p class="cf-note">${esc(s.note)}</p>` : ''}` : '';
    const opts = s?.positions || [];
    $('#cf-pp', f).innerHTML = `${opts.map((o, i) => `<option value="${i}">${esc(o.title)}</option>`).join('')}<option value="autre">Autre poste…</option>`;
    st.positionIdx = opts.length ? 0 : 'autre'; $('#cf-pp', f).value = String(st.positionIdx);
    if (!$('#cf-wp', f).value || $('#cf-wp', f).dataset.auto) { $('#cf-wp', f).value = st.company?.address || ''; $('#cf-wp', f).dataset.auto = '1'; }
    $('#cf-clauses', f).innerHTML = st.company ? suggestedClauses(st.company.sector).map(c => `<div class="cf-clause"><label class="check"><input type="checkbox" data-cl="${esc(c.id)}"> <span><b>${esc(c.title)}</b></span></label>
      <textarea class="input" data-clt="${esc(c.id)}" data-title="${esc(c.title)}" rows="3" maxlength="900" hidden>${esc(c.text)}</textarea></div>`).join('') : '';
    $$('[data-cl]', f).forEach(c => c.onchange = () => { $(`[data-clt="${c.dataset.cl}"]`, f).hidden = !c.checked; });
    $$('#cf-case option[data-company]', f).forEach(o => { o.hidden = st.company && o.dataset.company.toLowerCase() !== st.company.name.toLowerCase(); });
    pickPosition(); renderRequired();
  };
  $('#cf-co', f).onchange = e => { st.company = ctx.companies.find(c => c.id === +e.target.value) || null; renderCompany(); };
  $('#cf-pp', f).onchange = e => { st.positionIdx = e.target.value === 'autre' ? 'autre' : +e.target.value; pickPosition(); };
  $('#cf-wp', f).oninput = e => { delete e.target.dataset.auto; };
  $$('input[name=type]', f).forEach(r => r.onchange = () => { $('#cf-dur', f).hidden = $('input[name=type]:checked', f).value === 'CDI'; });
  ['#cf-bd', '#cf-sd'].forEach(s => $(s, f).addEventListener('change', renderRequired));
  const addMission = () => { const v = $('#cf-addm', f).value.trim(); if (!v) return; st.missions.push({ text: v, on: true }); $('#cf-addm', f).value = ''; renderMissions(); };
  $('#cf-addm-b', f).onclick = addMission;
  $('#cf-addm', f).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addMission(); } };
  renderCompany();

  const body = () => {
    const v = n => f.elements[n]?.value ?? '';
    return {
      company_id: +v('company_id'), type: $('input[name=type]:checked', f).value, duration: v('duration'), employer_title: v('employer_title'),
      employee: { last_name: v('last_name'), first_name: v('first_name'), birth_date: v('birth_date'), birth_place: v('birth_place'), discord_id: v('discord_id').trim() },
      position: v('position'), missions: st.missions.filter(m => m.on).map(m => m.text),
      salary: Number(v('salary')), salary_period: v('salary_period'), hours: Number(v('hours')), trial_days: Number(v('trial_days')), start_date: v('start_date'), workplace: v('workplace'),
      clauses: $$('[data-cl]:checked', f).map(c => { const t = $(`[data-clt="${c.dataset.cl}"]`, f); return { title: t.dataset.title, text: t.value }; }),
      extra_clauses: v('extra_clauses'), case_number: v('case_number')
    };
  };
  const check = () => {
    for (const el of $$('[required]', f).filter(x => x.id !== 'cf-ok' && !x.closest('[hidden]')))
      if (!el.value.trim()) { el.focus(); toast(`Complétez : ${el.labels?.[0]?.textContent || 'ce champ'}.`, 'error'); return false; }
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
      const r = await api('/contracts', { method: 'POST', body: body() });
      box.innerHTML = `<div class="card cf-done"><h3 style="margin-top:0">Contrat ${esc(r.contract.ref)} signé pour l’entreprise</h3>
        <p>Envoyez ce lien à <b>${esc(r.contract.employee_name)}</b> : il se connecte avec Discord, relit le contrat et le signe en ligne.${r.dm ? ' Il l’a aussi reçu en message privé Discord.' : r.dm === false ? ' <span class="muted">(Message privé Discord impossible : envoyez-lui le lien.)</span>' : ''}</p>
        <div class="cf-link"><input class="input" readonly value="${esc(r.sign_link)}" aria-label="Lien de signature"><button class="btn" data-copy="${esc(r.sign_link)}">Copier le lien</button></div>
        ${r.case_number ? `<p class="muted">Joint au dossier ${esc(r.case_number)}.</p>` : ''}
        <p class="muted" style="margin-bottom:0">Après sa signature, un avocat du cabinet valide le contrat. Vous suivez son état dans « Mes contrats ».</p></div>`;
      $('[data-copy]', box).onclick = ev => copy(ev.target.dataset.copy);
      toast('Contrat signé et envoyé.');
      const keep = box.innerHTML; await done(); const nb = document.getElementById('ct-form'); if (nb) { nb.innerHTML = keep; $('[data-copy]', nb).onclick = ev => copy(ev.target.dataset.copy); }
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
}
