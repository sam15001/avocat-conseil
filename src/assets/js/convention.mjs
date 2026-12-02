// Convention de prestations entre le cabinet et une entreprise cliente (équipe du cabinet)
import { api, $, $$, esc, toast, modal, fmtDots, dollars, bindMoney, ymd } from './app.mjs';

export async function conventionModal(companyId = null) {
  const F = await api('/conventions/form');
  if (!F.companies.length) { toast('Ajoutez d’abord l’entreprise cliente (Administration › Entreprises).', 'error'); return null; }
  const groups = [...new Set(F.services.map(s => s.group))];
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
      <div class="conv-list">${groups.map(g => `<div class="conv-group"><b>${esc(g)}</b>${F.services.filter(s => s.group === g).map(s => `<label class="conv-line">
        <input type="checkbox" data-sv="${s.id}"> <span>${esc(s.name)}</span>
        <input class="input" data-price="${s.id}" data-money inputmode="numeric" value="${s.price != null ? fmtDots(s.price) : ''}" placeholder="Tarif" aria-label="Tarif de ${esc(s.name)}"><span class="muted">${esc(s.unit || '')}</span></label>`).join('')}</div>`).join('') || '<p class="muted">Le catalogue est vide.</p>'}</div></div>
    <div class="field"><label for="cv-au">Autres prestations (une par ligne, facultatif)</label><textarea class="input" id="cv-au" name="autres" maxlength="1500" style="min-height:70px" placeholder="Ex. : relecture des contrats fournisseurs"></textarea></div>
    <div class="cf-grid">
      <div class="field"><label for="cv-fo">Forfait par semaine ($, facultatif)</label><input class="input" id="cv-fo" name="forfait" data-money inputmode="numeric" placeholder="Vide = au tarif de chaque prestation"></div>
      <div class="field"><label for="cv-pa">Paiement</label><select class="input" id="cv-pa" name="paiement">${F.pay_when.map(p => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div class="field"><label for="cv-db">Prise d’effet</label><input class="input" type="date" id="cv-db" name="debut" required value="${ymd(new Date())}"></div>
      <div class="field"><label for="cv-se">Durée (semaines)</label><input class="input" type="number" id="cv-se" name="semaines" min="1" max="52" value="3"></div>
      <div class="field"><label for="cv-re">Renouvellement</label><select class="input" id="cv-re" name="renouvellement"><option value="oui">Automatique (préavis 48 h)</option><option value="non">Non, fin au terme</option></select></div>
      <div class="field"><label for="cv-rf">Avocat référent</label><select class="input" id="cv-rf" name="referent_id"><option value="">—</option>${F.lawyers.map(l => `<option value="${l.id}" ${l.name === F.me.name ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="cv-cn">Signataire pour le cabinet</label><input class="input" id="cv-cn" name="cabinet_name" maxlength="80" value="${esc(F.me.name)}"></div>
      <div class="field"><label for="cv-ct">Sa fonction</label><input class="input" id="cv-ct" name="cabinet_title" maxlength="60" value="${esc(F.me.title)}"></div>
    </div>
    <div class="field"><label for="cv-pt">Clauses particulières (facultatif, une par ligne)</label><textarea class="input" id="cv-pt" name="particulieres" maxlength="1500" style="min-height:60px"></textarea></div>
    <p class="conv-total" id="cv-total"></p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button type="button" class="btn btn-ghost btn-sm" id="cv-prev">Aperçu du PDF</button>
      <span class="hint" style="margin:0">Vous signez pour le cabinet en créant la convention ; elle est définitive dès que l’entreprise signe à son tour.</span></div>
  </div>`;
  let form;
  const read = () => {
    const d = Object.fromEntries(new FormData(form));
    return { mission: d.mission, exclusions: d.exclusions, company_id: d.company_id, party: { name: d.party_name, title: d.party_title, discord_id: d.party_discord },
      prestations: $$('[data-sv]:checked', form).map(c => ({ id: +c.dataset.sv, price: $(`[data-price="${c.dataset.sv}"]`, form).value })),
      autres: d.autres, forfait: d.forfait, paiement: d.paiement, debut: d.debut, semaines: d.semaines, renouvellement: d.renouvellement, referent_id: d.referent_id,
      cabinet_name: d.cabinet_name, cabinet_title: d.cabinet_title, particulieres: d.particulieres };
  };
  return modal({ title: 'Convention avec une entreprise cliente', wide: true, confirm: 'Signer et envoyer à l’entreprise', body,
    onOpen: dlg => {
      form = $('form', dlg); bindMoney(form);
      const co = $('#cv-co', form);
      const pickCo = () => {
        const c = F.companies.find(x => x.id === +co.value);
        $('#cv-reps', form).innerHTML = (c?.reps || []).map(r => `<option value="${esc(r.name)}">`).join('');
        if (c?.reps?.length) { $('#cv-rep', form).value = c.reps[0].name; $('#cv-dc', form).value = c.reps[0].discord_id || ''; }
      };
      co.onchange = pickCo; pickCo();
      const mode = () => {
        const g = form.mission.value === 'generale';
        $('#cv-excl-f', form).hidden = !g;
        $('#cv-mhint', form).textContent = g ? 'Le cabinet est l’avocat attitré de l’entreprise pour toutes ses affaires courantes, sans liste. Les exclusions ci-dessous sont facturées en plus. Cochez des prestations seulement pour les citer en exemple.'
          : 'Le cabinet assure les prestations cochées ci-dessous, à leur tarif ou au forfait.';
        $('#cv-pl', form).innerHTML = g ? 'Prestations à citer en exemple <span class="muted" style="font-weight:400">(facultatif)</span>' : 'Prestations du catalogue <span class="muted" style="font-weight:400">(cochez, le tarif est modifiable)</span>';
      };
      $$('input[name=mission]', form).forEach(r => r.onchange = mode);
      $('#cv-rep', form).onchange = e => { const r = F.companies.find(x => x.id === +co.value)?.reps.find(x => x.name === e.target.value); if (r) $('#cv-dc', form).value = r.discord_id || ''; };
      const total = () => {
        const sel = $$('[data-sv]:checked', form), n = sel.length, w = Number(form.semaines.value) || 1;
        const fo = Number(String(form.forfait.value).replace(/\./g, '')) || 0;
        $('#cv-total', form).innerHTML = n ? `${n} prestation${n > 1 ? 's' : ''} choisie${n > 1 ? 's' : ''}${fo ? ` · forfait ${dollars(fo)} par semaine, soit <b>${dollars(fo * w)}</b> sur ${w} semaine${w > 1 ? 's' : ''}` : ' · facturées au tarif de chacune'}` : '';
      };
      form.addEventListener('input', total); form.addEventListener('change', total);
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
    onSubmit: () => api('/conventions', { method: 'POST', body: read() })
  }).then(r => {
    if (r?.contract) toast(r.dm ? `Convention ${r.contract.ref} signée pour le cabinet et envoyée au représentant sur Discord.` : `Convention ${r.contract.ref} créée. Lien de signature dans l’onglet Contrats et dans le salon de l’entreprise.`);
    return r;
  });
}
