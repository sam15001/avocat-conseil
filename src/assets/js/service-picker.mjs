// Choix des prestations du catalogue : menu déroulant par droit (domaine), recherche, cases à cocher, total.
// single : une seule prestation (boutons radio).
import { $, $$, esc } from './app.mjs';
import { DOMAINS, fmtPrice } from './domains.mjs';

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function servicePicker(services, selected = [], { id = 'sp', single = false, domain = '' } = {}) {
  const list = services.filter(s => s.price != null || single);
  const doms = DOMAINS.filter(d => list.some(s => s.domain === d.slug));
  return `<div class="sp" id="${id}" data-single="${single ? 1 : 0}">
    <div class="sp-bar"><select class="input sp-dom" aria-label="Droit"><option value="">Tous les droits</option>${doms.map(d => `<option value="${d.slug}" ${d.slug === domain ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
      <input class="input sp-q" type="search" placeholder="Rechercher une prestation…" autocomplete="off" aria-label="Rechercher une prestation"></div>
    <div class="sp-list" role="group">${list.map(s => `<label class="sp-item" data-dom="${esc(s.domain)}" data-q="${esc(norm(`${s.name} ${s.group_name || ''} ${s.description || ''}`))}">
        <input type="${single ? 'radio' : 'checkbox'}" name="${id}-sv" value="${esc(s.name)}" data-price="${s.price ?? ''}" ${selected.includes(s.name) ? 'checked' : ''}>
        <span class="sp-name">${esc(s.name)}<small>${esc(DOMAINS.find(d => d.slug === s.domain)?.name || '')}${s.group_name ? ` · ${esc(s.group_name)}` : ''}</small></span>
        <b class="sp-price">${s.price != null ? esc(fmtPrice(s.price, s.price_unit)) : 'Sur devis'}</b></label>`).join('')}
      <p class="muted sp-empty" hidden>Aucune prestation ne correspond.</p></div>
    <div class="sp-sel"></div></div>`;
}

export function bindServicePicker(root, { onChange } = {}) {
  const box = root.matches?.('.sp') ? root : $('.sp', root);
  if (!box) return { values: () => [] };
  const single = box.dataset.single === '1';
  const filter = () => {
    const d = $('.sp-dom', box).value, q = norm($('.sp-q', box).value.trim());
    let n = 0;
    $$('.sp-item', box).forEach(el => { const ok = (!d || el.dataset.dom === d) && (!q || q.split(/\s+/).every(w => el.dataset.q.includes(w))); el.hidden = !ok; n += ok; });
    $('.sp-empty', box).hidden = !!n;
  };
  const values = () => $$('input:checked', box).map(i => i.value);
  const summary = () => {
    const sel = $$('input:checked', box);
    const total = sel.reduce((t, i) => t + (Number(i.dataset.price) || 0), 0);
    $('.sp-sel', box).innerHTML = sel.length ? `${sel.map(i => `<span class="sp-chip">${esc(i.value)}${single ? '' : `<button type="button" data-un="${esc(i.value)}" aria-label="Retirer">×</button>`}</span>`).join('')}${!single && sel.length > 1 ? `<span class="sp-total">Total : <b>${total.toLocaleString('fr-FR').replace(/ |\s/g, '.')} $</b></span>` : ''}` : `<span class="muted">${single ? 'Aucune prestation choisie' : 'Aucune prestation choisie'}</span>`;
    $$('[data-un]', box).forEach(b => b.onclick = () => { const i = $$('input', box).find(x => x.value === b.dataset.un); if (i) i.checked = false; summary(); });
    $$('.sp-item', box).forEach(el => el.classList.toggle('on', $('input', el).checked));
    onChange?.(values());
  };
  $('.sp-dom', box).onchange = filter; $('.sp-q', box).oninput = filter;
  box.addEventListener('change', e => { if (e.target.matches('.sp-item input')) summary(); });
  filter(); summary();
  return { values, setDomain: d => { $('.sp-dom', box).value = d; filter(); } };
}
