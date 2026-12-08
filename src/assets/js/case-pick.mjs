// Choisir le dossier auquel rattacher un document : liste des dossiers accessibles (en cours d'abord), avec recherche.
import { api, $, esc, modal, toast } from './app.mjs';

let cache = null;
export const caseOptions = (fresh = false) => (!fresh && cache) || (cache = api('/lawyer/case-options').then(d => d.cases).catch(() => []));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const opt = (k, cur) => `<option value="${esc(k.number)}" ${k.number === cur ? 'selected' : ''} data-q="${esc(norm(`${k.number} ${k.title} ${k.client}`))}">${esc(k.number)} — ${esc(k.client || '?')} — ${esc(k.title)}</option>`;

// Champ « Dossier » : recherche + liste déroulante (attribut data-f / name au choix)
export async function caseField(current = '', { id = 'cp', attr = '' } = {}) {
  const cases = await caseOptions();
  const known = !current || cases.some(k => k.number === current);
  return `<div class="case-pick"><input class="input case-pick-q" type="search" placeholder="Rechercher un dossier : n°, client, objet…" aria-label="Rechercher un dossier" autocomplete="off">
    <select class="input" id="${id}" ${attr}><option value="">Aucun dossier</option>
      ${known ? '' : `<option value="${esc(current)}" selected>${esc(current)}</option>`}
      ${cases.some(k => !k.closed) ? `<optgroup label="Dossiers en cours">${cases.filter(k => !k.closed).map(k => opt(k, current)).join('')}</optgroup>` : ''}
      ${cases.some(k => k.closed) ? `<optgroup label="Dossiers clôturés">${cases.filter(k => k.closed).map(k => opt(k, current)).join('')}</optgroup>` : ''}</select></div>`;
}
export function bindCaseField(root) {
  root.querySelectorAll('.case-pick').forEach(box => {
    const q = $('.case-pick-q', box), sel = $('select', box);
    q.oninput = () => {
      const w = norm(q.value.trim()).split(/\s+/).filter(Boolean);
      let first = null;
      sel.querySelectorAll('option[data-q]').forEach(o => { const ok = w.every(x => o.dataset.q.includes(x)); o.hidden = !ok; if (ok && !first) first = o; });
      if (w.length && first) sel.value = first.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    };
  });
}
// Fenêtre « Rattacher à un dossier » (archives) ; url : route PUT qui reçoit { case_number }
export async function attachCaseModal({ title, current = '', url }) {
  const field = await caseField(current, { id: 'ac-case', attr: 'name="case_number"' });
  return modal({ title: 'Rattacher à un dossier', confirm: 'Enregistrer', body: `<div class="form" style="gap:12px">
      <p class="muted" style="margin:0">${esc(title)}</p>
      <div class="field"><label for="ac-case">Dossier</label>${field}<p class="hint">Le document sera rangé dans les archives du client de ce dossier et noté au journal interne du dossier. « Aucun dossier » le détache.</p></div></div>`,
    onOpen: d => bindCaseField(d),
    onSubmit: x => api(url, { method: 'PUT', body: { case_number: x.case_number || '' } })
  }).then(r => { if (r?.ok) toast(r.case_number ? `Rattaché au dossier ${r.case_number}.` : 'Document détaché du dossier.'); return r; });
}
