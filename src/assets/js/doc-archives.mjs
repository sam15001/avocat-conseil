// Archives documentaires (espace client et espace avocat) : tous les actes d'une entreprise, classés par catégorie,
// avec statut, dates, versions, PDF et archivage. Le serveur ne renvoie que ce que l'utilisateur a le droit de voir.
import './print-gta.mjs';
import { api, $, $$, esc, toast, modal } from './app.mjs';

const PILL = { attente: 's-attente_docs', signe: 's-cloture', refuse: 's-refuse', expire: 's-refuse', archive: 's-recue' };
const STATES = { '': 'Tous les statuts', attente: 'En attente', signe: 'Signés et validés', refuse: 'Refusés', expire: 'Expirés', archive: 'Archivés' };
const dt = iso => iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const dtt = iso => iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const norm = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function historyModal(doc) {
  const h = await api(`/contracts/${doc.id}/history`);
  return modal({ title: `Historique — ${doc.title}`, confirm: 'OK', cancel: 'Fermer', wide: true,
    body: `<p class="muted" style="margin:0 0 10px">${esc(h.ref)} · version actuelle : ${h.current}</p>
      <h4 class="arch-h">Versions</h4>
      <ul class="list-plain arch-versions">
        <li><span><b>Version ${h.current}</b> <span class="muted">(actuelle)</span></span><a class="btn btn-ghost btn-sm" href="/api/contracts/${doc.id}/pdf" target="_blank" rel="noopener">PDF</a></li>
        ${h.versions.slice().reverse().map(v => `<li><span>Version ${v.version} <span class="muted">· remplacée le ${dtt(v.saved_at)}${v.by ? ` par ${esc(v.by)}` : ''} · ${esc(v.status)}</span></span><a class="btn btn-ghost btn-sm" href="/api/contracts/${doc.id}/pdf/${v.version}" target="_blank" rel="noopener">PDF</a></li>`).join('')}
      </ul>
      <h4 class="arch-h">Événements</h4>
      <ul class="list-plain arch-events">${h.events.map(e => `<li><span>${esc(e.what)}${e.by ? ` <span class="muted">· ${esc(e.by)}</span>` : ''}</span><span class="muted">${dtt(e.at)}</span></li>`).join('')}</ul>
      ${h.access ? `<h4 class="arch-h">Consultations et téléchargements <span class="muted" style="font-weight:400">(visible par le cabinet)</span></h4>
        <ul class="list-plain arch-events">${h.access.length ? h.access.map(a => `<li><span>${esc(a.by)}${a.version ? ` <span class="muted">· version ${a.version}</span>` : ''}</span><span class="muted">${dtt(a.at)}</span></li>`).join('') : '<li class="muted">Aucune consultation enregistrée.</li>'}</ul>` : ''}`,
    onSubmit: () => true });
}

export async function archivesPanel(p, { staff = false } = {}) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  let data = await api(`/doc-archives${staff ? '' : '?scope=mine'}`);
  if (staff) window.__archClients = await import('./case-pick.mjs').then(m => m.caseOptions()).then(o => o.clients || []).catch(() => []);
  const f = { q: '', cat: '', state: '', archived: false, company: '' };
  const cats = () => [...new Set(data.groups.flatMap(g => g.docs.map(d => d.family)))];
  const shell = () => {
    p.innerHTML = `<div class="lib arch-docs">
      <div class="lib-head"><p class="lib-eyebrow">Archives documentaires</p><h3>${staff ? 'Les documents des clients du cabinet' : 'Tous vos documents'}</h3>
        <p class="muted">Contrats, règlements, actes et courriers établis avec le cabinet, classés automatiquement. Chaque modification garde l’ancienne version ; un document archivé est conservé définitivement.</p></div>
      <div class="arch-tools">
        <label class="lib-search"><span class="sr-only">Rechercher un document</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="ad-q" placeholder="Nom du document, référence, salarié…" autocomplete="off"></label>
        ${staff ? (() => {
          // Deux menus : Dossier : Entreprise / Dossier : Client (tous les clients du cabinet, même sans document encore)
          const opts = kind => { const seen = new Set(), out = [];
            for (const g of data.groups.filter(g => g.kind === kind)) { seen.add(String(g.id)); out.push([String(g.id), g.name, g.docs.length]); }
            for (const c of (window.__archClients || []).filter(c => c.kind === kind)) { const id = kind === 'entreprise' ? c.key.slice(1) : c.key; if (!seen.has(id)) out.push([id, c.name, 0]); }
            return out.sort((a, b) => String(a[1] || '').localeCompare(String(b[1] || ''), 'fr')).map(([id, n, k]) => `<option value="${esc(id)}">${esc(n)}${k ? ` (${k})` : ''}</option>`).join(''); };
          return `<select class="input ad-owner" id="ad-co" aria-label="Dossier : Entreprise"><option value="">Dossier : Entreprise — toutes</option>${opts('entreprise')}</select>
          <select class="input ad-owner" id="ad-cl" aria-label="Dossier : Client"><option value="">Dossier : Client — tous</option>${opts('particulier')}<option value="cabinet">Archive générale du cabinet</option></select>`; })() : ''}
        <select class="input" id="ad-state" aria-label="Statut">${Object.entries(STATES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="ad-arch"> Afficher les archivés</label>
      </div>
      <div class="lib-chips" role="tablist"><button data-cat="" aria-selected="true">Toutes les catégories</button>${cats().map(k => `<button data-cat="${k}" aria-selected="false">${esc(data.categories[k] || k)}</button>`).join('')}</div>
      <div id="ad-list"></div></div>`;
    $('#ad-q', p).oninput = e => { f.q = e.target.value; draw(); };
    $('#ad-state', p).onchange = e => { f.state = e.target.value; if (f.state === 'archive') { f.archived = true; $('#ad-arch', p).checked = true; } draw(); };
    $('#ad-arch', p).onchange = e => { f.archived = e.target.checked; draw(); };
    $$('.ad-owner', p).forEach(sel => sel.addEventListener('change', e => { $$('.ad-owner', p).forEach(x => { if (x !== sel) x.value = ''; }); f.company = e.target.value; draw(); }));
    $$('[data-cat]', p).forEach(b => b.onclick = () => { f.cat = b.dataset.cat; $$('[data-cat]', p).forEach(x => x.setAttribute('aria-selected', String(x === b))); draw(); });
  };
  const row = d => `<article class="arch-doc${d.archived ? ' is-archived' : ''}" data-doc="${d.id}">
      <div class="arch-doc-main"><span class="arch-cat">${esc(d.category)}</span>
        <h4>${staff && d.letter_id ? `<a href="/espace-avocat.html?lettre=${d.letter_id}&pieces#libre" title="Ouvrir dans Rédaction libre (modifier, ajouter des pièces)">${esc(d.title)}</a>` : esc(d.title)} <span class="muted">${esc(d.ref)}</span></h4>
        ${d.client_file && d.case_client ? `<p class="arch-case">🗂 Dossier client · ${esc(d.case_client)}</p>` : ''}${d.case_number ? `<p class="arch-case">📁 <a href="/dossier.html?n=${encodeURIComponent(d.case_number)}">Dossier ${esc(d.case_number)}</a>${d.case_client ? ` · ${esc(d.case_client)}` : ''}${d.case_title ? ` · <span class="muted">${esc(d.case_title)}</span>` : ''}</p>` : ''}${d.also?.length ? `<p class="arch-case muted">Aussi rangé dans : ${d.also.map(esc).join(' · ')}</p>` : ''}
        <p class="muted">${d.party ? `${esc(d.party)} · ` : ''}${d.author ? `rédigé par ${esc(d.author)} · ` : ''}créé le ${dt(d.created_at)} · modifié le ${dt(d.updated_at)}${d.letter_id ? '' : ` · version ${d.version}`}${d.tier === 'premium' ? ' · Premium' : ''}</p></div>
      <div class="arch-doc-side"><span class="pill ${PILL[d.state] || ''}">${esc(d.state_label)}</span>
        <div class="arch-doc-actions"><a class="btn btn-ghost btn-sm" href="${d.pdf || `/api/contracts/${d.id}/pdf`}" target="_blank" rel="noopener">PDF</a><button type="button" class="btn btn-ghost btn-sm" data-print-gta="${d.id}" title="Une image par page, à coller dans l’imprimante du jeu">Impression GTA</button>
          ${d.letter_id ? (staff ? `<a class="btn btn-ghost btn-sm" href="/espace-avocat.html?lettre=${d.letter_id}&pieces#libre" title="Ouvrir dans Rédaction libre : modifier le texte, ajouter des pièces">Ouvrir · pièces</a>` : '') : `<button class="btn btn-quiet btn-sm" data-hist="${d.id}">Historique</button>`}
          ${staff ? `<button class="btn btn-quiet btn-sm" data-attach="${d.id}">${d.case_number || d.owner ? 'Changer de dossier' : 'Rattacher à un dossier'}</button>` : ''}
          <button class="btn btn-quiet btn-sm" data-arch="${d.id}" data-letter="${d.letter_id || ''}" data-on="${d.archived ? '0' : '1'}">${d.archived ? 'Désarchiver' : 'Archiver'}</button></div></div>
    </article>`;
  // Une donnée inattendue ne doit jamais vider toute la page : on l'affiche et on continue
  const safeRow = d => { try { return row(d); } catch (e) { console.error('archive row', d, e); return `<article class="arch-doc"><p class="cf-note" style="margin:0">Document ${esc(d?.ref || d?.id || '?')} illisible (${esc(e.message)}).</p></article>`; } };
  const draw = () => { try { drawList(); } catch (e) { console.error('archives', e); $('#ad-list', p).innerHTML = `<div class="empty"><h3>Affichage impossible</h3><p>${esc(e.message)}</p><p class="hint">Rechargez la page (Ctrl + F5). Si le message reste, envoyez une capture de cet écran.</p></div>`; } };
  const drawList = () => {
    const out = [];
    for (const g of data.groups) {
      if (f.company && String(g.id) !== f.company && g.kind !== f.company) continue;
      const docs = g.docs.filter(d => (f.archived || !d.archived) && (!f.cat || d.family === f.cat) && (!f.state || d.state === f.state)
        && (!f.q || norm(`${d.title} ${d.ref} ${d.party} ${d.category} ${d.case_number || ""} ${d.case_client || ""}`).includes(norm(f.q))));
      const total = g.docs.filter(d => !d.archived).length;
      out.push(`<section class="arch-group"><div class="arch-group-head"><h3>${esc(g.name)}${staff ? ` <span class="pill ${g.kind === 'particulier' ? 's-attribue' : 's-cloture'}" style="font-size:.7rem;vertical-align:middle">${{ particulier: 'Particulier', entreprise: 'Entreprise', cabinet: 'Cabinet' }[g.kind] || ''}</span>` : ''}</h3><span class="muted">${total} document${total > 1 ? 's' : ''} actif${total > 1 ? 's' : ''}${g.docs.length - total ? ` · ${g.docs.length - total} archivé${g.docs.length - total > 1 ? 's' : ''}` : ''}</span></div>
        ${docs.length ? docs.map(safeRow).join('') : `<p class="muted">${g.docs.length ? 'Aucun document ne correspond.' : 'Aucun document pour le moment : les actes établis avec le cabinet apparaîtront ici automatiquement.'}</p>`}</section>`);
    }
    $('#ad-list', p).innerHTML = out.join('') || `<div class="empty"><h3>Aucune archive</h3><p>${staff ? 'Aucun client n’a encore de document.' : 'Vos archives apparaissent dès que vous représentez une entreprise ou établissez un acte en votre nom.'}</p></div>`;
    $$('[data-hist]', p).forEach(b => b.onclick = () => historyModal(data.groups.flatMap(g => g.docs).find(d => d.id === +b.dataset.hist)).catch(e => toast(e.message, 'error')));
    $$('[data-attach]', p).forEach(b => b.onclick = async () => {
      const doc = data.groups.flatMap(g => g.docs).find(d => String(d.id) === b.dataset.attach);
      const { attachCaseModal } = await import('./case-pick.mjs');
      const r = await attachCaseModal({ title: `${doc.title} · ${doc.ref}`, current: doc.case_number || doc.owner || '', clients: !!doc.letter_id, links: doc.letter_id ? (doc.links || []) : null, url: doc.letter_id ? `/lawyer/letters/${doc.letter_id}/case` : `/contracts/${doc.id}/case` });
      if (r?.ok) { data = await api(`/doc-archives${staff ? '' : '?scope=mine'}`); draw(); }
    });
    $$('[data-arch]', p).forEach(b => b.onclick = async () => {
      try {
        await api(b.dataset.letter ? `/lawyer/letters/${b.dataset.letter}/archive` : `/contracts/${b.dataset.arch}/archive`, { method: 'POST', body: { archived: b.dataset.on === '1' } });
        toast(b.dataset.on === '1' ? 'Document archivé : il reste consultable avec « Afficher les archivés ».' : 'Document remis dans la liste active.');
        data = await api(`/doc-archives${staff ? '' : '?scope=mine'}`); draw();
      } catch (e) { toast(e.message, 'error'); }
    });
  };
  shell(); draw();
}
