// Ouvrir un dossier depuis l'espace avocat : client (particulier ou entreprise qu'il représente), droit, prestation,
// objet et faits. Le dossier est confié à l'avocat (ou, pour la direction, à l'avocat choisi) et le client est prévenu.
import { api, $, $$, esc, toast, modal, loadServices } from './app.mjs';
import { servicePicker, bindServicePicker } from './service-picker.mjs';

export async function newCaseModal({ clientId = null, note = null, services = null } = {}) {
  let F = await api(`/lawyer/new-case/form${clientId ? `?client=${clientId}` : ''}`);
  const svc = services || await loadServices().catch(() => []);
  const fill = form => {
    form.client_id.value = F.client?.id || '';
    $('#nc-who', form).innerHTML = F.client ? `<b>${esc(F.client.name)}</b>${F.client.phone ? ` · 📞 ${esc(F.client.phone)}` : ''}` : '<span class="muted">Aucun client choisi</span>';
    $('#nc-co', form).innerHTML = `<option value="">À titre personnel (particulier)</option>${F.companies.map(c => `<option value="${c.id}">Pour l’entreprise ${esc(c.name)}</option>`).join('')}`;
    $('#nc-co-f', form).hidden = !F.companies.length;
  };
  let picker;
  return modal({ title: 'Ouvrir un dossier', wide: true, confirm: 'Ouvrir le dossier', body: `<div class="form" style="gap:16px"><input type="hidden" name="client_id">
      <fieldset class="fiche-sec"><legend>1. Le client</legend>
        <div class="field"><label for="nc-q2">Compte du client (pseudo Discord ou nom RP)</label><input class="input" id="nc-q2" autocomplete="off" placeholder="Ex. : Lucas Mendoza"><div id="nc-r2" class="nc-list"></div></div>
        <p style="margin:8px 0 0" id="nc-who"></p>
        <div class="field" id="nc-co-f" hidden style="margin-top:10px"><label for="nc-co">Le dossier concerne</label><select class="input" id="nc-co" name="company_id"></select></div>
        <p class="hint" style="margin:8px 0 0">Le client doit s’être connecté une fois au site avec Discord pour avoir un compte.</p></fieldset>
      <fieldset class="fiche-sec"><legend>2. L’affaire</legend>
        <div class="cf-grid"><div class="field"><label for="nc-dom">Droit</label><select class="input" id="nc-dom" name="domain" required><option value="">Choisir…</option>${F.domains.map(d => `<option value="${d.slug}">${esc(d.name)}</option>`).join('')}</select></div>
          ${F.lawyers.length ? `<div class="field"><label for="nc-l">Avocat en charge</label><select class="input" id="nc-l" name="lawyer_id"><option value="">Moi</option>${F.lawyers.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></div>` : ''}</div>
        <div class="field"><span class="label">Prestation (facultatif)</span>${servicePicker(svc, note?.services?.slice(0, 1) || [], { id: 'nc-sp', single: true })}</div>
        <div class="field"><label for="nc-t">Objet du dossier</label><input class="input" id="nc-t" name="title" maxlength="140" required value="${esc(note?.title || '')}" placeholder="Ex. : Mise en demeure de payer"></div>
        <div class="field"><label for="nc-d">Exposé des faits</label><textarea class="input" id="nc-d" name="description" required minlength="20" maxlength="6000" style="min-height:110px" placeholder="Ce que le client vous a expliqué : faits, dates, personnes en cause, ce qu’il attend. Visible par le client."></textarea>
          <p class="hint">Visible par le client dans son dossier. Votre stratégie va dans les notes internes.</p></div></fieldset></div>`,
    onOpen: d => {
      const form = $('form', d); fill(form);
      picker = bindServicePicker(d, { onChange: v => { const s = svc.find(x => x.name === v[0]); if (s) $('#nc-dom', form).value = s.domain; } });
      $('#nc-dom', form).onchange = e => picker.setDomain(e.target.value);
      const q = $('#nc-q2', form), r = $('#nc-r2', form); let t;
      q.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
        const v = q.value.trim(); if (v.length < 2) { r.innerHTML = ''; return; }
        const { clients } = await api(`/lawyer/notes/clients?q=${encodeURIComponent(v)}`).catch(() => ({ clients: [] }));
        r.innerHTML = clients.map(c => `<button type="button" class="btn btn-quiet btn-sm" data-pick="${c.id}">${esc(c.name)}${c.username && c.username !== c.name ? ` · @${esc(c.username)}` : ''}${c.open_cases ? ` · ${c.open_cases} dossier${c.open_cases > 1 ? 's' : ''}` : ''}</button>`).join(' ') || '<p class="muted" style="margin:6px 0 0">Aucun compte trouvé.</p>';
        $$('[data-pick]', r).forEach(b => b.onclick = async () => { F = await api(`/lawyer/new-case/form?client=${b.dataset.pick}`); fill(form); r.innerHTML = ''; q.value = ''; });
      }, 250); };
      if (!F.client && note?.client) { q.value = note.client; q.oninput(); }
    },
    onSubmit: x => {
      if (!x.client_id) throw new Error('Choisissez le compte du client.');
      return api('/lawyer/new-case', { method: 'POST', body: { ...x, service: picker.values()[0] || null, note_id: note?.id || null } });
    }
  }).then(r => { if (r?.case) toast(`Dossier ${r.case.number} ouvert et pris en charge. Le client est prévenu.`); return r; });
}
