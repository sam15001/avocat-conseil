// Choisir le dossier auquel rattacher un document : liste des dossiers accessibles (en cours d'abord), avec recherche.
import { api, $, esc, modal, toast } from './app.mjs';

let cache = null;
export const caseOptions = (fresh = false) => (!fresh && cache) || (cache = api('/lawyer/case-options').catch(() => ({ cases: [], clients: [] })));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const opt = (k, cur) => `<option value="${esc(k.number)}" ${k.number === cur ? 'selected' : ''} data-q="${esc(norm(`${k.number} ${k.title} ${k.client}`))}">${esc(k.number)} — ${esc(k.client || '?')} — ${esc(k.title)}</option>`;

// Champ « Dossier » : deux listes déroulantes, « Dossier : Client » et « Dossier : Entreprise » (l'une ou l'autre),
// puis « Affaire » (facultatif, les affaires de ce client). Rien de choisi = archive générale du cabinet.
// La valeur retenue est écrite dans un champ caché #id : n° d'affaire, sinon clé du dossier (p<id> | c<id>), sinon vide.
export async function caseField(current = '', { id = 'cp', attr = '', clients: withClients = true } = {}) {
  const { cases, clients = [] } = await caseOptions();
  const kase = cases.find(k => k.number === current);
  const owner = kase ? kase.owner : /^[pc]\d+$/.test(current) ? current : '';
  const sel = (kind, label, ph) => `<div class="field" style="margin:0"><label>${label}</label><select class="input cp-owner" data-kind="${kind}"><option value="">${ph}</option>
      ${clients.filter(c => c.kind === kind).map(c => `<option value="${esc(c.key)}" ${c.key === owner ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>`;
  return `<div class="case-pick" data-clients="${withClients ? 1 : 0}">
    <input class="input case-pick-q" type="search" placeholder="Rechercher : nom du client, n° d’affaire…" aria-label="Rechercher un dossier" autocomplete="off">
    <div class="cf-grid">${sel('particulier', 'Dossier : Client', '— Aucun client —')}${sel('entreprise', 'Dossier : Entreprise', '— Aucune entreprise —')}</div>
    <div class="field" style="margin:0"><label>Affaire précise (facultatif)</label><select class="input cp-case"></select></div>
    <input type="hidden" id="${id}" ${attr} value="${esc(current || '')}">
    <p class="hint cp-where" style="margin:0"></p></div>`;
}
export function bindCaseField(root) {
  root.querySelectorAll('.case-pick').forEach(async box => {
    const { cases, clients = [] } = await caseOptions();
    const withClients = box.dataset.clients === '1';
    const q = $('.case-pick-q', box), owners = [...box.querySelectorAll('.cp-owner')], cs = $('.cp-case', box), out = box.querySelector('input[type=hidden]'), where = $('.cp-where', box);
    const ownerVal = () => owners.map(o => o.value).find(Boolean) || '';
    const fillCases = keep => {
      const o = ownerVal(), list = cases.filter(k => !o || k.owner === o);
      cs.innerHTML = `<option value="">${o ? '— Dossier général du client (sans affaire) —' : '— Aucune affaire —'}</option>${list.map(k => `<option value="${esc(k.number)}" ${k.number === keep ? 'selected' : ''}>${esc(k.number)} — ${o ? '' : `${esc(k.client)} — `}${esc(k.title)}${k.closed ? ' (clôturée)' : ''}</option>`).join('')}`;
    };
    const sync = (fire = true) => {
      const k = cs.value, o = ownerVal();
      out.value = k || (withClients ? o : '');
      const name = o ? (clients.find(c => c.key === o)?.name || '') : '';
      where.textContent = k ? `Rangé dans l’affaire ${k}${name ? ` (${name})` : ''}.` : o ? (withClients ? `Rangé dans le dossier général de ${name}.` : 'Choisissez l’affaire.') : 'Rangé dans l’archive générale du cabinet.';
      if (fire) out.dispatchEvent(new Event('change', { bubbles: true }));
    };
    owners.forEach(s => s.onchange = () => { owners.forEach(x => { if (x !== s) x.value = ''; }); fillCases(''); sync(); });
    cs.onchange = () => { const k = cases.find(x => x.number === cs.value); if (k && !ownerVal()) { owners.forEach(x => { x.value = x.dataset.kind === (k.owner[0] === 'c' ? 'entreprise' : 'particulier') ? k.owner : ''; }); fillCases(k.number); } sync(); };
    q.oninput = () => {
      const w = norm(q.value.trim()); if (!w) return;
      const k = cases.find(x => norm(`${x.number} ${x.client} ${x.title}`).includes(w));
      const c = clients.find(x => norm(x.name).includes(w));
      if (c && !(k && norm(k.number).includes(w))) { owners.forEach(x => { x.value = x.dataset.kind === c.kind ? c.key : ''; }); fillCases(''); }
      else if (k) { owners.forEach(x => { x.value = x.dataset.kind === (k.owner[0] === 'c' ? 'entreprise' : 'particulier') ? k.owner : ''; }); fillCases(k.number); cs.value = k.number; }
      sync();
    };
    fillCases(cases.some(k => k.number === out.value) ? out.value : ''); sync(false);
  });
}
// Plusieurs rattachements (courriers, rédaction libre) : une ligne Client / Entreprise / Affaire par dossier, « + Ajouter un dossier »
export async function multiCaseField(values = [], { id = 'mc' } = {}) {
  const list = values.length ? values : [''];
  const rows = await Promise.all(list.map((v, i) => caseField(v, { id: `${id}-${i}` })));
  return `<div class="multi-case" data-mc="${id}" data-n="${list.length}">${rows.map((r, i) => `<div class="mc-row"><div class="mc-head"><b>Dossier ${i + 1}</b>${i ? '<button type="button" class="btn btn-quiet btn-sm" data-mc-rm>Retirer</button>' : ''}</div>${r}</div>`).join('')}
    <button type="button" class="btn btn-ghost btn-sm" data-mc-add>+ Ajouter un dossier</button></div>`;
}
export const multiValues = root => [...root.querySelectorAll('.multi-case .case-pick input[type=hidden]')].map(i => i.value).filter(Boolean);
// onChange(values) à chaque changement
export function bindMultiCaseField(root, onChange = () => {}) {
  const box = root.querySelector('.multi-case'); if (!box) return;
  const fire = () => onChange(multiValues(root));
  const wire = () => {
    bindCaseField(box);
    box.querySelectorAll('.case-pick input[type=hidden]').forEach(h => { h.onchange = fire; });
    box.querySelectorAll('[data-mc-rm]').forEach(b => b.onclick = () => { b.closest('.mc-row').remove(); renumber(); fire(); });
  };
  const renumber = () => box.querySelectorAll('.mc-row .mc-head b').forEach((b, i) => { b.textContent = `Dossier ${i + 1}`; });
  box.querySelector('[data-mc-add]').onclick = async () => {
    const n = Number(box.dataset.n || 1); box.dataset.n = n + 1;
    const html = await caseField('', { id: `${box.dataset.mc}-${n}` });
    box.querySelector('[data-mc-add]').insertAdjacentHTML('beforebegin', `<div class="mc-row"><div class="mc-head"><b></b><button type="button" class="btn btn-quiet btn-sm" data-mc-rm>Retirer</button></div>${html}</div>`);
    renumber(); wire();
  };
  wire();
}
// Fenêtre « Rattacher à un dossier » (archives) ; url : route PUT qui reçoit { case_number }
export async function attachCaseModal({ title, current = '', url, clients = true, links = null }) {
  const multi = clients && Array.isArray(links);
  const field = multi ? await multiCaseField(links, { id: 'ac-case' }) : await caseField(current, { id: 'ac-case', attr: 'name="case_number"', clients });
  return modal({ title: 'Rattacher à un dossier', confirm: 'Enregistrer', body: `<div class="form" style="gap:12px">
      <p class="muted" style="margin:0">${esc(title)}</p>
      <div class="field">${field}<p class="hint" style="display:none">« Dossier client » : rangé dans les archives du client, sans affaire précise. Une affaire : rangé chez son client et noté au journal interne de l’affaire. « Archive générale » : document du cabinet, sans client.</p></div></div>`,
    onOpen: d => multi ? bindMultiCaseField(d) : bindCaseField(d),
    onSubmit: (x, form) => api(url, { method: 'PUT', body: multi ? { links: multiValues(form) } : { case_number: x.case_number || '' } })
  }).then(r => { if (r?.ok) toast(r.links?.length > 1 ? `Rangé dans ${r.links.length} dossiers.` : r.case_number ? `Rattaché à l’affaire ${r.case_number}.` : r.owner_name ? `Rangé dans le dossier client de ${r.owner_name}.` : 'Rangé dans l’archive générale du cabinet.'); return r; });
}
