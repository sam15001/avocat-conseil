// Impression en jeu (GTA RP) : une adresse d'image par page du document, à coller dans l'imprimante du jeu.
// Les adresses ne figurent pas sur le PDF ; elles changent quand le document est modifié (signature, avenant).
import { api, $, $$, esc, toast, modal } from './app.mjs';

const abs = u => /^https?:/.test(u) ? u : location.origin + u;
const copy = async (text, msg) => {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast(msg); }
};

export async function printGta(id) {
  const ep = String(id).startsWith('L') ? `/lawyer/letters/${String(id).slice(1)}/print` : String(id).startsWith('A') ? `/appointments/${String(id).slice(1)}/print` : `/contracts/${id}/print`; // L… : rédaction libre, A… : convocation
  let r = await api(ep, { method: 'POST', body: {} });
  const list = () => r.pages.map((u, i) => `<div class="pg-row">
      <a href="${esc(abs(u))}" target="_blank" rel="noopener" class="pg-thumb"><img src="${esc(abs(u))}" alt="Page ${i + 1}" loading="lazy"></a>
      <div class="pg-main"><b>Page ${i + 1} / ${r.pages.length}</b>
        <div style="display:flex;gap:6px;margin-top:6px"><input class="input" readonly value="${esc(abs(u))}" onclick="this.select()" style="flex:1;font-size:.8rem">
        <button type="button" class="btn btn-sm" data-copy="${i}">Copier</button></div></div></div>`).join('');
  return modal({ title: `Impression GTA — ${r.ref}`, wide: true, confirm: 'Terminé', cancel: 'Fermer',
    body: `<p class="muted" style="margin:0 0 14px">${esc(r.title)} · ${r.pages.length} page${r.pages.length > 1 ? 's' : ''}. Copiez l’adresse d’une page et collez-la dans l’imprimante du jeu, une page après l’autre. Ces adresses n’apparaissent pas sur le PDF.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px"><button type="button" class="btn btn-ghost btn-sm" id="pg-all">Copier toutes les adresses</button><button type="button" class="btn btn-quiet btn-sm" id="pg-reset">Changer les adresses</button></div>
      <div id="pg-list">${list()}</div>
      <p class="hint" style="margin:14px 0 0">Toute personne qui a l’adresse peut voir la page : ne la partagez qu’en jeu. « Changer les adresses » rend les anciennes inutilisables (les documents déjà imprimés en jeu ne s’affichent alors plus). Si le document est modifié ou signé, revenez ici chercher les nouvelles adresses.</p>`,
    onOpen: d => {
      const bind = () => $$('[data-copy]', d).forEach(b => b.onclick = () => copy(abs(r.pages[+b.dataset.copy]), `Adresse de la page ${+b.dataset.copy + 1} copiée.`));
      bind();
      $('#pg-all', d).onclick = () => copy(r.pages.map((u, i) => `Page ${i + 1} : ${abs(u)}`).join('\n'), 'Adresses de toutes les pages copiées.');
      $('#pg-reset', d).onclick = async () => {
        if (!confirm('Changer les adresses ? Les anciennes ne fonctionneront plus, y compris pour les documents déjà imprimés en jeu.')) return;
        try { r = await api(ep, { method: 'POST', body: { reset: true } }); $('#pg-list', d).innerHTML = list(); bind(); toast('Nouvelles adresses générées.'); }
        catch (e) { toast(e.message, 'error'); }
      };
    } });
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-print-gta]');
  if (!b) return;
  e.preventDefault();
  printGta(b.dataset.printGta).then(done => { if (done && staff) setPrinted(b.dataset.printGta, true); }).catch(err => toast(err.message, 'error'));
});

// ── Case « Imprimé (GTA) » à côté de chaque bouton d'impression, pour les avocats : savoir si le document a déjà été imprimé en jeu.
// Cochée d'office quand on clique « Terminé » dans la fenêtre d'impression ; décochable à la main.
let staff = null; const state = {};
const when = v => v ? `Imprimé par ${v.by} le ${new Date(v.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${new Date(v.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'Pas encore imprimé en jeu';
function paint(id) {
  document.querySelectorAll(`.gta-printed[data-pid="${CSS.escape(id)}"]`).forEach(l => {
    const v = state[id]; l.classList.toggle('on', !!v); l.title = when(v);
    const i = l.querySelector('input'); if (i) i.checked = !!v;
  });
}
async function setPrinted(id, on) {
  try { const r = await api(`/lawyer/printed/${encodeURIComponent(id)}`, { method: 'PUT', body: { printed: on } }); state[id] = r.printed; paint(id); if (on) toast('Document marqué « imprimé pour GTA ».'); }
  catch (e) { toast(e.message, 'error'); paint(id); }
}
let pending = null;
async function decorate() {
  if (staff === false) return;
  const btns = [...document.querySelectorAll('[data-print-gta]')].filter(b => !b.dataset.pgDone);
  if (!btns.length) return;
  btns.forEach(b => {
    b.dataset.pgDone = '1';
    const id = b.dataset.printGta, l = document.createElement('label');
    l.className = 'gta-printed'; l.dataset.pid = id; l.hidden = true;
    l.innerHTML = '<input type="checkbox"><span>Imprimé</span>';
    l.querySelector('input').onchange = e => setPrinted(id, e.target.checked);
    b.after(l);
  });
  try {
    const ids = [...new Set(btns.map(b => b.dataset.printGta))];
    const { printed } = await api(`/lawyer/printed?ids=${ids.map(encodeURIComponent).join(',')}`);
    staff = true; ids.forEach(id => { state[id] = printed[id] || null; });
    document.querySelectorAll('.gta-printed[hidden]').forEach(l => { l.hidden = false; }); ids.forEach(paint);
  } catch { staff = false; document.querySelectorAll('.gta-printed').forEach(l => l.remove()); } // clients : pas de case
}
new MutationObserver(() => { clearTimeout(pending); pending = setTimeout(decorate, 60); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', decorate);
