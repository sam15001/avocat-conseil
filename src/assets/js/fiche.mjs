// Fiches de renseignement (client particulier, entreprise et ses dirigeants) : consultation, mise à jour, impression.
import { api, $, $$, esc, toast, modal, fmtDate, fmtDateTime } from './app.mjs';

const tel = p => p ? `<a href="tel:${esc(p.replace(/[^\d+]/g, ''))}">${esc(p)}</a>` : '<span class="muted">—</span>';
const bar = c => `<div class="fiche-done"><div class="fiche-bar"><span style="width:${c.percent}%"></span></div><span>${c.percent === 100 ? 'Fiche complète' : `Fiche complète à ${c.percent} % · à compléter : ${esc(c.missing.join(', '))}`}</span></div>`;
const F = (id, label, name, value, o = {}) => `<div class="field${o.wide ? ' wide' : ''}"><label for="${id}">${label}</label>${o.select
  ? `<select class="input" id="${id}" name="${name}"><option value="">—</option>${o.select.map(x => `<option ${x === value ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`
  : o.area ? `<textarea class="input" id="${id}" name="${name}" rows="3" maxlength="${o.max || 2000}">${esc(value || '')}</textarea>`
  : `<input class="input" id="${id}" name="${name}" type="${o.type || 'text'}" ${o.type === 'tel' ? 'inputmode="tel"' : ''} maxlength="${o.max || 120}" value="${esc(value || '')}" placeholder="${esc(o.ph || '')}">`}</div>`;

// Impression : feuille sobre au nom du cabinet, « confidentiel »
function printSheet(title, subtitle, sections) {
  const w = window.open('', '_blank');
  if (!w) return toast('Autorisez les fenêtres pour imprimer la fiche.', 'error');
  w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font:14px/1.5 Georgia,serif;color:#1d1a16;margin:40px auto;max-width:760px;padding:0 24px}
    header{border-bottom:2px solid #8a6a3b;padding-bottom:12px;margin-bottom:22px;display:flex;justify-content:space-between;align-items:flex-end}
    header b{font-size:1.05rem;letter-spacing:.12em}header small{color:#6b6255}
    h1{font-size:1.35rem;margin:0 0 4px;letter-spacing:.04em}h2{font-size:.82rem;letter-spacing:.16em;text-transform:uppercase;color:#8a6a3b;margin:24px 0 8px;border-bottom:1px solid #d9cfbf;padding-bottom:4px}
    table{width:100%;border-collapse:collapse}td{padding:5px 8px;border-bottom:1px solid #eee6d9;vertical-align:top}td:first-child{width:36%;color:#6b6255}
    th{text-align:left;font-size:.78rem;color:#6b6255;padding:5px 8px;border-bottom:1px solid #d9cfbf}
    footer{margin-top:34px;font-size:.78rem;color:#6b6255;border-top:1px solid #d9cfbf;padding-top:10px}@media print{body{margin:0 auto}}</style></head><body>
    <header><div><b>DOMINION LAW FIRM</b><br><small>Avocat &amp; Conseil · Los Santos</small></div><small>Établie le ${esc(fmtDate(new Date()))}</small></header>
    <h1>${esc(title)}</h1><p style="margin:0;color:#6b6255">${esc(subtitle)}</p>${sections}
    <footer>Document confidentiel, réservé au cabinet et à son client. Les informations sont fournies par le client, qui s’engage à les tenir à jour.</footer>
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
const rows = list => `<table>${list.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v || '—')}</td></tr>`).join('')}</table>`;

// ── Client particulier. id = identifiant du compte, ou 'me' pour le client connecté
// Formulaire de la fiche (réutilisé dans la fiche client de l'administration)
async function clientParts(id) {
  const { client: c, contact_prefs } = await api(`/fiches/client/${id}`);
  const f = c.fiche, internal = c.observations !== undefined;
  const print = () => printSheet('Fiche de renseignement — client particulier', `${f.first_name} ${f.last_name}`.trim() || c.name, `
    <h2>Identité</h2>${rows([['Nom', f.last_name], ['Prénom', f.first_name], ['Date de naissance', f.birth_date ? fmtDate(f.birth_date) : ''], ['Lieu de naissance', f.birth_place], ['Nationalité', f.nationality]])}
    <h2>Coordonnées</h2>${rows([['Téléphone', f.phone], ['Second numéro', f.phone2], ['Adresse', f.address], ['Discord', `${c.username ? '@' + c.username + ' · ' : ''}${c.discord_id}`], ['Moyen de contact préféré', f.contact_pref], ['Disponibilités', f.availability], ['Personne à prévenir', f.emergency]])}
    <h2>Situation</h2>${rows([['Profession', f.profession], ['Employeur', f.employer], ['Entreprises représentées', (c.companies || []).map(x => x.name).join(', ')]])}
    ${internal && c.observations ? `<h2>Observations du cabinet</h2><p>${esc(c.observations).replace(/\n/g, '<br>')}</p>` : ''}
    <p style="color:#6b6255;font-size:.82rem">Dernière mise à jour : ${f.updated_at ? `${esc(fmtDateTime(f.updated_at))}${f.updated_by ? ` par ${esc(f.updated_by)}` : ''}` : '—'}</p>`);
  const body = `<div class="form fiche" style="gap:16px">${bar(c.completion)}
      <div class="fiche-actions"><span class="muted">${f.updated_at ? `Mise à jour le ${esc(fmtDateTime(f.updated_at))}${f.updated_by ? ` par ${esc(f.updated_by)}` : ''}` : 'Jamais renseignée'}</span><button type="button" class="btn btn-ghost btn-sm" data-print>Imprimer / PDF</button></div>
      <fieldset class="fiche-sec"><legend>Identité</legend><div class="cf-grid">
        ${F('fc-ln', 'Nom', 'last_name', f.last_name, { max: 60 })}${F('fc-fn', 'Prénom', 'first_name', f.first_name, { max: 60 })}
        ${F('fc-bd', 'Date de naissance', 'birth_date', f.birth_date, { type: 'date' })}${F('fc-bp', 'Lieu de naissance', 'birth_place', f.birth_place, { max: 80 })}
        ${F('fc-na', 'Nationalité', 'nationality', f.nationality, { max: 60 })}</div></fieldset>
      <fieldset class="fiche-sec"><legend>Pour le joindre</legend><div class="cf-grid">
        ${F('fc-ph', 'Téléphone en jeu', 'phone', f.phone, { type: 'tel', max: 30, ph: 'Ex. : 555-0142' })}${F('fc-p2', 'Second numéro (facultatif)', 'phone2', f.phone2, { type: 'tel', max: 30 })}
        ${F('fc-cp', 'Moyen de contact préféré', 'contact_pref', f.contact_pref, { select: contact_prefs })}${F('fc-av', 'Disponibilités', 'availability', f.availability, { max: 200, ph: 'Ex. : soirs après 21 h, week-end' })}
        ${F('fc-ad', 'Adresse', 'address', f.address, { max: 160, wide: true, ph: 'Ex. : 12 Grove Street, Davis' })}
        ${F('fc-em', 'Personne à prévenir (nom et numéro)', 'emergency', f.emergency, { max: 120, wide: true })}</div>
        <p class="hint" style="margin:8px 0 0">Discord : ${c.username ? `@${esc(c.username)} · ` : ''}${esc(c.discord_id || '—')}</p></fieldset>
      <fieldset class="fiche-sec"><legend>Situation</legend><div class="cf-grid">
        ${F('fc-pr', 'Profession', 'profession', f.profession, { max: 80 })}${F('fc-eb', 'Employeur', 'employer', f.employer, { max: 80 })}</div>
        ${(c.companies || []).length ? `<p class="hint" style="margin:8px 0 0">Représente : <b>${c.companies.map(x => esc(x.name)).join(', ')}</b></p>` : ''}</fieldset>
      ${internal ? `<fieldset class="fiche-sec"><legend>Observations du cabinet <span class="badge-internal">Invisible pour le client</span></legend>${F('fc-ob', 'Observations', 'observations', c.observations, { area: true })}</fieldset>` : ''}</div>`;
  return { c, body, print };
}
export async function ficheClient(id) {
  const { c, body, print } = await clientParts(id);
  const ok = await modal({ title: `Fiche client — ${c.name}`, confirm: 'Enregistrer', cancel: 'Fermer', wide: true,
    onOpen: d => { $('[data-print]', d).onclick = print; }, body,
    onSubmit: x => api(`/fiches/client/${id}`, { method: 'PUT', body: x }) });
  if (ok?.client) toast('Fiche client enregistrée.');
  return ok;
}
// Fiche intégrée (fiche client de l'administration) : renseignements + bouton Enregistrer dans la même fenêtre
export const ficheValues = box => Object.fromEntries($$('input[name], select[name], textarea[name]', box).map(i => [i.name, i.value]));
export async function ficheClientInline(box, id, { saveButton = true } = {}) {
  const { body, print } = await clientParts(id);
  // Pas de <form> ici : la fiche s'affiche dans une fenêtre qui en contient déjà un
  box.innerHTML = `<div class="fiche-inline">${body}${saveButton ? '<div style="display:flex;justify-content:flex-end;margin-top:12px"><button type="button" class="btn btn-sm" data-fiche-save>Enregistrer les renseignements</button></div>' : ''}</div>`;
  $('[data-print]', box).onclick = print;
  if (!saveButton) return;
  $('[data-fiche-save]', box).onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true;
    const data = ficheValues(box);
    try { await api(`/fiches/client/${id}`, { method: 'PUT', body: data }); toast('Renseignements enregistrés.'); ficheClientInline(box, id); }
    catch (err) { toast(err.message, 'error'); btn.disabled = false; }
  };
}

// ── Entreprise et ses dirigeants
export async function ficheCompany(id) {
  const { company: c, roles } = await api(`/fiches/company/${id}`);
  const f = c.fiche, internal = c.observations !== undefined;
  const line = (p = {}) => `<div class="fiche-contact" data-contact>
    <input type="hidden" name="user_id" value="${esc(p.user_id || '')}">
    <div class="cf-grid">${F('', 'Nom et prénom', 'c_name', p.name, { max: 80 })}${F('', 'Fonction', 'c_role', p.role || 'Co-patron', { select: roles })}
      ${F('', 'Téléphone', 'c_phone', p.phone, { type: 'tel', max: 30, ph: 'Ex. : 555-0142' })}${F('', 'ID Discord (facultatif)', 'c_discord', p.discord_id, { max: 22 })}</div>
    <div class="fiche-contact-foot"><label class="check"><input type="radio" name="c_main" ${p.main ? 'checked' : ''}> Contact principal</label><button type="button" class="btn btn-quiet btn-sm" data-rm>Retirer</button></div></div>`;
  const print = () => printSheet('Fiche de renseignement — entreprise', c.name, `
    <h2>L’entreprise</h2>${rows([['Raison sociale', c.name], ['Secteur', c.sector], ['Activité', c.activity], ['Adresse', f.address], ['Téléphone', f.phone], ['E-mail', f.email], ['Horaires d’ouverture', f.hours], ['Immatriculation', f.registration]])}
    <h2>Dirigeants et contacts</h2><table><tr><th>Nom</th><th>Fonction</th><th>Téléphone</th><th>Discord</th></tr>${c.contacts.map(p => `<tr><td style="color:#1d1a16;width:auto">${esc(p.name)}${p.main ? ' <b>(contact principal)</b>' : ''}</td><td>${esc(p.role)}</td><td>${esc(p.phone || '—')}</td><td>${esc(p.discord_id || '—')}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</table>
    ${internal && c.observations ? `<h2>Observations du cabinet</h2><p>${esc(c.observations).replace(/\n/g, '<br>')}</p>` : ''}
    <p style="color:#6b6255;font-size:.82rem">Dernière mise à jour : ${f.updated_at ? `${esc(fmtDateTime(f.updated_at))}${f.updated_by ? ` par ${esc(f.updated_by)}` : ''}` : '—'}</p>`);
  const ok = await modal({ title: `Fiche de renseignement — ${c.name}`, confirm: 'Enregistrer', cancel: 'Fermer', wide: true,
    onOpen: d => {
      $('[data-print]', d).onclick = print;
      const box = $('#fe-contacts', d);
      const bind = () => $$('[data-rm]', box).forEach(b => b.onclick = () => { b.closest('[data-contact]').remove(); });
      $('#fe-add', d).onclick = () => { box.insertAdjacentHTML('beforeend', line({ main: !box.children.length })); bind(); };
      bind();
    },
    body: `<div class="form fiche" style="gap:16px">${bar(c.completion)}
      <div class="fiche-actions"><span class="muted">${esc(c.sector)}${f.updated_at ? ` · mise à jour le ${esc(fmtDateTime(f.updated_at))}${f.updated_by ? ` par ${esc(f.updated_by)}` : ''}` : ''}</span><button type="button" class="btn btn-ghost btn-sm" data-print>Imprimer / PDF</button></div>
      <fieldset class="fiche-sec"><legend>L’entreprise</legend><div class="cf-grid">
        ${F('fe-ph', 'Téléphone de l’entreprise', 'phone', f.phone, { type: 'tel', max: 30 })}${F('fe-em', 'E-mail (facultatif)', 'email', f.email, { max: 120 })}
        ${F('fe-ad', 'Adresse', 'address', f.address, { max: 160, wide: true })}
        ${F('fe-ho', 'Horaires d’ouverture', 'hours', f.hours, { max: 160, ph: 'Ex. : tous les soirs de 20 h à 2 h' })}${F('fe-rg', 'Immatriculation (facultatif)', 'registration', f.registration, { max: 60 })}</div></fieldset>
      <fieldset class="fiche-sec"><legend>Dirigeants et contacts</legend>
        <p class="hint" style="margin:0 0 10px">Patron, co-patrons et personnes à joindre pour l’entreprise. Le contact principal est appelé en premier.</p>
        <div id="fe-contacts">${c.contacts.map(line).join('')}</div>
        <button type="button" class="btn btn-ghost btn-sm" id="fe-add" style="margin-top:8px">+ Ajouter un dirigeant ou un contact</button></fieldset>
      ${internal ? `<fieldset class="fiche-sec"><legend>Observations du cabinet <span class="badge-internal">Invisible pour l’entreprise</span></legend>${F('fe-ob', 'Observations', 'observations', c.observations, { area: true })}</fieldset>` : ''}</div>`,
    onSubmit: (x, form) => {
      const contacts = $$('[data-contact]', form).map(el => ({ user_id: $('[name=user_id]', el).value, name: $('[name=c_name]', el).value, role: $('[name=c_role]', el).value,
        phone: $('[name=c_phone]', el).value, discord_id: $('[name=c_discord]', el).value, main: $('[name=c_main]', el).checked })).filter(p => p.name.trim() || p.phone.trim());
      return api(`/fiches/company/${id}`, { method: 'PUT', body: { phone: x.phone, email: x.email, address: x.address, hours: x.hours, registration: x.registration, observations: x.observations, contacts } });
    } });
  if (ok?.company) toast('Fiche de l’entreprise enregistrée.');
  return ok;
}

// Bloc « joindre » compact (dossier, portefeuille) : numéro cliquable
export const phoneLink = tel;

// Boutons « Fiche » partout sur le site (dossier, portefeuille, profil) : data-fiche-client="<id|me>", data-fiche-co="<id>"
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-fiche-client], [data-fiche-co]');
  if (!b) return;
  e.preventDefault();
  (b.dataset.ficheCo ? ficheCompany(b.dataset.ficheCo) : ficheClient(b.dataset.ficheClient)).catch(err => toast(err.message, 'error'));
});
