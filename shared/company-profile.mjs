// Questionnaire de personnalisation d'une entreprise : rempli par son représentant ou par l'avocat,
// il adapte le règlement intérieur et les contrats de travail à l'activité réelle de l'entreprise.
// Droit applicable : modèles RP de l'État de FratWorld uniquement (aucune règle du droit français réel n'est ajoutée).

export const PROFILE_FIELDS = [
  { k: 'activite', label: 'Activité principale', ph: 'Ex. : concession automobile, vente et location de véhicules haut de gamme', max: 300, rows: 2 },
  { k: 'services', label: 'Services et prestations proposés', ph: 'Ex. : vente, essais, livraison, entretien', max: 400, rows: 2 },
  { k: 'effectif', label: 'Nombre de salariés', type: 'number', ph: '8', max: 4 },
  { k: 'niveaux', label: 'Postes et niveaux hiérarchiques', ph: 'Une ligne par niveau, du plus haut au plus bas\nEx. : Patron\nChef d’équipe\nVendeur', max: 600, rows: 4, list: true },
  { k: 'horaires', label: 'Horaires d’ouverture et organisation du service', ph: 'Ex. : ouvert de 14 h à 2 h ; deux équipes, prise de service au bureau', max: 400, rows: 2 },
  { k: 'tenue', label: 'Tenue exigée', ph: 'Ex. : tenue noire et badge de la concession', max: 300, rows: 2 },
  { k: 'materiel', label: 'Équipements et matériel mis à disposition', ph: 'Une ligne par équipement\nEx. : véhicules de démonstration\nTablette de vente\nClés du showroom', max: 600, rows: 3, list: true },
  { k: 'responsabilites', label: 'Responsabilités particulières des salariés', ph: 'Une ligne par responsabilité\nEx. : tenue de la caisse\nRemise des clés aux clients', max: 600, rows: 3, list: true },
  { k: 'regles', label: 'Règles internes propres à l’entreprise', ph: 'Une ligne par règle\nEx. : aucun essai sans permis présenté\nCaisse comptée à chaque fin de service', max: 800, rows: 4, list: true },
  { k: 'contraintes', label: 'Risques et contraintes de l’activité', ph: 'Une ligne par risque\nEx. : objets de valeur, clients alcoolisés, transport de fonds', max: 600, rows: 3, list: true }
];

const lines = v => String(v || '').split(/\n+/).map(s => s.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);

// Profil nettoyé (côté serveur) : chaque champ est du texte borné
export function cleanProfile(b = {}) {
  const out = {};
  for (const f of PROFILE_FIELDS) {
    const v = String(b[f.k] ?? '').trim().slice(0, f.max);
    if (!v) continue;
    out[f.k] = f.type === 'number' ? String(Math.max(0, Math.min(9999, parseInt(v, 10) || 0))) : v;
  }
  return out;
}
export const profileFilled = p => !!p && PROFILE_FIELDS.some(f => p[f.k]);

// Sections du règlement intérieur tirées du profil (ajoutées au modèle)
export function reglementSections(p, company) {
  if (!profileFilled(p)) return { intro: [], blocks: [] };
  const intro = [];
  if (p.activite) intro.push(`L’Entreprise ${company} exerce l’activité suivante : ${p.activite}.${p.services ? ` Elle propose notamment : ${p.services}.` : ''}`);
  if (p.effectif) intro.push(`Elle compte ${p.effectif} salarié${Number(p.effectif) > 1 ? 's' : ''} à la date du présent règlement.`);
  const blocks = [];
  if (lines(p.niveaux).length) blocks.push(['Organisation interne et hiérarchie', ['L’organisation de l’Entreprise repose sur les niveaux suivants, du plus élevé au moins élevé :', ...lines(p.niveaux).map(x => `• ${x}`),
    'Chaque salarié respecte les consignes de son supérieur direct. Une consigne manifestement illégale n’a pas à être exécutée et est signalée à la direction.']]);
  if (lines(p.materiel).length) blocks.push(['Utilisation du matériel', ['L’Entreprise met à disposition le matériel suivant :', ...lines(p.materiel).map(x => `• ${x}`),
    'Ce matériel est réservé à l’usage professionnel. Il est restitué à la fin du service ou du contrat. Toute perte, dégradation volontaire ou utilisation personnelle non autorisée est sanctionnée et peut donner lieu à réparation.']]);
  if (lines(p.responsabilites).length) blocks.push(['Responsabilités attachées aux postes', lines(p.responsabilites).map(x => `• ${x}`).concat(['Le salarié chargé de l’une de ces responsabilités en rend compte à la direction et signale sans délai toute anomalie.'])]);
  if (lines(p.regles).length) blocks.push(['Règles propres à l’Entreprise', lines(p.regles).map(x => `• ${x}`)]);
  if (lines(p.contraintes).length) blocks.push(['Sécurité et prévention des risques', ['Les risques propres à l’activité sont les suivants :', ...lines(p.contraintes).map(x => `• ${x}`),
    'Chaque salarié applique les consignes de sécurité correspondantes et prévient immédiatement la direction de tout incident. En cas de danger pour les personnes, les services d’urgence sont appelés sans attendre.']]);
  return { intro, blocks };
}

// Article ajouté aux contrats de travail
export function contractSection(p) {
  if (!profileFilled(p)) return null;
  const out = [];
  if (p.activite) out.push(`Le Salarié exerce ses fonctions au sein d’une entreprise dont l’activité est la suivante : ${p.activite}.`);
  if (lines(p.responsabilites).length) out.push(`Selon son poste, il peut se voir confier les responsabilités suivantes : ${lines(p.responsabilites).join(' ; ')}. Il en rend compte à la direction.`);
  if (lines(p.materiel).length) out.push(`Le matériel mis à sa disposition (${lines(p.materiel).join(', ')}) est réservé à l’usage professionnel et restitué à la fin du contrat.`);
  if (lines(p.regles).length) out.push(`Il respecte les règles propres à l’Entreprise, notamment : ${lines(p.regles).join(' ; ')}.`);
  if (lines(p.contraintes).length) out.push(`Il applique les consignes de sécurité liées aux risques de l’activité (${lines(p.contraintes).join(', ')}).`);
  return out.length ? ['Fonctionnement de l’Entreprise', out] : null;
}
