// Accès direct : la recherche comprend les actions (« établir un contrat », « licencier », « prendre rendez-vous »…)
// et emmène directement au bon endroit du site.
import { DOCS, FAMILIES } from './documents.mjs';
import { esc, $ } from './app.mjs';

export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ');
const STOP = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'ou', 'a', 'au', 'aux', 'en', 'd', 'l', 'pour', 'sur', 'par', 'dans', 'mon', 'ma', 'mes', 'je', 'est',  'comment', 'veux', 'voudrais', 'besoin', 'mettre', 'avoir', 'obtenir', 'nouveau', 'nouvelle', 'un', 'son', 'sa', 'ses', 'moi', 'quoi', 'ou']);
const ESP = '/espace-client.html';

// Actions principales : titre, explication, lien, mots qui y mènent
const BASE = [
  { title: 'Rédiger un contrat de travail', text: 'CDI, CDD ou travail temporaire, conforme au secteur de votre entreprise, signé en ligne.', url: `${ESP}?contrat=nouveau#contrats`,
    keys: 'etablir rediger faire creer contrat contrats travail cdi cdd ctt interim embaucher embauche recruter recrutement salarie salaries employe employes engager emploi job travailleur', hint: 'Contrats' },
  { title: 'Prendre rendez-vous avec un avocat', text: 'Choisissez un avocat et un créneau : confirmation immédiate.', url: '/rendez-vous.html',
    keys: 'rendez vous rdv consultation consulter rencontrer voir avocat parler conseil creneau disponibilite', hint: 'Rendez-vous' },
  { title: 'Déposer une demande au cabinet', text: 'Ouvrez un dossier : il reçoit un numéro et un avocat le prend en charge.', url: `${ESP}#nouvelle`,
    keys: 'demande dossier ouvrir plainte porter affaire aide probleme litige defendre defense', hint: 'Dossier' },
  { title: 'Suivre mes dossiers', text: 'Avancement, documents et rendez-vous de vos affaires.', url: `${ESP}#dossiers`,
    keys: 'suivre suivi mes dossiers avancement ou en est', hint: 'Dossier' },
  { title: 'Payer ou renouveler l’abonnement de rédaction', text: 'Standard (1 semaine) ou Premium (3 semaines), avec la preuve de paiement.', url: `${ESP}?payer=1#contrats`,
    keys: 'payer paiement abonnement abonner renouveler formule premium standard acces module tarif rediger', hint: 'Abonnement' },
  { title: 'Signer un contrat reçu', text: 'Ouvrez le lien de signature reçu de votre employeur, puis recopiez votre prénom et votre nom.', url: `${ESP}#contrats`,
    keys: 'signer signature recu valider contrat lien', hint: 'Contrats' },
  { title: 'Urgence : arrestation ou garde à vue', text: 'Nos pénalistes interviennent dès la garde à vue. Appelez le cabinet ou prenez rendez-vous.', url: '/expertises/penal.html',
    keys: 'garde vue arrestation arrete interpelle police prison caution accuse accusation penal juge tribunal proces', hint: 'Urgence' },
  { title: 'Nos honoraires', text: 'Tarifs des prestations du cabinet.', url: '/honoraires.html', keys: 'prix tarif tarifs honoraires cout combien coute', hint: 'Tarifs' },
  { title: 'Contacter le cabinet', text: 'Une question générale : écrivez-nous.', url: '/contact.html', keys: 'contact contacter question ecrire adresse ou trouver localisation telephone', hint: 'Contact' },
  { title: 'Rejoindre le cabinet', text: 'Candidature d’avocat ou de juriste.', url: '/recrutement.html', keys: 'recrutement postuler candidature devenir avocat rejoindre travailler cabinet', hint: 'Recrutement' }
];
// Synonymes pour les documents : ce que les gens tapent vraiment
const SYN = { licenciement_faute: 'licencier virer renvoyer faute grave', licenciement_eco: 'licencier economique suppression poste', convocation_licenciement: 'licencier entretien prealable convoquer',
  rupture_conv: 'rupture conventionnelle quitter accord depart', demission: 'demission demissionner partir', avertissement: 'avertir sanction blame recadrer',
  mise_a_pied: 'sanction suspendre suspension', certificat: 'certificat fin contrat', attestation: 'attestation employeur preuve emploi', solde: 'solde tout compte paie fin',
  reglement_interieur: 'reglement interieur regles entreprise', promotion: 'promotion promouvoir augmentation poste', avenant_travail: 'avenant modifier contrat augmentation salaire horaires',
  promesse: 'promesse embauche', nda: 'confidentialite secret nda', bail_commercial: 'bail contrat location local commercial boutique louer immeuble', bail_habitation: 'bail contrat location louer logement appartement maison locataire proprietaire', etat_des_lieux: 'etat lieux entree sortie constat', quittance_loyer: 'quittance loyer recu paye', avenant_bail: 'avenant bail modifier loyer', conge_bail: 'conge preavis quitter partir fin bail resilier', mise_en_demeure_loyer: 'loyer impaye impayes locataire paie pas relance', resiliation_impaye: 'resilier bail impaye expulser expulsion locataire', promesse_vente: 'compromis promesse vente acheter maison', vente_immobiliere: 'vendre acheter maison appartement propriete achat vente immobilier', mandat_immobilier: 'mandat agence immobiliere gestion locative vendre louer', location_biens: 'louer location materiel vehicule',
  reconnaissance_dette: 'dette preter pret doit argent', mise_en_demeure_b2b: 'impaye payer facture relance', statuts: 'statuts creer creation monter lancer ouvrir societe entreprise corporation',
  cession: 'vendre parts actions cession', pacte: 'associes actionnaires pacte', dissolution: 'fermer dissoudre fermeture entreprise', cgv: 'conditions generales vente',
  vente_marchandises: 'vendre marchandises vente', sous_traitance: 'sous traitant prestataire', accident: 'accident blessure travail', alternance: 'alternant apprenti alternance', stage: 'stagiaire stage' };

export const ACTIONS = [...BASE, ...DOCS.map(d => ({ title: d.title, text: d.individual && d.family === 'immobilier' ? `${FAMILIES[d.family]} · rédigé en ligne, par un particulier ou une entreprise.` : `${FAMILIES[d.family]} · rédigé en ligne, conforme au secteur de votre entreprise.`,
  url: `${ESP}?document=${d.key}#contrats`, keys: `rediger etablir faire ${d.title} ${d.service} ${SYN[d.key] || ''} ${['rh', 'rupture'].includes(d.family) ? 'salarie employe' : ''}`, hint: 'Document' }))]
  .map(a => ({ ...a, hay: norm(`${a.title} ${a.keys}`) }));

const termsOf = q => norm(q).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w));
// Score : mots trouvés (début de mot, pluriels tolérés), bonus si tous trouvés ; « strong » = toute la demande comprise
const WORDS = ACTIONS.map(a => a.hay.split(/[^a-z0-9]+/).filter(Boolean));
const pre = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };
// Même mot, pluriel, ou même racine (« licencier » / « licenciement »)
const hit = (words, t) => words.some(w => w === t || (t.length > 3 && w.startsWith(t) && w.length - t.length <= 3) || (t.length > 4 && t.startsWith(w) && w.length > 3) || (t.length >= 7 && w.length >= 7 && pre(t, w) >= 7));
export function matchActions(q, limit = 5) {
  const terms = termsOf(q);
  if (!terms.length) return [];
  // Un mot rare (« licencier », « bail ») pèse plus qu'un mot courant (« contrat », « salarié »)
  const weight = Object.fromEntries(terms.map(t => [t, 1 + 6 / Math.max(1, WORDS.filter(w => hit(w, t)).length)]));
  return ACTIONS.map((a, i) => {
    const found = terms.filter(t => hit(WORDS[i], t));
    const inTitle = terms.filter(t => norm(a.title).includes(t));
    const score = found.reduce((n, t) => n + weight[t], 0) + inTitle.reduce((n, t) => n + weight[t] / 2, 0) + (found.length === terms.length ? 2 : 0) + (a.hint === 'Document' ? 0 : 1);
    return { ...a, score, strong: found.length === terms.length };
  }).filter(a => a.score >= 2).sort((a, b) => b.score - a.score).slice(0, limit);
}

// Suggestions sous un champ de recherche : clavier (↑ ↓ Entrée, Échap), clic, et Entrée = meilleure action si la demande est comprise
export function attachQuick(input, form) {
  if (!input || !form) return;
  const box = document.createElement('div');
  box.className = 'quick-box'; box.id = `${input.id}-quick`; box.setAttribute('role', 'listbox'); box.hidden = true;
  input.setAttribute('aria-controls', box.id); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('autocomplete', 'off');
  form.style.position ||= 'relative'; form.append(box);
  let list = [], active = -1;
  const draw = () => {
    list = matchActions(input.value);
    box.hidden = !list.length;
    box.innerHTML = list.length ? `<div class="quick-head">Accès direct</div>${list.map((a, i) => `<a role="option" id="${box.id}-${i}" class="quick-item${i === active ? ' on' : ''}" href="${esc(a.url)}" aria-selected="${i === active}">
      <span class="quick-tag">${esc(a.hint)}</span><span class="quick-t"><b>${esc(a.title)}</b><small>${esc(a.text)}</small></span><span class="quick-go" aria-hidden="true">→</span></a>`).join('')}` : '';
    input.setAttribute('aria-expanded', String(!!list.length));
    if (active >= 0) input.setAttribute('aria-activedescendant', `${box.id}-${active}`); else input.removeAttribute('aria-activedescendant');
  };
  input.addEventListener('input', () => { active = -1; draw(); });
  input.addEventListener('focus', () => { if (input.value.trim()) draw(); });
  input.addEventListener('keydown', e => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % list.length; draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + list.length) % list.length; draw(); }
    else if (e.key === 'Escape') { box.hidden = true; active = -1; }
  });
  document.addEventListener('click', e => { if (!form.contains(e.target)) box.hidden = true; });
  // Entrée : l'action choisie, sinon la meilleure si toute la demande est comprise, sinon la page de résultats
  form.addEventListener('submit', e => {
    const pick = active >= 0 ? list[active] : (list[0]?.strong && (!list[1] || list[1].score < list[0].score - 0.5) ? list[0] : null);
    if (pick) { e.preventDefault(); e.stopImmediatePropagation(); location.href = pick.url; }
  }, true);
}
export const quickCard = a => `<a class="search-hit exact" href="${esc(a.url)}"><span class="where">Accès direct · ${esc(a.hint)}</span><strong>${esc(a.title)}</strong><span class="txt">${esc(a.text)}</span></a>`;
void $;
