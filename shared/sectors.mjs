// Secteurs d'activité des entreprises clientes : postes types, missions, clauses proposées.
// Partagé entre le serveur (contrats PDF) et le navigateur (générateur de contrats).
// Les seuls textes cités sont ceux publiés sur LégiFrat (inventaire du 4 novembre 2026) :
//   Code pénal 340-3, 360-1 à 360-3, 410-1, 410-4, 430-3 à 430-5 ; CGI 220-3 ; décrets 2026-005, 2026-011, 2026-016.
// Une clause sans référence est une règle contractuelle librement fixée par l'entreprise.

// Clauses imposées par la loi selon l'activité (ajoutées d'office, non décochables)
const ALCOOL = {
  id: 'alcool', title: 'Vente d’alcool et de tabac', required: true,
  text: 'Le Salarié ne vend ni ne sert de boissons alcoolisées ou de produits du tabac à une personne de moins de 21 ans. Il contrôle l’identité de tout client paraissant avoir moins de 27 ans (Code pénal de FratWorld, art. 430-3 et 430-4). L’Employeur garantit détenir la licence officielle exigée pour ces ventes.'
};
const JEUX = {
  id: 'jeux', title: 'Jeux d’argent', required: true,
  text: 'Le Salarié interdit l’accès aux jeux d’argent aux personnes de moins de 21 ans et vérifie l’âge de chaque joueur (Code pénal de FratWorld, art. 430-5). L’Employeur garantit détenir l’autorisation officielle d’exploitation de l’établissement.'
};
const ARMES = {
  id: 'armes', title: 'Port d’arme', required: true,
  text: 'Lorsque ses fonctions l’exigent, le Salarié peut être armé (décret n° 2026-016). Il porte uniquement une arme enregistrée, toujours dissimulée (décret n° 2026-005), et s’interdit toute exhibition d’arme en public (Code pénal, art. 360-2 et 360-3). L’Employeur vérifie que le Salarié détient un permis valide.'
};

// Clauses proposées à toutes les entreprises
export const GENERAL_CLAUSES = [
  { id: 'confidentialite', title: 'Confidentialité renforcée', text: 'Le Salarié s’engage à ne divulguer aucune information relative aux clients, aux prix, aux stocks, aux fournisseurs et aux comptes de l’Entreprise, pendant la durée du contrat et pendant 30 jours après sa fin.' },
  { id: 'caisse', title: 'Fonds et caisse', text: 'Les fonds, véhicules et biens confiés au Salarié restent la propriété de l’Entreprise et ne peuvent être utilisés qu’à l’usage prévu (Code pénal, art. 410-4). Toute recette est déclarée et inscrite au registre de l’Entreprise le jour même (CGI, art. 220-3).' },
  { id: 'prime', title: 'Prime sur objectifs', text: 'En complément de sa rémunération, le Salarié peut percevoir une prime de [montant] $ lorsque les objectifs fixés par la direction sont atteints. La prime est versée dans l’enveloppe des salaires de l’Entreprise.' },
  { id: 'vehicule', title: 'Véhicule de service', text: 'L’Employeur met à disposition du Salarié un véhicule de service, réservé aux missions de l’Entreprise. Le Salarié le restitue à première demande et à la fin du contrat. Les infractions commises au volant sont à sa charge.' },
  { id: 'materiel', title: 'Matériel et téléphone', text: 'Le matériel confié au Salarié (téléphone, tablette, clés, badge) reste la propriété de l’Entreprise. Il est restitué à la fin du contrat.' },
  { id: 'disponibilite', title: 'Disponibilité et événements', text: 'Le Salarié peut être sollicité en dehors de ses horaires habituels lors d’événements organisés par l’Entreprise, avec un préavis de 24 heures. Ces heures sont rémunérées au même taux.' },
  { id: 'non_sollicitation', title: 'Non-sollicitation de la clientèle', text: 'Pendant 14 jours après la fin du contrat, le Salarié s’interdit de démarcher pour son compte ou pour un concurrent les clients qu’il a suivis au sein de l’Entreprise.' }
];

export const SECTORS = [
  { key: 'automobile', commission: 'du prix de chaque véhicule qu’il vend', label: 'Automobile', example: 'Vente de véhicules neufs et d’occasion',
    positions: [
      { title: 'Gérant de concession', missions: ['Diriger la concession et son équipe (recrutement, planning, encadrement)', 'Fixer les objectifs de vente et suivre les résultats', 'Valider les prix, remises, reprises et commandes de véhicules', 'Gérer le stock et les relations avec les fournisseurs', 'Tenir la caisse et le registre des ventes avec leurs justificatifs', 'Veiller au respect des règles de vente et de sécurité de la concession', 'Traiter les réclamations des clients', 'Rendre compte de l’activité à la direction'] },
      { title: 'Commercial automobile', missions: ['Accueillir et conseiller les clients en concession', 'Présenter les véhicules et organiser les essais', 'Établir les devis et conclure les ventes', 'Enregistrer chaque vente avec ses justificatifs'] },
      { title: 'Responsable des ventes', missions: ['Encadrer et former l’équipe commerciale', 'Valider les ventes, remises et reprises', 'Suivre le stock et les commandes de véhicules', 'Rendre compte des résultats à la direction'] },
      { title: 'Responsable des occasions', missions: ['Estimer et racheter les véhicules d’occasion', 'Contrôler l’état des véhicules repris', 'Fixer les prix de revente avec la direction'] },
      { title: 'Livreur / préparateur de véhicules', missions: ['Préparer les véhicules avant livraison', 'Livrer les véhicules aux clients', 'Tenir le parc propre et rangé'] }
    ],
    clauses: [
      { id: 'essais', title: 'Essais de véhicules', text: 'Avant tout essai, le Salarié vérifie le permis de conduire du client et, pour un deux-roues, le port du casque. Il accompagne l’essai et récupère le véhicule à son issue.' },
      { id: 'vehicules_confies', title: 'Véhicules confiés', text: 'Les véhicules de la concession ne peuvent être utilisés qu’à des fins professionnelles. Tout usage personnel sans accord écrit est interdit (Code pénal, art. 410-1 et 410-4).' },
      { id: 'remises', title: 'Remises et prix', text: 'Le Salarié applique les prix du catalogue. Toute remise doit être validée au préalable par un responsable.' }
    ] },
  { key: 'garage', commission: 'du montant de chaque intervention qu’il réalise', label: 'Garage et mécanique', example: 'Réparation, entretien et personnalisation de véhicules',
    positions: [
      { title: 'Mécanicien', missions: ['Diagnostiquer et réparer les véhicules', 'Assurer l’entretien courant', 'Remplir la fiche d’intervention de chaque véhicule'] },
      { title: 'Chef d’atelier', missions: ['Répartir les interventions entre les mécaniciens', 'Contrôler la qualité des réparations', 'Gérer les pièces et le stock de l’atelier'] },
      { title: 'Dépanneur', missions: ['Intervenir sur les pannes et accidents', 'Remorquer les véhicules jusqu’à l’atelier', 'Établir le rapport d’intervention'] }
    ],
    clauses: [
      { id: 'vehicules_clients', title: 'Véhicules des clients', text: 'Les véhicules confiés par les clients ne sont déplacés que pour les besoins de l’intervention. Toute autre utilisation est interdite (Code pénal, art. 410-4).' },
      { id: 'facturation', title: 'Facturation des interventions', text: 'Chaque intervention fait l’objet d’une facture inscrite au registre de l’Entreprise (CGI, art. 220-3).' }
    ] },
  { key: 'restauration', commission: 'des ventes qu’il encaisse', label: 'Restauration et bars', example: 'Restaurant, bar, café, bar à chicha', required: [ALCOOL],
    note: 'Vente d’alcool et de tabac : licence officielle obligatoire, interdite aux et par les moins de 21 ans (CP 430-3, 430-4).',
    positions: [
      { title: 'Serveur', missions: ['Accueillir et placer les clients', 'Prendre les commandes et servir', 'Encaisser et tenir la caisse'] },
      { title: 'Barman', missions: ['Préparer et servir les boissons', 'Contrôler l’âge des clients', 'Tenir le stock du bar'] },
      { title: 'Cuisinier', missions: ['Préparer les plats de la carte', 'Respecter l’hygiène de la cuisine', 'Gérer les stocks et les commandes de produits'] },
      { title: 'Responsable de salle', missions: ['Organiser le service et les équipes', 'Gérer les réservations', 'Vérifier la caisse en fin de service'] }
    ],
    clauses: [
      { id: 'hygiene', title: 'Hygiène', text: 'Le Salarié respecte les règles d’hygiène fixées par l’Employeur pour la préparation et le service des aliments et des boissons.' },
      { id: 'repas', title: 'Repas', text: 'Le Salarié bénéficie d’un repas offert par service effectué.' }
    ] },
  { key: 'nuit', commission: 'des consommations et prestations qu’il vend', label: 'Divertissement et vie nocturne', example: 'Boîte de nuit, club, salle de spectacle', required: [ALCOOL],
    note: 'Vente d’alcool et de tabac : licence officielle obligatoire, interdite aux et par les moins de 21 ans (CP 430-3, 430-4).',
    positions: [
      { title: 'Barman', missions: ['Préparer et servir les boissons', 'Contrôler l’âge des clients', 'Tenir le stock du bar'] },
      { title: 'Agent d’accueil et de sécurité', missions: ['Filtrer les entrées et contrôler les identités', 'Veiller au calme et à la sécurité des clients', 'Signaler tout incident à la direction'] },
      { title: 'Danseur / artiste', missions: ['Assurer les prestations prévues au planning', 'Respecter les consignes de la direction et des clients'] },
      { title: 'Responsable de soirée', missions: ['Organiser les soirées et le planning', 'Encadrer l’équipe sur place', 'Vérifier la caisse en fin de soirée'] }
    ],
    clauses: [
      { id: 'tenue_scene', title: 'Tenue de scène', text: 'Les tenues de scène et de soirée sont fournies par l’Employeur et restent sa propriété.' },
      { id: 'image', title: 'Droit à l’image', text: 'Le Salarié autorise l’Employeur à utiliser son image prise lors des soirées pour la communication de l’établissement, pendant la durée du contrat.' }
    ] },
  { key: 'casino', commission: 'des mises encaissées à ses tables', label: 'Casino et jeux d’argent', example: 'Casino, salle de jeux', required: [JEUX],
    note: 'Jeux d’argent : autorisation officielle obligatoire, interdits aux moins de 21 ans (CP 430-5). Ajoutez la clause « alcool » si l’établissement sert des boissons.',
    positions: [
      { title: 'Croupier', missions: ['Animer les tables de jeu', 'Appliquer les règles de chaque jeu', 'Contrôler les mises et les gains'] },
      { title: 'Caissier', missions: ['Échanger les jetons', 'Tenir et vérifier la caisse', 'Vérifier l’âge des joueurs'] },
      { title: 'Responsable de salle de jeux', missions: ['Superviser les tables et les croupiers', 'Traiter les litiges entre joueurs', 'Contrôler la caisse en fin de service'] }
    ],
    clauses: [ALCOOL_OPTIONAL(), { id: 'jeu_personnel', title: 'Jeu du personnel', text: 'Le Salarié s’interdit de jouer dans l’établissement pendant et en dehors de ses heures de service.' }] },
  { key: 'commerce', commission: 'des ventes qu’il réalise', label: 'Commerce de détail', example: 'Supérette, magasin, station-service',
    note: 'Si le commerce vend de l’alcool ou du tabac, cochez la clause correspondante (CP 430-3, 430-4).',
    positions: [
      { title: 'Vendeur / caissier', missions: ['Accueillir et conseiller les clients', 'Encaisser les ventes', 'Mettre en rayon et tenir le magasin propre'] },
      { title: 'Responsable de magasin', missions: ['Gérer les stocks et les commandes', 'Encadrer les vendeurs', 'Vérifier la caisse chaque jour'] }
    ],
    clauses: [ALCOOL_OPTIONAL(), { id: 'vol', title: 'Prévention des vols', text: 'Le Salarié applique les consignes de l’Employeur en cas de vol ou de braquage et ne prend aucun risque pour sa sécurité.' }] },
  { key: 'transport', commission: 'du prix de chaque livraison effectuée', label: 'Transport et livraison', example: 'Livraison de colis, taxi, transport de marchandises',
    positions: [
      { title: 'Livreur', missions: ['Charger et livrer les colis', 'Faire signer les bons de livraison', 'Signaler les colis endommagés'] },
      { title: 'Chauffeur', missions: ['Transporter les clients ou les marchandises', 'Entretenir le véhicule confié', 'Respecter les horaires de tournée'] },
      { title: 'Responsable logistique', missions: ['Planifier les tournées', 'Suivre les livraisons et les retours', 'Gérer la flotte de véhicules'] }
    ],
    clauses: [
      { id: 'permis', title: 'Permis de conduire', text: 'Le Salarié détient un permis de conduire valide pour les véhicules qu’il utilise et informe sans délai l’Employeur de toute suspension.' },
      { id: 'marchandises', title: 'Marchandises transportées', text: 'Les marchandises transportées restent sous la responsabilité du Salarié jusqu’à leur remise au destinataire (Code pénal, art. 410-4).' }
    ] },
  { key: 'nautique', commission: 'du prix de chaque bateau ou aéronef qu’il vend ou loue', label: 'Nautique et aviation', example: 'Vente et location de bateaux et d’aéronefs, pilotage',
    positions: [
      { title: 'Conseiller commercial nautique et aérien', missions: ['Conseiller les clients et présenter les bateaux et aéronefs', 'Organiser les essais', 'Conclure les ventes et les locations'] },
      { title: 'Pilote', missions: ['Assurer les vols et les traversées', 'Vérifier l’appareil avant chaque départ', 'Tenir le carnet de bord'] },
      { title: 'Mécanicien nautique ou aéronautique', missions: ['Entretenir et réparer les bateaux et aéronefs', 'Contrôler la sécurité avant chaque livraison'] }
    ],
    clauses: [
      { id: 'brevet', title: 'Brevet ou licence de pilote', text: 'Le Salarié qui pilote un bateau ou un aéronef détient le brevet ou la licence exigé et le présente à l’Employeur avant toute mission.' },
      { id: 'appareils_confies', title: 'Appareils confiés', text: 'Les bateaux et aéronefs de l’Entreprise ne sont utilisés qu’à des fins professionnelles (Code pénal, art. 410-4).' }
    ] },
  { key: 'securite', commission: 'du montant de chaque contrat de protection qu’il conclut', label: 'Sécurité privée et armurerie', example: 'Agents de sécurité, protection rapprochée, vente d’armes', required: [ARMES],
    note: 'Agents armés autorisés (décret 2026-016), armes toujours dissimulées (décret 2026-005). La vente d’armes exige une licence officielle (CP 360-1).',
    positions: [
      { title: 'Agent de sécurité', missions: ['Surveiller les lieux confiés', 'Contrôler les accès', 'Rédiger un rapport après chaque incident'] },
      { title: 'Garde du corps', missions: ['Assurer la protection rapprochée du client', 'Préparer les déplacements', 'Évaluer les risques'] },
      { title: 'Vendeur en armurerie', missions: ['Conseiller les clients', 'Vérifier le permis de chaque acheteur', 'Enregistrer chaque vente d’arme'] }
    ],
    clauses: [
      { id: 'vente_armes', title: 'Vente d’armes', text: 'Le Salarié ne vend une arme qu’à un acheteur titulaire d’un permis valide, dans le cadre de la licence officielle de l’Entreprise (Code pénal, art. 360-1). Chaque vente est enregistrée.' },
      { id: 'rapport', title: 'Rapport d’intervention', text: 'Tout usage de la force ou de l’arme fait l’objet d’un rapport écrit remis à l’Employeur le jour même.' }
    ] },
  { key: 'immobilier', commission: 'du prix de chaque vente ou location qu’il conclut', label: 'Immobilier', example: 'Agence immobilière, gestion locative',
    positions: [
      { title: 'Agent immobilier', missions: ['Faire visiter les biens', 'Négocier les ventes et les locations', 'Préparer les dossiers des clients'] },
      { title: 'Gestionnaire locatif', missions: ['Encaisser les loyers', 'Suivre l’entretien des biens', 'Gérer les relations avec les locataires'] }
    ],
    clauses: [
      { id: 'cles', title: 'Clés et accès', text: 'Les clés des biens confiés sont remises au Salarié pour les seules visites et restituées le jour même.' },
      { id: 'fonds_clients', title: 'Fonds des clients', text: 'Les loyers et acomptes reçus des clients sont reversés sans délai à l’Entreprise (Code pénal, art. 410-4).' }
    ] },
  { key: 'conseil', commission: 'des honoraires des dossiers qu’il apporte', label: 'Services et conseil', example: 'Comptabilité, conseil, assurance, services aux entreprises',
    positions: [
      { title: 'Conseiller', missions: ['Recevoir et conseiller les clients', 'Préparer les dossiers et les documents', 'Assurer le suivi des demandes'] },
      { title: 'Assistant administratif', missions: ['Gérer l’agenda et l’accueil', 'Classer les documents', 'Tenir les registres de l’Entreprise'] },
      { title: 'Comptable', missions: ['Tenir le registre des recettes et dépenses', 'Préparer la déclaration hebdomadaire de l’Entreprise', 'Conserver les justificatifs'] }
    ],
    clauses: [
      { id: 'documents', title: 'Exactitude des documents', text: 'Le Salarié s’interdit d’établir ou d’utiliser un document inexact (Code pénal, art. 340-3) et conserve les justificatifs selon les consignes de l’Employeur (CGI, art. 220-3).' }
    ] },
  { key: 'sante', label: 'Santé et secours', example: 'Clinique, secours, soins',
    positions: [
      { title: 'Ambulancier', missions: ['Intervenir sur les appels de secours', 'Transporter les patients', 'Entretenir le matériel de secours'] },
      { title: 'Infirmier', missions: ['Prodiguer les soins prescrits', 'Suivre l’état des patients', 'Tenir les dossiers de soins'] },
      { title: 'Médecin', missions: ['Examiner et soigner les patients', 'Établir les certificats médicaux', 'Encadrer l’équipe soignante'] }
    ],
    clauses: [
      { id: 'secret_medical', title: 'Secret médical', text: 'Le Salarié garde le secret sur l’état de santé et l’identité des patients, pendant et après le contrat.' },
      { id: 'astreinte', title: 'Astreinte', text: 'Le Salarié peut être placé d’astreinte selon un planning remis une semaine à l’avance. Les interventions pendant l’astreinte sont rémunérées.' }
    ] },
  { key: 'production', commission: 'des ventes qu’il réalise', label: 'Production et agroalimentaire', example: 'Fabrication, culture, boissons, transformation',
    positions: [
      { title: 'Ouvrier de production', missions: ['Fabriquer et conditionner les produits', 'Respecter les consignes de qualité', 'Nettoyer le poste de travail'] },
      { title: 'Responsable de production', missions: ['Organiser la production', 'Contrôler la qualité des produits', 'Gérer les stocks de matières premières'] },
      { title: 'Commercial', missions: ['Démarcher les clients professionnels', 'Négocier les commandes', 'Suivre les livraisons'] }
    ],
    clauses: [
      { id: 'recettes', title: 'Recettes et procédés', text: 'Les recettes, procédés et fournisseurs de l’Entreprise sont confidentiels et ne peuvent être divulgués, pendant et après le contrat.' }
    ] },
  { key: 'medias', commission: 'des contrats publicitaires qu’il conclut', label: 'Médias et événementiel', example: 'Presse, radio, organisation d’événements',
    positions: [
      { title: 'Journaliste / reporter', missions: ['Recueillir et vérifier l’information', 'Rédiger et publier les articles', 'Respecter la ligne éditoriale'] },
      { title: 'Organisateur d’événements', missions: ['Préparer les événements', 'Coordonner les prestataires', 'Assurer le bon déroulement sur place'] },
      { title: 'Animateur', missions: ['Animer les émissions ou les événements', 'Préparer les contenus'] }
    ],
    clauses: [
      { id: 'droits', title: 'Droits sur les créations', text: 'Les contenus créés par le Salarié dans le cadre de ses fonctions appartiennent à l’Entreprise.' },
      { id: 'image', title: 'Droit à l’image', text: 'Le Salarié autorise l’Employeur à utiliser son image pour la communication de l’Entreprise, pendant la durée du contrat.' }
    ] },
  { key: 'juridique', commission: 'des honoraires des dossiers qu’il apporte au cabinet', label: 'Cabinet d’avocats et services juridiques', example: 'Conseil, défense et rédaction d’actes',
    positions: [
      { title: 'Avocat', missions: ['Recevoir, conseiller et défendre les clients du cabinet', 'Instruire les dossiers qui lui sont attribués', 'Représenter les clients devant les juridictions', 'Rédiger et relire les actes et contrats des clients'] },
      { title: 'Avocat associé', missions: ['Encadrer et répartir les dossiers entre les avocats', 'Valider les actes et contrats rédigés par le cabinet', 'Suivre les clients entreprises', 'Participer aux décisions de la direction'] },
      { title: 'Avocat stagiaire', missions: ['Assister les avocats dans l’étude des dossiers', 'Préparer les recherches et les projets d’actes', 'Accompagner les avocats aux audiences'] },
      { title: 'Juriste', missions: ['Effectuer les recherches juridiques', 'Préparer les projets de contrats et de courriers', 'Assurer la veille de la législation de FratWorld'] },
      { title: 'Secrétaire juridique', missions: ['Accueillir les clients et gérer les rendez-vous', 'Ouvrir et classer les dossiers', 'Tenir les registres du cabinet'] }
    ],
    clauses: [
      { id: 'secret', title: 'Secret professionnel', text: 'Le Salarié garde le secret sur tout ce qu’il apprend des clients et des dossiers du cabinet, pendant le contrat et sans limite de durée après sa fin. Il ne communique aucune pièce à un tiers sans l’accord de l’avocat en charge.' },
      { id: 'conflit', title: 'Conflits d’intérêts', text: 'Le Salarié signale à la direction tout lien personnel ou professionnel avec une partie adverse. Il ne peut pas conseiller ou défendre deux parties aux intérêts opposés dans la même affaire.' },
      { id: 'clientele', title: 'Clientèle du cabinet', text: 'Les clients suivis par le Salarié restent clients du cabinet. Pendant 14 jours après la fin du contrat, il s’interdit de les démarcher pour son propre compte ou pour un autre cabinet.' },
      { id: 'documents', title: 'Exactitude des documents', text: 'Le Salarié s’interdit d’établir ou d’utiliser un document inexact (Code pénal, art. 340-3) et conserve les pièces selon les consignes du cabinet.' }
    ] },
  { key: 'autre', label: 'Autre activité', example: 'Précisez l’activité exacte', positions: [], clauses: [] }
];

// Clause alcool facultative (casinos, commerces) : même texte que la clause obligatoire des bars
function ALCOOL_OPTIONAL() { return { ...ALCOOL, required: false, title: 'Vente d’alcool et de tabac (si l’entreprise en vend)' }; }

export const SECTOR_BY_KEY = Object.fromEntries(SECTORS.map(s => [s.key, s]));
export const sectorLabel = (key, activity) => `${SECTOR_BY_KEY[key]?.label || 'Autre activité'}${activity ? ` (${activity})` : ''}`;

// Une entreprise peut exercer plusieurs activités (ex. casino + restauration) : secteur principal puis secondaires
export const sectorsOf = co => [...new Set([co?.sector, ...(Array.isArray(co?.sectors_extra) ? co.sectors_extra : [])].filter(k => SECTOR_BY_KEY[k]))];
export const companySectorLabel = (co, activity = co?.activity) => {
  const keys = sectorsOf(co);
  return keys.length ? `${keys.map(k => SECTOR_BY_KEY[k].label).join(' + ')}${activity ? ` (${activity})` : ''}` : sectorLabel(co?.sector, activity);
};
// Postes proposés : ceux de chaque activité, sans doublon de titre
export const positionsOf = co => { const seen = new Set(); return sectorsOf(co).flatMap(k => SECTOR_BY_KEY[k].positions || []).filter(p => !seen.has(p.title) && (seen.add(p.title), true)); };
const keysOf = k => (Array.isArray(k) ? k : [k]).filter(x => SECTOR_BY_KEY[x]);

// Âge à une date (AAAA-MM-JJ)
export function ageAt(birth, at) {
  if (!birth || !at) return null;
  const [by, bm, bd] = birth.split('-').map(Number), [y, m, d] = at.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

// Clauses obligatoires d'un contrat selon le secteur (et l'âge du salarié pour l'alcool)
// sectorKey : une clé ou la liste des activités de l'entreprise (sectorsOf) — les obligations de chaque activité s'additionnent
export function requiredClauses(sectorKey, employee = {}, startDate = null) {
  const seen = new Set();
  const out = keysOf(sectorKey).flatMap(k => SECTOR_BY_KEY[k].required || []).filter(c => !seen.has(c.id) && (seen.add(c.id), true)).map(c => ({ id: c.id, title: c.title, text: c.text }));
  const age = ageAt(employee.birth_date, startDate);
  if (out.some(c => c.id === 'alcool') && age !== null && age < 21)
    out.push({ id: 'moins21', title: 'Salarié de moins de 21 ans', text: `Âgé de ${age} ans à sa prise de fonction, le Salarié ne vend ni ne sert lui-même de boissons alcoolisées ou de produits du tabac (Code pénal, art. 430-3 et 430-4).` });
  return out;
}

// Clauses proposées (secteur puis générales), sans doublon
export function suggestedClauses(sectorKey) {
  const ss = keysOf(sectorKey).map(k => SECTOR_BY_KEY[k]);
  const seen = new Set(ss.flatMap(s => s.required || []).map(c => c.id));
  return [...ss.flatMap(s => s.clauses || []), ...GENERAL_CLAUSES].filter(c => !seen.has(c.id) && (seen.add(c.id), true));
}

// ── Rémunération variable : fixe, fixe + commission, ou commission seule
export const PAY_MODES = { fixe: 'Salaire fixe', mixte: 'Fixe + commission', commission: 'Commission seule', ca: 'Variable selon le chiffre d’affaires' };
export const commissionBase = key => SECTOR_BY_KEY[key]?.commission || 'du chiffre d’affaires qu’il réalise pour l’Entreprise';
const $fmt = n => `${Number(n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} $`;
const pct = n => `${String(n).replace('.', ',')} %`;
// Résumé d'une ligne : « 2 500 $ par semaine + 10 % du prix de chaque véhicule qu’il vend »
export function payLabel(c) {
  const per = c.salary_period === 'semaine' ? 'par semaine' : 'par mois';
  const com = c.commission_rate ? `${pct(c.commission_rate)} ${c.commission_base || ''}`.trim() : c.commission_text || '';
  if (c.salary_mode === 'ca') {
    const base = c.ca_type === 'paliers' ? `selon le chiffre d’affaires de l’entreprise (${(c.ca_tiers || []).length} palier${(c.ca_tiers || []).length > 1 ? 's' : ''})` : `${pct(c.ca_rate)} du chiffre d’affaires de l’entreprise`;
    return `Variable : ${base}${c.salary > 0 ? `, minimum ${$fmt(c.salary)}` : ''}${c.salary_cap ? `, plafond ${$fmt(c.salary_cap)}` : ''} ${per}`;
  }
  if (c.salary_mode === 'commission') return `Commission : ${com}`;
  return `${$fmt(c.salary)} ${per}${com ? ` + ${com}` : ''}`;
}
