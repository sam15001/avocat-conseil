// Signature d'un contrat de travail par le salarié, depuis le lien envoyé par l'employeur
import { api, $, esc, toast } from './app.mjs';
import { payLabel } from './sectors.mjs';

const app = $('#app');
const token = new URLSearchParams(location.search).get('t') || '';
const money = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`;
const dateFr = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

async function render() {
  let c;
  try { ({ contract: c } = await api(`/contracts/sign/${encodeURIComponent(token)}`)); }
  catch (e) { app.innerHTML = `<div class="gate"><h1 style="font-size:2.2rem">Contrat indisponible</h1><p>${esc(e.message)}</p><p class="muted">Demandez à votre employeur de vous renvoyer le lien de signature.</p></div>`; return; }
  const state = c.status === 'refuse' ? `<p class="cf-warn">Ce contrat a été refusé${c.refused_by ? ` par ${esc(c.refused_by)}` : ''}. Il n’est pas valable.</p>`
    : c.signed ? `<p class="cf-note">Vous avez signé ce contrat. ${c.status === 'valide' ? 'Il est validé par le cabinet : la version définitive est dans votre espace client.' : 'Un avocat du cabinet le valide maintenant ; vous recevrez la version définitive.'}</p>` : '';
  const who = c.doc ? (c.party?.name || c.employee_name) : `${c.employee.first_name} ${c.employee.last_name}`;
  const word = c.doc ? 'document' : 'contrat';
  app.innerHTML = `<p class="eyebrow" style="color:var(--bronze);letter-spacing:.18em;font-size:.78rem;text-transform:uppercase;margin:0 0 10px">${c.doc ? 'Document' : 'Contrat de travail'} · ${esc(c.ref)}${c.tier === 'premium' ? ' · Édition Premium' : ''}</p>
    <h1 style="font-size:clamp(2rem,5vw,2.8rem);margin:0 0 18px">${esc(c.type_label)}</h1>
    ${/^convention/.test(c.doc || '') ? `<dl>
      <dt>Cabinet</dt><dd>Dominion Law Firm - Avocat &amp; Conseil</dd>
      <dt>Signé pour le cabinet par</dt><dd>${esc(c.employer_name)}</dd>
      ${c.company ? `<dt>Entreprise cliente</dt><dd>${esc(c.company)}</dd>` : ''}
      <dt>${esc(c.party_label || 'Le client')}</dt><dd>${esc(who)}${c.party?.title ? ` <span class="muted">· ${esc(c.party.title)}</span>` : ''}</dd>
    </dl>` : c.doc ? `<dl>
      <dt>Entreprise</dt><dd>${esc(c.company)}${c.sector_label ? ` <span class="muted">· ${esc(c.sector_label)}</span>` : ''}</dd>
      <dt>Signé pour l’entreprise par</dt><dd>${esc(c.employer_name)}</dd>
      <dt>${esc(c.party_label || 'Destinataire')}</dt><dd>${esc(who)}${c.party?.title ? ` <span class="muted">· ${esc(c.party.title)}</span>` : ''}</dd>
    </dl>` : `<dl>
      <dt>Entreprise</dt><dd>${esc(c.company)}${c.sector_label ? ` <span class="muted">· ${esc(c.sector_label)}</span>` : ''}</dd>
      <dt>Employeur</dt><dd>${esc(c.employer_name)} <span class="muted">(a signé)</span></dd>
      <dt>Salarié</dt><dd>${esc(c.employee.first_name)} ${esc(c.employee.last_name)}</dd>
      <dt>Poste</dt><dd>${esc(c.position)}</dd>
      <dt>Rémunération</dt><dd>${c.salary_mode === 'ca' ? esc(payLabel(c)) : c.salary_mode === 'commission' ? `${esc(String(c.commission_rate).replace('.', ','))} % de commission${c.salary > 0 ? ` (minimum ${money(c.salary)} par ${esc(c.salary_period)})` : ''}` : `${money(c.salary)} par ${esc(c.salary_period)}${c.salary_mode === 'mixte' ? ` + ${esc(String(c.commission_rate).replace('.', ','))} % de commission` : ''}`} · ${c.hours_mode === 'variable' ? 'horaires variables (cadre)' : `${esc(c.hours)} h par semaine`}</dd>
      <dt>Prise de fonction</dt><dd>${dateFr(c.start_date)}</dd>
    </dl>`}
    ${state}
    <iframe src="/api/contracts/sign/${encodeURIComponent(token)}/pdf" title="Contrat ${esc(c.ref)}"></iframe>
    <p style="margin:10px 0 24px"><a href="/api/contracts/sign/${encodeURIComponent(token)}/pdf" target="_blank" rel="noopener">Ouvrir le contrat dans un nouvel onglet</a></p>
    ${!c.signed && c.status === 'signature' ? `<form class="form" id="sf" style="gap:16px">
      <div class="field"><label for="sf-name">Votre signature : recopiez votre prénom et votre nom</label>
        <input class="input sign-input" id="sf-name" autocomplete="name" maxlength="80" placeholder="${esc(who)}" style="font-family:var(--display);font-size:1.5rem;font-style:italic">
        <p class="hint">Tel qu’indiqué sur le document : <b>${esc(who)}</b>.</p></div>
      <label class="check"><input type="checkbox" id="sf-ok" required> ${c.ack ? `J’ai reçu ce document en main propre. Je signe sous le nom de ${esc(who)} pour en accuser réception : ma signature ne vaut pas accord sur son contenu.` : `J’ai lu le ${word} en entier et j’accepte ses conditions. Je le signe électroniquement sous le nom de ${esc(who)}.`}</label>
      <div class="cf-actions"><button class="btn" type="submit">Signer le ${word}</button><button class="btn btn-quiet" type="button" id="sf-no">Refuser le ${word}</button></div>
    </form>` : '<p class="muted">Vous pouvez fermer cette page. Si vous avez un compte sur le site, le document est aussi dans votre espace client.</p>'}`;
  const f = $('#sf');
  if (!f) return;
  const send = async action => {
    try { await api(`/contracts/sign/${encodeURIComponent(token)}`, { method: 'POST', body: { action, name: $('#sf-name').value } }); toast(action === 'sign' ? 'Document signé.' : 'Document refusé.'); render(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');
  const nameOk = () => { if (norm($('#sf-name').value) === norm(who)) return true; toast(`Recopiez votre prénom et votre nom : ${who}.`, 'error'); $('#sf-name').focus(); return false; };
  f.onsubmit = e => { e.preventDefault(); if (!nameOk()) return; if (!$('#sf-ok').checked) { toast('Cochez la case pour signer.', 'error'); return; } send('sign'); };
  $('#sf-no').onclick = () => { if (nameOk() && confirm(`Refuser ce ${word} ? ${/^convention/.test(c.doc || '') ? 'Le cabinet' : 'L’entreprise'} en sera informé${/^convention/.test(c.doc || '') ? '' : 'e'}.`)) send('refuse'); };
}
render();
