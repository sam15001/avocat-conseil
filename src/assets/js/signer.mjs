// Signature d'un contrat de travail par le salarié, depuis le lien envoyé par l'employeur
import { api, $, esc, toast, getMe, loginUrl } from './app.mjs';

const app = $('#app');
const token = new URLSearchParams(location.search).get('t') || '';
const money = n => `${Number(n).toLocaleString('fr-FR')} $`;
const dateFr = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

async function render() {
  const me = await getMe();
  if (!me) {
    app.innerHTML = `<div class="gate"><h1 style="font-size:2.2rem">Signer votre contrat de travail</h1>
      <p>Connectez-vous avec votre compte Discord pour lire et signer le contrat que votre employeur vous a envoyé.</p>
      <a class="btn btn-discord" href="${loginUrl()}">Se connecter avec Discord</a></div>`;
    return;
  }
  let c;
  try { ({ contract: c } = await api(`/contracts/sign/${encodeURIComponent(token)}`)); }
  catch (e) { app.innerHTML = `<div class="gate"><h1 style="font-size:2.2rem">Contrat indisponible</h1><p>${esc(e.message)}</p><a class="btn btn-ghost" href="/espace-client.html">Aller à mon espace client</a></div>`; return; }
  const state = c.status === 'refuse' ? `<p class="cf-warn">Ce contrat a été refusé${c.refused_by ? ` par ${esc(c.refused_by)}` : ''}. Il n’est pas valable.</p>`
    : c.signed ? `<p class="cf-note">Vous avez signé ce contrat. ${c.status === 'valide' ? 'Il est validé par le cabinet : la version définitive est dans votre espace client.' : 'Un avocat du cabinet le valide maintenant ; vous recevrez la version définitive.'}</p>` : '';
  app.innerHTML = `<p class="eyebrow" style="color:var(--bronze);letter-spacing:.18em;font-size:.78rem;text-transform:uppercase;margin:0 0 10px">Contrat de travail · ${esc(c.ref)}</p>
    <h1 style="font-size:clamp(2rem,5vw,2.8rem);margin:0 0 18px">${esc(c.type_label)}</h1>
    <dl>
      <dt>Entreprise</dt><dd>${esc(c.company)}${c.sector_label ? ` <span class="muted">· ${esc(c.sector_label)}</span>` : ''}</dd>
      <dt>Employeur</dt><dd>${esc(c.employer_name)} <span class="muted">(a signé)</span></dd>
      <dt>Salarié</dt><dd>${esc(c.employee.first_name)} ${esc(c.employee.last_name)}</dd>
      <dt>Poste</dt><dd>${esc(c.position)}</dd>
      <dt>Rémunération</dt><dd>${money(c.salary)} par ${esc(c.salary_period)} · ${esc(c.hours)} h par semaine</dd>
      <dt>Prise de fonction</dt><dd>${dateFr(c.start_date)}</dd>
    </dl>
    ${state}
    <iframe src="/api/contracts/sign/${encodeURIComponent(token)}/pdf" title="Contrat ${esc(c.ref)}"></iframe>
    <p style="margin:10px 0 24px"><a href="/api/contracts/sign/${encodeURIComponent(token)}/pdf" target="_blank" rel="noopener">Ouvrir le contrat dans un nouvel onglet</a></p>
    ${!c.signed && c.status === 'signature' ? `<form class="form" id="sf" style="gap:16px">
      <label class="check"><input type="checkbox" id="sf-ok" required> J’ai lu le contrat en entier et j’accepte ses conditions. Je le signe électroniquement sous le nom de ${esc(c.employee.first_name)} ${esc(c.employee.last_name)}.</label>
      <div class="cf-actions"><button class="btn" type="submit">Signer le contrat</button><button class="btn btn-quiet" type="button" id="sf-no">Refuser le contrat</button></div>
    </form>` : '<a class="btn btn-ghost" href="/espace-client.html#contrats">Voir mes contrats</a>'}`;
  const f = $('#sf');
  if (!f) return;
  const send = async action => {
    try { await api(`/contracts/sign/${encodeURIComponent(token)}`, { method: 'POST', body: { action } }); toast(action === 'sign' ? 'Contrat signé.' : 'Contrat refusé.'); render(); }
    catch (e) { toast(e.message, 'error'); }
  };
  f.onsubmit = e => { e.preventDefault(); if (!$('#sf-ok').checked) { toast('Cochez la case pour signer.', 'error'); return; } send('sign'); };
  $('#sf-no').onclick = () => { if (confirm('Refuser ce contrat ? Votre employeur en sera informé.')) send('refuse'); };
}
render();
