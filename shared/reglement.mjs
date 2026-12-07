// Règlement intérieur : structure d'un modèle de règlement complet (dispositions générales, hygiène et sécurité,
// discipline, droits de la défense, harcèlement, entrée en vigueur), adaptée au droit de FratWorld et à chaque secteur.
// Droit cité : uniquement des textes publiés sur LégiFrat — Code pénal 220-4, 230-2, 230-3, 320-4, 340-4, 360-2, 360-3,
// 370-2, 410-1, 410-4, 420-1, 430-3 à 430-5 ; décrets n° 2026-005, 2026-011, 2026-016. FratWorld n'a pas de Code du travail :
// les règles de procédure (entretien, notification) sont des engagements de l'Entreprise, pas des renvois à une loi.
import { SECTOR_BY_KEY } from './sectors.mjs';

// Règles propres à chaque activité ; une entreprise à plusieurs activités cumule celles de chacune (sans doublon)
export const SECTOR_RI = {
  automobile: {
    securite: ['Les essais de véhicules se font uniquement avec un salarié habilité, client titulaire du permis, et sur un trajet défini par la direction.', 'Les clés des véhicules sont rangées dans le coffre prévu à cet effet ; aucun véhicule n’est laissé ouvert ou clés sur le contact.'],
    interdits: ['Utiliser un véhicule du stock ou de démonstration à des fins personnelles', 'Remettre un véhicule à un client avant l’encaissement complet et la signature des documents de vente']
  },
  garage: {
    securite: ['Le port des équipements de protection (gants, chaussures de sécurité, lunettes) est obligatoire à l’atelier.', 'Un véhicule levé est toujours calé ; personne ne travaille seul sous un véhicule sur pont sans prévenir un collègue.', 'Les produits inflammables (carburant, huiles, solvants) sont stockés dans le local prévu, loin de toute flamme.'],
    interdits: ['Fumer ou utiliser une flamme dans l’atelier', 'Rendre un véhicule réparé sans facture ni encaissement', 'Conserver une pièce ou un véhicule client à des fins personnelles']
  },
  restauration: {
    hygiene: ['Le personnel en cuisine et au service se lave les mains à la prise de poste et après chaque pause.', 'Les denrées sont conservées au froid, datées et jetées à leur date limite ; aucun produit périmé n’est servi.', 'Les plans de travail, la vaisselle et les sols sont nettoyés à chaque fin de service.'],
    securite: ['Le personnel ne sert ni ne vend d’alcool ou de tabac à une personne de moins de 21 ans ; un salarié de moins de 21 ans ne sert ni ne vend d’alcool ou de tabac (Code pénal, art. 430-3 et 430-4).', 'L’identité de tout client paraissant avoir moins de 27 ans est vérifiée avant de lui servir de l’alcool.', 'Aucune boisson alcoolisée n’est vendue tant que l’Entreprise n’a pas la licence officielle (Code pénal, art. 430-3).', 'Le service d’alcool est refusé à un client manifestement ivre (Code pénal, art. 320-4).'],
    interdits: ['Servir de l’alcool ou du tabac à une personne de moins de 21 ans', 'Consommer les produits de l’établissement sans l’accord de la direction', 'Travailler en cuisine avec des bijoux, les cheveux détachés ou une tenue sale']
  },
  nuit: {
    hygiene: ['Le bar, les verres et les espaces clients sont nettoyés à chaque fin de service.'],
    securite: ['Le personnel ne sert ni ne vend d’alcool ou de tabac à une personne de moins de 21 ans ; un salarié de moins de 21 ans ne sert ni ne vend d’alcool ou de tabac (Code pénal, art. 430-3 et 430-4).', 'L’identité de tout client paraissant avoir moins de 27 ans est vérifiée à l’entrée et au bar.', 'Le service d’alcool est refusé à un client manifestement ivre (Code pénal, art. 320-4).', 'Toute bagarre ou agression est signalée immédiatement à la sécurité et, si nécessaire, aux forces de l’ordre.', 'Les sorties de secours restent dégagées pendant toute l’ouverture.'],
    interdits: ['Servir de l’alcool ou du tabac à une personne de moins de 21 ans', 'Accepter un pourboire ou un paiement en dehors de la caisse sans le déclarer', 'Laisser entrer une personne armée de façon apparente (Code pénal, art. 360-3)', 'Avoir un contact physique non consenti avec un client ou un collègue (Code pénal, art. 220-4)']
  },
  casino: {
    securite: ['L’accès aux jeux est interdit aux moins de 21 ans ; l’âge de chaque joueur est vérifié (Code pénal, art. 430-5).', 'L’établissement n’ouvre les jeux que sous couvert de l’autorisation officielle exigée par l’article 430-5 du Code pénal.', 'Les jetons, la caisse et les fonds sont manipulés uniquement par les salariés habilités ; chaque ouverture et fermeture de caisse est contrôlée et consignée.', 'Toute tentative de triche ou de fraude d’un joueur est signalée immédiatement au responsable de salle.'],
    interdits: ['Jouer dans l’établissement pendant ou en dehors du service', 'Favoriser un joueur, lui communiquer une information sur le jeu ou accepter de lui un cadeau', 'Prêter de l’argent ou des jetons à un joueur', 'Manipuler la caisse ou les jetons sans habilitation']
  },
  commerce: {
    securite: ['La caisse est comptée à l’ouverture et à la fermeture ; tout écart est signalé à la direction.', 'En cas de braquage, le salarié ne résiste pas, obéit et prévient les forces de l’ordre dès que possible.'],
    interdits: ['Vendre de l’alcool ou du tabac à une personne de moins de 21 ans (Code pénal, art. 430-3 et 430-4)', 'Prélever de la marchandise sans la payer', 'Accorder une remise non autorisée par la direction']
  },
  transport: {
    securite: ['Le conducteur respecte le code de la route, attache sa ceinture et ne conduit jamais après avoir consommé de l’alcool ou des stupéfiants.', 'Le véhicule est contrôlé avant chaque service (pneus, carburant, état général) ; tout défaut est signalé avant le départ.', 'Les marchandises sont chargées, arrimées et livrées conformément au bon de livraison.'],
    interdits: ['Transporter une personne ou une marchandise en dehors d’une course enregistrée', 'Ouvrir un colis confié', 'Utiliser le véhicule de l’entreprise à des fins personnelles']
  },
  nautique: {
    securite: ['Les gilets de sauvetage sont à bord et portés lors des essais et des sorties en mer.', 'Seul un salarié titulaire des brevets ou licences requis pilote un bateau ou un aéronef.', 'Toute sortie est annoncée à la direction (trajet, heure de retour).'],
    interdits: ['Sortir un bateau ou un aéronef sans autorisation', 'Piloter après avoir consommé de l’alcool ou des stupéfiants']
  },
  securite: {
    securite: ['Les agents armés détiennent un permis valide et portent uniquement une arme enregistrée (décret n° 2026-016 ; Code pénal, art. 360-2).', 'L’arme reste dissimulée en permanence (décret n° 2026-005) et n’est jamais exhibée en public (Code pénal, art. 360-3).', 'L’usage de la force est strictement limité à la légitime défense et à la protection des personnes ; tout incident fait l’objet d’un rapport écrit le jour même.', 'Les agents ne procèdent à aucune fouille sans le consentement de la personne ; en cas de refus, ils appellent les forces de l’ordre.'],
    interdits: ['Porter une arme non enregistrée ou apparente', 'Retenir une personne contre sa volonté au-delà de l’arrivée des forces de l’ordre', 'Agir hors de la mission confiée par le client']
  },
  immobilier: {
    securite: ['Les clés des biens sont enregistrées à chaque sortie et restituées le jour même.', 'Aucune visite n’est faite sans rendez-vous enregistré.'],
    interdits: ['Conserver un double de clé d’un bien', 'Encaisser un dépôt de garantie ou un loyer hors du compte de l’Entreprise']
  },
  conseil: { interdits: ['Divulguer une information confiée par un client (Code pénal, art. 340-4)'] },
  sante: {
    hygiene: ['Le matériel de soin est désinfecté après chaque usage ; les déchets médicaux sont jetés dans les contenants prévus.', 'Le port des gants est obligatoire pour tout soin.'],
    securite: ['Les médicaments et produits sensibles sont rangés sous clé ; chaque sortie est consignée.', 'En intervention, la sécurité de l’équipe passe avant tout : l’équipe attend les forces de l’ordre si la zone est dangereuse.'],
    interdits: ['Divulguer une information sur l’état de santé d’un patient (Code pénal, art. 340-4)', 'Sortir un médicament ou du matériel de soin hors du cadre d’une intervention']
  },
  production: {
    securite: ['Le port des équipements de protection est obligatoire sur les postes de production.', 'Les machines sont arrêtées avant tout nettoyage ou intervention.'],
    interdits: ['Sortir des matières premières ou des produits finis sans bon de sortie', 'Neutraliser un dispositif de sécurité d’une machine']
  },
  medias: { interdits: ['Publier un contenu au nom de l’Entreprise sans validation', 'Diffuser une information fausse portant atteinte à la réputation d’une personne (Code pénal, art. 230-4)'] },
  juridique: { interdits: ['Divulguer une information couverte par le secret professionnel (Code pénal, art. 340-4)'] },
  autre: {}
};

const uniq = a => [...new Set(a)];
export function sectorRules(keys) {
  const ss = keys.map(k => SECTOR_RI[k]).filter(Boolean), pick = p => uniq(ss.flatMap(s => s[p] || []));
  return { hygiene: pick('hygiene'), securite: pick('securite'), interdits: pick('interdits') };
}
const lines = s => String(s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
const B = a => a.map(x => `• ${x}`);

export const DEFAULT_SANCTIONS = (mapMax = 3) => ['Observation écrite', 'Avertissement écrit', `Mise à pied disciplinaire sans salaire, de ${mapMax} jour${mapMax > 1 ? 's' : ''} au plus`, 'Rétrogradation (changement de poste à titre de sanction)', 'Licenciement pour faute', 'Licenciement pour faute grave, sans préavis ni indemnité'];

// Corps du règlement : f = champs du formulaire, c = acte (entreprise, profil), keys = activités de l'entreprise, R = profil (company-profile)
export function reglementBody(f, c, keys, R, P = {}, date = x => x || '[date]') {
  const S = sectorRules(keys), labels = keys.map(k => SECTOR_BY_KEY[k]?.label).filter(Boolean);
  const sanctions = lines(f.sanctions).length ? lines(f.sanctions) : DEFAULT_SANCTIONS(Number(f.map_max) || 3);
  const interdits = uniq([...lines(f.interdits), ...S.interdits]);
  const prof = t => R.blocks.filter(b => b[0] === t).flatMap(b => b[1]);
  let n = 0; // Articles numérotés en continu ; les titres ne le sont pas
  return number([
    ['Titre I — Dispositions générales', []],
    ['Objet', [`Le présent règlement fixe, pour l’Entreprise ${c.company}, les règles d’hygiène et de sécurité, les règles de discipline et l’échelle des sanctions, les garanties dont bénéficie chaque salarié avant une sanction, ainsi que l’interdiction du harcèlement et des violences.`,
      ...(labels.length ? [`Il tient compte des risques propres à ${labels.length > 1 ? 'ses activités' : 'son activité'} : ${labels.join(', ')}.`] : [])]],
    ['Champ d’application', ['Il s’applique à toute personne travaillant pour l’Entreprise ou dans ses locaux : salariés, apprentis, stagiaires et prestataires présents sur place, quelle que soit la durée de leur présence.', 'Les règles d’hygiène et de sécurité s’appliquent aussi aux visiteurs.']],
    ['Information', ['Le présent règlement est affiché dans les locaux, à un endroit accessible à tous. Il est remis à chaque nouveau salarié lors de la signature de son contrat ; le salarié en reconnaît la réception par écrit.']],
    ...(R.intro.length ? [['Présentation de l’Entreprise', R.intro]] : []),
    ...R.blocks.filter(b => b[0] === 'Organisation interne et hiérarchie'),
    ['Titre II — Hygiène et sécurité', []],
    ['Consignes de sécurité', ['Chaque salarié connaît et respecte les consignes de sécurité de son poste et veille à sa propre sécurité comme à celle des autres.', 'Les équipements de protection fournis par l’Entreprise sont portés chaque fois que le poste l’exige.', 'Tout défaut d’un équipement, d’un véhicule ou d’une installation est signalé immédiatement à un responsable. Tout accident, même léger, est déclaré le jour même à la direction.',
      ...B(S.securite), ...prof('Sécurité et prévention des risques')]],
    ...(S.hygiene.length ? [['Hygiène', B(S.hygiene)]] : [['Hygiène', ['Les locaux, les postes de travail et le matériel sont tenus propres. Chaque salarié laisse son poste en ordre à la fin de son service.']]]),
    ['Droit de retrait', ['Un salarié qui a un motif raisonnable de penser qu’une situation présente un danger grave et immédiat pour sa vie ou sa santé peut quitter son poste après en avoir averti un responsable. Aucune sanction ne peut être prise contre lui pour ce motif.']],
    ['Alcool, stupéfiants et tabac', ['L’introduction d’alcool par le personnel et sa consommation pendant le service sont interdites, sauf lors d’événements organisés par la direction. Il est interdit de se présenter au travail en état d’ivresse (Code pénal, art. 320-4).',
      'La détention et la consommation de stupéfiants sont interdites en toutes circonstances (Code pénal, art. 370-2).', 'Il est interdit de fumer dans les locaux fermés de l’Entreprise, en dehors des espaces désignés par la direction.',
      'Un salarié qui conduit un véhicule de l’Entreprise ou occupe un poste dangereux et dont l’état paraît altéré est immédiatement retiré de son poste ; il peut demander la présence d’un témoin de son choix.']],
    ['Armes', ['Le port d’une arme dans les locaux est interdit, sauf pour les salariés que leurs fonctions autorisent à être armés. Toute arme portée est enregistrée et dissimulée (Code pénal, art. 360-2 et 360-3 ; décret n° 2026-005).']],
    ['Tenue de travail', [f.tenue || P.tenue || 'Le salarié en contact avec le public porte la tenue de l’Entreprise, propre et complète. Les autres salariés portent une tenue correcte.', 'L’Entreprise fournit gratuitement une tenue portant son nom ou son logo, portée au contact du public (décret n° 2026-011).', 'Chaque salarié dispose, si les locaux le permettent, d’un vestiaire individuel ; la direction ne l’ouvre qu’en sa présence ou après l’avoir prévenu, sauf urgence de sécurité.']],
    ['Titre III — Discipline', []],
    ['Horaires', [f.horaires || P.horaires || 'Les horaires de service sont fixés par la direction et communiqués à chaque salarié. Le salarié respecte ses horaires ; il ne commence pas en retard et ne part pas avant la fin de son service sans autorisation.']],
    ['Absences et retards', ['Toute absence est signalée à la direction avant la prise de service et justifiée dans les 48 heures. Une absence prévisible est demandée au moins 48 heures à l’avance, sauf urgence.', 'Une absence injustifiée ou des retards répétés peuvent être sanctionnés, après mise en demeure pour une absence prolongée.']],
    ['Accès aux locaux', ['Le salarié n’accède aux locaux que pour son service. Il n’y fait pas entrer de personne étrangère à l’Entreprise dans les zones réservées au personnel, sauf autorisation.', 'Les clés, badges et codes d’accès confiés sont personnels ; ils sont restitués à la fin du contrat.']],
    ['Contrôles', ['En cas de disparition d’argent, de marchandise ou de matériel, la direction peut demander à vérifier le contenu des sacs ou des véhicules du personnel. Le salarié est informé de son droit de refuser et de demander la présence d’un témoin ; en cas de refus, la direction peut faire appel aux forces de l’ordre. Le contrôle respecte la dignité et l’intimité de chacun.']],
    ['Matériel et communications', [...prof('Utilisation du matériel'), 'Le matériel, les véhicules, les radios et les téléphones de l’Entreprise sont réservés à l’usage professionnel. Toute dégradation volontaire est sanctionnée et peut engager la responsabilité de son auteur (Code pénal, art. 420-1).', 'Aucune information sur l’Entreprise ou ses clients n’est publiée, sur les réseaux ou ailleurs, sans l’accord de la direction.']],
    ['Confidentialité', ['Les informations sur la clientèle, les prix, les stocks, les fonds et l’organisation de l’Entreprise sont confidentielles. Elles ne sont communiquées à aucun tiers, pendant le contrat comme après son terme (Code pénal, art. 340-4).']],
    ...R.blocks.filter(b => ['Responsabilités attachées aux postes', 'Règles propres à l’Entreprise'].includes(b[0])),
    ['Interdictions', [...B(interdits), '• Tout vol, détournement de fonds ou de biens confiés est également puni pénalement (Code pénal, art. 410-1 et 410-4).']],
    ...(lines(f.specifiques).length ? [['Règles complémentaires', B(lines(f.specifiques))]] : []),
    ['Sanctions', ['Tout manquement au présent règlement peut être sanctionné, selon sa gravité, par l’une des mesures suivantes, de la moins grave à la plus grave :', ...sanctions.map((x, i) => `${i + 1}. ${x}`), 'Cet ordre n’oblige pas l’Employeur à commencer par la mesure la moins grave. Aucune autre sanction que celles de cette liste ne peut être prononcée ; aucune amende ni retenue sur salaire n’est infligée à titre de sanction.']],
    ['Titre IV — Droits de la défense', []],
    ['Procédure disciplinaire', ['Toute sanction est motivée et notifiée par écrit au salarié.', 'Avant toute sanction autre qu’une observation ou un avertissement, le salarié est convoqué par écrit à un entretien, au moins 24 heures à l’avance. Il peut s’y faire assister par un collègue ou par un avocat. L’Employeur lui expose les faits et recueille ses explications.', 'La sanction ne peut être prononcée moins de 24 heures après l’entretien. Pendant la procédure, en cas de faute grave, le salarié peut être mis à pied à titre conservatoire.']],
    ['Titre V — Harcèlement et violences', []],
    ['Interdiction', ['Aucun salarié ne doit subir de comportements répétés, verbaux, physiques ou psychologiques, destinés à lui nuire (Code pénal, art. 230-2), ni de menaces (art. 230-3) ou d’agression, y compris un contact physique non consenti (art. 220-4), de la part d’un collègue, d’un supérieur ou d’un client.', 'L’auteur de tels faits fait l’objet d’une sanction disciplinaire, sans préjudice des poursuites pénales.']],
    ['Protection et signalement', ['Tout salarié victime ou témoin de tels faits peut les signaler à la direction, qui mène une enquête sans délai. Aucun salarié ne peut être sanctionné, licencié ou défavorisé pour avoir subi ou signalé de bonne foi de tels faits.', 'À la demande de la personne concernée, une médiation peut être confiée à un avocat extérieur à l’Entreprise ; si elle échoue, le médiateur informe les parties des sanctions encourues et des protections dont bénéficie la victime.']],
    ['Titre VI — Entrée en vigueur et modification', []],
    ['Entrée en vigueur', [`Le présent règlement entre en vigueur le ${date(f.effet)}. Il est affiché et remis à chaque salarié.`]],
    ['Modification', ['Toute modification ou tout ajout suit la même procédure : il est rédigé par écrit, affiché et communiqué à chaque salarié avant d’entrer en vigueur. Une règle qui n’a pas été portée à la connaissance des salariés ne peut fonder une sanction.']]
  ]);
  function number(list) { return list.map(([t, p]) => [/^Titre /.test(t) ? t : `Article ${++n} — ${t}`, p]); }
}
