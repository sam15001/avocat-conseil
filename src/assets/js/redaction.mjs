// Rédaction libre (espace avocat) : courrier, mise en demeure, note, conclusions… composés section par section
// (un titre + un détail). Hors catalogue des modules : pas de prix ni de signature des parties, seulement un PDF
// aux couleurs du cabinet, signé par l'avocat. Le brouillon en cours est gardé dans le navigateur à chaque frappe.
import { api, $, $$, esc, toast, confirmModal, modal, fmtDateTime, fmtSize, ymd, dropzone, uploadTo, ICON_DOC } from './app.mjs';

const LOCAL = 'redaction_draft';
// Plans de départ : seulement des titres de sections, l'avocat écrit tout le reste
const PLANS = {
  vierge: { label: 'Document vierge', kind: 'Courrier', sections: [''] },
  courrier: { label: 'Courrier', kind: 'Courrier', sections: ['Contexte', 'Notre demande'] },
  demeure: { label: 'Mise en demeure', kind: 'Mise en demeure', sections: ['Les faits', 'Vos obligations', 'Nos demandes', 'À défaut de réponse'] },
  conclusions: { label: 'Conclusions', kind: 'Conclusions', sections: ['Faits et procédure', 'Discussion', 'Par ces motifs'] },
  note: { label: 'Note interne', kind: 'Note', sections: ['Contexte', 'Analyse', 'Risques', 'Recommandation'] },
  attestation: { label: 'Attestation', kind: 'Attestation', sections: ['Attestation'] },
  contrat: { label: 'Contrat / convention', kind: 'Contrat', sections: ['Entre les soussignés', 'Article 1 — Objet', 'Article 2 — Obligations des parties', 'Article 3 — Prix et paiement', 'Article 4 — Durée', 'Article 5 — Fin du contrat', 'Article 6 — Litiges', 'Signatures'] },
  // Modèle prérempli, à adapter : un groupe d'entreprises organisé par convention (pas de parts sociales sur FratWorld)
  groupe: { label: 'Convention de groupe', kind: 'Convention', title: 'Convention de groupe — [Nom du groupe]', sections: [
    ['Entre les soussignés', '[Tête de groupe], entreprise enregistrée auprès de l’État, dont le siège est situé [adresse], représentée par [nom], [fonction], ci-après « la Tête de groupe » ;\n\nET\n\n[Société membre], entreprise enregistrée auprès de l’État, dont le siège est situé [adresse], représentée par [nom du patron], dirigeant enregistré, ci-après « la Société membre ».'],
    ['Préambule', 'Aucun texte en vigueur ne régit les groupes de sociétés et il n’existe pas de parts sociales : le groupe est organisé par la présente convention, sans transfert de propriété. La Société membre reste une personne morale distincte ; son dirigeant enregistré répond seul de ses obligations fiscales (CGI, art. 110-3).'],
    ['Article 1 — Objet', 'La présente convention fait entrer la Société membre dans le [Nom du groupe] et fixe : les orientations communes, les décisions propres à la Société membre, les services communs, les concours financiers, l’image de marque et la sortie du groupe.'],
    ['Article 2 — Direction stratégique', 'La Tête de groupe fixe les orientations du groupe, uniquement sur :\n- le nom, le logo et l’image du groupe ;\n- les partenariats engageant le groupe ou plusieurs sociétés membres ;\n- la communication commune ;\n- l’entrée ou la sortie d’une société du groupe.\nElle consulte la Société membre avant toute orientation qui la concerne (avis sous 48 heures). Aucune orientation n’impose une dépense sans accord écrit de la Société membre.'],
    ['Article 3 — Autonomie de gestion', 'Les décisions internes de la Société membre ne sont pas modifiées : recrutement, contrats de travail, rémunérations, prix, horaires, achats, contrats propres, règlement intérieur et statuts relèvent de sa seule décision.'],
    ['Article 4 — Services communs', 'La Tête de groupe peut proposer : partenariats, communication et promotion commune, mise en relation entre sociétés du groupe. Chaque service est rendu [gratuitement / contre une redevance de [montant] $ par semaine]. La Société membre peut refuser un service.'],
    ['Article 5 — Concours financiers', 'Une société du groupe peut accorder un concours financier à une autre : décidé par écrit, avec son montant, son objet et s’il est remboursable (avance de trésorerie, date de remboursement) ou définitif (aide). Il est inscrit au registre des recettes et des dépenses des deux sociétés (CGI, art. 220-3). Aucune société ne répond des dettes d’une autre.'],
    ['Article 6 — Image de marque', 'La Société membre utilise le nom et le logo du groupe selon la charte fournie par la Tête de groupe et conserve son propre nom. À la sortie du groupe, elle cesse tout usage de la marque sous 7 jours.'],
    ['Article 7 — Comptabilité propre', 'Chaque société tient son propre registre, ses relevés bancaires et ses déclarations (CGI, art. 220-3 et 220-5). Aucune caisse commune. L’enveloppe des salaires est calculée sur le bénéfice de chaque société (CGI, art. 220-4).'],
    ['Article 8 — Confidentialité', 'Les Parties gardent confidentielles les informations reçues dans le cadre du groupe, pendant la convention et 30 jours après sa fin.'],
    ['Article 9 — Durée et sortie', 'Durée indéterminée. Chaque Partie peut y mettre fin par écrit avec un préavis de 7 jours ; les avances remboursables en cours sont remboursées ou font l’objet d’un échéancier écrit.'],
    ['Article 10 — Litiges', 'Recherche d’une solution amiable pendant 7 jours, puis juridiction compétente de San Andreas.'],
    ['Signatures', 'Pour la Tête de groupe : [nom, fonction] — Signature :\n\nPour la Société membre : [nom], dirigeant enregistré — Signature :']] }
};
const blank = (me, plan = 'vierge') => ({ id: null, ref: null, kind: PLANS[plan].kind, title: PLANS[plan].title || '', object: '', recipient: '', place: 'Los Santos', date: ymd(new Date()), case_number: '', owner: '',
  intro: '', sections: PLANS[plan].sections.map(x => Array.isArray(x) ? { title: x[0], text: x[1] } : { title: x, text: '' }), closing: '', signer: me.rp_name || me.name || '', signer_title: 'Avocat' });
const payload = d => ({ discord_channel: d.discord_channel || '', discord_user: d.discord_user || '', kind: d.kind, title: d.title, object: d.object, recipient: d.recipient, place: d.place, date: d.date, case_number: d.case_number, owner: d.owner || '', ...(Array.isArray(d.links) ? { links: d.links } : {}),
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
  let { letters, kinds, natures } = await api('/lawyer/letters');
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
        <td data-label="Document"><b>${esc(l.title)}</b><br><span class="muted" style="font-size:.82rem">${esc(l.kind)} · ${esc(l.ref)}${l.case_number ? ` · ${esc(l.case_number)}` : ''}${l.pieces?.length ? ` · ${l.pieces.length} pièce${l.pieces.length > 1 ? 's' : ''}` : ''}${!l.mine ? ` · par ${esc(l.author)}` : ''}</span></td>
        <td data-label="Destinataire">${l.recipient ? esc(l.recipient.split('\n')[0]) : '<span class="muted">—</span>'}</td>
        <td data-label="Modifié">${fmtDateTime(l.updated_at || l.created_at)}</td>
        <td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-sm" data-open="${l.id}">Ouvrir</button><button class="btn btn-ghost btn-sm" data-pdf="${l.id}">PDF</button><button class="btn btn-ghost btn-sm" data-copy="${l.id}">Dupliquer</button><button class="btn btn-quiet btn-sm" data-del="${l.id}">Supprimer</button></div></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty"><h3>Aucun document pour le moment</h3><p>Choisissez un plan ci-dessus pour commencer.</p></div>'}</div>`;
    $$('[data-plan]', p).forEach(b => b.onclick = () => edit(blank(me, b.dataset.plan)));
    $('[data-restore]', p)?.addEventListener('click', () => edit(saved, true));
    $('[data-forget]', p)?.addEventListener('click', () => { localStorage.removeItem(LOCAL); list(); });
    const find = id => letters.find(l => String(l.id) === id);
    $$('[data-open]', p).forEach(b => b.onclick = () => edit(structuredClone(find(b.dataset.open))));
    $$('[data-copy]', p).forEach(b => b.onclick = () => { const c = structuredClone(find(b.dataset.copy)); edit({ ...c, id: null, ref: null, pieces: [], title: `${c.title} (copie)`, date: ymd(new Date()) }, true); });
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

  // Pièces jointes au document : listées à la fin du PDF puis reproduites en annexe
  const refreshPieces = async () => { ({ letters } = await api('/lawyer/letters')); d.pieces = letters.find(l => l.id === d.id)?.pieces || []; drawPieces(); };
  const pieceForm = (x = {}, text = false) => `<div class="form" style="gap:14px">
      <div class="form-row" style="gap:12px"><div class="field"><label for="pm-n">Nature</label><select class="input" id="pm-n" name="nature">${natures.map(n => `<option ${n === x.nature ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
        <div class="field"><label for="pm-d">Date du fait</label><input class="input" type="date" id="pm-d" name="fact_date" value="${esc(x.fact_date || '')}"></div></div>
      <div class="field"><label for="pm-l">Intitulé</label><input class="input" id="pm-l" name="label" maxlength="160" ${text ? 'required' : ''} value="${esc(x.label || '')}" placeholder="Ex. : Témoignage de William Cortez"></div>
      ${text ? '<div class="field"><label for="pm-t">Contenu</label><textarea class="input" id="pm-t" name="text" rows="10" maxlength="20000" required placeholder="Texte du témoignage, lien vers une vidéo, déclaration…"></textarea></div>' : ''}</div>`;
  const drawPieces = () => {
    const box = $('#rl-pcs', p);
    if (!box) return;
    if (!d.id) { box.innerHTML = '<h2 style="font-size:1.3rem;margin:0 0 6px">Pièces jointes</h2><p class="muted" style="margin:0">Enregistrez le document pour pouvoir y joindre des pièces (preuves, captures, témoignages…).</p>'; return; }
    const list = d.pieces || [], base = `/lawyer/letters/${d.id}/pieces`;
    box.innerHTML = `<div class="card-head" style="margin-bottom:8px"><h2 style="font-size:1.3rem;margin:0">Pièces jointes</h2><span class="muted">${list.length} pièce${list.length > 1 ? 's' : ''}</span></div>
      <p class="hint" style="margin:0 0 10px">Elles sont listées à la fin du PDF, puis reproduites en annexe (images PNG/JPG, PDF et textes).</p>
      ${list.length ? `<ul class="list-plain pc-list">${list.map(x => `<li class="pc-item"><span class="pc-num">${x.num}</span>
        <div class="pc-main"><a class="doc-link" href="/api${base}/${x.id}?inline=1" target="_blank" rel="noopener">${ICON_DOC}<span>${esc(x.label || x.filename)}</span></a>
          <span class="muted pc-meta"><span class="pill pill-muted">${esc(x.nature)}</span>${x.fact_date ? ` · fait du ${esc(x.fact_date.split('-').reverse().join('/'))}` : ''} · ${fmtSize(x.size)}${x.label ? ` · ${esc(x.filename)}` : ''}</span></div>
        <span class="pc-tools"><button type="button" class="btn btn-quiet btn-sm" data-pe="${x.id}">Modifier</button><button type="button" class="btn btn-quiet btn-sm" data-pd="${x.id}">Retirer</button></span></li>`).join('')}</ul>` : ''}
      <div class="form-row" style="gap:12px;margin-top:14px"><div class="field"><label for="rp-n">Nature</label><select class="input" id="rp-n">${natures.map(n => `<option>${esc(n)}</option>`).join('')}</select></div>
        <div class="field"><label for="rp-d">Date du fait (facultatif)</label><input class="input" type="date" id="rp-d"></div></div>
      <div class="field" style="margin-top:12px"><label for="rp-l">Intitulé (facultatif)</label><input class="input" id="rp-l" maxlength="160" placeholder="Ex. : Contrat de travail CTR-0002"></div>
      <div id="rp-up" style="margin-top:12px"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button type="button" class="btn btn-sm" id="rp-send">Joindre les pièces</button><button type="button" class="btn btn-ghost btn-sm" id="rp-text">Pièce sans fichier (témoignage, lien…)</button></div>`;
    const dz = dropzone($('#rp-up', box));
    $('#rp-send', box).onclick = async e => {
      if (!dz.files.length) return toast('Ajoutez au moins un fichier.', 'error');
      const b = e.currentTarget, label = $('#rp-l', box).value.trim(), meta = { nature: $('#rp-n', box).value, fact_date: $('#rp-d', box).value || null };
      b.disabled = true;
      try { for (const [i, f] of dz.files.entries()) await uploadTo(base, [f], { ...meta, label: label ? (dz.files.length > 1 ? `${label} (${i + 1})` : label) : null }); toast('Pièces jointes.'); await refreshPieces(); }
      catch (err) { toast(err.message, 'error'); b.disabled = false; }
    };
    $('#rp-text', box).onclick = async () => {
      const ok = await modal({ title: 'Pièce sans fichier', confirm: 'Joindre la pièce', wide: true, body: pieceForm({ nature: 'Témoignage' }, true),
        onSubmit: x => api(base, { method: 'POST', body: { nature: x.nature, fact_date: x.fact_date || null, label: x.label, text: x.text } }) });
      if (ok) { toast('Pièce jointe.'); await refreshPieces(); }
    };
    $$('[data-pe]', box).forEach(b => b.onclick = async () => {
      const x = list.find(y => String(y.id) === b.dataset.pe);
      const ok = await modal({ title: `Pièce n° ${x.num}`, confirm: 'Enregistrer', body: pieceForm(x),
        onSubmit: v => api(`${base}/${x.id}`, { method: 'PATCH', body: { nature: v.nature, fact_date: v.fact_date || null, label: v.label } }) });
      if (ok) { toast('Pièce modifiée.'); await refreshPieces(); }
    });
    $$('[data-pd]', box).forEach(b => b.onclick = async () => {
      const x = list.find(y => String(y.id) === b.dataset.pd);
      if (!await confirmModal(`Retirer la pièce n° ${x.num} ?`, `« ${x.label || x.filename} » sera supprimée définitivement.`, { confirm: 'Retirer', danger: true })) return;
      try { await api(`${base}/${x.id}`, { method: 'DELETE' }); toast('Pièce retirée.'); await refreshPieces(); } catch (err) { toast(err.message, 'error'); }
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
          ${F('case_number', 'Rattacher à un ou plusieurs dossiers (facultatif)', '<div id="rl-case-slot"><span class="loader">Chargement des dossiers</span></div>')}</div></div>
        ${F('intro', 'Introduction (facultatif)', A('intro', 3, 'maxlength="4000" placeholder="Monsieur le Directeur,&#10;Nous intervenons en qualité de conseil de…"'))}
      </div></div>
      <h2 style="font-size:1.3rem;margin:26px 0 6px">Sections</h2>
      <p class="hint" style="margin:0 0 12px">Dans un détail : une ligne qui commence par « - » devient une puce ; une ligne entre ** ** est mise en gras. Un titre vide donne un simple paragraphe.</p>
      <div id="rl-secs"></div>
      <button class="btn btn-ghost" data-add style="margin-top:4px">+ Ajouter une section</button>
      <div class="card" id="rl-pcs" style="margin-top:22px"></div>
      <div class="card" style="margin-top:22px"><div class="form" style="gap:16px">
        ${F('closing', 'Formule de fin (facultatif)', A('closing', 2, 'maxlength="2000" placeholder="Nous vous prions d’agréer, Monsieur, l’expression de nos salutations distinguées."'))}
        <div class="form-row">${F('signer', 'Signataire', I('signer', 'maxlength="80"'))}${F('signer_title', 'Qualité', I('signer_title', 'maxlength="80"'))}</div>
      </div></div>
      <div class="card" style="margin-top:22px"><h3 style="margin:0 0 4px">Envoyer sur Discord</h3>
        <p class="hint" style="margin:0 0 12px">Le PDF est publié dans le salon et/ou envoyé en message privé. Laissez vide pour utiliser le salon espace client et le compte Discord du client rattaché.</p>
        <div class="form-row">${F('discord_channel', 'Salon Discord (facultatif)', I('discord_channel', 'maxlength="120" inputmode="numeric" placeholder="ID ou lien du salon"'))}${F('discord_user', 'Identifiant Discord (facultatif)', I('discord_user', 'maxlength="22" inputmode="numeric" placeholder="ID du destinataire, message privé"'))}</div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px"><button class="btn btn-sm" data-send>Envoyer sur Discord</button>${(d.sent || []).length ? `<span class="muted" style="font-size:.85rem">Dernier envoi : ${esc(new Date(d.sent.at(-1).at).toLocaleString('fr-FR'))} par ${esc(d.sent.at(-1).by || '')}</span>` : ''}</div></div>
      <div class="rl-bar rl-bar-end"><button class="btn btn-ghost" data-preview>Aperçu PDF</button><button class="btn" data-save>Enregistrer</button></div></div>`;
    $$('[data-f]', p).forEach(inp => { inp.oninput = inp.onchange = () => { d[inp.dataset.f] = inp.value; keep(); }; });
    // Dossier : liste des dossiers accessibles, avec recherche
    import('./case-pick.mjs').then(async ({ multiCaseField, bindMultiCaseField }) => {
      const slot = $('#rl-case-slot', p); if (!slot) return;
      slot.innerHTML = await multiCaseField(d.links?.length ? d.links : [d.case_number || d.owner || ''].filter(Boolean), { id: 'rl-case_number' });
      bindMultiCaseField(slot, vals => { d.links = vals; const f = vals[0] || ''; if (/^[pc]\d+$/.test(f)) { d.owner = f; d.case_number = ''; } else { d.case_number = f; d.owner = ''; } keep(); });
    });
    drawSections();
    drawPieces();
    p.scrollIntoView({ block: 'start' });
    if (restored) keep();
    $('[data-add]', p).onclick = () => { d.sections.push({ title: '', text: '' }); keep(); drawSections(); $$('.rl-sec [data-k="title"]', p).at(-1)?.focus(); };
    $('[data-back]', p).onclick = async () => {
      if (dirty && !await confirmModal('Quitter sans enregistrer ?', 'Vos modifications restent gardées dans ce navigateur : vous pourrez les reprendre depuis la liste.', { confirm: 'Quitter' })) return;
      list();
    };
    // Enregistre le document ; renvoie false en cas d'erreur
    const save = async () => {
      try {
        const { letter } = await api(d.id ? `/lawyer/letters/${d.id}` : '/lawyer/letters', { method: d.id ? 'PUT' : 'POST', body: payload(d) });
        letters = [letter, ...letters.filter(l => l.id !== letter.id)];
        const first = !d.id;
        d.id = letter.id; d.ref = letter.ref; d.pieces = letter.pieces || []; dirty = false; localStorage.removeItem(LOCAL);
        $('#rl-state', p).textContent = `${letter.ref} · enregistré`;
        if (first) drawPieces();
        return true;
      } catch (e) { toast(e.message, 'error'); return false; }
    };
    // Téléchargement : un document enregistré sort avec ses pièces en annexe (il est enregistré juste avant)
    $('[data-dl]', p).onclick = async e => {
      const b = e.currentTarget; b.disabled = true;
      try {
        if (d.id) { if (!await save()) return; download(await pdfBlob(`/lawyer/letters/${d.id}/pdf`), `${d.ref} ${d.title}`); }
        else download(await pdfBlob('/lawyer/letters/preview', payload(d)), d.title || 'document');
      } catch (err) { toast(err.message, 'error'); } finally { b.disabled = false; }
    };
    // Aperçu : un document enregistré est d'abord mis à jour, pour montrer ses pièces en annexe
    $('[data-send]', p).onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        if ((dirty || !d.id) && !await save()) return;
        const r = await api(`/lawyer/letters/${d.id}/send`, { method: 'POST' });
        const parts = [r.channel && (r.channel.ok ? 'publié dans le salon' : `salon refusé (${r.channel.reason || 'accès'})`), r.member && (r.member.ok ? 'envoyé en message privé' : 'message privé impossible (personne absente du serveur ou MP fermés)')].filter(Boolean);
        toast(`${r.from ? `${r.from} : ` : ''}${parts.join(' · ')}.`, (r.channel && !r.channel.ok) || (r.member && !r.member.ok) ? 'error' : undefined);
      } catch (err) { toast(err.message, 'error'); } finally { btn.disabled = false; }
    };
    $$('[data-preview]', p).forEach(b => b.onclick = async () => {
      const w = window.open('', '_blank');
      try {
        if (d.id) { if (!await save()) return w?.close(); openBlob(await pdfBlob(`/lawyer/letters/${d.id}/pdf`), w); }
        else openBlob(await pdfBlob('/lawyer/letters/preview', payload(d)), w);
      } catch (e) { w?.close(); toast(e.message, 'error'); }
    });
    $$('[data-save]', p).forEach(b => b.onclick = async () => {
      b.disabled = true;
      if (await save()) toast(`Document enregistré (${d.ref}).`);
      b.disabled = false;
    });
  };

  list();
  // Lien direct (Archives, page dossier) : /espace-avocat.html?lettre=<id>#libre ouvre le courrier pour le modifier ou y ajouter des pièces
  { const q = new URLSearchParams(location.search), id = q.get('lettre');
    const wantPieces = q.get('pieces') !== null;
    if (id) { q.delete('lettre'); q.delete('pieces'); history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
      const l = letters.find(x => String(x.id) === id);
      if (l) { edit(structuredClone(l)); setTimeout(() => (wantPieces ? $('#rl-pcs', p) : null)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300); }
      else toast('Ce courrier est introuvable, ou vous n’y avez pas accès (réservé à son auteur, aux avocats du dossier et à la direction).', 'error'); } }
}
