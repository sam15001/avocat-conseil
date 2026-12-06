// Assistant de rédaction des modules documentaires : partagé entre le navigateur (formulaire) et les tests.
// Pour chaque document :
//   auto      : champs pré-remplis depuis la fiche de l'entreprise (seulement s'ils sont vides)
//   scenarios : situations types, un clic remplit plusieurs champs d'un coup (à relire et compléter)
//   suggest   : paragraphes prêts à l'emploi, ajoutés ligne par ligne sous un champ
//   help      : explication courte affichée sous un champ
//   next      : document qui suit logiquement (ex. convocation → procès-verbal → statuts mis à jour)
// Jetons remplacés à l'affichage : {societe} {activite} {objet} {secteurs} {adresse} {signataire} {fonction} {partie} {aujourdhui}
// Règle du cabinet : aucun article n'est cité ici s'il n'est pas publié sur LégiFrat (Code pénal 430-3, 430-4, 430-5 ; CGI 220-3 ;
// Code de la propriété immobilière, cité par les modèles eux-mêmes). Le reste est contractuel.
import { SECTOR_BY_KEY, sectorsOf, positionsOf } from './sectors.mjs';

// Objet social proposé selon l'activité (les activités secondaires s'ajoutent : ex. casino + restauration)
export const OBJETS = {
  automobile: 'l’achat, la vente, la location et la reprise de véhicules terrestres neufs et d’occasion',
  garage: 'la réparation, l’entretien, le dépannage et la personnalisation de véhicules',
  restauration: 'la restauration sur place et à emporter, ainsi que la vente de boissons, y compris alcoolisées sous réserve de la licence officielle exigée par l’article 430-3 du Code pénal',
  nuit: 'l’exploitation d’un établissement de divertissement et de vie nocturne, l’organisation de soirées et de spectacles et la vente de boissons sous réserve de la licence officielle exigée par l’article 430-3 du Code pénal',
  casino: 'l’exploitation d’un établissement de jeux d’argent, sous réserve de l’autorisation officielle exigée par l’article 430-5 du Code pénal',
  commerce: 'le commerce de détail de biens de consommation',
  transport: 'le transport de personnes et de marchandises et la livraison',
  nautique: 'la vente, la location et l’entretien de bateaux et d’aéronefs',
  securite: 'la sécurité privée, la protection de personnes et de biens et le gardiennage',
  immobilier: 'l’achat, la vente, la location et la gestion de biens immobiliers, ainsi que l’entremise immobilière',
  conseil: 'le conseil et les services aux particuliers et aux entreprises',
  sante: 'les soins, le secours et l’accompagnement médical',
  production: 'la production, la transformation et la vente de produits',
  medias: 'l’édition de contenus, la publicité et l’organisation d’événements',
  juridique: 'le conseil juridique, la rédaction d’actes et la représentation de ses clients',
  autre: ''
};
export function objetOf(co) {
  const keys = sectorsOf(co), parts = keys.map(k => OBJETS[k]).filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(' ; ')} ; et ${parts.at(-1)}` : parts[0] || (co?.activity ? co.activity.toLowerCase() : '');
  return list ? `La société a pour objet ${list}${co?.activity && parts.length ? ` (activité exercée : ${co.activity})` : ''}, ainsi que toute opération se rattachant directement à cet objet.` : '';
}

// Jetons → valeurs, à partir du contexte du formulaire
export function tokens(ctx = {}) {
  const co = ctx.company || null, d = new Date();
  return {
    societe: co?.name || ctx.signataire || '', activite: co?.activity || '', objet: co ? objetOf(co) : '',
    secteurs: co ? sectorsOf(co).map(k => SECTOR_BY_KEY[k].label).join(' et ') : '', adresse: co?.address || ctx.adresse || '',
    signataire: ctx.signataire || '', fonction: ctx.fonction || 'Gérant', partie: ctx.partie || '',
    _sectors: co ? sectorsOf(co) : [], _postes: co ? positionsOf(co).map(p => p.title) : [],
    aujourdhui: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  };
}
export const fill = (s, t) => typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (m, k) => (k in t ? t[k] : m)).replace(/\s+([,.;])/g, '$1').trim() : s;

// Suggestions communes à tous les documents, selon le nom du champ (complétées par celles du document)
const DUREE = ['1 semaine', '2 semaines', '4 semaines', 'Durée indéterminée, résiliable par chaque partie avec un préavis de 72 heures'];
export const COMMON = {
  duree: DUREE,
  delai: ['24 heures', '48 heures', '72 heures', '7 jours'],
  echeance: ['À la livraison', 'Sous 72 heures', 'Sous 7 jours'],
  lieu: ['{adresse}', 'Locaux de {societe}', 'Cabinet Dominion Law Firm, Eclipse Boulevard'],
  territoire: ['Los Santos et le comté de Blaine', 'Los Santos uniquement', 'Tout l’État de FratWorld'],
  zone: ['Los Santos et le comté de Blaine', 'Los Santos uniquement', 'Tout l’État de FratWorld'],
  modalites: ['Paiement par virement à réception de facture', 'Paiement chaque semaine, le dimanche', 'Paiement de 50 % à la commande et du solde à la livraison'],
  conditions: ['Prix fermes pendant toute la durée du contrat', 'Toute modification fait l’objet d’un avenant écrit signé par les deux parties', 'Paiement à réception de facture, par virement'],
  motif: [],
  presents: ['{signataire}, associé, détenant [nombre] parts', '[Nom], associé, détenant [nombre] parts', '[Nom], associé, représenté par [Nom] muni d’un pouvoir écrit'],
  contrat: ['Contrat de travail à durée indéterminée signé le [date]', 'Contrat commercial signé le [date]'],
  modifs: [],
  observations: ['Aucune observation', 'Traces d’usure normales', 'Dégradation constatée : [à préciser]'],
  garantie: ['Aucune garantie', 'Remise du véhicule [modèle, plaque] en gage jusqu’au remboursement complet', 'Caution personnelle de [Nom]'],
  usage: ['Usage personnel uniquement, interdit pour toute activité illégale', 'Usage professionnel dans le cadre de l’activité de {societe}']
};

const STAT = ['statuts'];
export const ASSIST = {
  // ── Vie sociale et corporative
  convocation_ag: {
    auto: { lieu: '{adresse}' },
    help: { nature: 'Ordinaire : comptes, nominations, gestion courante. Extraordinaire : toute modification des statuts. Mixte : les deux à la même séance.' },
    scenarios: [
      { label: 'Modifier l’objet social (nouvelle activité)', set: { nature: 'Assemblée générale extraordinaire', ordre: 'Extension de l’objet social à une nouvelle activité : [préciser l’activité]\nModification corrélative de l’article « Objet » des statuts\nPouvoirs au dirigeant pour accomplir les démarches et obtenir les autorisations officielles nécessaires', documents: 'Projet de statuts mis à jour\nRapport du dirigeant sur la nouvelle activité' } },
      { label: 'Approuver les comptes de la période', set: { nature: 'Assemblée générale ordinaire', ordre: 'Présentation des recettes, dépenses et salaires de la période\nApprobation des comptes\nAffectation du résultat et distribution éventuelle de dividendes\nQuitus au dirigeant', documents: 'Registre des recettes, dépenses et salaires (CGI, art. 220-3)\nDéclarations d’impôt de la période' } },
      { label: 'Changer de dirigeant', set: { nature: 'Assemblée générale ordinaire', ordre: 'Fin des fonctions du dirigeant actuel\nNomination d’un nouveau dirigeant\nPouvoirs pour la mise à jour des documents de la société' } },
      { label: 'Augmenter le capital', set: { nature: 'Assemblée générale extraordinaire', ordre: 'Augmentation du capital de [montant] $ par apport de nouveaux fonds\nAttribution des nouvelles parts\nModification corrélative des statuts et du registre des actionnaires' } },
      { label: 'Transférer le siège', set: { nature: 'Assemblée générale extraordinaire', ordre: 'Transfert du siège social à [nouvelle adresse]\nModification corrélative des statuts' } },
      { label: 'Agréer un nouvel associé', set: { nature: 'Assemblée générale extraordinaire', ordre: 'Agrément de [Nom] en qualité de nouvel associé\nCession de [nombre] parts par [Nom] à [Nom]\nMise à jour du registre des actionnaires' } },
      { label: 'Dissoudre la société', set: { nature: 'Assemblée générale extraordinaire', ordre: 'Dissolution anticipée de la société\nNomination d’un liquidateur\nFixation du lieu de la liquidation' } }
    ],
    suggest: { ordre: ['Questions diverses', 'Pouvoirs au dirigeant pour accomplir les formalités'], heure: ['18 h 00', '20 h 00', '21 h 00'] },
    next: [{ doc: 'pv_ag', label: 'Rédiger le procès-verbal de cette assemblée', map: f => ({ nature: f.nature, date: f.date, heure: f.heure, lieu: f.lieu, resolutions: f.ordre }) }]
  },
  pv_ag: {
    auto: { lieu: '{adresse}', presents: '{signataire}, associé, détenant [nombre] parts' },
    help: { nature: 'Une modification des statuts (objet social, capital, siège, dénomination) relève de l’assemblée extraordinaire. Un seul associé : « Décision de l’associé unique », sans assemblée.', resolutions: 'Une résolution par ligne : le site les numérote (« Première résolution ») et ajoute le résultat du vote.' },
    scenarios: [
      { label: 'Nouvelle activité (objet social)', set: { nature: 'Assemblée générale extraordinaire', vote: 'À l’unanimité', quorum: '100 % des parts présentes ou représentées',
        resolutions: 'L’assemblée décide d’étendre l’objet social de {societe} à l’activité suivante : [préciser], en complément de son activité actuelle.\nL’article « Objet » des statuts est modifié en conséquence. Il est désormais rédigé ainsi : « {objet} »\nTous pouvoirs sont donnés au dirigeant pour obtenir les autorisations et licences officielles exigées par la nouvelle activité ; elle ne commence pas avant leur obtention.\nTous pouvoirs sont donnés au porteur d’une copie du présent procès-verbal pour accomplir les formalités.' } },
      { label: 'Ajout de la restauration et vente d’alcool', set: { nature: 'Assemblée générale extraordinaire', vote: 'À l’unanimité', quorum: '100 % des parts présentes ou représentées',
        resolutions: 'L’assemblée décide d’étendre l’objet social de {societe} à la restauration et à la vente de boissons, en complément de son activité actuelle.\nL’article « Objet » des statuts est modifié en conséquence. Il est désormais rédigé ainsi : « {objet} »\nTous pouvoirs sont donnés au dirigeant pour obtenir la licence officielle de vente d’alcool (Code pénal, art. 430-3) et, si la société vend du tabac, la licence officielle de vente de tabac (art. 430-4). Aucune vente d’alcool ou de tabac n’a lieu avant leur obtention.\nLa restauration est ouverte à tous ; la vente d’alcool et de tabac reste interdite aux moins de 21 ans et par des salariés de moins de 21 ans (art. 430-3 et 430-4), et l’identité de tout client paraissant avoir moins de 27 ans est vérifiée.' } },
      { label: 'Approbation des comptes', set: { nature: 'Assemblée générale ordinaire', vote: 'À l’unanimité',
        resolutions: 'L’assemblée approuve les comptes de la période du [date] au [date], faisant apparaître des recettes de [montant] $, des dépenses de [montant] $ et un résultat de [montant] $.\nL’assemblée décide d’affecter le résultat de la façon suivante : [réserve / dividendes de [montant] $ répartis au prorata des parts].\nL’assemblée donne quitus au dirigeant pour sa gestion de la période.' } },
      { label: 'Changement de dirigeant', set: { nature: 'Assemblée générale ordinaire', vote: 'À la majorité des voix',
        resolutions: 'L’assemblée prend acte de la fin des fonctions de [Nom] en qualité de dirigeant, à compter du [date].\nL’assemblée nomme [Nom] en qualité de nouveau dirigeant de {societe}, à compter du [date], pour une durée indéterminée.\nLe nouveau dirigeant représente la société à l’égard des tiers et des autorités ; tous pouvoirs lui sont donnés pour mettre à jour les documents de la société.' } },
      { label: 'Augmentation de capital', set: { nature: 'Assemblée générale extraordinaire', vote: 'À l’unanimité',
        resolutions: 'L’assemblée décide d’augmenter le capital de [montant] $, pour le porter de [montant] $ à [montant] $, par apport de nouveaux fonds.\nLes [nombre] nouvelles parts sont attribuées à [Nom] en contrepartie de son apport, intégralement versé ce jour.\nLes statuts et le registre des actionnaires sont modifiés en conséquence.' } },
      { label: 'Transfert du siège', set: { nature: 'Assemblée générale extraordinaire', vote: 'À l’unanimité',
        resolutions: 'L’assemblée décide de transférer le siège social de {societe} de {adresse} à [nouvelle adresse], à compter du [date].\nL’article des statuts relatif au siège est modifié en conséquence.' } },
      { label: 'Changement de dénomination', set: { nature: 'Assemblée générale extraordinaire', vote: 'À l’unanimité',
        resolutions: 'L’assemblée décide de modifier la dénomination de la société, qui devient « [nouvelle dénomination] » à compter du [date].\nLes statuts sont modifiés en conséquence ; tous pouvoirs sont donnés au dirigeant pour mettre à jour l’enseigne et les documents commerciaux.' } },
      { label: 'Agrément d’un nouvel associé', set: { nature: 'Assemblée générale extraordinaire', vote: 'À la majorité des voix',
        resolutions: 'L’assemblée agrée [Nom] en qualité de nouvel associé.\nL’assemblée prend acte de la cession de [nombre] parts par [Nom] à [Nom], au prix de [montant] $.\nLe registre des actionnaires est mis à jour en conséquence.' } },
      { label: 'Dissolution anticipée', set: { nature: 'Assemblée générale extraordinaire', vote: 'À l’unanimité',
        resolutions: 'L’assemblée décide la dissolution anticipée de {societe} à compter du [date].\nL’assemblée nomme [Nom] en qualité de liquidateur, avec les pouvoirs les plus étendus pour réaliser l’actif et payer le passif.\nLe siège de la liquidation est fixé à {adresse}.' } }
    ],
    suggest: { resolutions: [{ t: 'L’accès aux jeux d’argent reste interdit aux moins de 21 ans et l’âge de chaque joueur est vérifié (Code pénal, art. 430-5).', sector: 'casino' }, 'Tous pouvoirs sont donnés au porteur d’une copie du présent procès-verbal pour accomplir les formalités.', 'L’assemblée donne quitus au dirigeant pour sa gestion.'] },
    next: [{ doc: 'statuts', label: 'Rédiger les statuts mis à jour', when: f => /statuts/i.test(f.resolutions || ''), map: f => ({ version: 'Statuts mis à jour', maj: f.date }) },
      { doc: 'registre', label: 'Mettre à jour le registre des actionnaires', when: f => /parts|capital|associé/i.test(f.resolutions || ''), map: f => ({ date: f.date }) }]
  },
  pv_ca: {
    auto: { lieu: '{adresse}' },
    scenarios: [
      { label: 'Nommer un responsable', set: { decisions: 'Le conseil nomme [Nom] au poste de [fonction] à compter du [date].\nSa rémunération est fixée à [montant] $ par semaine.' } },
      { label: 'Autoriser une dépense', set: { decisions: 'Le conseil autorise l’achat de [bien] pour un montant maximal de [montant] $.\nLe dirigeant est chargé de son exécution.' } },
      { label: 'Préparer l’assemblée', set: { decisions: 'Le conseil arrête les comptes de la période du [date] au [date].\nLe conseil convoque l’assemblée générale le [date] avec l’ordre du jour suivant : [à préciser].' } }
    ]
  },
  statuts: {
    auto: { denomination: '{societe}', siege: '{adresse}', objet: '{objet}', dirigeant: '{signataire}' },
    help: { objet: 'Proposé d’après l’activité (et les activités secondaires) enregistrées au cabinet : relisez-le.', version: '« Statuts mis à jour » : après une assemblée extraordinaire qui modifie l’objet, le capital, le siège ou la dénomination.' },
    scenarios: [
      { label: 'Société à associé unique', set: { actionnaires: '{signataire} : 100 parts (100 %)', decisions: 'L’associé unique exerce seul les pouvoirs de l’assemblée. Ses décisions sont consignées dans un procès-verbal signé de sa main et conservé avec les présents statuts.' } },
      { label: 'Deux associés à parts égales', set: { actionnaires: '[Nom] : 50 parts (50 %)\n[Nom] : 50 parts (50 %)', decisions: 'Toute décision est prise à l’unanimité des associés. En cas de blocage, les associés recourent à une médiation menée par un avocat de Dominion Law Firm.' } },
      { label: 'Plusieurs associés', set: { actionnaires: '[Nom] : [nombre] parts\n[Nom] : [nombre] parts\n[Nom] : [nombre] parts', decisions: 'Les décisions de gestion courante sont prises en assemblée générale ordinaire à la majorité des parts. Toute modification des statuts est décidée en assemblée générale extraordinaire à la majorité des deux tiers des parts. Toute cession de parts à un tiers est soumise à l’agrément des associés.' } }
    ]
  },
  llc_articles: { auto: { denomination: '{societe}', siege: '{adresse}', objet: '{objet}' }, suggest: { membres: ['{signataire}, membre fondateur', '[Nom], membre fondateur'] } },
  llc_operating: {
    scenarios: [{ label: 'Deux membres à parts égales', set: { repartition: 'Chaque membre détient 50 % des parts et reçoit 50 % des bénéfices distribués.', decisions: 'Les décisions courantes sont prises par l’un ou l’autre membre ; les décisions importantes (dépense de plus de [montant] $, embauche, nouvel associé) exigent l’accord des deux.', sortie: 'Un membre qui souhaite partir propose d’abord ses parts à l’autre membre, au prix fixé d’un commun accord ou, à défaut, à dire d’un avocat du cabinet. Préavis : 7 jours.' } }]
  },
  bylaws: {
    scenarios: [{ label: 'Règlement standard', set: { conseil: 'Le conseil d’administration compte [nombre] membres nommés par l’assemblée. Il se réunit au moins une fois toutes les deux semaines et décide à la majorité.', assemblees: 'L’assemblée ordinaire approuve les comptes et nomme les dirigeants à la majorité des parts. L’assemblée extraordinaire modifie les statuts à la majorité des deux tiers. Les associés sont convoqués au moins 48 heures à l’avance.', dirigeants: 'Le dirigeant représente la société et gère ses affaires courantes. Toute dépense de plus de [montant] $ exige l’accord du conseil.' } }]
  },
  registre: { suggest: { actionnaires: ['{signataire} : [nombre] parts', '[Nom] : [nombre] parts'] } },
  dissolution: { auto: { liquidateur: '{signataire}' }, suggest: { motif: ['Décision des associés de cesser l’activité', 'Arrivée du terme de la société', 'Activité devenue impossible'] } },
  pacte: {
    scenarios: [{ label: 'Pacte complet', set: { gouvernance: 'Les associés se réunissent au moins une fois toutes les deux semaines. Les décisions importantes (embauche d’un responsable, dépense de plus de [montant] $, nouvelle activité) exigent l’accord unanime.', cession: 'Droit de préemption : tout associé qui veut céder ses parts les propose d’abord aux autres associés, qui ont 72 heures pour accepter. Clause de sortie conjointe : si un associé majoritaire cède ses parts, les minoritaires peuvent céder les leurs aux mêmes conditions.', dividendes: 'Les bénéfices sont distribués chaque [semaine / deux semaines] au prorata des parts, après mise en réserve de [taux] % pour la trésorerie.' } }]
  },
  cession: { help: { parts: 'Pensez ensuite à mettre à jour le registre des actionnaires (et à faire agréer le cessionnaire si les statuts l’exigent).' }, scenarios: [{ label: 'Paiement comptant', set: { paiement: 'comptant' } }, { label: 'Paiement échelonné', set: { paiement: 'en plusieurs fois' } }], next: [{ doc: 'registre', label: 'Mettre à jour le registre des actionnaires', map: f => ({ date: f.date }) }] },

  // ── Contrats de travail et RH
  alternance: { suggest: { rythme: ['3 jours en entreprise, 2 jours en formation', '1 semaine sur 2 en entreprise'], formation: ['Formation professionnelle de [métier]'] } },
  stage: { suggest: { objet: ['Découvrir le métier de [métier] au sein de {societe}', 'Mettre en pratique la formation suivie à [école]'] } },
  avenant_travail: {
    help: { modifs: 'Une modification par ligne. Tout changement de poste, de missions, d’horaires ou de salaire passe par un avenant signé du salarié.' },
    scenarios: [
      { label: 'Nouvelles missions (nouvelle activité)', set: { modifs: 'Les missions du Salarié sont étendues à l’activité de [nouvelle activité] de {societe}.\nIl assure notamment : [missions].\nLes autres stipulations du contrat restent inchangées.' } },
      { label: 'Service au bar (alcool)', set: { modifs: 'Les missions du Salarié sont étendues au service en salle et au bar.\nLe Salarié ne sert ni ne vend d’alcool ou de tabac à une personne de moins de 21 ans et vérifie l’identité de tout client paraissant avoir moins de 27 ans (Code pénal, art. 430-3 et 430-4).\nLes autres stipulations du contrat restent inchangées.' } },
      { label: 'Augmentation de salaire', set: { modifs: 'Le salaire du Salarié est porté à [montant] $ par semaine.\nLes autres stipulations du contrat restent inchangées.' } },
      { label: 'Changement d’horaires', set: { modifs: 'Les horaires de travail du Salarié sont désormais les suivants : [horaires].\nLa durée hebdomadaire de travail est de [nombre] heures.' } },
      { label: 'Passage en CDI', set: { modifs: 'Le contrat à durée déterminée du Salarié est transformé en contrat à durée indéterminée à compter de la date d’effet.\nL’ancienneté acquise depuis l’embauche est conservée.' } }
    ]
  },
  avertissement: {
    scenarios: [
      { label: 'Retards répétés', set: { faits: 'Retards répétés à la prise de service : [dates et durées].', attendu: 'Le respect strict des horaires de travail fixés par le contrat et le règlement intérieur.' } },
      { label: 'Absence injustifiée', set: { faits: 'Absence injustifiée le [date], sans prévenir la direction.', attendu: 'Prévenir la direction de toute absence avant la prise de service et en justifier.' } },
      { label: 'Comportement envers un client', set: { faits: 'Comportement irrespectueux envers un client le [date] : [faits].', attendu: 'Un comportement courtois et professionnel envers la clientèle en toutes circonstances.' } },
      { label: 'Non-respect des consignes', set: { faits: 'Non-respect des consignes de [sécurité / caisse / tenue] le [date] : [faits].', attendu: 'L’application stricte des consignes rappelées dans le règlement intérieur.' } }
    ],
    next: [{ doc: 'mise_a_pied', label: 'En cas de récidive : mise à pied', map: f => ({ faits: f.faits }) }]
  },
  mise_a_pied: { suggest: { faits: ['Récidive malgré un avertissement du [date] : [faits].'] }, next: [{ doc: 'convocation_licenciement', label: 'Convoquer à un entretien préalable', map: f => ({ motif: f.faits }) }] },
  attestation: { suggest: { motif: ['Demande de logement', 'Démarche administrative', 'Ouverture de compte bancaire'] } },
  solde: { scenarios: [{ label: 'Fin de contrat classique', set: { detail: 'Salaire de la dernière semaine : [montant] $\nPrimes et commissions dues : [montant] $\nIndemnité de fin de contrat : [montant] $' } }] },
  reglement_interieur: {
    help: { interdits: 'Si l’entreprise vend de l’alcool, du tabac ou exploite des jeux, rappelez l’interdiction aux moins de 21 ans (Code pénal, art. 430-3 à 430-5).' },
    scenarios: [{ label: 'Règlement complet', set: {
      horaires: 'Les horaires sont fixés par le planning publié chaque semaine. Tout retard ou absence est signalé à la direction avant la prise de service.',
      tenue: 'Tenue de service fournie par l’entreprise, propre et complète. Badge ou signe distinctif porté en permanence pendant le service.',
      interdits: 'Consommation d’alcool ou de stupéfiants pendant le service\nPort d’arme non autorisé dans les locaux\nUsage du matériel de l’entreprise à des fins personnelles\nDivulgation d’informations sur les clients ou l’entreprise',
      sanctions: 'Selon la gravité : avertissement écrit, mise à pied disciplinaire, licenciement. Toute sanction est précédée d’un entretien avec le salarié.' } }],
    suggest: { interdits: [{ t: 'Vente d’alcool ou de tabac à une personne de moins de 21 ans, ou par un salarié de moins de 21 ans (Code pénal, art. 430-3 et 430-4)', sector: ['restauration', 'nuit', 'casino', 'commerce'] }, { t: 'Accès aux jeux d’argent des moins de 21 ans (Code pénal, art. 430-5)', sector: 'casino' }, 'Encaissement en dehors de la caisse de l’entreprise'] }
  },
  promotion: { suggest: { missions: ['Encadrer l’équipe de [service]', 'Établir les plannings', 'Contrôler la caisse en fin de service'] } },
  iipp: {
    auto: { responsable: '{signataire}' },
    scenarios: [{ label: 'Programme type', set: { risques: 'Chutes et glissades\nAgressions de clients\nManipulation de charges\nAccidents de la route lors des déplacements', mesures: 'Sols nettoyés et signalés\nProcédure d’appel aux secours et aux forces de l’ordre affichée\nFormation des nouveaux salariés à leur arrivée\nVéhicules entretenus et contrôlés chaque semaine', incident: 'Tout incident est signalé immédiatement au responsable, qui prévient les secours si nécessaire et rédige une déclaration d’accident du travail.' } }]
  },
  accident: { auto: { lieu: '{adresse}' } },
  convention_collective: {
    scenarios: [{ label: 'Convention type', set: { salaires: 'Salaire minimum de [montant] $ par semaine pour un poste d’entrée ; revalorisation après 4 semaines d’ancienneté.', temps: 'Durée hebdomadaire de [nombre] heures ; heures supplémentaires majorées de 25 %.', avantages: 'Repas offert pendant le service\nPrime de fin de mois selon les résultats', conges: '1 jour de repos par semaine ; congés à poser 48 heures à l’avance.' } }]
  },

  // ── Rupture
  licenciement_eco: { suggest: { motif: ['Baisse durable du chiffre d’affaires de l’activité [activité]', 'Fermeture de l’activité [activité]', 'Réorganisation nécessaire à la sauvegarde de l’entreprise'] } },
  licenciement_faute: { help: { faits: 'Décrivez des faits précis et datés : c’est ce que le juge examinera en cas de contestation.', preavis: '0 jour pour une faute grave.' }, scenarios: [{ label: 'Faute grave (vol, violence)', set: { gravite: 'faute grave', preavis: '0', faits: 'Le [date], [faits précis : vol en caisse / violence envers un client ou un collègue].' } }, { label: 'Faute simple après avertissements', set: { gravite: 'faute simple', preavis: '7', faits: 'Malgré un avertissement du [date] et une mise à pied du [date], [faits répétés].' } }] },
  convocation_licenciement: { auto: { lieu: '{adresse}' }, next: [{ doc: 'licenciement_faute', label: 'Rédiger la lettre de licenciement', map: f => ({ entretien: f.date, faits: f.motif }) }] },
  rupture_conv: { suggest: { conditions: ['Restitution du matériel et de la tenue de l’entreprise le dernier jour', 'Confidentialité réciproque sur les conditions de la rupture'] } },
  warn: { suggest: { mesures: ['Priorité de réembauche pendant 4 semaines', 'Accompagnement dans la recherche d’un nouvel emploi', 'Indemnité de [montant] $ par salarié'] } },

  // ── Activité commerciale
  dba: { auto: { nom: '{societe}', activite: '{activite}', adresse: '{adresse}' } },
  cgv: {
    scenarios: [{ label: 'CGV complètes', set: { produits: 'Les produits et services proposés par {societe} : {activite}.', prix: 'Prix affichés en dollars, toutes taxes comprises. Ils peuvent évoluer ; le prix applicable est celui affiché au moment de la commande.', livraison: 'Remise en main propre en magasin ou livraison sous [délai] à l’adresse indiquée par le client.', retours: 'Un produit défectueux est échangé ou remboursé sur présentation du justificatif d’achat dans un délai de 48 heures.' } }],
    suggest: { prix: ['Paiement intégral à la commande'], retours: ['Aucun retour accepté sur les produits personnalisés'] }
  },
  vente_marchandises: { auto: { lieu: '{adresse}' } },
  location_biens: {},
  surete: { suggest: { garantie: COMMON.garantie } },
  mise_en_demeure_b2b: { next: [{ doc: 'transaction', label: 'Accord amiable : protocole transactionnel', map: f => ({ somme: f.montant, litige: f.origine }) }] },
  nda: { suggest: { infos: ['Liste des clients et fournisseurs', 'Prix, marges et chiffre d’affaires', 'Recettes, procédés et méthodes de travail'], but: ['Étudier un projet de partenariat entre les parties'] } },
  loi: { next: [{ doc: 'contrat_b2b', label: 'Rédiger le contrat définitif', map: f => ({ objet: f.projet }) }] },
  reconnaissance_dette: { suggest: { echeancier: ['Paiement en une fois le [date]', '[montant] $ chaque semaine à compter du [date]'] } },
  transaction: { suggest: { concessions: ['Le débiteur paie [montant] $ ; le créancier renonce aux pénalités de retard', 'Chaque partie renonce à toute action en justice sur ce litige'] } },
  contrat_b2b: {
    scenarios: [
      { label: 'Fournisseur de nourriture et boissons', set: { objet: 'Fourniture régulière de produits alimentaires et de boissons à {societe}.', obligations: 'Le fournisseur livre les produits commandés dans un délai de 24 heures, en bon état et conformes à la commande.\n{societe} règle les factures dans les délais convenus.', modalites: 'Paiement à la livraison, sur facture.' } },
      { label: 'Approvisionnement régulier', set: { objet: 'Approvisionnement régulier de {societe} en [produits].', obligations: 'Le fournisseur garantit la disponibilité des quantités commandées chaque semaine.\n{societe} passe commande au moins 48 heures à l’avance.', modalites: 'Paiement chaque semaine, le dimanche, sur relevé.' } }
    ]
  },
  avenant_b2b: { suggest: { modifs: ['Le prix est porté à [montant] $.', 'La durée du contrat est prolongée de [durée].'] } },
  prestation_services: { suggest: { prestations: ['{activite}'] } },
  partenariat: { scenarios: [{ label: 'Partenariat croisé', set: { objet: 'Promotion croisée des activités de {societe} et de son partenaire.', apports_a: 'Mise en avant du partenaire dans l’établissement et sur ses réseaux.', apports_b: 'Mise en avant de {societe} auprès de sa clientèle.', partage: 'Chaque partie conserve ses recettes ; aucune somme n’est due entre elles sauf accord écrit.' } }] },
  sponsoring: {}, franchise: {}, distribution: {}, agent_commercial: {}, licence_marque: { auto: { marque: '{societe}' } },
  evenementiel: { auto: { lieu: '{adresse}' } },
  transport: { auto: { depart: '{adresse}' } },
  maintenance: { suggest: { frequence: ['Chaque semaine', 'Toutes les deux semaines', 'Sur appel'] } },
  securite: { auto: { site: '{adresse}' }, help: { missions: 'Si les agents sont armés : permis valide, arme enregistrée et dissimulée (décrets n° 2026-016 et 2026-005).' } },
  cession_fonds: { auto: { fonds: '{societe}, {activite}, exploité à {adresse}' } },
  devis: { next: [{ doc: 'facture', label: 'Transformer en facture', map: f => ({ lignes: f.lignes, total: f.total }) }] },
  facture: {},

  // ── Immobilier
  promesse_vente: { next: [{ doc: 'vente_immobiliere', label: 'Rédiger l’acte de vente définitif', map: f => ({ nature: f.nature, bien: f.bien, designation: f.designation, prix: f.prix }) }] },
  bail_habitation: { next: [{ doc: 'etat_des_lieux', label: 'Faire l’état des lieux d’entrée', map: f => ({ type: 'Entrée', logement: f.logement, date: f.debut }) }] },
  bail_commercial: { next: [{ doc: 'etat_des_lieux', label: 'Faire l’état des lieux d’entrée', map: f => ({ type: 'Entrée', logement: f.local, date: f.debut }) }] },
  mise_en_demeure_loyer: { suggest: { periodes: ['Semaine du [date] au [date]', 'Semaines du [date] au [date]'] }, next: [{ doc: 'resiliation_impaye', label: 'Sans paiement : notifier la résiliation', map: f => ({ logement: f.logement, montant: f.montant, mise: f.date }) }] },
  etat_des_lieux: { suggest: { pieces: ['Entrée : bon état', 'Salon : bon état', 'Cuisine : bon état', 'Chambre : bon état', 'Salle de bain : bon état'], equipements: ['Électroménager complet et en état de marche', 'Mobilier : [liste]'] } },

  // ── Entre particuliers
  mise_en_demeure: { suggest: { demande: ['Paiement de la somme de [montant] $', 'Restitution du bien [désignation]', 'Exécution de l’engagement pris le [date]'] } },
  procuration: { suggest: { limites: ['La procuration ne permet ni de vendre ni d’emprunter au nom du mandant', 'Valable uniquement pour l’opération décrite'] } }
};

// Documents restants : situations et suggestions
Object.assign(ASSIST, {
  certificat: { help: { poste: 'Uniquement les postes occupés et les dates : un certificat de travail ne porte aucune appréciation sur le salarié.' } },
  mise_en_demeure_salarie: { help: { delai: '48 heures laissent au salarié le temps de répondre ; sans réponse, une convocation à entretien préalable peut suivre.' }, scenarios: [{ label: 'Délai standard (48 h)', set: { delai: '48' } }, { label: 'Délai court (24 h)', set: { delai: '24' } }],
    next: [{ doc: 'convocation_licenciement', label: 'Sans réponse : convoquer à un entretien préalable', map: f => ({ motif: `Absence injustifiée depuis le ${f.depuis || '[date]'}, sans reprise ni justificatif malgré la mise en demeure.` }) }] },
  promesse: { help: { limite: 'Sans réponse à cette date, la promesse tombe.' } },
  demission: { help: { fin: 'Le dernier jour est fixé d’un commun accord, préavis éventuel compris.' }, next: [{ doc: 'solde', label: 'Préparer le reçu pour solde de tout compte', map: f => ({ sortie: f.fin }) }, { doc: 'certificat', label: 'Rédiger le certificat de travail', map: f => ({ sortie: f.fin }) }] },
  vente_bloc: { auto: { contact: '{signataire}, {adresse}' }, suggest: { actifs: ['Stock de marchandises', 'Mobilier et équipements', 'Véhicules de l’entreprise', 'Clientèle et enseigne'] } },
  mise_en_demeure_b2b: { scenarios: [{ label: 'Facture impayée', set: { origine: 'Facture n° [numéro] du [date], restée impayée à son échéance.', delai: '7' } }, { label: 'Prestation payée non exécutée', set: { origine: 'Acompte versé le [date] pour une prestation jamais exécutée.', delai: '3' } }],
    next: [{ doc: 'transaction', label: 'Accord amiable : protocole transactionnel', map: f => ({ somme: f.montant, litige: f.origine }) }] },
  loi: { suggest: { termes: ['Prix envisagé : [montant] $', 'Durée envisagée : [durée]', 'Exclusivité pendant la négociation', 'Confidentialité des échanges'] }, next: [{ doc: 'contrat_b2b', label: 'Rédiger le contrat définitif', map: f => ({ objet: f.projet }) }] },
  avenant_bail: { scenarios: [{ label: 'Hausse de loyer', set: { modifs: 'Le loyer est porté à [montant] $ par semaine.\nLes autres stipulations du bail restent inchangées.' } }, { label: 'Prolongation', set: { modifs: 'Le bail est prolongé de [durée], jusqu’au [date].\nLes autres stipulations du bail restent inchangées.' } }, { label: 'Nouvel occupant', set: { modifs: '[Nom] est autorisé à occuper le logement avec le Locataire.\nLe Locataire reste seul tenu du paiement du loyer.' } }] },
  quittance_loyer: { suggest: { periode: ['Semaine du [date] au [date]'] } },
  conge_bail: { suggest: { motif: ['Reprise du logement pour y habiter', 'Vente du bien', 'Départ du locataire', 'Manquements répétés au bail'] } },
  resiliation_impaye: { suggest: { sortie: ['72 heures', '7 jours'] }, help: { sortie: 'Le bailleur ne change pas les serrures lui-même : sans départ volontaire, seul un juge peut ordonner la libération des lieux.' } },
  vente_immobiliere: { suggest: { origine: ['Acquis auprès de [Nom] le [date]', 'Construit par le vendeur'], charges: ['Aucune servitude, dette ni charge connue', 'Bail en cours jusqu’au [date]'] } },
  facture: { suggest: { lignes: ['[Désignation] — [quantité] — [prix] $'], commande: ['Devis n° [numéro] du [date]'] } },
  vente_vehicule: { suggest: { defauts: ['Aucun défaut connu', 'Carrosserie rayée', 'Pneus à remplacer'], echeancier: ['[montant] $ à la signature, le solde le [date]'] }, help: { defauts: 'Tout défaut connu doit être déclaré : un défaut caché peut annuler la vente.' } },
  vente_bien: { suggest: { etat: ['Neuf', 'Très bon état', 'Bon état, traces d’usage', 'Usagé'], echeancier: ['[montant] $ à la signature, le solde le [date]'] } },
  depot_garde: { suggest: { fin: ['À la demande du déposant', 'Le [date]'] } },
  document_sur_mesure: { scenarios: [
    { label: 'Courrier de réclamation', set: { titre: 'Lettre de réclamation', contenu: 'Objet de la réclamation\nLe [date], [faits].\n\nDemande\nNous vous demandons de [demande] dans un délai de 72 heures.\n\nSuite\nÀ défaut, nous saisirons les juridictions compétentes de l’État de FratWorld.' } },
    { label: 'Attestation de l’entreprise', set: { titre: 'Attestation', contenu: 'Attestation\n{societe}, représentée par {signataire}, atteste que [objet de l’attestation].\n\nUsage\nLa présente attestation est délivrée pour servir et valoir ce que de droit.' } },
    { label: 'Courrier officiel aux autorités', set: { titre: 'Courrier officiel', contenu: 'Objet\n[Objet de la demande].\n\nExposé\n{societe}, exerçant l’activité « {activite} », sollicite [demande].\n\nPièces jointes\n[Liste des pièces].' } },
    { label: 'Demande de licence alcool', set: { titre: 'Demande de licence officielle de vente d’alcool', contenu: 'Objet\n{societe}, établie à {adresse}, sollicite la licence officielle de vente d’alcool exigée par l’article 430-3 du Code pénal.\n\nActivité\nL’alcool est servi dans le cadre de l’activité suivante : {activite}.\n\nEngagements\nAucune vente aux moins de 21 ans ni par des salariés de moins de 21 ans ; contrôle d’identité de tout client paraissant avoir moins de 27 ans ; aucune vente avant la délivrance de la licence.' } }] },
  sous_traitance: { suggest: { prestation: ['{activite}'], echeance: ['Sous 72 heures', 'Le [date]'] } },
  location_biens: { suggest: { biens: ['[Désignation], en bon état de fonctionnement'] } },
  sponsoring: { suggest: { visibilite: ['Logo sur les tenues et véhicules', 'Mention lors des annonces de l’événement', 'Publication sur les réseaux de l’équipe'], versement: ['En une fois à la signature', '50 % à la signature, 50 % après l’événement'] } },
  franchise: { auto: { enseigne: '{societe}' }, suggest: { savoir: ['Recettes et procédés de fabrication', 'Formation du personnel', 'Charte graphique et enseigne'] } },
  distribution: { suggest: { conditions: ['Remise de [taux] % sur le prix public'], objectifs: ['[nombre] unités vendues par semaine', 'Aucun objectif chiffré'] } },
  agent_commercial: { suggest: { produits: ['{activite}'], secteur: COMMON.territoire } },
  licence_marque: { auto: { marque: '{societe}' }, suggest: { usages: ['Enseigne et devanture', 'Produits dérivés', 'Publicité et réseaux'] } },
  evenementiel: { auto: { lieu: '{adresse}' }, suggest: { prestations: ['Organisation et animation de la soirée', 'Service au bar', 'Sécurité de l’événement', 'Musique et sonorisation'] } },
  transport: { auto: { depart: '{adresse}' }, suggest: { marchandises: ['[Désignation], [quantité] colis'] } },
  freelance: { suggest: { missions: ['{activite}'] } },
  non_concurrence: { auto: { activite: '{activite}' } },
  location_vehicule: {},
  pret_argent: { suggest: { echeancier: ['[montant] $ le [date]', '[montant] $ chaque semaine à compter du [date]'] } },
  attestation_honneur: { auto: { lieu: '{adresse}' } },
  promesse_vente: { suggest: { conditions: ['Obtention du financement par l’acquéreur avant le [date]', 'Libération des lieux par l’occupant actuel'] }, next: [{ doc: 'vente_immobiliere', label: 'Rédiger l’acte de vente définitif', map: f => ({ nature: f.nature, bien: f.bien, designation: f.designation, prix: f.prix }) }] },
  mandat_immobilier: { suggest: { remuneration: ['5 % du prix de vente, payés à la signature de l’acte', 'Une semaine de loyer, payée à la signature du bail'] } },
  bail_habitation: { suggest: { charges: ['Eau et électricité', 'Aucune charge comprise'] }, next: [{ doc: 'etat_des_lieux', label: 'Faire l’état des lieux d’entrée', map: f => ({ type: 'Entrée', logement: f.logement, date: f.debut }) }] },
  bail_commercial: { auto: { usage: '{activite}' }, next: [{ doc: 'etat_des_lieux', label: 'Faire l’état des lieux d’entrée', map: f => ({ type: 'Entrée', logement: f.local, date: f.debut }) }] }
});

// Toutes les suggestions d'un champ (document puis communes), jetons remplacés
export function suggestionsFor(doc, field, t) {
  const own = ASSIST[doc]?.suggest?.[field] || [], common = [...(COMMON[field] || [])];
  // Une suggestion peut être réservée à certaines activités : { t: 'texte', sector: 'casino' | ['restauration', …] }
  // Postes : ceux des activités de l'entreprise (ex. Croupier, Barman pour un casino-restaurant)
  if (['poste', 'ancien', 'nouveau', 'postes'].includes(field)) common.push(...(t._postes || []));
  const fits = x => typeof x === 'string' || [x.sector].flat().some(k => (t._sectors || []).includes(k));
  return [...new Set([...own, ...common].filter(fits).map(x => fill(typeof x === 'string' ? x : x.t, t)).filter(x => x && !/\{\w+\}/.test(x)))];
}
export const STATUTS_DOCS = STAT;
