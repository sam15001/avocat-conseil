// Convention de prestations entre le cabinet et une entreprise cliente (équipe du cabinet)
import { api, $, $$, esc, toast, modal, fmtDots, dollars, bindMoney, ymd } from './app.mjs';

export async function conventionModal(companyId = null, edit = null, preset = null) {
  const F = await api('/conventions/form');
  if (!F.companies.length) { toast('Ajoutez d’abord l’entreprise cliente (Administration › Entreprises).', 'error'); return null; }
  const groups = [...new Set(F.services.map(s => s.group))];
  // preset : prestations reprises du calculateur des honoraires ({ fields: { prestations: [{ name, price, unit }] } })
  const EF = edit?.fields || preset?.fields || {};
  // Prestation facturée à l'unité (acte, heure…) : on en choisit le nombre ; seule une prestation à la semaine a une durée
  const perAct = u => !!u && !/semaine/i.test(u);
  // Prestations de la version à modifier : celles du catalogue sont recochées, les autres restent listées à part
  const known = new Map(F.services.map(s => [s.name, s]));
  const outside = (EF.prestations || []).filter(x => !known.has(x.name));
  const body = `<div class="form conv-form" style="gap:18px">
    <div class="cf-grid">
      <div class="field"><label for="cv-co">Entreprise cliente</label><select class="input" id="cv-co" name="company_id" required>
        ${F.companies.length > 1 ? '<option value="">Choisir…</option>' : ''}${F.companies.map(c => `<option value="${c.id}" ${c.id === companyId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="cv-rep">Signataire pour l’entreprise</label><input class="input" id="cv-rep" name="party_name" required maxlength="80" placeholder="Ex. : Tony Castellano" list="cv-reps"><datalist id="cv-reps"></datalist></div>
      <div class="field"><label for="cv-rt">Sa fonction</label><input class="input" id="cv-rt" name="party_title" maxlength="60" value="Gérant"></div>
      <div class="field"><label for="cv-dc">Son identifiant Discord (facultatif)</label><input class="input" id="cv-dc" name="party_discord" inputmode="numeric" maxlength="22" placeholder="Pour lui envoyer en message privé"></div>
    </div>
    <div class="field"><span class="label">Type de convention</span><div class="chips">
      <label class="chip"><input type="radio" name="mission" value="liste" checked><span>Prestations listées</span></label>
      <label class="chip"><input type="radio" name="mission" value="generale"><span>Mission générale de représentation</span></label></div>
      <p class="hint" id="cv-mhint" style="margin:6px 0 0">Le cabinet assure les prestations cochées ci-dessous, à leur tarif ou au forfait.</p></div>
    <div class="field" id="cv-excl-f" hidden><label for="cv-ex">Exclusions, facturées en plus sur devis (une par ligne)</label><textarea class="input" id="cv-ex" name="exclusions" maxlength="1500" style="min-height:104px">Procédures pénales (défense en garde à vue, audiences pénales)
Litiges dont l’enjeu dépasse 1.000.000 $
Affaires nécessitant plusieurs audiences devant le juge</textarea></div>
    <div class="field"><span class="label" id="cv-pl">Prestations du catalogue <span class="muted" style="font-weight:400">(cochez, le tarif est modifiable)</span></span>
      <div class="conv-tools"><select class="input" id="cv-g" aria-label="Rubrique"><option value="">Toutes les rubriques</option><option value="__sel">Seulement les prestations cochées</option>${groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select>
        <input class="input" type="search" id="cv-q" placeholder="Rechercher une prestation…" autocomplete="off" aria-label="Rechercher une prestation"></div>
      <div class="conv-picked" id="cv-picked"></div>
      <div class="conv-list">${outside.length ? `<div class="conv-group"><b>${edit ? "Hors catalogue (version actuelle)" : "Hors catalogue (repris du calculateur)"}</b>${outside.map((x, i) => `<label class="conv-line">
        <input type="checkbox" data-xp="${i}" checked> <span>${esc(x.name)}</span>
        <input class="input" data-xprice="${i}" data-money inputmode="numeric" value="${x.price != null ? fmtDots(x.price) : ''}" placeholder="Tarif"><span class="muted">${esc(x.unit || '')}</span>${perAct(x.unit) ? `<span class="conv-qty"><span>×</span><input class="input" type="number" min="1" max="99" data-xqty="${i}" value="${x.qty || 1}" aria-label="Quantité"></span>` : ''}</label>`).join('')}</div>` : ''}${groups.map(g => `<div class="conv-group"><b>${esc(g)}</b>${F.services.filter(s => s.group === g).map(s => `<label class="conv-line">
        <input type="checkbox" data-sv="${s.id}"> <span>${esc(s.name)}</span>
        <input class="input" data-price="${s.id}" data-money inputmode="numeric" value="${s.price != null ? fmtDots(s.price) : ''}" placeholder="Tarif" aria-label="Tarif de ${esc(s.name)}"><span class="muted">${esc(s.unit || '')}</span>${perAct(s.unit) ? `<span class="conv-qty"><span>×</span><input class="input" type="number" min="1" max="99" data-qty="${s.id}" value="1" aria-label="Nombre de ${esc(s.name)}"></span>` : ''}</label>`).join('')}</div>`).join('') || '<p class="muted">Le catalogue est vide.</p>'}</div></div>
    <div class="field"><label for="cv-au">Autres prestations (une par ligne, facultatif)</label><textarea class="input" id="cv-au" name="autres" maxlength="1500" style="min-height:70px" placeholder="Ex. : relecture des contrats fournisseurs"></textarea></div>
    <div class="cf-grid">
      <div class="field" data-weekly><label for="cv-fo">Forfait par semaine ($, facultatif)</label><input class="input" id="cv-fo" name="forfait" data-money inputmode="numeric" placeholder="Vide = au tarif de chaque prestation"></div>
      <div class="field"><label for="cv-pa">Paiement</label><select class="input" id="cv-pa" name="paiement">${F.pay_when.map(p => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div class="field"><label for="cv-db">Prise d’effet</label><input class="input" type="date" id="cv-db" name="debut" required value="${ymd(new Date())}"></div>
      <div class="field" data-weekly><label for="cv-se">Durée (semaines)</label><input class="input" type="number" id="cv-se" name="semaines" min="1" max="52" value="3"></div>
      <div class="field" data-weekly><label for="cv-re">Renouvellement</label><select class="input" id="cv-re" name="renouvellement"><option value="oui">Automatique (préavis 48 h)</option><option value="non">Non, fin au terme</option></select></div>
      <div class="field"><label for="cv-rf">Avocat référent</label><select class="input" id="cv-rf" name="referent_id"><option value="">—</option>${F.lawyers.map(l => `<option value="${l.id}" ${l.name === F.me.name ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="cv-cn">Signataire pour le cabinet</label><input class="input" id="cv-cn" name="cabinet_name" maxlength="80" value="${esc(F.me.name)}"></div>
      <div class="field"><label for="cv-ct">Sa fonction</label><input class="input" id="cv-ct" name="cabinet_title" maxlength="60" value="${esc(F.me.title)}"></div>
    </div>
    <div class="field"><label for="cv-pt">Clauses particulières (facultatif, une par ligne)</label><textarea class="input" id="cv-pt" name="particulieres" maxlength="1500" style="min-height:60px"></textarea></div>
    <p class="cf-note" id="cv-acte" hidden style="margin:0">Convention <b>à l’acte</b> : pas de durée ni de renouvellement. Elle couvre les actes cochés, dans les quantités indiquées, et prend fin quand ils sont réalisés et réglés.</p>
    <p class="conv-total" id="cv-total"></p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button type="button" class="btn btn-ghost btn-sm" id="cv-prev">Aperçu du PDF</button>
      <span class="hint" style="margin:0">Vous signez pour le cabinet en créant la convention ; elle est définitive dès que l’entreprise signe à son tour.</span></div>
  </div>`;
  let form;
  const read = () => {
    const d = Object.fromEntries(new FormData(form));
    return { mission: d.mission, exclusions: d.exclusions, company_id: d.company_id, party: { name: d.party_name, title: d.party_title, discord_id: d.party_discord },
      prestations: [...$$('[data-sv]:checked', form).map(c => ({ id: +c.dataset.sv, price: $(`[data-price="${c.dataset.sv}"]`, form).value, qty: $(`[data-qty="${c.dataset.sv}"]`, form)?.value || 1 })),
        ...$$('[data-xp]:checked', form).map(c => ({ ...outside[+c.dataset.xp], price: $(`[data-xprice="${c.dataset.xp}"]`, form).value, qty: $(`[data-xqty="${c.dataset.xp}"]`, form)?.value || 1 }))],
      autres: d.autres, forfait: d.forfait, paiement: d.paiement, debut: d.debut, semaines: d.semaines, renouvellement: d.renouvellement, referent_id: d.referent_id,
      cabinet_name: d.cabinet_name, cabinet_title: d.cabinet_title, particulieres: d.particulieres };
  };
  return modal({ title: edit ? `Modifier la convention ${edit.ref}` : 'Convention avec une entreprise cliente', wide: true, confirm: edit ? 'Enregistrer, re-signer et renvoyer' : 'Signer et envoyer à l’entreprise', body,
    onOpen: dlg => {
      form = $('form', dlg); bindMoney(form);
      const co = $('#cv-co', form);
      const pickCo = () => {
        const c = F.companies.find(x => x.id === +co.value);
        $('#cv-reps', form).innerHTML = (c?.reps || []).map(r => `<option value="${esc(r.name)}">`).join('');
        if (c?.reps?.length) { $('#cv-rep', form).value = c.reps[0].name; $('#cv-dc', form).value = c.reps[0].discord_id || ''; }
      };
      co.onchange = pickCo; pickCo();
      if (!edit && preset) {
        for (const x of EF.prestations || []) { const s2 = known.get(x.name); if (!s2) continue; $(`[data-sv="${s2.id}"]`, form).checked = true; if (x.price != null) $(`[data-price="${s2.id}"]`, form).value = fmtDots(x.price); if (x.qty && $(`[data-qty="${s2.id}"]`, form)) $(`[data-qty="${s2.id}"]`, form).value = x.qty; }
        if (preset.particulieres) form.particulieres.value = preset.particulieres;
      }
      if (edit) {
        co.value = String(edit.company_id); co.disabled = true;
        const set = (name, v) => { if (form[name] && v != null) form[name].value = v; };
        set('party_name', edit.party?.name); set('party_title', edit.party?.title); set('party_discord', edit.party?.discord_id);
        $$('input[name=mission]', form).forEach(r => { r.checked = r.value === (EF.mission || 'liste'); });
        if (EF.exclusions != null) set('exclusions', EF.exclusions);
        for (const x of EF.prestations || []) { const s2 = known.get(x.name); if (!s2) continue; $(`[data-sv="${s2.id}"]`, form).checked = true; if (x.price != null) $(`[data-price="${s2.id}"]`, form).value = fmtDots(x.price); if (x.qty && $(`[data-qty="${s2.id}"]`, form)) $(`[data-qty="${s2.id}"]`, form).value = x.qty; }
        set('autres', EF.autres || ''); set('forfait', EF.forfait != null ? fmtDots(EF.forfait) : ''); set('paiement', EF.paiement); set('debut', EF.debut); set('semaines', EF.semaines);
        set('renouvellement', EF.renouvellement); set('referent_id', edit.referent_id || ''); set('cabinet_name', edit.cabinet_name); set('cabinet_title', edit.cabinet_title); set('particulieres', EF.particulieres || '');
        $('.hint', $('#cv-prev', form).parentElement).textContent = 'Les signatures repartent de zéro : vous re-signez pour le cabinet, puis l’entreprise signe la nouvelle version (même lien). L’ancienne version reste dans l’historique.';
      }
      const mode = () => {
        const g = form.mission.value === 'generale';
        $('#cv-excl-f', form).hidden = !g;
        $('#cv-mhint', form).textContent = g ? 'Le cabinet est l’avocat attitré de l’entreprise pour toutes ses affaires courantes, sans liste. Les exclusions ci-dessous sont facturées en plus. Cochez des prestations seulement pour les citer en exemple.'
          : 'Le cabinet assure les prestations cochées ci-dessous, à leur tarif ou au forfait.';
        $('#cv-pl', form).innerHTML = g ? 'Prestations à citer en exemple <span class="muted" style="font-weight:400">(facultatif)</span>' : 'Prestations du catalogue <span class="muted" style="font-weight:400">(cochez, le tarif est modifiable)</span>';
      };
      $$('input[name=mission]', form).forEach(r => r.onchange = mode); mode();
      $('#cv-rep', form).onchange = e => { const r = F.companies.find(x => x.id === +co.value)?.reps.find(x => x.name === e.target.value); if (r) $('#cv-dc', form).value = r.discord_id || ''; };
      // Recherche et rubriques : on filtre la liste, les prestations cochées restent toujours enregistrées
      const lineName = l => (l.querySelector('span')?.textContent || '').toLowerCase();
      const filter = () => {
        const g = $('#cv-g', form).value, q = $('#cv-q', form).value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        $$('.conv-group', form).forEach(grp => {
          let any = false;
          $$('.conv-line', grp).forEach(l => {
            const on = l.querySelector('input[type=checkbox]').checked;
            const ok = (g === '__sel' ? on : !g || grp.querySelector('b').textContent === g || (g && grp.querySelector('b').textContent.startsWith('Hors catalogue') && on))
              && (!q || lineName(l).normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
            l.hidden = !ok; any ||= ok;
          });
          grp.hidden = !any;
        });
      };
      $('#cv-g', form).onchange = filter; $('#cv-q', form).oninput = filter;
      const money = v => Number(String(v || '').replace(/[^\d]/g, '')) || 0;
      const total = () => {
        const sel = [...$$('[data-sv]:checked', form).map(c => ({ name: c.nextElementSibling.textContent, unit: c.closest('label').querySelector('.muted')?.textContent || '', price: money($(`[data-price="${c.dataset.sv}"]`, form).value), qty: Number($(`[data-qty="${c.dataset.sv}"]`, form)?.value) || 1 })),
          ...$$('[data-xp]:checked', form).map(c => ({ name: outside[+c.dataset.xp].name, unit: outside[+c.dataset.xp].unit || '', price: money($(`[data-xprice="${c.dataset.xp}"]`, form).value), qty: Number($(`[data-xqty="${c.dataset.xp}"]`, form)?.value) || 1 }))];
        $$('.conv-qty', form).forEach(q => { q.hidden = !q.closest('label').querySelector('input[type=checkbox]').checked; });
        $('#cv-picked', form).innerHTML = sel.length ? sel.map(x => `<span class="conv-chip">${esc(x.name)}${perAct(x.unit) && x.qty > 1 ? ` ×${x.qty}` : ''}</span>`).join('') : '';
        const n = sel.length, w = Number(form.semaines.value) || 1, fo = money(form.forfait.value);
        // À l'acte : uniquement des prestations à l'unité, sans forfait → pas de durée ni de renouvellement
        const acte = form.mission.value === 'liste' && n > 0 && sel.every(x => perAct(x.unit)) && !fo;
        $$('[data-weekly]', form).forEach(f => { f.hidden = acte && f.querySelector('#cv-fo') === null; });
        $('#cv-acte', form).hidden = !acte;
        const sum = sel.reduce((t, x) => t + x.price * (perAct(x.unit) ? x.qty : 1), 0);
        $('#cv-total', form).innerHTML = !n ? '' : fo ? `${n} prestation${n > 1 ? 's' : ''} · forfait ${dollars(fo)} par semaine, soit <b>${dollars(fo * w)}</b> sur ${w} semaine${w > 1 ? 's' : ''}`
          : acte ? `${n} prestation${n > 1 ? 's' : ''} à l’acte · total <b>${dollars(sum)}</b>`
          : `${n} prestation${n > 1 ? 's' : ''} · facturées au tarif de chacune${sel.some(x => perAct(x.unit)) ? ` (actes : ${dollars(sel.filter(x => perAct(x.unit)).reduce((t, x) => t + x.price * x.qty, 0))})` : ''}`;
      };
      form.addEventListener('input', total); form.addEventListener('change', total); total();
      $('#cv-prev', form).onclick = async () => {
        const w = window.open('', '_blank');
        try {
          const r = await fetch('/api/conventions/preview', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(read()) });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Aperçu impossible.');
          const url = URL.createObjectURL(await r.blob());
          if (w) w.location = url; else location.href = url;
        } catch (e) { w?.close(); toast(e.message, 'error'); }
      };
    },
    onSubmit: () => api(edit ? `/conventions/${edit.id}` : '/conventions', { method: edit ? 'PUT' : 'POST', body: { ...read(), company_id: edit ? edit.company_id : read().company_id } })
  }).then(r => {
    if (r?.contract && edit) toast(`Convention ${r.contract.ref} modifiée et re-signée pour le cabinet${r.dm ? ' ; la nouvelle version est envoyée au représentant sur Discord' : ''}.`);
    else if (r?.contract) toast(r.dm ? `Convention ${r.contract.ref} signée pour le cabinet et envoyée au représentant sur Discord.` : `Convention ${r.contract.ref} créée. Lien de signature dans l’onglet Contrats et dans le salon de l’entreprise.`);
    return r;
  });
}

// Convention d'honoraires et mandat de représentation — client particulier
export async function conventionParticulierModal({ clientId = null, dossier = null, edit = null, preset = null } = {}) {
  if (edit) { clientId = edit.client_user_id; dossier = edit.fields?.dossier || null; }
  let F = await api(`/conventions/particulier/form${clientId ? `?client=${clientId}` : ''}`);
  const fill = (form, c) => {
    form.client_id.value = c?.id || '';
    $('#cp-who', form).innerHTML = c ? `<b>${esc(c.name)}</b>${c.channel ? ' <span class="muted">· salon espace client lié</span>' : ''}${c.discord_id ? '' : ' <span class="muted">· pas de Discord : envoyez-lui le lien de signature</span>'}` : '<span class="muted">Aucun client choisi</span>';
    if (!c) return;
    form.party_name.value = c.name; form.party_discord.value = c.discord_id || '';
    ['naissance', 'lieu_naissance', 'adresse', 'telephone'].forEach(k => { form[k].value = c[k] || ''; });
    $('#cp-dossier', form).innerHTML = `<option value="">Aucun dossier</option>${c.cases.map(k => `<option value="${esc(k.number)}" ${k.number === dossier ? 'selected' : ''}>${esc(k.number)} — ${esc(k.title)}</option>`).join('')}`;
  };
  const body = `<div class="form conv-form" style="gap:18px">
    <input type="hidden" name="client_id">
    <fieldset class="fiche-sec"><legend>1. Le client</legend>
      <div class="field"><label for="cp-q">Compte du client (pseudo Discord ou nom RP)</label><input class="input" id="cp-q" autocomplete="off" placeholder="Ex. : ZAZA"><div id="cp-r" class="nc-list"></div></div>
      <p style="margin:8px 0 12px" id="cp-who"></p>
      <div class="cf-grid">
        <div class="field"><label for="cp-n">Nom et prénom</label><input class="input" id="cp-n" name="party_name" maxlength="80" required></div>
        <div class="field"><label for="cp-b">Date de naissance</label><input class="input" type="date" id="cp-b" name="naissance"></div>
        <div class="field"><label for="cp-l">Lieu de naissance</label><input class="input" id="cp-l" name="lieu_naissance" maxlength="80"></div>
        <div class="field"><label for="cp-t">Téléphone</label><input class="input" id="cp-t" name="telephone" maxlength="30"></div>
        <div class="field wide"><label for="cp-a">Adresse</label><input class="input" id="cp-a" name="adresse" maxlength="160"></div>
        <div class="field"><label for="cp-d">Identifiant Discord</label><input class="input" id="cp-d" name="party_discord" inputmode="numeric" maxlength="22" placeholder="Pour lui envoyer en message privé"></div>
      </div><p class="hint" style="margin:6px 0 0">Prérempli depuis sa fiche de renseignement.</p></fieldset>
    <fieldset class="fiche-sec"><legend>2. La mission</legend>
      <div class="field"><label for="cp-o">Objet précis de l’affaire</label><textarea class="input" id="cp-o" name="objet" maxlength="600" required style="min-height:80px" placeholder="Ex. : contestation de la saisie de son permis de port d’arme (PPA) du 29/11/2026 et demande de restitution"></textarea></div>
      <div class="cf-grid">
        <div class="field"><label for="cp-dossier">Dossier du cabinet</label><select class="input" id="cp-dossier" name="dossier"><option value="">Aucun dossier</option></select></div>
        <div class="field"><label for="cp-j">Juridiction ou autorité</label><select class="input" id="cp-j" name="juridiction" required><option value="">Choisir…</option>${F.jurisdictions.map(j => `<option>${esc(j)}</option>`).join('')}</select></div>
        <div class="field" id="cp-ja-f" hidden><label for="cp-ja">Laquelle ?</label><input class="input" id="cp-ja" name="juridiction_autre" maxlength="120"></div>
        <div class="field"><label for="cp-ad">Partie adverse ou autorité en cause (facultatif)</label><input class="input" id="cp-ad" name="adverse" maxlength="160" placeholder="Ex. : FRPD"></div>
      </div>
      <div class="field"><span class="label">La mission comprend</span><div class="chips">${F.natures.map(n => `<label class="chip"><input type="checkbox" name="natures" value="${esc(n)}"><span>${esc(n)}</span></label>`).join('')}</div></div>
      <div class="cf-grid"><div class="field"><label for="cp-av">Avocat en charge</label><select class="input" id="cp-av" name="avocat_id"><option value="">—</option>${F.lawyers.map(l => `<option value="${l.id}" ${l.name === F.me.name ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div></div></fieldset>
    <fieldset class="fiche-sec"><legend>3. Honoraires et avance</legend><div class="cf-grid">
      <div class="field"><label for="cp-h">Honoraires de la mission ($)</label><input class="input" id="cp-h" name="honoraires" data-money inputmode="numeric" placeholder="Vide = fixés avant chaque diligence"></div>
      <div class="field"><label for="cp-hd">Précision (facultatif)</label><input class="input" id="cp-hd" name="honoraires_detail" maxlength="200" placeholder="Ex. : forfait, audience comprise"></div>
      <div class="field"><label for="cp-p">Paiement</label><select class="input" id="cp-p" name="paiement">${F.pay_when.map(p => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div class="field"><label for="cp-avn">Avance à la signature ($, facultatif)</label><input class="input" id="cp-avn" name="avance" data-money inputmode="numeric"></div></div>
      <p class="hint" style="margin:6px 0 0">La part de l’avance non utilisée est restituée au client à la fin de la mission, avec le relevé des diligences (DEONTO-II-6, § 6.4).</p></fieldset>
    <fieldset class="fiche-sec"><legend>4. Intervention urgente avant signature</legend>
      <label class="check"><input type="checkbox" name="urgence" id="cp-u"> Le cabinet est déjà intervenu en urgence, avant que la convention puisse être signée</label>
      <div class="cf-grid" id="cp-u-f" hidden style="margin-top:10px">
        <div class="field"><label for="cp-ud">Date de l’intervention</label><input class="input" type="date" id="cp-ud" name="urgence_date" value="${ymd(new Date())}"></div>
        <div class="field wide"><label for="cp-ux">Ce qui a été fait</label><input class="input" id="cp-ux" name="urgence_detail" maxlength="400" placeholder="Ex. : assistance lors de son audition au commissariat de Mission Row"></div></div>
      <p class="hint" style="margin:6px 0 0">La clause d’urgence figure toujours dans la convention ; cochez seulement si une intervention a déjà eu lieu, pour la faire approuver.</p></fieldset>
    <div class="cf-grid">
      <div class="field"><label for="cp-cn">Signataire pour le cabinet</label><input class="input" id="cp-cn" name="cabinet_name" maxlength="80" value="${esc(F.me.name)}"></div>
      <div class="field"><label for="cp-ct">Sa fonction</label><input class="input" id="cp-ct" name="cabinet_title" maxlength="60" value="${esc(F.me.title)}"></div></div>
    <div class="field"><label for="cp-pt">Clauses particulières (facultatif, une par ligne)</label><textarea class="input" id="cp-pt" name="particulieres" maxlength="1500" style="min-height:60px"></textarea></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button type="button" class="btn btn-ghost btn-sm" id="cp-prev">Aperçu du PDF</button>
      <span class="hint" style="margin:0">Vous signez pour le cabinet en créant la convention ; elle est définitive dès que le client signe à son tour.</span></div>
  </div>`;
  let form;
  const read = () => {
    const d = Object.fromEntries(new FormData(form));
    return { ...d, natures: $$('[name=natures]:checked', form).map(x => x.value), urgence: !!d.urgence, party: { name: d.party_name, discord_id: d.party_discord } };
  };
  return modal({ title: edit ? `Modifier la convention ${edit.ref}` : 'Convention d’honoraires — client particulier', wide: true, confirm: edit ? 'Enregistrer, re-signer et renvoyer' : 'Signer et envoyer au client', body,
    onOpen: dlg => {
      form = $('form', dlg); bindMoney(form);
      fill(form, F.client);
      // Reprise du calculateur des honoraires : montant total et détail des prestations
      if (!edit && preset) {
        if (preset.honoraires != null) form.honoraires.value = fmtDots(preset.honoraires);
        if (preset.detail) form.honoraires_detail.value = preset.detail.slice(0, 200);
        if (preset.particulieres) form.particulieres.value = preset.particulieres;
      }
      if (edit) {
        const E2 = edit.fields || {}, set = (name, v) => { if (form[name] && v != null) form[name].value = v; };
        set('party_name', edit.party?.name); set('party_discord', edit.party?.discord_id);
        ['naissance', 'lieu_naissance', 'adresse', 'telephone', 'objet', 'adverse', 'honoraires_detail', 'paiement', 'particulieres', 'juridiction', 'juridiction_autre', 'urgence_date', 'urgence_detail'].forEach(k => set(k, E2[k]));
        set('dossier', E2.dossier || ''); set('honoraires', E2.honoraires != null ? fmtDots(E2.honoraires) : ''); set('avance', E2.avance != null ? fmtDots(E2.avance) : '');
        $$('[name=natures]', form).forEach(x => { x.checked = (E2.natures || []).includes(x.value); });
        const av = F.lawyers.find(l => l.name === E2.avocat); set('avocat_id', av ? av.id : '');
        form.urgence.checked = E2.urgence === 'oui'; $('#cp-u-f', form).hidden = !form.urgence.checked;
        $('#cp-ja-f', form).hidden = E2.juridiction !== 'Autre juridiction';
        set('cabinet_name', edit.cabinet_name); set('cabinet_title', edit.cabinet_title);
        $('#cp-q', form).closest('.field').hidden = true;
        $('.hint', $('#cp-prev', form).parentElement).textContent = 'Les signatures repartent de zéro : vous re-signez pour le cabinet, puis le client signe la nouvelle version (même lien). L’ancienne version reste dans l’historique.';
      }
      const q = $('#cp-q', form), r = $('#cp-r', form); let t;
      q.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
        const v = q.value.trim(); if (v.length < 2) { r.innerHTML = ''; return; }
        const { clients } = await api(`/lawyer/notes/clients?q=${encodeURIComponent(v)}`).catch(() => ({ clients: [] }));
        r.innerHTML = clients.map(c => `<button type="button" class="btn btn-quiet btn-sm" data-pick="${c.id}">${esc(c.name)}${c.username && c.username !== c.name ? ` · @${esc(c.username)}` : ''}</button>`).join(' ') || '<p class="muted" style="margin:6px 0 0">Aucun compte trouvé.</p>';
        $$('[data-pick]', r).forEach(b => b.onclick = async () => { F = await api(`/conventions/particulier/form?client=${b.dataset.pick}`); fill(form, F.client); r.innerHTML = ''; q.value = ''; });
      }, 250); };
      $('#cp-j', form).onchange = e => { $('#cp-ja-f', form).hidden = e.target.value !== 'Autre juridiction'; };
      $('#cp-u', form).onchange = e => { $('#cp-u-f', form).hidden = !e.target.checked; };
      $('#cp-prev', form).onclick = async () => {
        const w = window.open('', '_blank');
        try {
          const res = await fetch('/api/conventions/particulier/preview', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(read()) });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Aperçu impossible.');
          const url = URL.createObjectURL(await res.blob());
          if (w) w.location = url; else location.href = url;
        } catch (e) { w?.close(); toast(e.message, 'error'); }
      };
    },
    onSubmit: () => api(edit ? `/conventions/particulier/${edit.id}` : '/conventions/particulier', { method: edit ? 'PUT' : 'POST', body: read() })
  }).then(r => {
    if (r?.contract && edit) toast(`Convention ${r.contract.ref} modifiée et re-signée pour le cabinet${r.dm ? ' ; la nouvelle version est envoyée au client sur Discord' : ''}.`);
    else if (r?.contract) toast(r.dm ? `Convention ${r.contract.ref} signée pour le cabinet et envoyée au client sur Discord${r.channel ? ' (copie dans son salon)' : ''}.` : `Convention ${r.contract.ref} créée. Lien de signature dans l’onglet Contrats.`);
    return r;
  });
}

// Modifier une convention avant la signature du client ou de l'entreprise
export async function editConvention(id) {
  const { convention: c } = await api(`/conventions/${id}/edit`);
  return c.doc === 'convention_particulier' ? conventionParticulierModal({ edit: c }) : conventionModal(c.company_id, c);
}
