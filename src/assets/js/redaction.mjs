// Rédaction libre (espace avocat) : courrier, mise en demeure, note, conclusions… composés section par section
// (un titre + un détail). Hors catalogue des modules : pas de prix ni de signature des parties, seulement un PDF
// aux couleurs du cabinet, signé par l'avocat. Le brouillon en cours est gardé dans le navigateur à chaque frappe.
import { api, $, $$, esc, toast, confirmModal, fmtDateTime, ymd } from './app.mjs';

const LOCAL = 'redaction_draft';
// Plans de départ : seulement des titres de sections, l'avocat écrit tout le reste
const PLANS = {
  vierge: { label: 'Document vierge', kind: 'Courrier', sections: [''] },
  courrier: { label: 'Courrier', kind: 'Courrier', sections: ['Contexte', 'Notre demande'] },
  demeure: { label: 'Mise en demeure', kind: 'Mise en demeure', sections: ['Les faits', 'Vos obligations', 'Nos demandes', 'À défaut de réponse'] },
  conclusions: { label: 'Conclusions', kind: 'Conclusions', sections: ['Faits et procédure', 'Discussion', 'Par ces motifs'] },
  note: { label: 'Note interne', kind: 'Note', sections: ['Contexte', 'Analyse', 'Risques', 'Recommandation'] },
  attestation: { label: 'Attestation', kind: 'Attestation', sections: ['Attestation'] }
};
const blank = (me, plan = 'vierge') => ({ id: null, ref: null, kind: PLANS[plan].kind, title: '', object: '', recipient: '', place: 'Los Santos', date: ymd(new Date()), case_number: '',
  intro: '', sections: PLANS[plan].sections.map(title => ({ title, text: '' })), closing: '', signer: me.rp_name || me.name || '', signer_title: 'Avocat' });
const payload = d => ({ kind: d.kind, title: d.title, object: d.object, recipient: d.recipient, place: d.place, date: d.date, case_number: d.case_number,
  intro: d.intro, sections: d.sections, closing: d.closing, signer: d.signer, signer_title: d.signer_title, ref: d.ref || undefined });

async function pdfBlob(path, body) {
  const res = await fetch('/api' + path, { method: body ? 'POST' : 'GET', credentials: 'same-origin',
    headers: { 'x-requested-with': 'avocat-conseil', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) { let m = 'Impossible de générer le PDF.'; try { m = (await res.json()).error || m; } catch { /* PDF attendu */ } throw new Error(m); }
  return res.blob();
}
const openBlob = (blob, win) => { const u = URL.createObjectURL(blob); if (win) win.location.href = u; else window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); };
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'document'}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };

export async function redactionPanel(p, me) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  let { letters, kinds } = await api('/lawyer/letters');
  let d = null, dirty = false;

  const list = () => {
    d = null;
    let saved = null; try { saved = JSON.parse(localStorage.getItem(LOCAL) || 'null'); } catch { /* brouillon illisible */ }
    p.innerHTML = `<div class="rl">
      <p class="muted" style="margin-top:0;max-width:72ch">Rédigez librement n’importe quel document du cabinet : chaque section a un <b>titre</b> et un <b>détail</b>. Ces documents ne passent pas par les modules : pas de prix, pas de signature des parties, seulement un PDF aux couleurs du cabinet signé par vous.</p>
      ${saved ? `<div class="rl-restore"><span>Un brouillon non enregistré vous attend : <b>${esc(saved.title || 'sans titre')}</b>.</span><span style="display:flex;gap:6px"><button class="btn btn-sm" data-restore>Reprendre</button><button class="btn btn-quiet btn-sm" data-forget>Effacer</button></span></div>` : ''}
      <div class="rl-new"><span class="label">Nouveau document</span><div class="rl-plans">${Object.entries(PLANS).map(([k, v]) => `<button class="btn btn-ghost btn-sm" data-plan="${k}">${esc(v.label)}</button>`).join('')}</div></div>
      <h2 style="font-size:1.4rem;margin:28px 0 12px">Mes documents</h2>
      ${letters.length ? `<div class="table-wrap"><table class="data stack"><thead><tr><th>Document</th><th>Destinataire</th><th>Modifié</th><th></th></tr></thead><tbody>${letters.map(l => `<tr>
        <td data-label="Document"><b>${esc(l.title)}</b><br><span class="muted" style="font-size:.82rem">${esc(l.kind)} · ${esc(l.ref)}${l.case_number ? ` · ${esc(l.case_number)}` : ''}${!l.mine ? ` · par ${esc(l.author)}` : ''}</span></td>
        <td data-label="Destinataire">${l.recipient ? esc(l.recipient.split('\n')[0]) : '<span class="muted">—</span>'}</td>
        <td data-label="Modifié">${fmtDateTime(l.updated_at || l.created_at)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-sm" data-open="${l.id}">Ouvrir</button><button class="btn btn-ghost btn-sm" data-pdf="${l.id}">PDF</button><button class="btn btn-ghost btn-sm" data-copy="${l.id}">Dupliquer</button><button class="btn btn-quiet btn-sm" data-del="${l.id}">Supprimer</button></div></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty"><h3>Aucun document pour le moment</h3><p>Choisissez un plan ci-dessus pour commencer.</p></div>'}</div>`;
    $$('[data-plan]', p).forEach(b => b.onclick = () => edit(blank(me, b.dataset.plan)));
    $('[data-restore]', p)?.addEventListener('click', () => edit(saved, true));
    $('[data-forget]', p)?.addEventListener('click', () => { localStorage.removeItem(LOCAL); list(); });
    const find = id => letters.find(l => String(l.id) === id);
    $$('[data-open]', p).forEach(b => b.onclick = () => edit(structuredClone(find(b.dataset.open))));
    $$('[data-copy]', p).forEach(b => b.onclick = () => { const c = structuredClone(find(b.dataset.copy)); edit({ ...c, id: null, ref: null, title: `${c.title} (copie)`, date: ymd(new Date()) }, true); });
    $$('[data-pdf]', p).forEach(b => b.onclick = async () => { const w = window.open('', '_blank'); try { openBlob(await pdfBlob(`/lawyer/letters/${b.dataset.pdf}/pdf`), w); } catch (e) { w?.close(); toast(e.message, 'error'); } });
    $$('[data-del]', p).forEach(b => b.onclick = async () => {
      const l = find(b.dataset.del);
      if (!await confirmModal('Supprimer ce document ?', `« ${l.title} » (${l.ref}) sera supprimé définitivement.`, { confirm: 'Supprimer', danger: true })) return;
      try { await api(`/lawyer/letters/${l.id}`, { method: 'DELETE' }); letters = letters.filter(x => x !== l); toast('Document supprimé.'); list(); } catch (e) { toast(e.message, 'error'); }
    });
  };

  const keep = () => { dirty = true; try { localStorage.setItem(LOCAL, JSON.stringify(d)); } catch { /* stockage plein ou bloqué */ } };

  const sectionHtml = (s, i, n) => `<div class="rl-sec" data-i="${i}">
      <div class="rl-sec-head"><span class="rl-num">${i + 1}</span>
        <input class="input" data-k="title" maxlength="140" value="${esc(s.title)}" placeholder="Titre de la section (ex. : Les faits)" aria-label="Titre de la section ${i + 1}">
        <span class="rl-tools"><button type="button" class="btn btn-quiet btn-sm" data-up ${i ? '' : 'disabled'} title="Monter">↑</button><button type="button" class="btn btn-quiet btn-sm" data-down ${i < n - 1 ? '' : 'disabled'} title="Descendre">↓</button><button type="button" class="btn btn-quiet btn-sm" data-rm title="Retirer la section">✕</button></span></div>
      <textarea class="input" data-k="text" rows="6" maxlength="6000" placeholder="Détail de la section…" aria-label="Détail de la section ${i + 1}">${esc(s.text)}</textarea></div>`;

  const drawSections = () => {
    const box = $('#rl-secs', p);
    box.innerHTML = d.sections.map((s, i) => sectionHtml(s, i, d.sections.length)).join('');
    $$('.rl-sec', box).forEach(el => {
      const i = Number(el.dataset.i);
      $$('[data-k]', el).forEach(inp => inp.oninput = () => { d.sections[i][inp.dataset.k] = inp.value; keep(); });
      $('[data-up]', el).onclick = () => { [d.sections[i - 1], d.sections[i]] = [d.sections[i], d.sections[i - 1]]; keep(); drawSections(); };
      $('[data-down]', el).onclick = () => { [d.sections[i + 1], d.sections[i]] = [d.sections[i], d.sections[i + 1]]; keep(); drawSections(); };
      $('[data-rm]', el).onclick = async () => {
        const s = d.sections[i];
        if ((s.title || s.text) && !await confirmModal('Retirer cette section ?', `La section « ${s.title || `n° ${i + 1}`} » et son texte seront retirés.`, { confirm: 'Retirer', danger: true })) return;
        d.sections.splice(i, 1); if (!d.sections.length) d.sections.push({ title: '', text: '' }); keep(); drawSections();
      };
    });
  };

  const edit = (doc, restored = false) => {
    d = { ...blank(me), ...doc, sections: (doc.sections?.length ? doc.sections : [{ title: '', text: '' }]).map(s => ({ title: s.title || '', text: s.text || '' })) };
    dirty = restored;
    const F = (k, label, html) => `<div class="field"><label for="rl-${k}">${label}</label>${html}</div>`;
    const I = (k, o = '') => `<input class="input" id="rl-${k}" data-f="${k}" value="${esc(d[k])}" ${o}>`;
    const A = (k, rows, o = '') => `<textarea class="input" id="rl-${k}" data-f="${k}" rows="${rows}" ${o}>${esc(d[k])}</textarea>`;
    p.innerHTML = `<div class="rl rl-edit">
      <div class="rl-bar"><button class="btn btn-quiet btn-sm" data-back>← Mes documents</button><span class="muted" id="rl-state">${d.ref ? `${esc(d.ref)}` : 'Nouveau document'}</span>
        <span class="rl-actions"><button class="btn btn-ghost btn-sm" data-preview>Aperçu PDF</button><button class="btn btn-ghost btn-sm" data-dl>Télécharger</button><button class="btn btn-sm" data-save>Enregistrer</button></span></div>
      <div class="card"><div class="form" style="gap:16px">
        <div class="form-row">${F('kind', 'Nature du document', `<select class="input" id="rl-kind" data-f="kind">${kinds.map(k => `<option ${k === d.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>`)}
          ${F('title', 'Titre du document', I('title', 'maxlength="140" required placeholder="Ex. : Mise en demeure de payer"'))}</div>
        ${F('object', 'Objet (facultatif)', I('object', 'maxlength="300" placeholder="Ex. : Paiement du salaire et remise du solde de tout compte"'))}
        <div class="form-row">${F('recipient', 'Destinataire (facultatif)', A('recipient', 3, 'maxlength="600" placeholder="LTD SANDY SHORES&#10;À l’attention de M. Juanito Gonzales"'))}
          <div class="form" style="gap:16px"><div class="form-row" style="gap:12px">${F('place', 'Fait à', I('place', 'maxlength="80"'))}${F('date', 'Le', I('date', 'type="date" required'))}</div>
          ${F('case_number', 'Dossier (facultatif)', I('case_number', 'maxlength="30" placeholder="AC-2026-…"'))}</div></div>
        ${F('intro', 'Introduction (facultatif)', A('intro', 3, 'maxlength="4000" placeholder="Monsieur le Directeur,&#10;Nous intervenons en qualité de conseil de…"'))}
      </div></div>
      <h2 style="font-size:1.3rem;margin:26px 0 6px">Sections</h2>
      <p class="hint" style="margin:0 0 12px">Dans un détail : une ligne qui commence par « - » devient une puce ; une ligne entre ** ** est mise en gras. Un titre vide donne un simple paragraphe.</p>
      <div id="rl-secs"></div>
      <button class="btn btn-ghost" data-add style="margin-top:4px">+ Ajouter une section</button>
      <div class="card" style="margin-top:22px"><div class="form" style="gap:16px">
        ${F('closing', 'Formule de fin (facultatif)', A('closing', 2, 'maxlength="2000" placeholder="Nous vous prions d’agréer, Monsieur, l’expression de nos salutations distinguées."'))}
        <div class="form-row">${F('signer', 'Signataire', I('signer', 'maxlength="80"'))}${F('signer_title', 'Qualité', I('signer_title', 'maxlength="80"'))}</div>
      </div></div>
      <div class="rl-bar rl-bar-end"><button class="btn btn-ghost" data-preview>Aperçu PDF</button><button class="btn" data-save>Enregistrer</button></div></div>`;
    $$('[data-f]', p).forEach(inp => { inp.oninput = inp.onchange = () => { d[inp.dataset.f] = inp.value; keep(); }; });
    drawSections();
    p.scrollIntoView({ block: 'start' });
    if (restored) keep();
    $('[data-add]', p).onclick = () => { d.sections.push({ title: '', text: '' }); keep(); drawSections(); $$('.rl-sec [data-k="title"]', p).at(-1)?.focus(); };
    $('[data-back]', p).onclick = async () => {
      if (dirty && !await confirmModal('Quitter sans enregistrer ?', 'Vos modifications restent gardées dans ce navigateur : vous pourrez les reprendre depuis la liste.', { confirm: 'Quitter' })) return;
      list();
    };
    $$('[data-preview]', p).forEach(b => b.onclick = async () => { const w = window.open('', '_blank'); try { openBlob(await pdfBlob('/lawyer/letters/preview', payload(d)), w); } catch (e) { w?.close(); toast(e.message, 'error'); } });
    $('[data-dl]', p).onclick = async () => { try { download(await pdfBlob('/lawyer/letters/preview', payload(d)), `${d.ref ? `${d.ref} ` : ''}${d.title || 'document'}`); } catch (e) { toast(e.message, 'error'); } };
    $$('[data-save]', p).forEach(b => b.onclick = async () => {
      b.disabled = true;
      try {
        const { letter } = await api(d.id ? `/lawyer/letters/${d.id}` : '/lawyer/letters', { method: d.id ? 'PUT' : 'POST', body: payload(d) });
        letters = [letter, ...letters.filter(l => l.id !== letter.id)];
        d.id = letter.id; d.ref = letter.ref; dirty = false; localStorage.removeItem(LOCAL);
        $('#rl-state', p).textContent = `${letter.ref} · enregistré`;
        toast(`Document enregistré (${letter.ref}).`);
      } catch (e) { toast(e.message, 'error'); } finally { b.disabled = false; }
    });
  };

  list();
}
