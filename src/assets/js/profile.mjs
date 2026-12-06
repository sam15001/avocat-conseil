// Questionnaire de personnalisation d'une entreprise (espace client et espace avocat)
import { api, esc, modal } from './app.mjs';
import { PROFILE_FIELDS } from './company-profile.mjs';

export { PROFILE_FIELDS };

export function profileModal(co) {
  const p = co.profile || {};
  return modal({
    title: `Profil de l’entreprise — ${co.name}`, confirm: 'Enregistrer le profil', wide: true,
    body: `<p class="muted" style="margin:0 0 6px">Ces réponses adaptent le règlement intérieur et les contrats de travail de l’entreprise à son fonctionnement réel. Tout est facultatif ; l’avocat relit chaque document avant validation.</p>
      ${p.updated_at ? `<p class="muted" style="margin:0 0 10px;font-size:.85rem">Dernière mise à jour le ${new Date(p.updated_at).toLocaleDateString('fr-FR')}${p.updated_by ? ` par ${esc(p.updated_by)}` : ''}.</p>` : ''}
      <div class="profile-grid">${PROFILE_FIELDS.map(f => `<div class="field${f.rows > 2 ? ' wide' : ''}"><label for="pf-${f.k}">${esc(f.label)}</label>
        ${f.type === 'number' ? `<input class="input" id="pf-${f.k}" name="${f.k}" type="number" min="0" max="9999" value="${esc(p[f.k] || '')}" placeholder="${esc(f.ph)}">`
          : `<textarea class="input" id="pf-${f.k}" name="${f.k}" rows="${f.rows || 2}" maxlength="${f.max}" placeholder="${esc(f.ph)}">${esc(p[f.k] || '')}</textarea>`}</div>`).join('')}</div>`,
    onSubmit: d => api(`/companies/${co.id}/profile`, { method: 'PUT', body: d })
  });
}
