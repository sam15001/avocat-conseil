// Aperçu des pièces images directement sur le site : pas de téléchargement, pas besoin de l'impression GTA.
// Chaque lien [data-preview] d'une même liste [data-gallery] forme une galerie (flèches ← →, Échap pour fermer).
import { esc } from './app.mjs';

export const isImage = mime => /^image\/(png|jpe?g|gif|webp)$/i.test(mime || '');

// Lien de pièce : image → aperçu sur place (miniature), autre fichier → ouverture habituelle dans un onglet.
export function pieceLink(url, item, icon) {
  const name = esc(item.label || item.filename);
  if (!isImage(item.mime)) return `<a class="doc-link" href="${url}?inline=1" target="_blank" rel="noopener">${icon}<span>${name}</span></a>`;
  return `<a class="doc-link pv-link" href="${url}?inline=1" data-preview="${url}?inline=1" data-pv-title="${name}" data-pv-file="${esc(item.filename)}" title="Aperçu de l’image">
    <img class="pv-thumb" src="${url}?inline=1" alt="" loading="lazy" decoding="async"><span>${name}</span></a>`;
}

let box = null;
function open(links, i) {
  box?.remove();
  box = document.createElement('dialog');
  box.className = 'pv-box';
  box.setAttribute('aria-label', 'Aperçu de la pièce');
  box.innerHTML = `<div class="pv-bar"><span class="pv-title"></span><span class="pv-count"></span>
      <a class="pv-btn" data-pv-dl title="Télécharger">⤓</a><button type="button" class="pv-btn" data-pv-x aria-label="Fermer">×</button></div>
    <div class="pv-stage"><button type="button" class="pv-nav" data-pv-prev aria-label="Image précédente">‹</button>
      <img class="pv-img" alt=""><button type="button" class="pv-nav" data-pv-next aria-label="Image suivante">›</button></div>
    <p class="pv-hint">Cliquez sur l’image pour zoomer · ← → pour naviguer · Échap pour fermer</p>`;
  document.body.append(box);
  const img = box.querySelector('.pv-img'), many = links.length > 1;
  box.querySelectorAll('.pv-nav').forEach(b => b.hidden = !many);
  const show = k => {
    i = (k + links.length) % links.length;
    const a = links[i];
    box.classList.remove('zoom');
    img.src = a.dataset.preview; img.alt = a.dataset.pvTitle;
    box.querySelector('.pv-title').innerHTML = a.dataset.pvTitle;
    box.querySelector('.pv-count').textContent = many ? `${i + 1} / ${links.length}` : '';
    const dl = box.querySelector('[data-pv-dl]'); dl.href = a.dataset.preview.replace(/[?&]inline=1/, ''); dl.setAttribute('download', a.dataset.pvFile || '');
  };
  const close = () => { box.close(); box.remove(); box = null; };
  box.querySelector('[data-pv-x]').onclick = close;
  box.querySelector('[data-pv-prev]').onclick = () => show(i - 1);
  box.querySelector('[data-pv-next]').onclick = () => show(i + 1);
  img.onclick = () => box.classList.toggle('zoom');
  box.addEventListener('click', e => { if (e.target === box || e.target.classList.contains('pv-stage')) close(); });
  box.addEventListener('cancel', e => { e.preventDefault(); close(); });
  box.addEventListener('keydown', e => { if (many && e.key === 'ArrowLeft') show(i - 1); if (many && e.key === 'ArrowRight') show(i + 1); });
  show(i);
  box.showModal();
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-preview]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; // Ctrl+clic : ouvrir dans un onglet reste possible
  e.preventDefault();
  const scope = a.closest('[data-gallery]') || document;
  const links = [...scope.querySelectorAll('[data-preview]')];
  open(links, Math.max(0, links.indexOf(a)));
});
