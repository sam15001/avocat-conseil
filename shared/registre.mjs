// Registre des prestations : ce qu'est chaque prestation, quand la proposer, comment l'expliquer au client,
// et sur quels textes de LégiFrat elle s'appuie. Références vérifiées sur legifrat.fr le 5 décembre 2026.
// Aucun article n'est cité sans avoir été lu : quand LégiFrat ne prévoit rien, l'entrée le dit.

export const VERIFIED_ON = '5 décembre 2026';
export const CODES = {
  CP: { name: 'Code pénal', url: 'https://legifrat.fr/textes/code-penal' },
  CPP: { name: 'Code de procédure pénale', url: 'https://legifrat.fr/textes/code-de-procedure-penale' },
  CPI: { name: 'Code de la propriété immobilière', url: 'https://legifrat.fr/textes/code-de-la-propriete-immobiliere' },
  CGI: { name: 'Code général des impôts', url: 'https://legifrat.fr/textes/code-general-des-impots' },
  CDB: { name: 'Code de déontologie du Barreau', url: 'https://legifrat.fr/textes/code-de-deontologie-du-barreau' },
  CONST: { name: 'Constitution', url: 'https://legifrat.fr/constitution' }
};

// Ce que LégiFrat ne contient pas (à dire franchement au client)
export const GAPS = [
  'Pas de Code civil : dettes, prêts, ventes de biens mobiliers et responsabilité entre particuliers reposent sur l’accord écrit des parties et l’appréciation du juge.',
  'Pas de Code du travail : contrats de travail, préavis, sanctions et licenciements reposent sur le contrat signé ; seules les obligations fiscales sur les salaires sont écrites (CGI 220-3 à 220-5).',
  'Pas de Code de commerce ni de droit des sociétés : statuts, LLC, cessions de parts et UCC-1 sont des conventions du serveur, sans texte LégiFrat.',
  'Pas de permis à points ni de procédure de suspension de permis : le Code pénal ne prévoit que les infractions routières (380-1 à 380-7).',
  'Pas de procédure de contestation administrative générale : seul l’impôt a la sienne (CGI 530-1 et 530-2).'
];

const NO_TEXT = 'Aucun texte de LégiFrat ne régit cet acte : il vaut par l’accord écrit et signé des parties, et le juge l’apprécie en cas de litige.';
const SECRET = ['CDB', 'I-3', 'Secret professionnel général, absolu et illimité dans le temps'];
const CONSEIL = ['CDB', 'II-3', 'Informer rapidement le client et lui expliquer l’affaire pour qu’il décide en connaissance de cause'];
const HONO = ['CDB', 'II-6.4', 'L’avance d’honoraires non gagnée est remboursée sans délai si la représentation cesse'];
const FAUX = ['CP', '340-3', 'Faux et usage de faux : jusqu’à 10 ans'];
const REG = ['CGI', '220-3', 'Registre des recettes, dépenses et salaires, avec justificatifs, conservé 8 semaines'];
const SAL = ['CGI', '220-4', 'Masse salariale hebdomadaire plafonnée au bénéfice brut après impôt ; sous-déclarer les salaires est une infraction'];

// Valeurs par rubrique (complétées ou remplacées par la fiche de chaque prestation)
export const GROUPS = {
  'Défense et procédure pénale': {
    when: 'Client interpellé, convoqué, placé en garde à vue ou mis en cause.',
    r: [['CPP', '226-3', 'Droits en garde à vue : avocat, silence, un appel'], ['CPP', '226-4', 'Entretien de 15 min avec l’avocat ; audition possible sans lui après 30 min d’attente'], ['CPP', '226-6', 'Garde à vue irrégulière : nullité possible de la mesure et des actes qui suivent'], SECRET]
  },
  'Représentation et défense': {
    when: 'Poursuites engagées : audience fixée ou comparution immédiate.',
    r: [['CP', '110-2', 'Contravention, délit (jusqu’à 10 ans), crime (10 ans et plus)'], ['CPP', '315-3', 'Citation directe, comparution immédiate avec accord, plaider-coupable (peine divisée par deux, homologuée par le juge)'], ['CDB', 'II-4', 'Toute offre du procureur est transmise sans délai au client'], ['CDB', 'I-5', 'Contradictoire : procès équitable et communication des preuves']]
  },
  'Recours et contestations': {
    when: 'Après une décision ou un acte contestable : arrestation, preuve, saisie, condamnation.',
    r: [['CPP', '625-1', 'Appel devant la Cour d’appel dans les 10 jours'], ['CPP', '635-1', 'Saisine de la Cour suprême dans le mois suivant l’arrêt d’appel'], ['CPP', '105-4', 'Preuve libre mais recueillie loyalement']],
    w: 'Délais courts : 10 jours pour l’appel. Ouvrez le dossier dès la décision.'
  },
  'Documents et actes judiciaires': {
    when: 'Le client veut agir : porter plainte, réclamer réparation, mettre en demeure.',
    r: [['CPP', '315-2', 'Le procureur reçoit les plaintes et décide librement des suites'], ['CPP', '315-6', 'Le plaignant est informé des suites, y compris des motifs d’un classement'], ['CP', '330-11', 'Procédure abusive : jusqu’à 5 ans']],
    w: 'Ne déposez jamais une plainte infondée pour le client : la procédure abusive est punie (CP 330-11).'
  },
  'Accompagnement': { when: 'Présentation générale du domaine : la prestation chiffrée se choisit dans la rubrique correspondante.' },
  'Service B2B documentaire · Accès': {
    when: 'Entreprise qui veut rédiger elle-même ses contrats et documents depuis le site.',
    d: 'L’accès ouvre le service (salon privé, secrétariat, signature par votre avocat). Ensuite, chaque type de document se souscrit à part : vous ne payez que ce que vous utilisez.',
    r: [SECRET, ['CDB', 'III-1', 'Le cabinet est dirigé par un avocat membre du Barreau']]
  },
  'Modules documentaires · Activité commerciale': {
    when: 'Entreprise qui vend, achète, loue du matériel ou négocie avec un partenaire.',
    r: [REG, FAUX], w: NO_TEXT
  },
  'Modules documentaires · Vie sociale et corporative': {
    when: 'Création, organisation ou fin d’une société ; entrée ou sortie d’un associé.',
    r: [['CGI', '110-3', 'Le directeur enregistré répond de l’impôt de la société'], ['CGI', '610-3', 'Les directeurs enregistrés sont poursuivis comme auteurs en cas de fraude fiscale'], FAUX],
    w: 'Pas de droit des sociétés dans LégiFrat : ces actes sont des conventions du serveur. Le point juridique réel, c’est l’identité du directeur enregistré, responsable devant l’IRS.'
  },
  'Modules documentaires · Contrats de travail': {
    when: 'Embauche d’un salarié.',
    d: 'Le contrat fixe tout : poste, salaire, horaires, préavis. LégiFrat n’a pas de Code du travail, donc ce qui n’est pas écrit n’est pas garanti.',
    r: [SAL, REG, ['CGI', '220-5', 'La déclaration hebdomadaire mentionne les salaires et l’effectif']],
    w: 'Vérifiez que le salaire promis tient dans la masse salariale autorisée (CGI 220-4).'
  },
  'Modules documentaires · Documents RH': {
    when: 'Vie du contrat : sanction, attestation, changement de poste, règles internes.',
    r: [REG], w: 'Pas de Code du travail : la sanction doit être prévue par le contrat ou le règlement intérieur signé.'
  },
  'Modules documentaires · Rupture du contrat': {
    when: 'Fin du contrat de travail.',
    r: [REG], w: 'Pas de Code du travail : le préavis et l’indemnité sont ceux du contrat. Gardez une trace écrite de chaque étape.'
  },
  'Rédaction d\'actes · Actes immobiliers': {
    when: 'Location, vente, gestion d’un bien.',
    r: [['CPI', '610-1', 'Location : bail écrit signé par propriétaire et locataire, en deux exemplaires'], ['CPI', '610-2', 'Mentions : parties, adresse, loyer et périodicité, date d’entrée, dépôt']]
  },
  'Honoraires · Droit immobilier': {
    when: 'Le client veut qu’un avocat fasse l’acte ou défende son bien à sa place.',
    r: [['CPI', '210-4', 'Agence ou avocat facultatif : une vente directe conforme est valable'], SECRET]
  },
  'Rédaction d\'actes · Actes entre particuliers': {
    when: 'Accord entre deux citoyens : argent, véhicule, objet, mandat.',
    d: 'Un écrit signé par les deux parties est la meilleure preuve devant un juge.',
    r: [['CPP', '105-4', 'En matière pénale, la preuve est libre : l’acte signé prouve l’accord'], FAUX], w: NO_TEXT
  },
  'Modules documentaires · Prestataires et partenaires': {
    when: 'L’entreprise travaille avec un indépendant, un partenaire, un distributeur ou un sponsor.',
    r: [REG, FAUX], w: NO_TEXT
  },
  'Rédaction d\'actes · Sur mesure': {
    when: 'Besoin absent du catalogue.',
    r: [['CDB', 'II-2', 'L’avocat ne valide pas un acte qui organise un comportement illégal'], ['CDB', 'II-1', 'Compétence : l’avocat qui relit doit maîtriser le sujet']],
    w: 'Refusez toute clause illégale (expulsion sans juge, pénalité sur une activité interdite…).'
  },
  'Contrats de représentation continue · Particulier': {
    when: 'Client souvent en procédure : il veut un avocat disponible sans payer chaque acte.',
    r: [HONO, ['CDB', 'I-4', 'Conflits d’intérêts : vérifier avant d’accepter'], SECRET]
  },
  'Contrats de représentation continue · Entreprise': {
    when: 'Entreprise avec des besoins juridiques réguliers (contrats, litiges, contrôles).',
    r: [HONO, ['CDB', 'I-4', 'Conflits d’intérêts : vérifier avant d’accepter'], ['CGI', '510-1', 'L’IRS peut exiger les registres sous 48 heures : l’avocat aide à répondre']]
  },
  'Conseil juridique': { r: [['CDB', 'I-1', 'Devoir de conseil'], CONSEIL] },
  'Représentation au tribunal': { r: [['CDB', 'II-4', 'Offres de règlement transmises sans délai'], ['CPP', '625-1', 'Appel sous 10 jours']] },
  'Suivi sur dossier': {
    when: 'Travail difficile à forfaitiser : recherches, négociations longues, dossiers atypiques.',
    d: 'Vous payez le temps réellement passé ; l’avocat annonce une estimation avant de commencer.', r: [HONO, CONSEIL]
  }
};

const k = s => String(s).toLowerCase().replace(/[’']/g, '\'').trim();
// Fiche de chaque prestation. q : ce que c'est · d : comment l'expliquer au client · when : quand la proposer
// r : textes LégiFrat [code, article, ce qu'il dit] · w : point de vigilance
const S = {
  // ── Pénal
  'Consultation juridique pénale': { q: 'Rendez-vous d’analyse : faits, risques encourus, stratégie.', d: 'On fait le point sur ce qu’on vous reproche, la peine possible et la meilleure façon de vous défendre.', r: [['CP', '110-2', 'Classification des infractions'], ['CP', '110-3', 'Récidive : peine doublée, puis triplée']] },
  'Analyse et étude de dossier pénal': { q: 'Lecture complète du dossier : rapports, preuves, procédure.', d: 'On cherche tout ce qui affaiblit l’accusation : erreurs de procédure, preuves contestables.', r: [['CPP', '105-4', 'Preuve libre mais recueillie loyalement'], ['CPP', '226-6', 'Nullités de garde à vue']] },
  'Assistance lors d\'une interpellation': { q: 'L’avocat intervient au moment de l’arrestation.', d: 'Gardez le silence et demandez votre avocat : on vérifie que l’arrestation et la fouille sont régulières.', r: [['CP', '110-1', 'Habeas corpus : pas de détention sans décision judiciaire'], ['CPP', '232-4', 'Palpation limitée ; fouille irrégulière = preuve annulable'], ['CPP', '226-3', 'Droit au silence et à l’avocat']] },
  'Assistance lors d\'un interrogatoire': { q: 'Présence de l’avocat pendant l’audition.', d: 'Vous pouvez parler ou vous taire ; je suis là pour que vos déclarations ne se retournent pas contre vous.', r: [['CPP', '225-3', 'Audition libre : droit à l’avocat et au silence'], ['CPP', '226-4', 'Entretien de 15 min ; audition sans avocat possible après 30 min d’attente']], w: 'Délai de 30 minutes : passé ce délai, l’audition peut commencer sans vous.' },
  'Assistance en garde à vue': { q: 'Entretien et présence de l’avocat pendant la garde à vue.', d: 'La garde à vue dure 24 h, jusqu’à 96 h au maximum. On vérifie chaque prolongation et vos droits.', r: [['CPP', '226-1', 'Définition et objectifs de la garde à vue'], ['CPP', '226-2', '24 h, prolongeable jusqu’à 96 h'], ['CPP', '226-5', 'Médecin si l’état de santé l’exige'], ['CPP', '226-6', 'Irrégularité : nullité possible']] },
  'Demande de remise en liberté': { q: 'Requête pour sortir de détention en attendant le jugement.', d: 'La liberté est la règle : on démontre que la détention n’est pas nécessaire.', r: [['CPP', '405-1', 'La liberté est la norme, restreinte seulement de façon proportionnée'], ['CPP', '405-4', 'Détention limitée à 6 mois, prolongeable à 1 an']] },
  'Demande de libération sous caution': { q: 'Demande de sortie contre le versement d’une caution.', d: 'Pour un délit, une caution doit être fixée. Pour un crime, elle est impossible. Quand elle est rendue, l’État en garde 25 %.', r: [['CPP', '405-5', 'Caution obligatoire pour un délit, exclue pour un crime ; 25 % conservés par l’État']], w: 'Ne la vendez pas à un client poursuivi pour un crime : elle sera refusée.' },
  'Contestation d\'une arrestation': { q: 'Contester la régularité de l’arrestation.', r: [['CP', '110-1', 'Pas de détention sans décision judiciaire'], ['CP', '110-4', 'Arrestation citoyenne seulement en flagrant délit'], ['CPP', '232-4', 'Fouille irrégulière : preuve annulable']] },
  'Contestation d\'une mise en accusation': { q: 'Contester les charges retenues.', d: 'On vérifie que les faits correspondent vraiment à l’infraction reprochée et que les preuves tiennent.', r: [['CPP', '105-4', 'Preuve loyale'], ['CP', '120-4', 'Causes d’irresponsabilité'], ['CP', '120-7', 'Légitime défense, y compris doctrine « Castle »']] },
  'Constitution d\'un dossier de défense': { q: 'Rassembler témoins, preuves et arguments avant l’audience.', r: [['CDB', 'I-5', 'Communication des preuves entre les parties'], ['CP', '330-6', 'Ne jamais détruire ni cacher une preuve : jusqu’à 15 ans']] },
  'Représentation devant le tribunal': { q: 'L’avocat défend le client à l’audience.' },
  'Plaidoirie de défense pénale': { q: 'Préparation et prononcé de la plaidoirie.', r: [['CP', '120-1', 'Circonstances aggravantes à écarter'], ['CP', '120-3', 'Mineur : peine divisée par deux']] },
  'Défense pour infraction routière': { q: 'Défense pour excès de vitesse, stationnement, conduite sans permis, conduite dangereuse.', d: 'La plupart sont des amendes. La conduite sans permis (3 ans, fourrière) et la conduite dangereuse (10 ans) sont plus graves.', r: [['CP', '380-1', 'Conduite sans permis : 3 ans, véhicule en fourrière'], ['CP', '380-2', 'Conduite dangereuse : 10 ans'], ['CP', '380-4', 'Excès de vitesse : amende'], ['CP', '110-5', 'Amende forfaitaire de 30 % du maximum quand le parquet est absent']] },
  'Défense pour délit mineur': { q: 'Délit puni de peu d’années : outrage, dégradation, menaces simples…', r: [['CP', '110-2', 'Délit : jusqu’à 10 ans'], ['CPP', '315-3', 'Plaider-coupable : peine divisée par deux']] },
  'Défense pour délit majeur': { q: 'Délit grave : vol aggravé, violences aggravées, port d’arme…', r: [['CP', '110-2', 'Délit : jusqu’à 10 ans'], ['CP', '120-1', 'Circonstances aggravantes'], ['CPP', '405-5', 'Caution possible pour un délit']] },
  'Défense pour crime grave': { q: 'Crime : 10 ans et plus (homicide, enlèvement, braquage de banque…).', d: 'Pas de caution possible pour un crime : la défense commence dès la garde à vue.', r: [['CP', '110-2', 'Crime : 10 ans et plus'], ['CP', '210-1', 'Meurtre avec préméditation : jusqu’à la perpétuité'], ['CPP', '405-5', 'Caution exclue pour un crime']] },
  'Défense dans une affaire de trafic': { q: 'Trafic ou détention de stupéfiants, d’armes.', r: [['CP', '370-1', 'Trafic de stupéfiants : 20 ans'], ['CP', '370-2', 'Détention : 5 ans'], ['CP', '360-1', 'Vente d’armes sans licence : 20 ans'], ['CP', '350-3', 'Bande organisée : circonstance aggravante']] },
  'Défense dans une affaire de violences': { q: 'Coups, blessures, menaces, harcèlement.', r: [['CP', '220-4', 'Violences : 5 ans, 10 si aggravées'], ['CP', '230-3', 'Menaces : 3 ans, 5 ou 8 si aggravées'], ['CP', '120-7', 'Légitime défense']] },
  'Demande d\'annulation de procédure': { q: 'Faire annuler un acte irrégulier et tout ce qui en découle.', d: 'Si la garde à vue ou la fouille était irrégulière, les preuves obtenues peuvent tomber.', r: [['CPP', '226-6', 'Garde à vue irrégulière : nullité'], ['CPP', '232-4', 'Fouille irrégulière : preuve annulable'], ['CPP', '227-1', 'Perquisition en enquête préliminaire : mandat du juge']] },
  'Contestation d\'une preuve': { q: 'Faire écarter une preuve déloyale ou mal obtenue.', r: [['CPP', '105-4', 'Preuve libre mais recueillie loyalement'], ['CPP', '227-1', 'Perquisition : mandat requis hors flagrance']] },
  'Contestation d\'une saisie judiciaire': { q: 'Récupérer des biens saisis hors du champ de l’enquête.', r: [['CPP', '227-3', 'Saisie limitée à ce qui concerne l’enquête'], ['CGI', '520-2', 'Saisie conservatoire de l’IRS après mise en demeure']] },
  'Demande de réduction de peine': { q: 'Requête motivée pour réduire une peine.', r: [['CPP', '315-3', 'Plaider-coupable : peine divisée par deux'], ['CP', '120-3', 'Mineur : demi-peine']] },
  'Demande de révision de peine': { q: 'Réexamen d’une condamnation définitive.', w: 'LégiFrat ne prévoit pas de procédure de révision : l’appel (CPP 625-1) et la Cour suprême (CPP 635-1) sont les seules voies écrites. Ne promettez pas de résultat.' },
  'Demande de grâce auprès du Gouverneur': { q: 'Demande de grâce adressée au Gouverneur.', d: 'Possible seulement après une décision définitive. La grâce réduit ou commue la peine, mais n’efface ni la condamnation ni les dommages et intérêts.', r: [['CONST', '8', 'Grâce du Gouverneur : acte écrit, motivé, publié, après décision définitive']] },
  'Demande de grâce présidentielle': { q: 'Ancienne appellation : la grâce relève du Gouverneur.', r: [['CONST', '8', 'Grâce du Gouverneur, après décision définitive']], w: 'Il n’y a pas de Président dans FratWorld : renommez-la « Demande de grâce auprès du Gouverneur ».' },
  'Demande de réexamen judiciaire': { q: 'Faire réexaminer une affaire par une juridiction supérieure.', r: [['CPP', '625-1', 'Appel sous 10 jours'], ['CPP', '635-1', 'Cour suprême sous 1 mois'], ['CPP', '315-5', 'Un classement peut être rouvert sur éléments nouveaux']] },
  'Lettre de mise en demeure judiciaire': { q: 'Courrier formel avant poursuites.' },
  'Dépôt de plainte': { q: 'Rédaction et dépôt de la plainte du client.', r: [['CPP', '315-2', 'Le procureur reçoit la plainte et décide des suites'], ['CPP', '225-1', 'La victime peut être entendue et venir avec son avocat']] },
  'Constitution de partie civile': { q: 'La victime devient partie au procès pour obtenir réparation.', d: 'Vous pouvez demander des dommages et intérêts et même déclencher les poursuites.', r: [['CPP', '325-1', 'Personnes physiques'], ['CPP', '325-2', 'Personnes morales'], ['CPP', '325-3', 'Droits de la partie civile, dont mettre en mouvement l’action publique']] },
  'Demande de classement sans suite': { q: 'Convaincre le procureur de ne pas poursuivre.', r: [['CPP', '315-5', 'Classement sans recours, rouvrable sur éléments nouveaux']] },
  'Recours contre une décision judiciaire': { q: 'Appel ou saisine de la Cour suprême.', r: [['CPP', '625-1', '10 jours pour faire appel'], ['CPP', '635-1', '1 mois pour la Cour suprême']] },
  // ── Accompagnement (présentation des domaines)
  'Défense des personnes arrêtées': { q: 'Intervention après une interpellation.', r: [['CPP', '226-3', 'Droits en garde à vue']] },
  'Assistance lors des interrogatoires': { q: 'Présence de l’avocat pendant l’audition.', r: [['CPP', '226-4', 'Avocat en garde à vue']] },
  'Défense devant le tribunal': { q: 'Préparation de l’audience et plaidoirie.' },
  'Contestation des accusations': { q: 'Analyse des preuves et des vices de procédure.', r: [['CPP', '105-4', 'Preuve loyale']] },
  'Libération sous caution': { q: 'Mise en liberté contre caution.', r: [['CPP', '405-5', 'Caution pour un délit, jamais pour un crime']], w: 'Le texte affiché sur le site parlait du « règlement du serveur » : c’est le CPP 405-5 qui s’applique.' },
  'Litiges entre citoyens': { q: 'Différends entre particuliers.', w: NO_TEXT },
  'Conflits de voisinage': { q: 'Nuisances, dégradations, intrusions.', r: [['CP', '430-2', 'Troubles de voisinage : 3 ans'], ['CP', '420-1', 'Dégradation : 2 ans, 5 si aggravée'], ['CP', '420-4', 'Intrusion sur propriété privée : 5 ans']] },
  'Réclamations financières': { q: 'Recouvrement de sommes dues.', w: 'Pas de texte sur les dettes : la preuve écrite (reconnaissance de dette, contrat) est décisive.' },
  'Dommages et intérêts': { q: 'Évaluation et demande de réparation.', r: [['CPP', '325-3', 'Partie civile']] },
  'Résolution des conflits': { q: 'Médiation et protocole d’accord.' },
  'Création d\'entreprise': { q: 'Statuts, parts, directeur enregistré.', r: [['CGI', '110-3', 'Le directeur enregistré répond de l’impôt']] },
  'Contrats commerciaux': { q: 'Fourniture, partenariat, exclusivité, prestations.', w: NO_TEXT },
  'Accompagnement des entrepreneurs': { q: 'Conseil juridique régulier pour les dirigeants.', r: [['CGI', '220-3', 'Registres à tenir 8 semaines'], ['CGI', '510-4', 'L’IRS contrôle les 8 dernières semaines']] },
  'Cession et reprise d\'entreprise': { q: 'Audit, protocole de cession, transfert des actifs.', w: 'Vérifiez la situation fiscale : l’IRS peut redresser les 8 dernières semaines (CGI 510-4) et poursuit le directeur enregistré (CGI 610-3).' },
  'Litiges entre entreprises': { q: 'Impayés, rupture de contrat, concurrence.', w: NO_TEXT },
  'Achat et vente de propriétés': { q: 'Sécuriser la vente d’un bien.', r: [['CPI', '210-3', 'Mentions obligatoires, sinon nullité'], ['CPI', '310-2', 'Enregistrement sous 7 jours']] },
  'Litiges immobiliers': { q: 'Occupation sans droit, dépôt, dégradations.', r: [['CPI', '710-4', 'Expulsion sur décision du juge seulement']] },
  'Contrats de location': { q: 'Baux et états des lieux.', r: [['CPI', '610-1', 'Bail écrit en deux exemplaires']] },
  'Conseil aux propriétaires': { q: 'Gestion locative, impayés, expulsion.', r: [['CPI', '610-5', 'Résiliation écrite sans préavis en cas d’impayé'], ['CPI', '710-5', 'Jamais d’expulsion sans décision de justice']] },
  'Contestation de contraventions': { q: 'Contester une amende.', r: [['CP', '110-5', 'Amende forfaitaire de 30 % du maximum'], ['CP', '380-3', 'Stationnement : amende'], ['CP', '380-4', 'Vitesse : amende']] },
  'Litiges avec les administrations': { q: 'Mairie, services de l’État, IRS.', r: [['CGI', '530-1', 'Réclamation à l’IRS sous 7 jours'], ['CGI', '530-2', 'Recours au tribunal sous 10 jours après rejet'], ['CONST', '14', 'Pas d’impôt sans base légale publiée']] },
  'Contestation de sanctions': { q: 'Sanctions administratives et disciplinaires.', w: 'Pas de procédure générale écrite hors fiscalité : appuyez-vous sur les textes de l’administration concernée.' },
  'Permis de conduire': { q: 'Infractions liées au permis.', r: [['CP', '380-1', 'Conduite sans permis : 3 ans, fourrière']], w: 'LégiFrat ne prévoit ni points ni suspension administrative du permis.' },
  'Consultations juridiques': { q: 'Réponse à une question précise.', r: [CONSEIL] },
  'Conseils personnalisés': { q: 'Suivi régulier.' },
  'Médiation': { q: 'Un tiers neutre pour trouver un accord.', r: [['CDB', 'I-4', 'L’avocat médiateur ne représente aucune des parties']] },
  'Négociation entre parties': { q: 'Mandat de négociation, accord transactionnel.', r: [['CDB', 'II-4', 'Toute offre est transmise au client']] },
  'Rédaction de documents officiels': { q: 'Attestations, contrats, procurations, courriers.', r: [FAUX] },
  // ── B2B
  'Accès au service de rédaction': { q: 'Une semaine d’accès au service de rédaction (sans les documents, chaque modèle se prend à part).', d: 'L’accès ouvre le service ; vous ajoutez seulement les modèles dont vous avez besoin. Au-delà de quelques modèles, un pack revient moins cher.' },
  'Pack Employeur': { q: 'Accès + 20 modèles (contrats de travail et RH), en Standard. Sans licenciements ni rupture conventionnelle.', when: 'Petit employeur sans partenaires commerciaux.', d: 'Pour licencier, faire une rupture ou signer avec d’autres entreprises, il vous faudra l’Intégral.', r: [SAL, REG], w: 'Pack d’appel : dès que le client a aussi des contrats commerciaux ou un licenciement, propose l’Intégral.' },
  'Pack Commerce': { q: 'Accès + 28 modèles commerciaux et prestataires, en Standard. Sans statuts, cessions ni PV.', when: 'Entreprise sans salarié qui signe avec d’autres entreprises.', d: 'Statuts, cessions de parts et PV sont dans l’Intégral.', r: [REG, FAUX], w: 'Pack d’appel : Employeur + Commerce (649.800 $) coûtent plus cher que l’Intégral (499.900 $).' },
  'Pack Intégral': { q: 'Accès + les 86 modèles, Premium compris dès la 1re semaine (toutes les clauses, clause libre, annexes).', when: 'La formule à proposer en premier à toute entreprise qui a des salariés et des partenaires.', d: 'Pour 499.900 $ la semaine, soit 1 million les deux semaines (1.425.000 $ les trois), vous avez tout le catalogue en Premium. Les packs Employeur et Commerce réunis coûtent 649.800 $, sans les licenciements, sans la société et sans le Premium.', r: [SAL, REG] },
  'Contrat de sous-traitance': { q: 'L’entreprise confie une partie de son travail à une autre.' },
  'Déclaration de nom commercial fictif (DBA)': { q: 'Déclarer le nom sous lequel l’entreprise exerce.', w: 'Le « DBA » vient du droit américain : aucun registre de ce type dans LégiFrat. Présentez-le comme une déclaration interne.' },
  'Conditions Générales de Vente (CGV)': { q: 'Règles applicables à toutes les ventes de l’entreprise.' },
  'Contrat de vente de marchandises': { q: 'Vente ponctuelle ou régulière de produits.' },
  'Contrat de location commerciale de biens mobiliers': { q: 'Location de matériel, véhicules, équipements.' },
  'Accord de sûreté et déclaration UCC-1': { q: 'Garantie prise sur un bien en cas d’impayé.', w: 'L’UCC-1 est un registre américain inexistant dans LégiFrat : la garantie ne vaut qu’entre les parties.' },
  'Notification de vente en bloc aux créanciers': { q: 'Prévenir les créanciers avant la vente des actifs.', w: 'Inspiré du droit américain, sans texte LégiFrat.' },
  'Mise en demeure de paiement (B2B)': { q: 'Dernier avertissement avant poursuites pour une facture impayée.' },
  'Accord de confidentialité (NDA)': { q: 'Interdit de divulguer les informations échangées.', r: [['CP', '340-4', 'Le secret professionnel est protégé pénalement : 15 ans']] },
  'Lettre d\'intention (LOI / Term Sheet)': { q: 'Résumé des conditions d’un accord en négociation.' },
  'Reconnaissance de dette': { q: 'Le débiteur reconnaît par écrit devoir une somme.', d: 'Sans Code civil, c’est la preuve principale si la dette n’est pas remboursée.' },
  'Protocole transactionnel': { q: 'Accord qui met fin à un litige contre concessions réciproques.', r: [['CDB', 'II-4', 'Offres de règlement transmises au client']] },
  'Bail commercial immobilier': { q: 'Location d’un local professionnel.', d: 'Préavis légal de 72 heures pour les deux parties, dépôt limité à une semaine de loyer, jamais d’expulsion sans juge.', r: [['CPI', '110-2', 'Les locaux commerciaux sont des biens immobiliers'], ['CPI', '610-3', 'Dépôt : une semaine de loyer au plus'], ['CPI', '610-4', 'Préavis écrit de 72 heures'], ['CPI', '610-5', 'Impayé : résiliation écrite sans préavis'], ['CPI', '710-5', 'Pas d’expulsion sans décision de justice']] },
  'Contrat commercial B2B': { q: 'Contrat cadre entre deux entreprises.' },
  'Avenant à contrat commercial': { q: 'Modification d’un contrat existant.' },
  'Statuts de Corporation (Articles of Incorporation)': { q: 'Acte fondateur d’une corporation.' },
  'Articles d\'organisation LLC': { q: 'Acte fondateur d’une LLC.' },
  'Accord d\'exploitation LLC': { q: 'Fonctionnement interne de la LLC.' },
  'Règlement intérieur de Corporation (Bylaws)': { q: 'Règles de fonctionnement de la corporation.' },
  'Procès-verbal d\'assemblée générale': { q: 'Compte rendu des décisions des associés.' },
  'Procès-verbal de conseil d\'administration': { q: 'Compte rendu des décisions du conseil.' },
  'Convocation d\'assemblée générale': { q: 'Convoque les associés.' },
  'Registre des actionnaires': { q: 'Liste à jour des associés et de leurs parts.' },
  'Certificat de dissolution de société': { q: 'Constate la fin de la société.', w: 'Soldez d’abord l’impôt et les registres : l’IRS peut contrôler les 8 dernières semaines (CGI 510-4).' },
  'Pacte d\'actionnaires': { q: 'Règles entre associés : vote, sortie, rachat.' },
  'Cession de parts sociales / actions': { q: 'Vente des parts d’un associé.' },
  'Contrat à Durée Indéterminée (CDI)': { q: 'Embauche sans date de fin.' },
  'Contrat à Durée Déterminée (CDD)': { q: 'Embauche pour une durée fixée.' },
  'Contrat de Travail Temporaire (CTT)': { q: 'Mission temporaire.' },
  'Contrat d\'alternance': { q: 'Formation et travail alternés.' },
  'Convention de stage': { q: 'Stage d’observation ou de formation.' },
  'Avenant au contrat de travail': { q: 'Modifie le contrat (salaire, poste, horaires).' },
  'Lettre d\'avertissement': { q: 'Sanction écrite légère.' },
  'Mise à pied disciplinaire': { q: 'Suspension temporaire du salarié.' },
  'Certificat de travail': { q: 'Atteste des dates et du poste occupé.' },
  'Attestation employeur': { q: 'Atteste de l’emploi et du salaire.', r: [FAUX] },
  'Reçu pour solde de tout compte': { q: 'Récapitule les sommes versées à la fin du contrat.' },
  'Règlement intérieur d\'entreprise': { q: 'Règles internes, discipline, sécurité.', d: 'Sans Code du travail, c’est ce texte signé qui permet de sanctionner.' },
  'Lettre de promotion / changement de poste': { q: 'Officialise une promotion.' },
  'Mise en demeure salarié (absence injustifiée)': { q: 'Demande au salarié de justifier son absence.' },
  'Programme de Prévention des Risques (IIPP)': { q: 'Plan de sécurité au travail.', w: 'L’IIPP vient du droit californien : aucune obligation dans LégiFrat.' },
  'Déclaration d\'accident du travail (DRI-SA)': { q: 'Déclaration interne d’un accident.', w: 'Pas de régime d’accident du travail dans LégiFrat.' },
  'Convention collective d\'entreprise': { q: 'Règles communes négociées avec les salariés.' },
  'Promesse d\'embauche': { q: 'Engagement d’embaucher à une date donnée.' },
  'Lettre de licenciement économique': { q: 'Licenciement pour motif économique.' },
  'Lettre de licenciement pour faute': { q: 'Licenciement disciplinaire.' },
  'Rupture conventionnelle': { q: 'Fin du contrat d’un commun accord.' },
  'Acceptation de démission': { q: 'Prend acte de la démission.' },
  'Notification WARN de licenciement collectif': { q: 'Annonce d’un licenciement collectif.', w: 'Le WARN Act est américain : aucune obligation dans LégiFrat.' },
  'Convocation à entretien préalable de licenciement': { q: 'Convoque le salarié avant décision.' },
  // ── Immobilier
  'Bail d\'habitation': { q: 'Location d’un logement.', d: 'Le bail est écrit, en deux exemplaires. Chacun peut y mettre fin à tout moment avec 72 heures de préavis écrit. Le dépôt ne dépasse pas une semaine de loyer. Le propriétaire n’entre pas sans votre accord et ne peut jamais vous expulser lui-même.', r: [['CPI', '610-1', 'Bail écrit, deux exemplaires'], ['CPI', '610-2', 'Mentions obligatoires'], ['CPI', '610-3', 'Dépôt : une semaine de loyer au plus'], ['CPI', '610-4', 'Préavis écrit de 72 h'], ['CPI', '610-5', 'Impayé : résiliation écrite sans préavis'], ['CPI', '610-6', 'Pas d’entrée sans accord, sauf urgence'], ['CPI', '710-5', 'Pas d’expulsion sans décision de justice']] },
  'Avenant au bail': { q: 'Modifie un bail en cours (loyer, durée, occupants).' },
  'État des lieux': { q: 'Constat contradictoire à l’entrée et à la sortie.', d: 'C’est lui qui décide de ce qui est retenu sur le dépôt de garantie.', r: [['CPI', '610-3', 'Dépôt rendu moins les sommes dues et les dégâts justifiés']] },
  'Quittance de loyer': { q: 'Reçu du loyer payé.', r: [['CPI', '210-6', 'Le paiement se prouve par tout moyen, dont un reçu signé']] },
  'Congé et résiliation du bail': { q: 'Mettre fin au bail.', r: [['CPI', '610-4', '72 heures de préavis écrit']] },
  'Mise en demeure pour loyers impayés': { q: 'Réclamer les loyers en retard.', r: [['CPI', '610-5', 'Le bailleur peut résilier sans préavis'], ['CPI', '710-5', 'Jamais de coupure d’accès ni d’expulsion par le propriétaire']] },
  'Résiliation du bail pour impayés': { q: 'Mettre fin au bail pour loyers impayés.', r: [['CPI', '610-5', 'Résiliation écrite sans préavis'], ['CPI', '710-3', 'Resté dans les lieux, le locataire devient occupant sans titre'], ['CPI', '710-4', 'Seul le juge ordonne l’expulsion']] },
  'Promesse de vente immobilière': { q: 'Engagement de vendre et d’acheter avant l’acte définitif.' },
  'Acte de vente immobilière': { q: 'Vente d’un bien immobilier.', d: 'L’acte est écrit, signé en deux exemplaires, avec les mentions obligatoires, sinon la vente est nulle. Il doit être enregistré au Bureau du Gouverneur dans les 7 jours.', r: [['CPI', '210-2', 'Acte écrit, deux exemplaires'], ['CPI', '210-3', 'Mentions obligatoires, sinon nullité'], ['CPI', '210-7', 'Acte non conforme nul ; acte falsifié = faux'], ['CPI', '310-2', 'Enregistrement sous 7 jours'], ['CPI', '310-3', 'Non enregistré : inopposable aux tiers']] },
  'Mandat immobilier': { q: 'L’agence vend, loue ou gère le bien pour le propriétaire.', r: [['CPI', '510-1', 'Mandat écrit : bien, mission, commission'], ['CPI', '510-2', 'Commission libre mais écrite'], ['CPI', '510-3', 'Toutes les offres sont communiquées'], ['CPI', '510-4', 'L’agence n’achète pas le bien sans accord écrit']] },
  'Consultation en droit immobilier': { q: 'Analyse d’une situation immobilière.' },
  'Rédaction d’un bail par l’avocat': { q: 'L’avocat rédige le bail pour le client.', r: [['CPI', '610-2', 'Mentions obligatoires']] },
  'Rédaction d’un acte de vente par l’avocat': { q: 'L’avocat rédige promesse et acte de vente.', r: [['CPI', '210-3', 'Mentions obligatoires'], ['CPI', '310-2', 'Enregistrement sous 7 jours']] },
  'Vérification d’un bien avant achat': { q: 'Contrôle du propriétaire réel et des occupants.', d: 'On consulte le registre foncier pour vérifier que le vendeur est bien le propriétaire enregistré.', r: [['CPI', '310-5', 'Extrait du registre foncier'], ['CPI', '910-2', 'Bien en copropriété : vente du tout avec l’accord de tous']] },
  'Présence de l’avocat à la signature': { q: 'L’avocat assiste à la signature.' },
  'État des lieux en présence de l’avocat': { q: 'Constat dressé avec un avocat.' },
  'Recouvrement de loyers impayés': { q: 'Mise en demeure, échéancier, suivi.', r: [['CPI', '610-5', 'Résiliation possible'], ['CPI', '710-5', 'Pas d’expulsion sans juge']] },
  'Litige locatif ou immobilier': { q: 'Dépôt, dégradations, occupation sans droit.', r: [['CPI', '610-3', 'Restitution du dépôt'], ['CPI', '710-3', 'Occupant sans titre'], ['CP', '420-4', 'Intrusion : 5 ans']] },
  'Procédure de libération des lieux devant le juge': { q: 'Saisir le juge pour faire partir un occupant.', d: 'Seul un juge peut ordonner l’expulsion, à la demande du propriétaire enregistré ; la police l’exécute.', r: [['CPI', '710-4', 'Expulsion ordonnée par le juge, exécutée par la police'], ['CPI', '710-5', 'Interdit de le faire soi-même'], ['CPI', '710-6', 'L’occupation peut aussi être une intrusion pénale']] },
  // ── Particuliers
  'Acte de vente de véhicule': { q: 'Vente d’un véhicule entre particuliers.', w: 'La taxe d’immatriculation (CGI 320-1) est abrogée : ne la facturez pas.' },
  'Contrat de location de véhicule': { q: 'Prêt payant d’un véhicule.' },
  'Contrat de vente d\'un bien': { q: 'Vente d’un objet entre particuliers.' },
  'Contrat de prêt d\'argent': { q: 'Prêt d’une somme avec échéancier.' },
  'Procuration': { q: 'Autorise quelqu’un à agir au nom du client.', r: [['CP', '340-2', 'Usurpation d’identité ou de fonction : 10 ans']] },
  'Contrat de dépôt et de garde': { q: 'Confier un bien à la garde d’un tiers.', r: [['CP', '410-4', 'Abus de confiance : 10 ans']] },
  'Attestation sur l\'honneur': { q: 'Déclaration écrite certifiant un fait.', r: [FAUX, ['CP', '330-1', 'Faux témoignage : 20 ans']], w: 'Une fausse attestation est un faux : prévenez le client.' },
  'Mise en demeure (courrier)': { q: 'Courrier formel exigeant une exécution.' },
  // ── Prestataires
  'Contrat de prestataire indépendant': { q: 'Mission confiée à un indépendant.' },
  'Accord de non-concurrence': { q: 'Interdit de concurrencer pendant une durée et sur un secteur.', w: 'Limitez durée et secteur : une clause trop large risque d’être écartée par le juge.' },
  'Contrat de prestation de services': { q: 'Service rendu contre rémunération.' },
  'Contrat de partenariat': { q: 'Collaboration entre deux structures.' },
  'Contrat de sponsoring': { q: 'Financement contre visibilité.' },
  'Contrat de franchise': { q: 'Exploitation d’une marque et d’un savoir-faire.' },
  'Contrat de distribution': { q: 'Revente des produits d’un fournisseur.' },
  'Contrat d\'agent commercial': { q: 'Un agent vend pour l’entreprise contre commission.' },
  'Licence de marque': { q: 'Autorise l’usage d’une marque.' },
  'Contrat de prestation événementielle': { q: 'Organisation d’un événement.', r: [['CP', '320-6', 'Manifestation illégale : vérifier les autorisations']] },
  'Contrat de transport et de livraison': { q: 'Transport de marchandises.' },
  'Contrat d\'entretien et de maintenance': { q: 'Entretien régulier d’équipements.' },
  'Contrat de sécurité privée': { q: 'Gardiennage et sécurité.', r: [['CP', '360-2', 'Port d’arme illégal : 10 ans'], ['CP', '340-7', 'Exercice d’une profession sans licence : 10 ans']], w: 'Vérifiez les licences d’arme des agents.' },
  'Cession de fonds de commerce': { q: 'Vente de l’activité (clientèle, nom, matériel).', w: 'Si le local est inclus, appliquez le Code de la propriété immobilière (vente écrite, enregistrement sous 7 jours).' },
  'Devis': { q: 'Proposition de prix avant travaux.', r: [REG] },
  'Facture': { q: 'Justificatif de vente.', r: [REG, ['CGI', '610-4', 'Registres non tenus : amende de 500.000 $']] },
  // ── Sur mesure et conseil
  'Contrat sur mesure': { q: 'Tout contrat absent du catalogue, relu par un avocat.' },
  'Document sur mesure': { q: 'Courrier ou acte libre, relu par un avocat.' },
  'Représentation continue particulier — hebdomadaire': { q: 'Avocat disponible toute la semaine, actes inclus.' },
  'Représentation continue particulier — mensuelle': { q: 'Même formule, réglée au mois.' },
  'Représentation continue particulier — trimestrielle': { q: 'Même formule, réglée au trimestre.' },
  'Représentation continue entreprise — hebdomadaire': { q: 'Avocat de l’entreprise toute la semaine.' },
  'Représentation continue entreprise — mensuelle': { q: 'Même formule, réglée au mois.' },
  'Représentation continue entreprise — trimestrielle': { q: 'Même formule, réglée au trimestre.' },
  'Analyse de contrat': { q: 'Relecture d’un contrat fourni par le client.', d: 'On repère les clauses dangereuses et ce qui manque, avant que vous signiez.' },
  'Rédaction d’acte sur mesure': { q: 'Rédaction complète par l’avocat.' },
  'Audience pénale': { q: 'Représentation à une audience pénale.', r: [['CPP', '315-3', 'Plaider-coupable possible']] },
  'Audience civile': { q: 'Représentation à une audience civile.' },
  'Procédure complète': { q: 'Suivi de l’enquête au jugement.', r: [['CPP', '625-1', 'Appel sous 10 jours'], ['CPP', '635-1', 'Cour suprême sous 1 mois']] },
  'Heure d’avocat': { q: 'Une heure de travail d’un avocat du cabinet.' },
  'Heure d’avocat associé': { q: 'Une heure de travail d’un associé.' }
};
const BY = new Map(Object.entries(S).map(([n, v]) => [k(n), v]));

// Fiche complète d'une prestation du catalogue
export function entryFor(s) {
  const g = GROUPS[s.group_name] || {}, own = BY.get(k(s.name)) || {};
  const r = own.r?.length ? own.r : g.r || [];
  return { q: own.q || s.description || '', when: own.when || g.when || '', d: own.d || g.d || '', r, w: own.w || g.w || (r.length ? '' : NO_TEXT), known: BY.has(k(s.name)) };
}
export const codeName = c => CODES[c]?.name || c;
export const codeUrl = c => CODES[c]?.url || 'https://legifrat.fr/codes';
