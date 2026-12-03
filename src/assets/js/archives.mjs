// Archives des dossiers : l'équipe voit tout (privé et public), le public seulement les comptes-rendus publiés
import { api, $, $$, esc, toast, confirmModal, dollars } from './app.mjs';

const dFr = d => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR');
let timer = null, me = null;
async function load() {
  const q = $('#aq').value.trim();
  const d = await api(`/archives${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  if (d.staff) $('#arch-lead').innerHTML = `Vue de l’équipe : tous les comptes-rendus, privés et publics.${d.channel ? '' : ' <b>Le salon Discord des archives n’est pas configuré</b> (Administration › Paramètres).'}`;
  $('#arch-list').innerHTML = d.archives.map(a => `<article class="arch-card">
    <div class="arch-top"><span class="arch-date">${esc(dFr(a.decided_on))}</span><span class="pill arch-court">${esc(a.jurisdiction)}</span>
      ${d.staff ? `<span class="pill ${a.public ? 's-cloture' : ''}">${a.public ? 'Public' : 'Équipe seulement'}</span>${a.anonymized ? '<span class="pill">Anonymisé</span>' : ''}` : ''}</div>
    <p class="arch-meta">${[a.audience, a.judge].filter(Boolean).map(esc).join(' · ')}</p>
    <p class="arch-meta">${esc(a.outcome)}${a.lawyer ? ` · défendu par ${esc(a.lawyer)}` : ''}</p>
    <h2 class="arch-name">${esc(a.client)} <span>${esc(a.case_number)}</span></h2>
    ${a.charges.length ? `<div class="arch-tags">${a.charges.map(c => `<span>${esc(c)}</span>`).join('')}</div>` : ''}
    <p class="arch-sum">${esc(a.summary)}</p>
    <div class="arch-foot"><div><small>💵 Amende</small><b>${a.fine ? dollars(a.fine) : 'Aucune'}</b></div><div><small>🔒 Prison</small><b>${esc(a.prison || 'Aucune')}</b></div></div>
    <div class="arch-actions"><span class="muted">Code ${esc(a.code)}</span>${a.has_pdf ? `<a class="btn btn-ghost btn-sm" href="/api/archives/${encodeURIComponent(a.code)}/pdf" target="_blank" rel="noopener">Compte-rendu PDF</a>` : ''}
      ${a.case_link ? `<a class="btn btn-ghost btn-sm" href="${a.case_link}">Dossier</a>` : ''}${d.staff && me?.role >= 2 ? `<button class="btn btn-quiet btn-sm" data-del="${a.id}">Retirer</button>` : ''}</div>
  </article>`).join('') || `<p class="muted">${q ? 'Aucun compte-rendu ne correspond.' : 'Aucun compte-rendu publié pour le moment.'}</p>`;
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!await confirmModal('Retirer ce compte-rendu des archives ?', 'Il disparaît du site et du salon Discord des archives.', { confirm: 'Retirer', cancel: 'Garder', danger: true })) return;
    try { await api(`/archives/${b.dataset.del}`, { method: 'DELETE' }); toast('Compte-rendu retiré.'); load(); } catch (e) { toast(e.message, 'error'); }
  });
}
(async () => {
  try { me = (await api('/me')).user; } catch { me = null; }
  const q = new URLSearchParams(location.search).get('q'); if (q) $('#aq').value = q;
  $('#arch-form').onsubmit = e => { e.preventDefault(); load(); };
  $('#aq').oninput = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
  load().catch(e => { $('#arch-list').innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
})();
