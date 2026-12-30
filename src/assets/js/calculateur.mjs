// Calculateur des honoraires (espace avocat) : le barème du cabinet, comme le calculateur des peines du DOJ.
// On ajoute des prestations (+), on règle les quantités (actes, semaines, heures…), le total se met à jour.
import { $, $$, esc, toast, dollars, loadServices } from './app.mjs';
import { DOMAINS, fmtPrice } from './domains.mjs';
import { ICONS } from './icons.mjs';
import { cabinetActPrice } from './offers.mjs';

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// « / semaine » → « semaine(s) » ; « / acte » → « acte(s) »…
const unitWord = (u, n) => { const w = String(u || '').replace(/^\/\s*/, '').trim() || 'fois'; return n > 1 && !/s$/.test(w) ? `${w}s` : w; };
const domName = slug => DOMAINS.find(d => d.slug === slug)?.name || slug;

export async function calculateurPanel(p) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  // Modèles de documents : au prix d'un acte rédigé par le cabinet (2 semaines du modèle) ; accès et packs restent à la semaine
  const services = (await loadServices()).filter(s => s.active !== false).map(s => cabinetActPrice(s) != null ? { ...s, price: cabinetActPrice(s), price_unit: '/ acte', description: s.description || 'Acte rédigé par le cabinet (sans abonnement).' } : s);
  const doms = DOMAINS.filter(d => services.some(s => s.domain === d.slug));
  const cart = new Map(); // id → quantité
  let dom = '', q = '', remise = 0;

  p.innerHTML = `<div class="page-head"><div><h2>Calculateur des honoraires</h2>
      <p class="muted" style="margin:4px 0 0">Le barème du cabinet. Ajoutez les prestations, réglez les quantités : le total se calcule seul. Il reste indicatif, le montant définitif est celui de la convention d’honoraires.</p></div></div>
    <div class="calc">
      <div class="calc-main">
        <label class="calc-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>
          <input type="search" id="calc-q" placeholder="Prestation ou domaine (ex. : garde à vue, bail, contrat…)" autocomplete="off" aria-label="Rechercher une prestation"></label>
        <div class="calc-chips" role="tablist"><button type="button" data-cd="" aria-selected="true">Tous</button>${doms.map(d => `<button type="button" data-cd="${d.slug}" aria-selected="false">${esc(d.name)}</button>`).join('')}</div>
        <div id="calc-list"></div>
      </div>
      <aside class="calc-cart" id="calc-cart" aria-live="polite"></aside>
    </div>`;

  const drawList = () => {
    const ql = norm(q).split(/\s+/).filter(Boolean);
    const shown = services.filter(s => (!dom || s.domain === dom) && (!ql.length || ql.every(w => norm(`${s.name} ${s.group_name} ${s.description} ${domName(s.domain)}`).includes(w))));
    const groups = [];
    for (const s of shown) { const k = `${s.domain}|${s.group_name || ''}`; let g = groups.find(x => x.k === k); if (!g) groups.push(g = { k, dom: s.domain, name: s.group_name || domName(s.domain), items: [] }); g.items.push(s); }
    $('#calc-list', p).innerHTML = groups.map(g => `<section class="calc-group"><h3><span class="calc-dot" data-d="${esc(g.dom)}"></span>${esc(g.name)} <span class="muted">${g.items.length}</span>${dom ? '' : `<small>${esc(domName(g.dom))}</small>`}</h3>
        ${g.items.map(s => { const n = cart.get(s.id) || 0;
          return `<div class="calc-item${n ? ' on' : ''}"><div><b>${esc(s.name)}</b><span>${s.price != null ? esc(fmtPrice(s.price, s.price_unit)) : 'Sur devis'}</span>${s.description ? `<small>${esc(s.description)}</small>` : ''}</div>
            ${n ? `<div class="calc-qty"><button type="button" data-dec="${s.id}" aria-label="Retirer une unité">−</button><b>${n}</b><button type="button" data-inc="${s.id}" aria-label="Ajouter une unité">+</button></div>`
              : `<button type="button" class="calc-add" data-inc="${s.id}" aria-label="Ajouter ${esc(s.name)}">+</button>`}</div>`; }).join('')}</section>`).join('')
      || '<div class="empty"><h3>Aucune prestation ne correspond</h3><p>Changez la recherche ou le domaine.</p></div>';
  };

  const lines = () => [...cart.entries()].map(([id, n]) => { const s = services.find(x => x.id === id); return s ? { s, n, sub: s.price != null ? s.price * n : null } : null; }).filter(Boolean);
  const drawCart = () => {
    const L = lines(), sum = L.reduce((t, l) => t + (l.sub || 0), 0), devis = L.filter(l => l.sub == null);
    const cut = Math.round(sum * remise / 100), total = sum - cut;
    const weekly = L.filter(l => /semaine/.test(l.s.price_unit || '') && l.sub != null);
    $('#calc-cart', p).innerHTML = `<div class="calc-cart-in">
      <div class="calc-cart-head"><h3>${L.length ? `${L.reduce((t, l) => t + l.n, 0)} prestation${L.reduce((t, l) => t + l.n, 0) > 1 ? 's' : ''}` : 'Total'}</h3>${L.length ? `<span><button type="button" class="btn btn-ghost btn-sm calc-more" id="calc-more">${$('#calc-cart', p).classList.contains('open') ? 'Masquer' : 'Détail'}</button> <button type="button" class="btn btn-quiet btn-sm" id="calc-clear">Vider</button></span>` : ''}</div>
      ${L.length ? `<ul class="list-plain calc-lines">${L.map(l => `<li><span>${esc(l.s.name)}<small>${l.sub != null ? `${dollars(l.s.price)} × ${l.n} ${esc(unitWord(l.s.price_unit, l.n))}` : 'sur devis'}</small></span><b>${l.sub != null ? dollars(l.sub) : '—'}</b></li>`).join('')}</ul>
        <div class="calc-rem"><label for="calc-rem">Remise</label><input class="input" id="calc-rem" type="number" min="0" max="100" step="1" value="${remise || ''}" placeholder="0"><span>%</span></div>
        <dl class="calc-sum">${cut ? `<dt>Sous-total</dt><dd>${dollars(sum)}</dd><dt>Remise ${remise} %</dt><dd>− ${dollars(cut)}</dd>` : ''}<dt class="tot">Total</dt><dd class="tot">${dollars(total)}</dd></dl>
        ${weekly.length ? `<p class="muted calc-note">Dont ${dollars(weekly.reduce((t, l) => t + l.sub, 0))} de prestations à la semaine : la quantité est le nombre de semaines.</p>` : ''}
        ${devis.length ? `<p class="cf-warn calc-note">${devis.length} prestation${devis.length > 1 ? 's' : ''} sur devis, non comptée${devis.length > 1 ? 's' : ''} dans le total.</p>` : ''}
        <button type="button" class="btn" id="calc-copy" style="width:100%;justify-content:center">Copier le récapitulatif</button>
        <p class="calc-to-k">Reprendre ces prestations dans…</p>
        <div class="calc-to"><button type="button" class="btn btn-ghost btn-sm" data-to="note">${ICONS.note || ''}Une note</button><button type="button" class="btn btn-ghost btn-sm" data-to="conv-co">${ICONS.building || ''}Convention entreprise</button><button type="button" class="btn btn-ghost btn-sm" data-to="conv-p">${ICONS.user || ''}Convention particulier</button></div>`
      : '<p class="muted" style="margin:0">Ajoutez une prestation avec le bouton <b>+</b>.</p>'}</div>`;
    $('#calc-clear', p)?.addEventListener('click', () => { cart.clear(); remise = 0; draw(); });
    $('#calc-more', p)?.addEventListener('click', () => { $('#calc-cart', p).classList.toggle('open'); drawCart(); });
    // Remise : seul le bloc des totaux est recalculé (le champ et les boutons restent en place, aucun clic perdu)
    $('#calc-rem', p)?.addEventListener('input', e => {
      remise = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
      const S = lines().reduce((t, l) => t + (l.sub || 0), 0), C = Math.round(S * remise / 100);
      $('.calc-sum', p).innerHTML = `${C ? `<dt>Sous-total</dt><dd>${dollars(S)}</dd><dt>Remise ${remise} %</dt><dd>− ${dollars(C)}</dd>` : ''}<dt class="tot">Total</dt><dd class="tot">${dollars(S - C)}</dd>`;
    });
    $('#calc-copy', p)?.addEventListener('click', async () => {
      const txt = ['Dominion Law Firm — estimation des honoraires', ...L.map(l => `• ${l.s.name} : ${l.sub != null ? `${dollars(l.s.price)} × ${l.n} ${unitWord(l.s.price_unit, l.n)} = ${dollars(l.sub)}` : 'sur devis'}`),
        ...(cut ? [`Sous-total : ${dollars(sum)}`, `Remise ${remise} % : − ${dollars(cut)}`] : []), `Total : ${dollars(total)}`, 'Montant indicatif, confirmé dans la convention d’honoraires.'].join('\n');
      try { await navigator.clipboard.writeText(txt); toast('Récapitulatif copié : collez-le sur Discord ou dans une note.'); } catch { prompt('Récapitulatif :', txt); }
    });
  };
  const draw = () => { drawList(); drawCart(); };

  // Reprise dans une note ou une convention, sans ressaisie
  const recap = () => {
    const L = lines(), sum = L.reduce((t, l) => t + (l.sub || 0), 0), cut = Math.round(sum * remise / 100);
    const rows = L.map(l => `${l.s.name} : ${l.sub != null ? `${dollars(l.s.price)} × ${l.n} ${unitWord(l.s.price_unit, l.n)} = ${dollars(l.sub)}` : 'sur devis'}`);
    return { L, sum, cut, total: sum - cut, rows };
  };
  $('#calc-cart', p).addEventListener('click', async e => {
    const b = e.target.closest('[data-to]'); if (!b) return;
    const { L, cut, total, rows } = recap();
    const tail = [cut ? `Remise ${remise} % : − ${dollars(cut)}` : null, `Total estimé : ${dollars(total)}`].filter(Boolean);
    if (b.dataset.to === 'note') {
      sessionStorage.setItem('calc_to_note', JSON.stringify({ title: 'Proposition d’honoraires', services: L.map(l => l.s.name),
        body: ['## Estimation des honoraires', ...rows.map(r => `- ${r}`), ...tail.map(r => `- ${r}`), '', '## Notes', '- '].join('\n') }));
      document.querySelector('[data-tab="notes"]')?.click();
      return;
    }
    const detail = L.map(l => `${l.s.name}${l.n > 1 ? ` ×${l.n}` : ''}`).join(', ') + (cut ? ` (remise ${remise} %)` : '');
    const particulieres = `Honoraires calculés selon le barème du cabinet :\n${rows.map(r => `– ${r}`).join('\n')}${tail.length ? `\n${tail.join('\n')}` : ''}`;
    try {
      const C = await import('./convention.mjs');
      if (b.dataset.to === 'conv-co') {
        if (await C.conventionModal(null, null, { fields: { prestations: L.map(l => ({ name: l.s.name, price: l.s.price != null ? Math.round(l.s.price * (100 - remise) / 100) : null, unit: l.s.price_unit || '', qty: l.n })) }, particulieres })) toast('Convention envoyée à l’entreprise.');
      } else if (await C.conventionParticulierModal({ preset: { honoraires: total, detail, particulieres } })) toast('Convention envoyée au client.');
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#calc-q', p).oninput = e => { q = e.target.value.trim(); drawList(); };
  $$('[data-cd]', p).forEach(b => b.onclick = () => { dom = b.dataset.cd; $$('[data-cd]', p).forEach(x => x.setAttribute('aria-selected', String(x === b))); drawList(); });
  $('#calc-list', p).addEventListener('click', e => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc) { const id = +inc.dataset.inc; cart.set(id, (cart.get(id) || 0) + 1); draw(); }
    if (dec) { const id = +dec.dataset.dec, n = (cart.get(id) || 0) - 1; n > 0 ? cart.set(id, n) : cart.delete(id); draw(); }
  });
  draw();
}
