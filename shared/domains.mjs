// Données partagées entre le serveur et le navigateur.

export const DOMAINS = [
  {
    slug: 'penal',
    tag: 'Défendez vos droits',
    name: 'Droit pénal',
    short: 'Interpellation, garde à vue, audience : nous vous défendons à chaque étape.',
    intro: "Une interpellation se joue dans les premières minutes. Nos pénalistes interviennent dès la garde à vue et vous accompagnent jusqu'au verdict, avec une stratégie construite sur le dossier réel, pas sur des promesses.",
    services: [
      ['Défense des personnes arrêtées', "Intervention rapide après une interpellation par le LSPD, le BCSO ou les forces fédérales."],
      ['Assistance lors des interrogatoires', "Présence de l'avocat pendant l'audition, contrôle de la procédure et des déclarations."],
      ['Défense devant le tribunal', "Préparation de l'audience, plaidoirie et gestion des témoins."],
      ['Contestation des accusations', "Analyse des preuves, des rapports de police et des vices de procédure."],
      ['Demande de réduction de peine', "Requêtes motivées auprès du juge, négociation avec le procureur."],
      ['Libération sous caution', "Demande de mise en liberté contre caution : possible pour un délit, exclue pour un crime (Code de procédure pénale, art. 405-5)."]
    ]
  },
  {
    slug: 'civil',
    tag: 'Résolvez vos litiges',
    name: 'Droit civil',
    short: 'Litiges entre citoyens, voisinage, dettes et réparation des préjudices.',
    intro: "La plupart des conflits entre citoyens se règlent mieux par la négociation que par le tribunal. Nous cherchons d'abord l'accord, et nous plaidons quand il le faut.",
    services: [
      ['Litiges entre citoyens', "Différends personnels, engagements non tenus, promesses de vente."],
      ['Conflits de voisinage', "Nuisances, limites de propriété, dégradations."],
      ['Réclamations financières', "Recouvrement de sommes dues, mises en demeure."],
      ['Dommages et intérêts', "Évaluation du préjudice et demande de réparation."],
      ['Résolution des conflits', "Médiation et protocole d'accord signé par les parties."]
    ]
  },
  {
    slug: 'affaires',
    tag: 'Sécurisez vos projets',
    name: 'Droit des affaires',
    short: 'Créer, protéger et transmettre votre entreprise à Los Santos.',
    intro: "Les entreprises de Los Santos vivent de contrats. Nous les rédigeons pour qu'ils tiennent le jour où un associé, un fournisseur ou un client conteste.",
    services: [
      ["Création d'entreprise", "Statuts, répartition des parts, dossier de licence auprès de la mairie."],
      ['Contrats commerciaux', "Fourniture, partenariat, exclusivité, prestations de service."],
      ['Litiges entre entreprises', "Impayés, concurrence déloyale, rupture de contrat."],
      ['Accompagnement des entrepreneurs', "Conseil juridique régulier pour les dirigeants."],
      ["Cession et reprise d'entreprise", "Audit, protocole de cession, transfert des actifs."]
    ]
  },
  {
    slug: 'immobilier',
    tag: 'Protégez vos biens',
    name: 'Droit immobilier',
    short: 'Achat, vente, location et litiges sur les biens.',
    intro: "Une propriété représente souvent l'investissement d'une vie RP. Nous sécurisons chaque transaction et défendons vos droits en cas de litige.",
    services: [
      ['Achat et vente de propriétés', "Compromis, vérification du titre, acte de vente."],
      ['Litiges immobiliers', "Vices cachés, occupation sans droit, désaccords sur le prix."],
      ['Contrats de location', "Baux d'habitation et commerciaux, état des lieux."],
      ['Conseil aux propriétaires', "Gestion locative, impayés, expulsion."]
    ]
  },
  {
    slug: 'administratif-routier',
    tag: 'Contestez vos sanctions',
    name: 'Droit administratif et routier',
    short: 'Amendes, permis, sanctions et litiges avec les administrations.',
    intro: "Une décision administrative se conteste dans des délais courts. Nous vérifions la procédure, rassemblons les preuves et portons la contestation devant l'autorité compétente.",
    services: [
      ['Contestation de contraventions', "Amendes routières, stationnement, excès de vitesse."],
      ['Litiges avec les administrations', "Mairie, services de l'État, licences refusées."],
      ['Contestation de sanctions', "Sanctions administratives et décisions disciplinaires."],
      ['Permis de conduire', "Suspension, retrait de points, annulation."]
    ]
  },
  {
    slug: 'conseil',
    tag: 'Un soutien sur mesure',
    name: 'Conseil et accompagnement',
    short: 'Consultations, médiation et rédaction de vos documents officiels.',
    intro: "Avant de signer, de vous engager ou de répondre à une mise en demeure, prenez conseil. Une consultation coûte toujours moins cher qu'un procès.",
    services: [
      ['Consultations juridiques', "Réponse claire à une question précise, sur rendez-vous."],
      ['Conseils personnalisés', "Suivi régulier pour particuliers et organisations."],
      ['Médiation', "Un tiers neutre pour renouer le dialogue entre les parties."],
      ['Négociation entre parties', "Mandat de négociation, accord transactionnel."],
      ['Rédaction de documents officiels', "Attestations, contrats, procurations, courriers formels."]
    ]
  }
];

export const DOMAIN_BY_SLUG = Object.fromEntries(DOMAINS.map(d => [d.slug, d]));

// Catégories de dossier : une affaire se clôture une fois réglée ; un contrat de suivi (entreprise cliente) reste ouvert
export const CASE_CATEGORIES = [
  { key: 'affaire', label: 'Affaire', hint: 'Procédure ponctuelle : clôturée une fois réglée' },
  { key: 'contrat', label: 'Contrat de suivi', hint: 'Accompagnement continu d’une entreprise (contrats, documents) : reste ouvert' },
  { key: 'consultation', label: 'Consultation', hint: 'Conseil ponctuel, sans procédure' }
];
export const CATEGORY_BY_KEY = Object.fromEntries(CASE_CATEGORIES.map(c => [c.key, c]));
export const categoryOf = c => (CATEGORY_BY_KEY[c?.category] ? c.category : c?.docs_company_id ? 'contrat' : 'affaire');
export const categoryPill = key => `<span class="pill cat-${key}" title="${CATEGORY_BY_KEY[key]?.hint || ''}">${CATEGORY_BY_KEY[key]?.label || 'Affaire'}</span>`;

export const STATUSES = [
  { key: 'recue',        label: 'Demande reçue',          step: 1 },
  { key: 'attente',      label: 'En attente de traitement', step: 1 },
  { key: 'attribue',     label: 'Avocat attribué',        step: 2 },
  { key: 'rdv',          label: 'Rendez-vous programmé',  step: 3 },
  { key: 'en_cours',     label: 'En cours de traitement', step: 3 },
  { key: 'attente_docs', label: 'En attente de documents', step: 3 },
  { key: 'cloture',      label: 'Dossier clôturé',        step: 4 },
  { key: 'refuse',       label: 'Demande refusée',        step: 4 }
];

export const STATUS_BY_KEY = Object.fromEntries(STATUSES.map(s => [s.key, s]));
export const CLOSED_STATUSES = ['cloture', 'refuse'];

export const ROLES = ['Citoyen', 'Avocat', 'Responsable juridique', 'Direction'];
export const ROLE = { CITOYEN: 0, AVOCAT: 1, RESPONSABLE: 2, DIRECTION: 3 };

export const WEEKDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

// ── Actes juridiques rédigés par le cabinet, regroupés par secteur.
// Ajoutez ou retirez des actes ici : pages domaines, prise de rendez-vous et demandes se mettent à jour.
// ── Modules documentaires (rédaction d'actes), tarifs par mois d'abonnement.
// Valeurs initiales : ensuite tout se gère dans Administration → Prestations.
const M = '/ mois';
export const DOC_MODULES = [
  { domain: 'affaires', group: 'Service B2B documentaire · Accès', items: [
    ['Accès au service de rédaction', 99900, M, 'Obligatoire pour souscrire aux modules documentaires (compris dans les packs). Salon privé Discord avec le secrétariat du cabinet, signature par votre avocat référent.']] },
  // Packs : accès compris, rédaction illimitée de tous les modèles du pack (prix de la semaine)
  { domain: 'affaires', group: 'Service B2B documentaire · Packs', items: [
    ['Pack Employeur', 299900, '/ semaine', 'Accès compris. Contrats de travail et documents RH (20 modèles), formule Standard. Sans les licenciements ni la rupture conventionnelle.'],
    ['Pack Commerce', 349900, '/ semaine', 'Accès compris. Contrats commerciaux et prestataires (28 modèles), formule Standard. Sans les statuts, cessions de parts ni PV.'],
    ['Pack Intégral', 499900, '/ semaine', 'Recommandé. Accès compris, les 86 modèles du cabinet (salariés, licenciements, commerce, société, immobilier, particuliers, sur mesure) et les clauses Premium dès la 1re semaine. Soit 999.800 $ pour 2 semaines et 1.425.000 $ pour 3 semaines, moins cher que les packs Employeur + Commerce réunis (649.800 $ la semaine).']] },
  { domain: 'affaires', group: 'Modules documentaires · Activité commerciale', items: [
    ['Contrat de sous-traitance', 19900], ['Déclaration de nom commercial fictif (DBA)', 14900], ['Conditions Générales de Vente (CGV)', 19900],
    ['Contrat de vente de marchandises', 17900], ['Contrat de location commerciale de biens mobiliers', 16900], ['Accord de sûreté et déclaration UCC-1', 22900],
    ['Notification de vente en bloc aux créanciers', 19900], ['Mise en demeure de paiement (B2B)', 9900], ['Accord de confidentialité (NDA)', 14900],
    ['Lettre d\'intention (LOI / Term Sheet)', 19900], ['Reconnaissance de dette', 9900], ['Protocole transactionnel', 24900],
    ['Bail commercial immobilier', 29900], ['Contrat commercial B2B', 59900], ['Avenant à contrat commercial', 24900]] },
  { domain: 'affaires', group: 'Modules documentaires · Vie sociale et corporative', items: [
    ['Statuts de Corporation (Articles of Incorporation)', 39900], ['Articles d\'organisation LLC', 34900], ['Accord d\'exploitation LLC', 29900],
    ['Règlement intérieur de Corporation (Bylaws)', 24900], ['Procès-verbal d\'assemblée générale', 9900], ['Procès-verbal de conseil d\'administration', 7900],
    ['Convocation d\'assemblée générale', 5900], ['Registre des actionnaires', 7900], ['Certificat de dissolution de société', 24900],
    ['Pacte d\'actionnaires', 39900], ['Cession de parts sociales / actions', 24900]] },
  { domain: 'affaires', group: 'Modules documentaires · Contrats de travail', items: [
    ['Contrat à Durée Indéterminée (CDI)', 14900], ['Contrat à Durée Déterminée (CDD)', 12900], ['Contrat de Travail Temporaire (CTT)', 12900],
    ['Contrat d\'alternance', 11900], ['Convention de stage', 9900]] },
  { domain: 'affaires', group: 'Modules documentaires · Documents RH', items: [
    ['Avenant au contrat de travail', 7900], ['Lettre d\'avertissement', 4900], ['Mise à pied disciplinaire', 6900], ['Certificat de travail', 3900],
    ['Attestation employeur', 3900], ['Reçu pour solde de tout compte', 4900], ['Règlement intérieur d\'entreprise', 39900],
    ['Lettre de promotion / changement de poste', 6900], ['Mise en demeure salarié (absence injustifiée)', 7900],
    ['Programme de Prévention des Risques (IIPP)', 24900], ['Déclaration d\'accident du travail (DRI-SA)', 8900],
    ['Convention collective d\'entreprise', 34900], ['Promesse d\'embauche', 7900]] },
  { domain: 'affaires', group: 'Modules documentaires · Rupture du contrat', items: [
    ['Lettre de licenciement économique', 19900], ['Lettre de licenciement pour faute', 22900], ['Rupture conventionnelle', 17900],
    ['Acceptation de démission', 4900], ['Notification WARN de licenciement collectif', 29900], ['Convocation à entretien préalable de licenciement', 14900]] },
  { domain: 'immobilier', group: 'Rédaction d\'actes · Actes immobiliers', items: [
    ['Bail d\'habitation', 19900], ['Bail commercial immobilier', 29900], ['Avenant au bail', 7900], ['État des lieux', 7900], ['Quittance de loyer', 3900],
    ['Congé et résiliation du bail', 6900], ['Mise en demeure pour loyers impayés', 7900], ['Résiliation du bail pour impayés', 9900],
    ['Promesse de vente immobilière', 19900], ['Acte de vente immobilière', 34900], ['Mandat immobilier', 14900]] },
  // Honoraires de l'avocat en droit immobilier (prestation réalisée par le cabinet, à l'acte)
  { domain: 'immobilier', group: 'Honoraires · Droit immobilier', items: [
    ['Consultation en droit immobilier', 4900, '/ acte', 'Premier rendez-vous : analyse de votre situation et conseils.'],
    ['Rédaction d’un bail par l’avocat', 14900, '/ acte', 'Bail d’habitation ou commercial rédigé et relu par un avocat, adapté à votre bien.'],
    ['Rédaction d’un acte de vente par l’avocat', 29900, '/ acte', 'Promesse et acte de vente rédigés par un avocat, vérification du vendeur et du bien.'],
    ['Vérification d’un bien avant achat', 9900, '/ acte', 'Contrôle de la propriété du vendeur, des occupants et des charges déclarées.'],
    ['Présence de l’avocat à la signature', 9900, '/ acte', 'Un avocat assiste les parties lors de la signature de l’acte.'],
    ['État des lieux en présence de l’avocat', 7900, '/ acte', 'Constat contradictoire dressé avec un avocat du cabinet.'],
    ['Recouvrement de loyers impayés', 12900, '/ acte', 'Mise en demeure, négociation d’un échéancier et suivi du paiement.'],
    ['Litige locatif ou immobilier', 19900, '/ acte', 'Dépôt de garantie, dégradations, vices, occupation sans droit : défense de vos intérêts.'],
    ['Procédure de libération des lieux devant le juge', 29900, '/ acte', 'Saisine du juge pour obtenir le départ d’un occupant : aucune expulsion sans décision de justice.']] },
  { domain: 'civil', group: 'Rédaction d\'actes · Actes entre particuliers', items: [['Reconnaissance de dette', 9900], ['Protocole transactionnel', 24900],
    ['Acte de vente de véhicule', 9900], ['Contrat de location de véhicule', 7900], ['Contrat de vente d\'un bien', 6900], ['Contrat de prêt d\'argent', 9900],
    ['Procuration', 6900], ['Contrat de dépôt et de garde', 6900], ['Attestation sur l\'honneur', 3900], ['Mise en demeure (courrier)', 5900]] },
  { domain: 'affaires', group: 'Modules documentaires · Prestataires et partenaires', items: [
    ['Contrat de prestataire indépendant', 19900], ['Accord de non-concurrence', 9900], ['Contrat de prestation de services', 19900], ['Contrat de partenariat', 24900],
    ['Contrat de sponsoring', 14900], ['Contrat de franchise', 39900], ['Contrat de distribution', 29900], ['Contrat d\'agent commercial', 24900], ['Licence de marque', 24900],
    ['Contrat de prestation événementielle', 14900], ['Contrat de transport et de livraison', 12900], ['Contrat d\'entretien et de maintenance', 12900],
    ['Contrat de sécurité privée', 19900], ['Cession de fonds de commerce', 39900], ['Devis', 4900], ['Facture', 4900]] },
  { domain: 'conseil', group: 'Rédaction d\'actes · Sur mesure', items: [
    ['Contrat sur mesure', 29900, M, 'Tout contrat absent du catalogue : vous rédigez vos articles, un avocat les relit et valide l’acte.'],
    ['Document sur mesure', 9900, M, 'Courrier, attestation ou acte unilatéral libre, relu et validé par un avocat.']] },
  // Grille tarifaire du cabinet (montants indicatifs, devis ferme à l'ouverture du dossier)
  { domain: 'conseil', group: 'Contrats de représentation continue · Particulier', items: [
    ['Représentation continue particulier — hebdomadaire', 49900, '/ semaine', 'Représentation juridique continue, tout inclus (supplément possible pour les très grosses affaires).'],
    ['Représentation continue particulier — mensuelle', 149900, M, 'Représentation juridique continue, tout inclus (supplément possible pour les très grosses affaires).'],
    ['Représentation continue particulier — trimestrielle', 399900, '/ trimestre', 'Représentation juridique continue, tout inclus (supplément possible pour les très grosses affaires).']] },
  { domain: 'conseil', group: 'Contrats de représentation continue · Entreprise', items: [
    ['Représentation continue entreprise — hebdomadaire', 124750, '/ semaine', 'Représentation juridique continue, tout inclus (supplément possible pour les très grosses affaires).'],
    ['Représentation continue entreprise — mensuelle', 374750, M, 'Représentation juridique continue, tout inclus (supplément possible pour les très grosses affaires).'],
    ['Représentation continue entreprise — trimestrielle', 999750, '/ trimestre', 'Représentation juridique continue, tout inclus (supplément possible pour les très grosses affaires).']] },
  { domain: 'conseil', group: 'Conseil juridique', items: [
    ['Analyse de contrat', 14900, '/ acte', 'Étude approfondie d’un contrat fourni.'], ['Rédaction d’acte sur mesure', 19900, '/ acte', 'Rédaction sur mesure d’un acte ou d’un contrat.']] },
  { domain: 'conseil', group: 'Représentation au tribunal', items: [
    ['Audience pénale', 69900, '/ audience', 'Représentation à une audience pénale.'], ['Audience civile', 49900, '/ audience', 'Représentation à une audience civile.'],
    ['Procédure complète', 99900, '', 'Suivi intégral d’une procédure, de l’instruction au jugement.']] },
  { domain: 'conseil', group: 'Suivi sur dossier', items: [
    ['Heure d’avocat', 9900, '/ heure', 'Travail d’un avocat du cabinet, taux horaire.'],
    ['Heure d’avocat associé', 19900, '/ heure', 'Travail d’un associé fondateur, taux horaire.']] }
];
// Conditions du service documentaire (affichées sur la page Droit des affaires et dans les honoraires)
export const DOC_TERMS = [
  ['Deux formules', 'Standard, 1 semaine : le document complet, les clauses imposées par la loi et 3 clauses proposées. Premium, 3 semaines : toutes les clauses modifiables, clause libre, clauses avancées, fiche de poste en annexe et mention « Édition Premium ».'],
  ['Tarification des modules', 'Standard : le prix d’une semaine. Premium : le prix de 3 semaines. Le Pack Intégral inclut les clauses Premium dès la 1re semaine. Quand un tarif est affiché au mois, une semaine en coûte le quart (arrondi à 100 $).'],
  ['Accès obligatoire', 'L’accès au service de rédaction est obligatoire pour les entreprises et ne donne pas accès aux documents : chaque type de document est souscrit séparément.'],
  ['Sans abonnement', 'Le cabinet rédige l’acte pour vous et vous le signez dans votre espace client : il est facturé à l’acte, au prix de 2 semaines du modèle en Standard, 4 en Premium (exemple : un CDI Standard, 99.800 $). Dès 2 actes du même modèle par semaine, l’abonnement revient moins cher.'],
  ['Particuliers : à l’acte', 'Les actes immobiliers (bail, état des lieux, quittance, congé, vente, mandat), les actes entre particuliers et les actes sur mesure se paient à l’acte, en votre nom propre, sans l’accès au service : chaque paiement validé donne droit à un document, en Standard ou en Premium.'],
  ['Entreprises : rédaction illimitée', 'Sur la durée de l’abonnement actif, autant de documents que nécessaire pour chaque modèle souscrit.'],
  ['Corrections', 'Possibles dans les 15 minutes suivant la livraison de chaque document.'],
  ['Confidentialité absolue', 'Un salon privé dédié à votre entreprise, accessible uniquement à vos collaborateurs habilités et à votre avocat référent.'],
  ['Signature', 'Chaque document est signé électroniquement par votre avocat référent et par vous-même (et, en option, par le salarié concerné). Reconductible chaque semaine ou toutes les 3 semaines.']
];


// ── Module pénal (tarifs du cabinet). Valeurs initiales : ensuite tout se gère dans Administration → Prestations.
export const PENAL_MODULE = [
  { group: 'Défense et procédure pénale', items: [
    ['Consultation juridique pénale', 4900], ['Analyse et étude de dossier pénal', 9900], ["Assistance lors d'une interpellation", 7900],
    ["Assistance lors d'un interrogatoire", 9900], ['Assistance en garde à vue', 12900], ['Demande de remise en liberté', 14900],
    ['Demande de libération sous caution', 14900], ["Contestation d'une arrestation", 12900], ["Contestation d'une mise en accusation", 14900],
    ["Constitution d'un dossier de défense", 19900]] },
  { group: 'Représentation et défense', items: [
    ['Représentation devant le tribunal', 24900], ['Plaidoirie de défense pénale', 19900], ['Défense pour infraction routière', 9900],
    ['Défense pour délit mineur', 14900], ['Défense pour délit majeur', 24900], ['Défense pour crime grave', 39900],
    ["Défense dans une affaire de trafic", 29900], ['Défense dans une affaire de violences', 24900]] },
  { group: 'Recours et contestations', items: [
    ["Demande d'annulation de procédure", 19900], ["Contestation d'une preuve", 14900], ["Contestation d'une saisie judiciaire", 12900],
    ['Demande de réduction de peine', 14900], ['Demande de révision de peine', 17900], ['Demande de grâce auprès du Gouverneur', 29900],
    ['Demande de réexamen judiciaire', 19900]] },
  { group: 'Documents et actes judiciaires', items: [
    ['Lettre de mise en demeure judiciaire', 7900], ['Dépôt de plainte', 5900], ['Constitution de partie civile', 12900],
    ['Demande de classement sans suite', 14900], ['Recours contre une décision judiciaire', 19900]] }
];

// Grille 2026-12 : les prix ci-dessus sont la base d'origine ; ils sont multipliés selon la clientèle visée
// (salaires de 3 à 6 millions $ par semaine). Le pénal courant reste abordable pour un particulier, le B2B monte davantage.
export function priceFactor(domain, group) {
  if (/^Service B2B/.test(group)) return 8;
  if (/^(Modules documentaires|Rédaction d'actes)/.test(group)) return 4;
  if (/Représentation continue · Particulier/i.test(group)) return 3;
  if (domain === 'penal' || /^(Contrats de représentation continue|Conseil juridique|Représentation au tribunal|Suivi sur dossier|Honoraires)/.test(group)) return 5;
  return 1;
}
// Prix d'entrée et accès B2B ajustés à la main (grille 2026-12, révision 2) : prix final, après coefficient
export const PRICE_OVERRIDE = {
  'Consultation juridique pénale': 14900, 'Assistance lors d\'une interpellation': 24900, 'Consultation en droit immobilier': 14900
};
// Grille 2026-12 révision 3 : service documentaire facturé à la semaine (« / semaine »), prix saisis à la semaine.
// Modules d'entreprise = base × 3,35 ; actes (particuliers, sur mesure) = base × 2,5 ; accès et packs à prix fixe.
export const DOC_WEEK_FIXED = { 'Accès au service de rédaction': 99900, 'Pack Employeur': 299900, 'Pack Commerce': 349900, 'Pack Intégral': 499900 };
const round900 = v => Math.max(900, Math.round(v / 1000) * 1000 - 100);
export const docWeekly = (name, base, group) => DOC_WEEK_FIXED[name] ?? round900(base * (/^Rédaction d'actes/.test(group) ? 2.5 : 3.35));
export const scalePrice = (price, k) => price === null || price === undefined || k === 1 ? price : Math.max(0, Math.round(price * k / 1000) * 1000 - 100);

// Lignes initiales de la table « services » (générées dans db/schema.sql par scripts/seed-services.mjs)
// base : prix d'origine (avant la grille 2026-12), price : prix en vigueur
export function seedServiceRows() {
  const rows = [];
  let order = 0;
  for (const g of PENAL_MODULE) for (const [name, price] of g.items) rows.push({ domain: 'penal', group: g.group, name, description: '', base: price, scaled: scalePrice(price, priceFactor('penal', g.group)), price: PRICE_OVERRIDE[name] ?? scalePrice(price, priceFactor('penal', g.group)), unit: '/ acte', sort: order++ });
  for (const d of DOMAINS) {
    if (d.slug === 'penal') continue;
    for (const [name, description] of d.services) rows.push({ domain: d.slug, group: 'Accompagnement', name, description, price: null, unit: '', sort: order++ });
  }
  for (const g of DOC_MODULES) for (const [name, price, unit = M, description = ''] of g.items) {
    const doc = isDocGroup(g.group);
    rows.push({ domain: g.domain, group: g.group, name, description, base: price, scaled: scalePrice(price, priceFactor(g.domain, g.group)),
      price: doc ? docWeekly(name, price, g.group) : PRICE_OVERRIDE[name] ?? scalePrice(price, priceFactor(g.domain, g.group)), unit: doc ? '/ semaine' : unit, doc, sort: order++ });
  }
  return rows;
}

// Prestation libre quand rien ne correspond
export const OTHER_SERVICE = 'Autre demande';

export const PRICE_UNITS = ['', '/ mois', '/ trimestre', '/ semaine', '/ heure', '/ audience', '/ acte'];

// $4 900 / mois · Offert · Sur devis
export function fmtPrice(price, unit = '') {
  if (price === null || price === undefined) return 'Sur devis';
  if (Number(price) === 0) return 'Offert';
  // Montants à points (4.900 $), comme partout sur le site
  return String(Math.round(Number(price))).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '\u00a0$' + (unit ? ' ' + unit : '');
}
// Ce qui se paie au rendez-vous (et non un module de rédaction en ligne ou un abonnement au service)
// ── Affichage des tarifs documentaires (Administration › Paramètres) : « semaine » (défaut) ou « mois ».
// Le catalogue garde le tarif saisi (souvent mensuel) ; en mode semaine, on affiche ce que le client paie vraiment :
// une semaine (entreprises) ou un acte (rédaction d'actes, payée à l'acte par les particuliers).
export const PRICE_DISPLAY = { semaine: 'Par semaine et à l’acte (recommandé)', mois: 'Par mois' };
export const isDocGroup = g => /^(Modules documentaires|Service B2B|Rédaction d'actes)/.test(g || '');
export const isActGroup = g => /^Rédaction d'actes/.test(g || '');
// Prix d'une semaine d'après un tarif et son unité (mensuel ÷ 4, trimestriel ÷ 12, arrondi à 100 $)
export function weekOf(price, unit) {
  if (price === null || price === undefined) return null;
  const u = unit || '/ mois', w = u === '/ semaine' ? price : u === '/ trimestre' ? price / 12 : price / 4;
  return Math.max(100, Math.round(w / 100) * 100);
}
// Prestation telle qu'affichée au public ; null = masquée (accès trimestriel, en double en mode semaine)
export function displayService(s, mode = 'semaine') {
  const unit = s.price_unit || '';
  if (!isDocGroup(s.group_name) || s.price === null || s.price === undefined || !['/ mois', '/ trimestre', '/ semaine'].includes(unit)) return s;
  const act = isActGroup(s.group_name), week = weekOf(s.price, unit);
  if (mode === 'mois') return act ? { ...s, price: week, price_unit: '/ acte' } : unit === '/ semaine' ? { ...s, price: week * 4, price_unit: '/ mois' } : s;
  if (/^Service B2B/.test(s.group_name) && unit === '/ trimestre') return null;
  return { ...s, price: week, price_unit: act ? '/ acte' : '/ semaine', catalog_price: s.price, catalog_unit: unit };
}
export const isBookable = s => !/^(Modules documentaires|Service B2B|Rédaction d'actes)/.test(s.group_name || s.group || '');

// Photos du site remplaçables depuis Administration → Photos du site
export const SITE_PHOTOS = [
  { key: 'hero', label: 'Accueil : grande photo', where: 'Fond de la page d’accueil', ratio: '16/9' },
  { key: 'facade', label: 'Façade du cabinet', where: 'Page Le cabinet, domaine Immobilier', ratio: '16/9' },
  { key: 'bureau', label: 'Bureaux', where: 'Domaine Droit des affaires', ratio: '16/9' },
  { key: 'reunion', label: 'Salle de réunion', where: 'Page Le cabinet, domaine Droit civil', ratio: '3/2' },
  { key: 'bibliotheque', label: 'Bibliothèque', where: 'Accueil, Le cabinet, Recrutement, Conseil', ratio: '4/5' },
  { key: 'tribunal', label: 'Palais de justice', where: 'Expertises, Le cabinet, Pénal, Routier', ratio: '3/2' }
];
