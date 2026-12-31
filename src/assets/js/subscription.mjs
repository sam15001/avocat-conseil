// Fenêtre d'activation d'abonnement (pack ou modèles) : espace avocat et administration
import { api, $, $$, esc, modal } from './app.mjs';

export async function subscriptionModal({ title, who, url, companies = [], renewalUrl = null }) {
  const [pay, ren] = await Promise.all([api('/payments'), renewalUrl ? api(renewalUrl).then(r => r.renewal).catch(() => null) : null]);
  const day = iso => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const money = n => `${Number(n).toLocaleString('fr-FR')} $`;
  const mods = pay.offers.filter(o => !o.required);
  const fams = Object.entries(pay.families).map(([k, l]) => [k, l, mods.filter(o => o.family === k)]).filter(x => x[2].length);
  return modal({ title, confirm: ren ? 'Paiement reçu — renouveler' : 'Paiement reçu — activer', wide: true,
    body: `<div class="form" style="gap:14px">${ren ? `<p class="sub-renew"><b>Renouvellement prêt :</b> la formule actuelle est reprise (${esc(ren.label)}, ${esc(pay.periods[ren.period]?.tier || '')}), échéance ${esc(day(ren.until))}. Vérifiez, puis validez.</p>` : ''}
      <p class="muted" style="margin:0">Pour ${esc(who)}. Choisissez un pack (accès et tous ses modèles compris) ou des modèles à l’unité (accès ajouté d’office). Prix à la semaine ; Premium = 3 semaines. Un abonnement en cours est prolongé, le client est prévenu sur Discord.</p>
      <div class="chips">${Object.entries(pay.periods).map(([k, v], i) => `<label class="chip"><input type="radio" name="period" value="${k}" ${i ? '' : 'checked'}><span>${esc(v.tier)} · ${esc(v.label)}</span></label>`).join('')}</div>
      <div>${fams.map(([k, l, list]) => `<details class="pay-fam" ${k === 'packs' ? 'open' : ''}><summary>${esc(l)} <span class="muted">· ${list.length} modules</span></summary>
        ${list.map(o => `<label class="check" style="padding:6px 14px;display:flex;gap:10px"><input type="checkbox" data-sub-item="${o.key}"> <span style="flex:1">${o.best ? '<b class="pack-best">Recommandé</b> ' : ''}${esc(o.label.replace(/^Module /, ''))}${o.perk ? `<br><span class="pack-perk">${esc(o.perk.replace(/^Recommandé · /, ''))}</span>` : ''}</span><span class="muted" data-sub-price="${o.key}"></span></label>`).join('')}</details>`).join('')}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px">
        <div class="field"><label for="sub-m">Règlement</label><select class="input" id="sub-m" name="method"><option value="especes">Payé en espèces au cabinet</option><option value="virement">Payé par virement</option><option value="cheque">Payé par chèque</option><option value="offert">Offert (0 $)</option></select></div>
        <div class="field"><label for="sub-r">Référence (facultatif)</label><input class="input" id="sub-r" name="reference" maxlength="120"></div>
        ${companies.length ? `<div class="field"><label for="sub-c">Pour l’entreprise (facultatif)</label><select class="input" id="sub-c" name="company"><option value="">—</option>${companies.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>` : ''}</div>
      <p class="pay-total" style="margin:0">Total : <b id="sub-total">0 $</b></p>
      <p class="hint" style="margin:0" id="sub-compta">En validant, le paiement est considéré comme <b>reçu</b> : il est enregistré aussitôt dans la <b>Comptabilité</b> (semaine en cours, à votre nom) et l’entreprise est prévenue sur Discord.</p></div>`,
    onOpen: d => {
      const calc = () => {
        const per = $('input[name=period]:checked', d).value, offert = $('#sub-m', d).value === 'offert';
        const unit = per === 'semaine' ? ' / semaine' : ' / 3 semaines';
        const picked = $$('[data-sub-item]:checked', d).map(x => x.dataset.subItem);
        const covered = new Set(pay.offers.filter(o => o.pack && picked.includes(o.key)).flatMap(o => o.covers));
        $$('[data-sub-item]', d).forEach(x => { const c = covered.has(x.dataset.subItem); x.disabled = c; if (c) x.checked = false; });
        $$('[data-sub-price]', d).forEach(x => { x.textContent = covered.has(x.dataset.subPrice) ? 'compris dans le pack' : money(pay.prices[x.dataset.subPrice][per] || 0) + unit; });
        const items = $$('[data-sub-item]:checked', d).map(x => x.dataset.subItem), pack = items.some(k => pay.offers.find(o => o.key === k)?.pack);
        const sum = (pack ? items : ['acces', ...items]).reduce((t, k) => t + (pay.prices[k][per] || 0), 0);
        $('#sub-total', d).textContent = offert ? '0 $ (offert)' : `${money(sum)}${unit}${pack ? ' · accès compris' : ' · accès compris dans le total'}`;
      };
      if (ren) {
        const per = $(`input[name=period][value="${ren.period}"]`, d); if (per) per.checked = true;
        ren.items.forEach(k => { const x = $(`[data-sub-item="${k}"]`, d); if (x) { x.checked = true; x.closest('details')?.setAttribute('open', ''); } });
      }
      const note = () => { $('#sub-compta', d).innerHTML = $('#sub-m', d).value === 'offert' ? 'Offert : aucune recette n’est enregistrée en comptabilité.' : 'En validant, le paiement est considéré comme <b>reçu</b> : il est enregistré aussitôt dans la <b>Comptabilité</b> (semaine en cours, à votre nom) et l’entreprise est prévenue sur Discord.'; };
      d.addEventListener('change', () => { calc(); note(); }); calc();
    },
    onSubmit: (data, f) => api(url, { method: 'POST', body: { period: data.period, method: data.method, reference: data.reference, company: data.company || null,
      items: $$('[data-sub-item]:checked', f).map(x => x.dataset.subItem) } }) });
}

// Message après validation : ce qui est passé en comptabilité
export const subscriptionToast = (r, name) => r.compta ? `Abonnement de ${name} validé : ${Number(r.amount).toLocaleString('fr-FR')} $ enregistrés dans la comptabilité.` : `Abonnement de ${name} activé (offert, sans recette).`;
