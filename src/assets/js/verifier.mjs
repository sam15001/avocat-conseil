// Vérifier un acte du cabinet : compte-rendu d'archives ou contrat
import { api, $, esc } from './app.mjs';

async function check(code) {
  const out = $('#vf-out');
  out.innerHTML = '<span class="loader">Vérification</span>';
  try {
    const r = await api(`/verify?code=${encodeURIComponent(code)}`);
    if (!r.kind) { out.innerHTML = `<div class="card vf-bad"><h2>❌ Aucun acte trouvé</h2><p>Le code <b>${esc(code)}</b> ne correspond à aucun acte établi par le cabinet. Vérifiez sa saisie ; s’il est correct, le document n’est pas authentique.</p></div>`; return; }
    const rows = r.kind === 'archive'
      ? [['Acte', r.title], ['Code', r.code], ['Dossier', r.case_number], ['Date', new Date(`${r.date}T12:00:00`).toLocaleDateString('fr-FR')], ['Client', r.client], ['Juridiction', r.jurisdiction], ['Issue', r.outcome], ['Avocat', r.lawyer || '—']]
      : r.kind === 'letter' || r.kind === 'convocation' ? [['Acte', r.title], ['Référence', r.code], [r.kind === 'convocation' ? 'Date du rendez-vous' : 'Date', r.date ? new Date(`${r.date}T12:00:00`).toLocaleDateString('fr-FR') : '—'], ...(r.lawyer ? [['Signé par', r.lawyer]] : []), ['État', r.status]]
      : [['Acte', r.title], ['Référence', r.code], ['Entreprise', r.company || '—'], ['Établi le', r.date ? new Date(`${r.date}T12:00:00`).toLocaleDateString('fr-FR') : '—'], ['État', r.status]];
    out.innerHTML = `<div class="card ${r.valid ? 'vf-ok' : 'vf-warn'}"><h2>${r.valid ? '✅ Acte authentique' : r.kind === 'convocation' ? '⚠️ Convocation authentique, mais annulée ou refusée' : '⚠️ Acte existant, pas encore définitif'}</h2>
      <p class="muted" style="margin-top:0">Établi par Dominion Law Firm - Avocat & Conseil.</p>
      <dl class="recap" style="border:0;margin:0">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div>`;
    history.replaceState(null, '', `?code=${encodeURIComponent(code)}`);
  } catch (e) { out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
const f = $('#vf-form');
f.onsubmit = e => { e.preventDefault(); check(f.code.value.trim().toUpperCase()); };
const q = new URLSearchParams(location.search).get('code');
if (q) { f.code.value = q; check(q.toUpperCase()); }
