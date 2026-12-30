// Jurisprudence de la Cour de District : situer la sanction probable d'un client d'après les jugements
// déjà rendus pour les mêmes infractions (comme les juges qui s'appuient sur les affaires comparables).
import { api, $, $$, esc, toast, modal, confirmModal, dollars, fmtDate } from './app.mjs';

const key = c => `${c.code || 'CP'} ${c.article}`;
const TO_YEARS = { ans: 1, mois: 1 / 12, jours: 1 / 365, heures: 1 / 8760, minutes: 1 / 525600 };
const years = p => (p && p.value != null ? p.value * (TO_YEARS[p.unit] ?? 1) : null);
const fmtYears = y => {
  if (y == null) return '—';
  if (y >= 1 || y === 0) { const v = Math.round(y * 10) / 10; return `${String(v).replace('.', ',')} an${v > 1 ? 's' : ''}`; }
  const m = Math.round(y * 12 * 10) / 10; return `${String(m).replace('.', ',')} mois`;
};
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const range = (vals, fmt) => {
  if (!vals.length) return '<span class="muted">non publiée</span>';
  const mn = Math.min(...vals), mx = Math.max(...vals), md = median(vals);
  return mn === mx ? `<b>${fmt(mn)}</b>` : `<b>${fmt(md)}</b> <span class="muted">(médiane) · de ${fmt(mn)} à ${fmt(mx)}</span>`;
};
const prisonText = p => (p ? `${String(p.value).replace('.', ',')} ${p.unit}` : null);

export async function jurisprudencePanel(p, me) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  let data;
  try { data = await api('/lawyer/jurisprudence'); } catch (e) { p.innerHTML = `<div class="empty"><h3>Jurisprudence indisponible</h3><p>${esc(e.message)}</p></div>`; return; }
  const { procedures, verdicts, units } = data;
  let items = data.items;

  // Infractions connues (avec leur libellé le plus fréquent et le nombre de décisions)
  const catalog = () => {
    const m = new Map();
    for (const j of items) for (const c of j.charges) {
      const k = key(c), e = m.get(k) || { k, code: c.code || 'CP', article: c.article, labels: new Map(), n: 0 };
      e.n++; if (c.label) e.labels.set(c.label, (e.labels.get(c.label) || 0) + 1); m.set(k, e);
    }
    return [...m.values()].map(e => ({ ...e, label: [...e.labels.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '' }))
      .sort((a, b) => a.article.localeCompare(b.article, 'fr', { numeric: true }));
  };
  let picked = new Set(), proc = '', q = '', listQ = '', listProc = '';

  p.innerHTML = `<div class="page-head"><div><h2>Jurisprudence — Cour de District</h2>
      <p class="muted" style="margin:4px 0 0">Les jugements publiés par le Département de la Justice, pour situer la sanction probable de votre client d’après les affaires comparables.</p></div>
      <button class="btn btn-ghost" id="jp-add">Ajouter un jugement</button></div>
    <div class="card jp-est">
      <h3 style="margin-top:0">Estimer une sanction</h3>
      <p class="muted" style="margin-top:0">Choisissez les infractions reprochées à votre client. Le site cherche les jugements rendus pour les mêmes infractions et en tire une fourchette.</p>
      <div class="jp-pick">
        <input class="input" id="jp-q" placeholder="Chercher une infraction (article ou libellé : 310-1, fuite, arme…)" autocomplete="off">
        <select class="input" id="jp-proc" aria-label="Procédure"><option value="">Toutes les procédures</option>${Object.entries(procedures).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
      </div>
      <div class="jp-chips" id="jp-chips"></div>
      <div id="jp-result"></div>
    </div>
    <div class="card">
      <div class="card-head"><h3 style="margin:0">Toutes les décisions <span class="muted" id="jp-count"></span></h3>
        <div class="jp-pick" style="margin:0"><input class="input" id="jp-lq" placeholder="Chercher (prévenu, juge, DOJ-…, article)"><select class="input" id="jp-lproc" aria-label="Procédure"><option value="">Toutes les procédures</option>${Object.entries(procedures).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div></div>
      <div id="jp-list"></div>
    </div>`;

  const drawChips = () => {
    const cat = catalog(), ql = q.toLowerCase();
    const shown = cat.filter(c => picked.has(c.k) || !ql || `${c.k} ${c.label}`.toLowerCase().includes(ql));
    $('#jp-chips', p).innerHTML = shown.length ? shown.map(c => `<button type="button" class="jp-chip${picked.has(c.k) ? ' on' : ''}" data-ck="${esc(c.k)}" aria-pressed="${picked.has(c.k)}">${picked.has(c.k) ? '✔ ' : ''}<b>${esc(c.k)}</b>${c.label ? ` · ${esc(c.label)}` : ''} <span class="muted">(${c.n})</span></button>`).join('')
      : `<p class="muted">${cat.length ? 'Aucune infraction ne correspond à la recherche.' : 'Aucun jugement dans la base pour le moment.'}</p>`;
  };

  const card = (j, tag = '') => `<article class="jp-item">
      <div class="jp-top"><div><b>${esc(j.ref)}</b> <span class="muted">· ${fmtDate(j.date)} · ${esc(j.procedure_label || procedures[j.procedure] || '')}</span>${tag}</div>
        <span class="pill s-${j.verdict === 'relaxe' ? 'cloture' : j.verdict === 'partiel' ? 'attribue' : 'refuse'}">${esc(verdicts[j.verdict] || j.verdict)}</span></div>
      <p class="jp-charges">${j.charges.map(c => `<span class="jp-art${picked.has(key(c)) ? ' hit' : ''}">${esc(key(c))}${c.label ? ` · ${esc(c.label)}` : ''}</span>`).join(' ')}</p>
      <p class="jp-sentence">${j.fine != null ? `Amende : <b>${dollars(j.fine)}</b>` : 'Amende : <span class="muted">aucune / non publiée</span>'} · ${j.prison ? `Détention : <b>${esc(prisonText(j.prison))}</b>` : 'Détention : <span class="muted">aucune / non publiée</span>'}${j.other ? ` · ${esc(j.other)}` : ''}</p>
      <p class="muted jp-meta">${j.defendant ? `Prévenu : ${esc(j.defendant)} · ` : ''}${j.judge ? `Juge : ${esc(j.judge)} · ` : ''}${j.appeal_until ? `recours jusqu’au ${fmtDate(j.appeal_until)} · ` : ''}${j.source === 'veille' ? 'relevé par la veille LégiFrat' : `ajouté par ${esc(j.added_by || 'un avocat')}`}${j.case_number ? ` · dossier ${esc(j.case_number)}` : ''}${j.url ? ` · <a href="${esc(j.url)}" target="_blank" rel="noopener">source</a>` : ''}</p>
      ${j.motifs ? `<details><summary>Motifs</summary><p>${esc(j.motifs)}</p></details>` : ''}
      ${j.editable ? `<div class="jp-actions"><button class="btn btn-ghost btn-sm" data-jedit="${j.mid}">Modifier</button><button class="btn btn-quiet btn-sm" data-jdel="${j.mid}">Supprimer</button></div>` : ''}
    </article>`;

  const stats = (list, label, hint) => {
    if (!list.length) return '';
    const cond = list.filter(j => j.verdict !== 'relaxe');
    const fines = cond.map(j => j.fine).filter(v => v != null), pris = cond.map(j => years(j.prison)).filter(v => v != null);
    const relax = list.filter(j => j.verdict === 'relaxe').length;
    return `<div class="jp-stat"><h4>${label} <span class="muted">— ${list.length} décision${list.length > 1 ? 's' : ''}</span></h4><p class="muted" style="margin:0 0 6px">${hint}</p>
      <dl><dt>Amende</dt><dd>${range(fines, dollars)}</dd><dt>Détention</dt><dd>${range(pris, fmtYears)}</dd>${relax ? `<dt>Relaxes</dt><dd><b>${relax}</b> sur ${list.length}</dd>` : ''}</dl></div>`;
  };

  const drawResult = () => {
    const box = $('#jp-result', p);
    if (!picked.size) { box.innerHTML = '<p class="muted" style="margin:10px 0 0">Sélectionnez au moins une infraction.</p>'; return; }
    const pool = items.filter(j => !proc || j.procedure === proc);
    const sel = [...picked];
    const has = j => new Set(j.charges.map(key));
    const same = [], more = [], part = [];
    for (const j of pool) {
      const h = has(j), n = sel.filter(k => h.has(k)).length;
      if (n === sel.length && h.size === sel.length) same.push(j); else if (n === sel.length) more.push(j); else if (n) part.push(j);
    }
    const per = sel.map(k => { const l = pool.filter(j => has(j).has(k) && j.verdict !== 'relaxe'); const f = l.map(j => j.fine).filter(v => v != null), y = l.map(j => years(j.prison)).filter(v => v != null);
      return `<li><b>${esc(k)}</b> <span class="muted">(${l.length} condamnation${l.length > 1 ? 's' : ''})</span> — amende ${range(f, dollars)} · détention ${range(y, fmtYears)}</li>`; }).join('');
    const total = same.length + more.length + part.length;
    const first = same.length ? same : more;
    box.innerHTML = `<div class="jp-res">
      ${total ? '' : `<div class="empty" style="padding:16px"><h3>Aucun jugement comparable</h3><p>Aucune décision${proc ? ' dans cette procédure' : ''} ne porte sur ces infractions. Ajoutez les jugements que vous connaissez avec « Ajouter un jugement ».</p></div>`}
      ${stats(same, 'Mêmes infractions', 'Décisions portant exactement sur ces infractions : le repère le plus fiable.')}
      ${stats(more, 'Ces infractions et d’autres en plus', 'Le prévenu était poursuivi pour plus de faits : la peine est plutôt un plafond pour votre client.')}
      ${!same.length && !more.length ? stats(part, 'Au moins une de ces infractions', 'Rapprochement partiel : à manier avec prudence.') : ''}
      ${sel.length > 1 && total ? `<div class="jp-stat"><h4>Infraction par infraction</h4><ul class="list-plain jp-per">${per}</ul></div>` : ''}
      ${total ? `<p class="cf-warn jp-warn">Repère, pas une prédiction : ${total < 5 ? `<b>seulement ${total} décision${total > 1 ? 's' : ''}</b> comparable${total > 1 ? 's' : ''}, ` : ''}les motifs ne sont souvent pas publiés, la peine dépend aussi des antécédents, de l’attitude du prévenu et du juge, et un plaider-coupable n’est pas comparable à une audience. Aucun texte de LégiFrat consulté n’oblige le juge à suivre les décisions passées. Vérifiez toujours la peine encourue dans le Code pénal.</p>` : ''}
      ${total ? `<h4 style="margin:18px 0 6px">Décisions retenues</h4>${[...same.map(j => card(j, ' <span class="pill s-cloture">mêmes infractions</span>')), ...more.map(j => card(j, ' <span class="pill s-attribue">+ autres infractions</span>')), ...((!same.length && !more.length) ? part.map(j => card(j, ' <span class="pill s-attente">partiel</span>')) : [])].join('')}` : ''}
      ${first.length ? '' : ''}</div>`;
  };

  const drawList = () => {
    const ql = listQ.toLowerCase();
    const shown = items.filter(j => (!listProc || j.procedure === listProc) && (!ql || `${j.ref} ${j.defendant || ''} ${j.judge || ''} ${j.charges.map(c => `${key(c)} ${c.label || ''}`).join(' ')} ${j.other || ''}`.toLowerCase().includes(ql)));
    $('#jp-count', p).textContent = `(${shown.length}${shown.length !== items.length ? ` sur ${items.length}` : ''})`;
    $('#jp-list', p).innerHTML = shown.map(j => card(j)).join('') || `<div class="empty"><h3>${items.length ? 'Aucune décision ne correspond' : 'Base vide pour le moment'}</h3><p>${items.length ? 'Changez la recherche.' : 'La veille LégiFrat ajoute chaque matin les jugements publiés par la Cour de District. Vous pouvez aussi ajouter un jugement à la main.'}</p></div>`;
  };
  const draw = () => { drawChips(); drawResult(); drawList(); };

  const reload = async () => { items = (await api('/lawyer/jurisprudence')).items; draw(); };
  const form = j => modal({ title: j ? `Modifier le jugement ${j.ref}` : 'Ajouter un jugement de la Cour de District', wide: true, confirm: j ? 'Enregistrer' : 'Ajouter',
    body: `<div class="grid-2">
        <div class="field"><label for="jf-ref">Référence</label><input class="input" id="jf-ref" name="ref" placeholder="DOJ-1234" value="${esc(j?.ref || '')}" required></div>
        <div class="field"><label for="jf-date">Date du jugement</label><input class="input" type="date" id="jf-date" name="date" value="${esc(j?.date || new Date().toISOString().slice(0, 10))}" required></div>
        <div class="field"><label for="jf-proc">Procédure</label><select class="input" id="jf-proc" name="procedure">${Object.entries(procedures).map(([k, l]) => `<option value="${k}"${(j?.procedure || 'audience') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="jf-ver">Verdict</label><select class="input" id="jf-ver" name="verdict">${Object.entries(verdicts).map(([k, l]) => `<option value="${k}"${(j?.verdict || 'condamnation') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label for="jf-judge">Juge (facultatif)</label><input class="input" id="jf-judge" name="judge" value="${esc(j?.judge || '')}"></div>
        <div class="field"><label for="jf-def">Prévenu (facultatif)</label><input class="input" id="jf-def" name="defendant" value="${esc(j?.defendant || '')}"></div>
      </div>
      <div class="field"><label for="jf-ch">Infractions retenues — une par ligne</label><textarea class="input" id="jf-ch" name="charges" rows="4" placeholder="CP 310-1 — Refus d'obtempérer&#10;CP 310-6 — Délit de fuite" required>${esc((j?.charges || []).map(c => `${key(c)}${c.label ? ` — ${c.label}` : ''}`).join('\n'))}</textarea>
        <p class="hint">Code (CP si vous ne l’indiquez pas), numéro d’article, puis le libellé.</p></div>
      <div class="grid-2">
        <div class="field"><label for="jf-fine">Amende ($)</label><input class="input" id="jf-fine" name="fine" data-money inputmode="numeric" placeholder="Vide = aucune" value="${j?.fine != null ? esc(String(j.fine).replace(/\B(?=(\d{3})+(?!\d))/g, '.')) : ''}"></div>
        <div class="field"><label for="jf-pv">Détention</label><div style="display:flex;gap:8px"><input class="input" id="jf-pv" name="prison_value" inputmode="decimal" placeholder="Vide = aucune" value="${j?.prison ? esc(String(j.prison.value)) : ''}"><select class="input" name="prison_unit" aria-label="Unité" style="max-width:120px">${units.map(u => `<option${(j?.prison?.unit || 'ans') === u ? ' selected' : ''}>${u}</option>`).join('')}</select></div></div>
        <div class="field"><label for="jf-app">Recours possible jusqu’au (facultatif)</label><input class="input" type="date" id="jf-app" name="appeal_until" value="${esc(j?.appeal_until || '')}"></div>
        <div class="field"><label for="jf-case">Notre dossier (facultatif)</label><input class="input" id="jf-case" name="case_number" placeholder="AC-2026-0001" value="${esc(j?.case_number || '')}"></div>
      </div>
      <div class="field"><label for="jf-oth">Autres peines ou mesures (facultatif)</label><input class="input" id="jf-oth" name="other" placeholder="Ex. : retrait de permis, confiscation de l’arme" value="${esc(j?.other || '')}"></div>
      <div class="field"><label for="jf-mot">Motifs (facultatif)</label><textarea class="input" id="jf-mot" name="motifs" rows="3">${esc(j?.motifs || '')}</textarea></div>
      <div class="field"><label for="jf-url">Lien de la décision (facultatif)</label><input class="input" id="jf-url" name="url" placeholder="https://www.doj-fratworld.rh-web.fr/jugements" value="${esc(j?.url || '')}"></div>`,
    onSubmit: d => api(j ? `/lawyer/jurisprudence/${j.mid}` : '/lawyer/jurisprudence', { method: j ? 'PUT' : 'POST', body: d }) });

  $('#jp-add', p).onclick = async () => { if (await form(null)) { toast('Jugement ajouté à la base.'); reload(); } };
  $('#jp-q', p).oninput = e => { q = e.target.value.trim(); drawChips(); };
  $('#jp-proc', p).onchange = e => { proc = e.target.value; drawResult(); };
  $('#jp-lq', p).oninput = e => { listQ = e.target.value.trim(); drawList(); };
  $('#jp-lproc', p).onchange = e => { listProc = e.target.value; drawList(); };
  $('#jp-chips', p).addEventListener('click', e => {
    const b = e.target.closest('[data-ck]'); if (!b) return;
    picked.has(b.dataset.ck) ? picked.delete(b.dataset.ck) : picked.add(b.dataset.ck); draw();
  });
  p.addEventListener('click', async e => {
    const ed = e.target.closest('[data-jedit]'), del = e.target.closest('[data-jdel]');
    if (ed) { const j = items.find(x => String(x.mid) === ed.dataset.jedit); if (j && await form(j)) { toast('Jugement modifié.'); reload(); } }
    if (del) {
      const j = items.find(x => String(x.mid) === del.dataset.jdel);
      if (j && await confirmModal(`Supprimer le jugement ${j.ref} ?`, 'Il ne servira plus aux estimations.', { confirm: 'Supprimer', danger: true })) {
        try { await api(`/lawyer/jurisprudence/${j.mid}`, { method: 'DELETE' }); toast('Jugement supprimé.'); reload(); } catch (err) { toast(err.message, 'error'); }
      }
    }
  });
  draw();
}
