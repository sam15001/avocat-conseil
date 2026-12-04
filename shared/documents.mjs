// Modules documentaires du cabinet (hors CDI/CDD/CTT) : champs à remplir et texte de chaque document.
// Partagé entre le serveur (PDF) et le navigateur (formulaire). Le nom « service » est celui du catalogue des prestations :
// il fixe le prix du module. Seuls des textes publiés sur LégiFrat sont cités (CGI 220-3, 220-4 ; Code pénal 340-3, 410-4 ;
// décret 2026-011). Tout le reste est une règle contractuelle librement fixée par les parties.

export const FAMILIES = {
  travail: 'Contrats de travail', rh: 'Documents RH', rupture: 'Rupture du contrat de travail',
  commercial: 'Activité commerciale', societe: 'Vie sociale et corporative', immobilier: 'Actes immobiliers'
};

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const dFr = iso => { if (!iso) return '[date]'; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${Number(d) === 1 ? '1er' : Number(d)} ${MONTHS[Number(m) - 1]} ${y}`; };
const $$ = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`;
const lines = s => String(s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
const bullets = s => lines(s).map(x => `• ${x}`);

// Champs
const T = (k, label, o = {}) => ({ k, label, type: 'text', required: true, ...o });
const TA = (k, label, o = {}) => ({ k, label, type: 'textarea', required: true, ...o });
const D = (k, label, o = {}) => ({ k, label, type: 'date', required: true, ...o });
const M = (k, label, o = {}) => ({ k, label, type: 'money', required: true, ...o });
const N = (k, label, o = {}) => ({ k, label, type: 'number', required: true, ...o });
const S = (k, label, options, o = {}) => ({ k, label, type: 'select', options, required: true, ...o });
const opt = f => ({ ...f, required: false });

// Parties : qui signe en face de l'entreprise
const SAL = { kind: 'salarie', label: 'LE SALARIÉ', who: 'Le salarié', countersign: true };
const SAL_ACK = { ...SAL, ack: true };             // le salarié signe « reçu en main propre »
const SAL_NONE = { ...SAL, countersign: false };     // document remis au salarié, sans contre-signature
const TIERS = (label = 'LE COCONTRACTANT', who = 'Le cocontractant') => ({ kind: 'tiers', label, who, countersign: true });
const NONE = null;

// Première partie : une entreprise, ou un particulier (actes immobiliers et actes entre particuliers, signés en son nom propre)
const ent = c => c.individual ? `${c.employer_name}${c.company_address ? `, domicilié(e) à ${c.company_address}` : ''}` : `l’Entreprise ${c.company}${c.company_address ? `, ayant son siège à ${c.company_address}` : ''}, représentée par ${c.employer_name}${c.employer_title ? `, ${c.employer_title}` : ''}`;
const sal = c => c.party?.name || 'le Salarié';
const tiers = c => `${c.party?.name || '[cocontractant]'}${c.party?.title ? `, représenté(e) par ${c.party.title}` : ''}${c.party?.address ? `, domicilié(e) à ${c.party.address}` : ''}`;
const parties = (c, roleA, roleB) => ['Entre les soussignés :', `${ent(c)}, ci-après « ${roleA} »,`, `Et ${tiers(c)}, ci-après « ${roleB} ».`];
const LITIGES = ['Loi applicable et litiges', ['Le présent acte est régi par le droit de l’État de FratWorld. Les parties recherchent une solution amiable avant tout recours ; à défaut, le litige est porté devant la juridiction compétente de l’État.']];

// Clauses Premium communes (cochables en formule 3 semaines)
const P_CONF = { id: 'p_conf', title: 'Confidentialité', text: 'Les parties s’engagent à garder confidentiels le contenu du présent acte et les informations échangées pour son exécution, pendant sa durée et pendant 30 jours après son terme.' };
const P_MED = { id: 'p_med', title: 'Médiation préalable', text: 'Avant toute action en justice, les parties soumettent leur différend à une médiation conduite par un avocat de Dominion Law Firm. Elles disposent de 7 jours pour parvenir à un accord.' };
const P_PEN = { id: 'p_pen', title: 'Pénalité de retard', text: 'Toute somme non réglée à son échéance est majorée de [taux] % par semaine de retard, sans mise en demeure préalable.' };
const P_RES = { id: 'p_res', title: 'Résiliation pour manquement', text: 'En cas de manquement grave de l’une des parties, non réparé 48 heures après une notification écrite, l’autre partie peut résilier l’acte de plein droit.' };
const P_ARCH = { id: 'p_arch', title: 'Conservation des justificatifs', text: 'Chaque partie conserve le présent acte et ses justificatifs pendant au moins 8 semaines, conformément à l’article 220-3 du Code général des impôts de FratWorld.' };
const P_RH = { id: 'p_rh', title: 'Entretien de suivi', text: 'Un entretien de suivi entre l’Employeur et le Salarié a lieu dans les 14 jours suivant le présent document. Il fait l’objet d’un compte rendu écrit.' };
const P_REF = { id: 'p_ref', title: 'Relecture par l’avocat référent', text: 'Le présent document a été relu par l’avocat référent de l’Entreprise au sein de Dominion Law Firm avant sa signature.' };

// ── Actes immobiliers
const PREAVIS = ['24 heures', '48 heures', '72 heures', '7 jours'];
const GRACE = ['24 heures', '48 heures', '72 heures'];
const NATURES = ['Appartement', 'Maison', 'Villa', 'Local commercial', 'Entrepôt', 'Garage', 'Terrain', 'Autre bien'];
const COPIES = ['Exemplaires', ['Le présent acte est établi par écrit et signé électroniquement par les parties. Chaque partie en conserve un exemplaire, avec la version validée par le cabinet Dominion Law Firm.']];
const NO_SELF_HELP = 'Le Bailleur s’interdit tout changement de serrure, toute coupure d’accès et toute expulsion de sa propre initiative : la libération forcée des lieux ne peut résulter que d’une décision de justice.';
const depotTxt = (f, who) => Number(f.depot) > 0 ? [`${who} verse à la signature un dépôt de garantie de ${$$(f.depot)}. Il est restitué dans les 72 heures suivant la remise des clés, déduction faite des seules sommes restant dues et des réparations justifiées par l’état des lieux de sortie.`] : ['Aucun dépôt de garantie n’est demandé.'];
const bailEnd = f => ['Résiliation', [
  `Chaque partie peut mettre fin au bail par écrit, en respectant un préavis de ${f.preavis || '72 heures'} à compter de la remise du congé.`,
  `Tout loyer impayé à son échéance, après une mise en demeure écrite restée sans effet pendant ${f.grace || '48 heures'}, permet au Bailleur de résilier le bail sans préavis.`,
  NO_SELF_HELP]];
const isLandlord = f => !/locataire|preneur/i.test(String(f.auteur || ''));

const IMMO_DOCS = [
  { key: 'bail_habitation', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Bail d\'habitation', title: 'Bail d’habitation', party: TIERS('LE LOCATAIRE', 'Le locataire'),
    fields: [T('logement', 'Adresse du logement'), S('nature', 'Type de logement', NATURES.slice(0, 3).concat(['Autre bien'])), S('meuble', 'Logement', ['Vide', 'Meublé']),
      TA('designation', 'Description (pièces, équipements, place de stationnement…)'), M('loyer', 'Loyer par semaine ($)'), opt(T('charges', 'Charges comprises dans le loyer', { placeholder: 'Ex. : eau et électricité' })),
      opt(M('depot', 'Dépôt de garantie ($)')), D('debut', 'Entrée dans les lieux'), T('duree', 'Durée du bail', { placeholder: 'Ex. : 4 semaines, renouvelable' }),
      S('preavis', 'Préavis de résiliation', PREAVIS, { value: '72 heures' }), S('grace', 'Délai après mise en demeure pour impayé', GRACE, { value: '48 heures' }), opt(N('occupants', 'Nombre maximal d’occupants', { min: 1, max: 20 }))],
    body: (f, c) => [
      ['Parties', [...parties(c, 'le Bailleur', 'le Locataire')]],
      ['Objet et désignation', [`Le Bailleur donne en location au Locataire, à usage exclusif d’habitation, le logement ${f.meuble === 'Meublé' ? 'meublé ' : ''}suivant : ${String(f.nature).toLowerCase()} situé à ${f.logement}.`, ...bullets(f.designation),
        ...(f.occupants ? [`Le logement est occupé par ${f.occupants} personne(s) au plus.`] : [])]],
      ['Durée', [`Le bail prend effet le ${dFr(f.debut)} pour une durée de ${f.duree}.`]],
      ['Loyer', [`Le loyer est de ${$$(f.loyer)} par semaine, payable d’avance${f.charges ? `, charges comprises (${f.charges})` : ''}. Le Bailleur remet une quittance au Locataire sur simple demande.`]],
      ['Dépôt de garantie', depotTxt(f, 'Le Locataire')],
      ['Obligations du Bailleur', ['Le Bailleur remet un logement en bon état d’usage, en garantit la jouissance paisible et effectue les réparations qui ne relèvent pas de l’entretien courant.']],
      ['Obligations du Locataire', ['Le Locataire paie le loyer aux échéances, use paisiblement du logement, l’entretient, répond des dégradations qu’il cause et ne le sous-loue pas sans l’accord écrit du Bailleur.', 'Il permet l’accès au logement pour les réparations urgentes, après avoir été prévenu.']],
      ['État des lieux', ['Un état des lieux est établi contradictoirement à l’entrée et à la sortie. À défaut d’état des lieux d’entrée, le logement est présumé remis en bon état.']],
      bailEnd(f), COPIES, LITIGES] },
  { key: 'bail_commercial', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Bail commercial immobilier', title: 'Bail commercial', party: TIERS('LE PRENEUR', 'Le preneur'),
    fields: [T('local', 'Local loué (adresse)'), opt(TA('designation', 'Description du local')), T('usage', 'Activité autorisée'), M('loyer', 'Loyer par semaine ($)'), opt(M('depot', 'Dépôt de garantie ($)')),
      D('debut', 'Prise d’effet'), T('duree', 'Durée'), S('preavis', 'Préavis de résiliation', PREAVIS, { value: '7 jours' }), S('grace', 'Délai après mise en demeure pour impayé', GRACE, { value: '48 heures' }),
      S('travaux', 'Travaux d’aménagement par le Preneur', ['Interdits sans accord écrit', 'Autorisés, à ses frais', 'Autorisés, remise en état en fin de bail'])],
    body: (f, c) => [
      ['Parties', [...parties(c, 'le Bailleur', 'le Preneur')]],
      ['Objet', [`Le Bailleur loue au Preneur le local situé à ${f.local}, pour y exercer l’activité suivante : ${f.usage}. Toute autre activité requiert l’accord écrit du Bailleur.`, ...bullets(f.designation)]],
      ['Durée et loyer', [`Le bail prend effet le ${dFr(f.debut)} pour ${f.duree}. Le loyer est de ${$$(f.loyer)} par semaine, payable d’avance. Chaque paiement est inscrit au registre des parties.`]],
      ['Dépôt de garantie', depotTxt(f, 'Le Preneur')],
      ['Obligations', ['Le Preneur exploite le local conformément à l’activité autorisée, l’entretient et ne le sous-loue ni ne le cède sans accord écrit. Il détient les autorisations nécessaires à son activité.', 'Le Bailleur garantit la jouissance paisible du local et prend en charge les grosses réparations.']],
      ['Travaux', [`Travaux d’aménagement : ${f.travaux.toLowerCase()}.`]],
      bailEnd(f), COPIES, LITIGES] },
  { key: 'avenant_bail', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Avenant au bail', title: 'Avenant au bail', party: TIERS('LE LOCATAIRE', 'Le locataire'),
    fields: [T('bail', 'Bail modifié (adresse et date)'), TA('modifs', 'Modifications (une par ligne)'), D('effet', 'Date d’effet')],
    body: (f, c) => [['Parties', parties(c, 'le Bailleur', 'le Locataire')], ['Objet', [`Le présent avenant modifie le bail suivant : ${f.bail}.`]], ['Modifications', bullets(f.modifs)],
      ['Prise d’effet', [`Les modifications prennent effet le ${dFr(f.effet)}. Les autres clauses du bail restent inchangées.`]], COPIES] },
  { key: 'etat_des_lieux', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'État des lieux', title: 'État des lieux', titleOf: f => f?.type ? `État des lieux de ${String(f.type).toLowerCase()}` : null, party: TIERS('LE LOCATAIRE', 'Le locataire'),
    fields: [S('type', 'État des lieux', ['Entrée', 'Sortie']), T('logement', 'Adresse du bien'), D('date', 'Date'), TA('pieces', 'Pièce par pièce (une par ligne, ex. : Salon : bon état, rayure sur le parquet)'),
      opt(TA('equipements', 'Équipements et mobilier')), N('cles', 'Nombre de clés remises', { min: 0, max: 50 }), opt(TA('observations', 'Observations des parties'))],
    body: (f, c) => [['Parties', parties(c, 'le Bailleur', 'le Locataire')],
      ['Bien', [`État des lieux ${f.type === 'Sortie' ? 'de sortie' : 'd’entrée'} du bien situé à ${f.logement}, établi contradictoirement le ${dFr(f.date)}.`]],
      ['Constat pièce par pièce', bullets(f.pieces)], ...(f.equipements ? [['Équipements et mobilier', bullets(f.equipements)]] : []),
      ['Clés', [`${f.cles} clé(s) ${f.type === 'Sortie' ? 'restituée(s) au Bailleur' : 'remise(s) au Locataire'}.`]], ...(f.observations ? [['Observations', bullets(f.observations)]] : []),
      ['Portée', [f.type === 'Sortie' ? 'La comparaison avec l’état des lieux d’entrée détermine les réparations imputables au Locataire et le montant du dépôt de garantie à restituer.' : 'Le présent état des lieux servira de référence à la sortie du Locataire. Les parties disposent de 48 heures pour signaler par écrit un défaut non visible lors de la visite.']]] },
  { key: 'quittance_loyer', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Quittance de loyer', title: 'Quittance de loyer', party: { kind: 'tiers', label: 'LE LOCATAIRE', who: 'Le locataire', countersign: false },
    fields: [T('logement', 'Adresse du logement'), T('periode', 'Période payée', { placeholder: 'Ex. : semaine du 1er au 7 décembre 2026' }), M('montant', 'Montant reçu ($)'), D('date', 'Date du paiement'), opt(S('mode', 'Mode de paiement', ['Virement', 'Espèces', 'Chèque']))],
    body: (f, c) => [['Quittance', [`${c.individual ? c.employer_name : `L’Entreprise ${c.company}`}, bailleur, reconnaît avoir reçu de ${tiers(c)} la somme de ${$$(f.montant)}${f.mode ? ` (${String(f.mode).toLowerCase()})` : ''} le ${dFr(f.date)}, au titre du loyer du logement situé à ${f.logement} pour la période suivante : ${f.periode}.`,
      'Cette quittance libère le Locataire du loyer de cette période, sous réserve de l’encaissement effectif du paiement.']]] },
  { key: 'conge_bail', individual: true, selfLabel: f => isLandlord(f) ? 'LE BAILLEUR' : 'LE LOCATAIRE', family: 'immobilier', service: 'Congé et résiliation du bail', title: 'Lettre de congé', party: { ...TIERS('LE DESTINATAIRE', 'Le destinataire'), ack: true },
    fields: [S('auteur', 'Qui donne congé ?', ['Le bailleur donne congé au locataire', 'Le locataire donne congé au bailleur']), T('logement', 'Adresse du bien'), opt(T('bail', 'Bail concerné (date)')),
      D('date', 'Date de remise du congé'), S('preavis', 'Préavis prévu au bail', PREAVIS, { value: '72 heures' }), opt(TA('motif', 'Motif (facultatif)'))],
    body: (f, c) => { const me = isLandlord(f) ? 'le Bailleur' : 'le Locataire', other = isLandlord(f) ? 'le Locataire' : 'le Bailleur';
      return [['Parties', parties(c, me, other)],
        ['Congé', [`Par la présente, ${me} met fin au bail${f.bail ? ` du ${f.bail}` : ''} portant sur le bien situé à ${f.logement}.`, ...(f.motif ? [`Motif : ${f.motif}.`] : [])]],
        ['Date de fin', [`Le congé est remis le ${dFr(f.date)}. Conformément au préavis prévu au bail, le bail prend fin ${f.preavis} après cette remise.`]],
        ['Sortie des lieux', ['Les clés sont restituées et un état des lieux de sortie est établi contradictoirement au plus tard à la date de fin du bail. Le dépôt de garantie est restitué dans les conditions prévues au bail.',
          ...(isLandlord(f) ? [NO_SELF_HELP] : [])]]]; } },
  { key: 'mise_en_demeure_loyer', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Mise en demeure pour loyers impayés', title: 'Mise en demeure de payer les loyers', party: { ...TIERS('LE LOCATAIRE', 'Le locataire'), ack: true },
    fields: [T('logement', 'Adresse du bien'), M('montant', 'Montant impayé ($)'), T('periodes', 'Période(s) impayée(s)'), S('delai', 'Délai de paiement accordé', GRACE, { value: '48 heures' }), D('date', 'Date de la mise en demeure')],
    body: (f, c) => [['Parties', parties(c, 'le Bailleur', 'le Locataire')],
      ['Mise en demeure', [`Le Bailleur constate que le loyer du bien situé à ${f.logement} reste impayé pour la période suivante : ${f.periodes}, soit ${$$(f.montant)}.`, `Le Locataire est mis en demeure de régler cette somme dans un délai de ${f.delai} à compter du ${dFr(f.date)}.`]],
      ['À défaut de paiement', ['Le Bailleur pourra résilier le bail sans préavis, dans les conditions prévues au bail, et réclamer devant la justice les sommes dues.', NO_SELF_HELP]]] },
  { key: 'resiliation_impaye', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Résiliation du bail pour impayés', title: 'Notification de résiliation pour impayés', party: { ...TIERS('LE LOCATAIRE', 'Le locataire'), ack: true },
    fields: [T('logement', 'Adresse du bien'), opt(T('bail', 'Bail concerné (date)')), M('montant', 'Sommes dues ($)'), D('mise', 'Date de la mise en demeure restée sans effet'), D('date', 'Date de la résiliation'), T('sortie', 'Délai accordé pour libérer les lieux', { placeholder: 'Ex. : 72 heures' })],
    body: (f, c) => [['Parties', parties(c, 'le Bailleur', 'le Locataire')],
      ['Résiliation', [`La mise en demeure du ${dFr(f.mise)} étant restée sans effet, le Bailleur résilie le bail${f.bail ? ` du ${f.bail}` : ''} portant sur le bien situé à ${f.logement}, à compter du ${dFr(f.date)}, comme le bail l’y autorise.`, `Les sommes restant dues s’élèvent à ${$$(f.montant)}.`]],
      ['Libération des lieux', [`Le Locataire est invité à libérer les lieux et à restituer les clés dans un délai de ${f.sortie}. Un état des lieux de sortie est alors établi contradictoirement.`,
        `${NO_SELF_HELP} À défaut de départ volontaire, le Bailleur saisira la juridiction compétente.`]]] },
  { key: 'promesse_vente', individual: true, selfLabel: () => 'LE VENDEUR', family: 'immobilier', service: 'Promesse de vente immobilière', title: 'Promesse de vente', party: TIERS('L’ACQUÉREUR', 'L’acquéreur'),
    fields: [S('nature', 'Nature du bien', NATURES), T('bien', 'Adresse du bien'), opt(TA('designation', 'Description du bien')), M('prix', 'Prix de vente ($)'), opt(M('acompte', 'Acompte versé à la signature ($)')),
      D('limite', 'Date limite de signature de l’acte de vente'), opt(TA('conditions', 'Conditions suspensives (une par ligne)', { placeholder: 'Ex. : obtention du financement' }))],
    body: (f, c) => [['Parties', parties(c, 'le Vendeur', 'l’Acquéreur')],
      ['Engagement', [`Le Vendeur s’engage à vendre à l’Acquéreur, qui s’engage à l’acheter, le bien suivant : ${String(f.nature).toLowerCase()} situé à ${f.bien}.`, ...bullets(f.designation)]],
      ['Prix', [`Le prix est fixé à ${$$(f.prix)}.${Number(f.acompte) > 0 ? ` Un acompte de ${$$(f.acompte)} est versé à la signature et s’impute sur le prix.` : ''}`]],
      ...(f.conditions ? [['Conditions suspensives', bullets(f.conditions)]] : []),
      ['Acte de vente', [`L’acte de vente est signé au plus tard le ${dFr(f.limite)}. Jusque-là, le Vendeur s’interdit de vendre, louer ou engager le bien au profit d’un tiers.`]],
      ['Défaillance', [Number(f.acompte) > 0 ? 'Si l’Acquéreur renonce sans motif prévu à la présente promesse, l’acompte reste acquis au Vendeur. Si le Vendeur renonce, il restitue l’acompte et verse une somme égale à titre d’indemnité. Si une condition suspensive n’est pas réalisée, l’acompte est restitué intégralement.' : 'La partie qui renonce sans motif prévu à la présente promesse répond du préjudice causé à l’autre partie.']], COPIES, LITIGES] },
  { key: 'vente_immobiliere', individual: true, selfLabel: () => 'LE VENDEUR', family: 'immobilier', service: 'Acte de vente immobilière', title: 'Acte de vente immobilière', party: TIERS('L’ACQUÉREUR', 'L’acquéreur'),
    fields: [S('nature', 'Nature du bien', NATURES), T('bien', 'Adresse du bien'), TA('designation', 'Description du bien (pièces, surface, annexes)'), opt(T('origine', 'Origine de propriété', { placeholder: 'Ex. : acquis auprès de … le …' })),
      M('prix', 'Prix de vente ($)'), S('paiement', 'Paiement', ['Comptant, à la signature', 'En plusieurs versements']), opt(TA('echeancier', 'Échéancier (si plusieurs versements)')),
      D('jouissance', 'Remise des clés et entrée en jouissance'), S('occupation', 'Occupation du bien', ['Libre de toute occupation', 'Loué (le bail en cours est transmis à l’Acquéreur)']), opt(TA('charges', 'Servitudes, dettes ou charges attachées au bien'))],
    body: (f, c) => [['Parties', parties(c, 'le Vendeur', 'l’Acquéreur')],
      ['Objet', [`Le Vendeur vend à l’Acquéreur, qui l’accepte, le bien suivant : ${String(f.nature).toLowerCase()} situé à ${f.bien}.`, ...bullets(f.designation), ...(f.origine ? [`Origine de propriété : ${f.origine}.`] : [])]],
      ['Prix et paiement', [`La vente est consentie pour un prix de ${$$(f.prix)}, payé ${f.paiement.toLowerCase()}.`, ...(f.paiement.startsWith('En plusieurs') && f.echeancier ? ['Échéancier :', ...bullets(f.echeancier), 'Toute échéance impayée rend immédiatement exigible le solde du prix.'] : []), 'Chaque paiement est inscrit au registre des parties.']],
      ['Transfert de propriété', [`La propriété est transférée à la signature du présent acte. L’Acquéreur entre en jouissance et reçoit les clés le ${dFr(f.jouissance)}.`, `Le bien est vendu ${f.occupation.toLowerCase()}.`]],
      ['Déclarations du Vendeur', ['Le Vendeur déclare être le seul propriétaire du bien, avoir la capacité de le vendre et ne connaître aucun litige le concernant.', f.charges ? 'Il déclare les servitudes, dettes ou charges suivantes :' : 'Il déclare que le bien n’est grevé d’aucune servitude, dette ou charge.', ...(f.charges ? bullets(f.charges) : [])]],
      ['Formalités', ['Les parties accomplissent les formalités administratives requises pour rendre la vente opposable à tous. Le cabinet peut s’en charger à leur demande.']],
      COPIES, LITIGES] },
  { key: 'mandat_immobilier', individual: true, selfLabel: f => /agence/i.test(f?.role || '') ? 'L’AGENCE MANDATAIRE' : 'LE MANDANT', family: 'immobilier', service: 'Mandat immobilier', title: 'Mandat immobilier', titleOf: f => f?.type || null, party: TIERS('L’AUTRE PARTIE', 'L’autre partie'),
    fields: [S('role', 'Vous signez en tant que', ['Propriétaire (mandant)', 'Agence mandataire']), S('type', 'Type de mandat', ['Mandat de vente', 'Mandat de location', 'Mandat de gestion locative']),
      T('bien', 'Adresse du bien'), opt(TA('designation', 'Description du bien')), M('prix', 'Prix ou loyer demandé ($)'), T('remuneration', 'Rémunération de l’agence', { placeholder: 'Ex. : 5 % du prix de vente, à la signature de l’acte' }),
      S('exclusif', 'Exclusivité', ['Non exclusif', 'Exclusif']), T('duree', 'Durée du mandat')],
    body: (f, c) => { const agency = /agence/i.test(f.role || ''); const [A, B] = agency ? ['l’Agence', 'le Mandant'] : ['le Mandant', 'l’Agence'];
      return [['Parties', parties(c, A, B)],
        ['Objet', [`Le Mandant confie à l’Agence un ${f.type.toLowerCase()} portant sur le bien situé à ${f.bien}, au prix ou loyer de ${$$(f.prix)}.`, ...bullets(f.designation)]],
        ['Missions de l’Agence', [f.type === 'Mandat de gestion locative' ? 'L’Agence recherche les locataires, rédige les baux et états des lieux, encaisse les loyers et les reverse au Mandant sans délai, avec un relevé de gestion.' : 'L’Agence fait visiter le bien, présente les offres au Mandant et prépare les actes. Elle ne peut engager le Mandant sans son accord écrit.']],
        ['Rémunération', [`L’Agence perçoit : ${f.remuneration}. Aucune autre somme n’est due par le Mandant.`]],
        ['Durée et exclusivité', [`Le mandat est conclu pour ${f.duree}. ${f.exclusif === 'Exclusif' ? 'Il est exclusif : pendant sa durée, le Mandant ne confie pas le bien à un autre intermédiaire.' : 'Il n’est pas exclusif.'} Chaque partie peut y mettre fin par écrit avec un préavis de 48 heures.`]],
        ['Fonds reçus', ['Les sommes reçues par l’Agence pour le compte du Mandant lui sont reversées sans délai et ne peuvent être utilisées à d’autres fins.']], LITIGES]; } }
];

export const DOCS = [
  // ── Contrats de travail (hors CDI, CDD, CTT)
  { key: 'alternance', sectorRules: true, family: 'travail', service: 'Contrat d\'alternance', title: 'Contrat d’alternance', party: SAL,
    fields: [T('formation', 'Formation suivie'), T('ecole', 'Établissement de formation'), T('poste', 'Poste en entreprise'), M('salaire', 'Rémunération par semaine ($)'), D('debut', 'Date de début'), T('duree', 'Durée', { placeholder: 'Ex. : 6 semaines' }), T('rythme', 'Rythme entreprise / formation', { placeholder: 'Ex. : 3 jours en entreprise, 2 jours en formation' }), T('tuteur', 'Tuteur en entreprise')],
    body: (f, c) => [
      ['Objet', [...parties(c, 'l’Employeur', 'l’Alternant'), `Le présent contrat organise l’alternance de ${sal(c)} entre la formation « ${f.formation} » suivie auprès de ${f.ecole} et le poste de ${f.poste} au sein de l’Entreprise.`]],
      ['Durée et rythme', [`Le contrat débute le ${dFr(f.debut)} pour une durée de ${f.duree}. Le rythme d’alternance est le suivant : ${f.rythme}.`]],
      ['Tutorat', [`${f.tuteur} est désigné(e) tuteur de l’Alternant. Il l’accueille, organise ses missions et assure le lien avec l’établissement de formation.`]],
      ['Rémunération', [`L’Alternant perçoit ${$$(f.salaire)} par semaine, versés dans l’enveloppe des salaires de l’Entreprise (CGI, art. 220-4). Les temps de formation sont rémunérés.`]],
      ['Obligations', ['L’Alternant suit assidûment sa formation et respecte le règlement intérieur de l’Entreprise. L’Employeur lui confie des missions en rapport avec sa formation et lui fournit sa tenue de travail (décret n° 2026-011).']],
      LITIGES] },
  { key: 'stage', sectorRules: true, family: 'travail', service: 'Convention de stage', title: 'Convention de stage', party: SAL,
    fields: [T('ecole', 'Établissement d’origine', { required: false }), T('objet', 'Objet du stage'), TA('missions', 'Missions (une par ligne)'), D('debut', 'Date de début'), D('fin', 'Date de fin'), M('gratification', 'Gratification par semaine ($)', { required: false }), T('tuteur', 'Tuteur')],
    body: (f, c) => [
      ['Objet', [...parties(c, 'l’Entreprise d’accueil', 'le Stagiaire'), `L’Entreprise accueille ${sal(c)} en stage${f.ecole ? `, sur proposition de ${f.ecole}` : ''}, pour : ${f.objet}.`]],
      ['Missions', ['Le Stagiaire se voit confier les missions suivantes :', ...bullets(f.missions)]],
      ['Durée', [`Le stage se déroule du ${dFr(f.debut)} au ${dFr(f.fin)}. Il peut être interrompu par l’une ou l’autre partie avec un préavis de 48 heures.`]],
      ['Gratification', [Number(f.gratification) > 0 ? `Le Stagiaire perçoit une gratification de ${$$(f.gratification)} par semaine.` : 'Le stage n’est pas gratifié.']],
      ['Encadrement', [`${f.tuteur} encadre le Stagiaire et évalue son stage à son terme. Le Stagiaire respecte le règlement intérieur et la confidentialité des informations de l’Entreprise.`]],
      LITIGES] },

  // ── Documents RH
  { key: 'avenant_travail', family: 'rh', service: 'Avenant au contrat de travail', title: 'Avenant au contrat de travail', party: SAL,
    fields: [T('contrat', 'Contrat modifié', { placeholder: 'Ex. : CDI du 2 novembre 2026, réf. AC-CT-2026-0004' }), TA('modifs', 'Modifications (une par ligne)', { placeholder: 'Ex. : Salaire porté à 3 000 $ par semaine' }), D('effet', 'Date d’effet')],
    body: (f, c) => [
      ['Objet', [...parties(c, 'l’Employeur', 'le Salarié'), `Le présent avenant modifie le contrat de travail suivant : ${f.contrat}.`]],
      ['Modifications', ['Les parties conviennent des modifications suivantes :', ...bullets(f.modifs)]],
      ['Prise d’effet', [`Les modifications prennent effet le ${dFr(f.effet)}. Toutes les autres clauses du contrat restent inchangées.`]], LITIGES] },
  { key: 'avertissement', family: 'rh', service: 'Lettre d\'avertissement', title: 'Lettre d’avertissement', party: SAL_ACK,
    fields: [D('date_faits', 'Date des faits'), TA('faits', 'Faits reprochés'), TA('attendu', 'Comportement attendu')],
    body: (f, c) => [
      ['Objet', [`${ent(c)} adresse à ${sal(c)} le présent avertissement.`]],
      ['Faits reprochés', [`Le ${dFr(f.date_faits)}, les faits suivants ont été constatés :`, f.faits]],
      ['Comportement attendu', [f.attendu, 'Cet avertissement est versé à votre dossier. En cas de nouveau manquement, une sanction plus lourde pourra être prise, jusqu’au licenciement.']],
      ['Remise', ['La signature du Salarié atteste seulement de la remise de cette lettre, pas de son accord sur les faits. Il peut présenter ses observations par écrit sous 72 heures.']]] },
  { key: 'mise_a_pied', family: 'rh', service: 'Mise à pied disciplinaire', title: 'Mise à pied disciplinaire', party: SAL_ACK,
    fields: [TA('faits', 'Faits reprochés'), D('debut', 'Premier jour de mise à pied'), N('jours', 'Durée (jours)', { min: 1, max: 30 })],
    body: (f, c) => [
      ['Objet', [`${ent(c)} notifie à ${sal(c)} une mise à pied disciplinaire.`]],
      ['Motif', [f.faits]],
      ['Durée', [`La mise à pied court à compter du ${dFr(f.debut)} pour ${f.jours} jour(s). Pendant cette période, le Salarié ne se présente pas au travail et n’est pas rémunéré.`]],
      ['Remise', ['La signature du Salarié atteste de la remise de ce document. Il peut présenter ses observations par écrit sous 72 heures.']]] },
  { key: 'certificat', family: 'rh', service: 'Certificat de travail', title: 'Certificat de travail', party: SAL_NONE,
    fields: [T('poste', 'Poste(s) occupé(s)'), D('entree', 'Date d’entrée'), D('sortie', 'Date de sortie')],
    body: (f, c) => [['Certificat', [`Je soussigné(e) ${c.employer_name}, ${c.employer_title || 'représentant'} de l’Entreprise ${c.company}, certifie que ${sal(c)} a été employé(e) du ${dFr(f.entree)} au ${dFr(f.sortie)} en qualité de ${f.poste}.`,
      `${sal(c)} quitte l’Entreprise libre de tout engagement.`, 'Certificat établi pour servir et valoir ce que de droit.']]] },
  { key: 'attestation', family: 'rh', service: 'Attestation employeur', title: 'Attestation employeur', party: SAL_NONE,
    fields: [T('poste', 'Poste actuel'), D('entree', 'Date d’entrée'), S('contrat', 'Type de contrat', ['CDI', 'CDD', 'CTT', 'Alternance', 'Stage']), M('salaire', 'Salaire par semaine ($)', { required: false }), T('motif', 'Remise pour', { required: false, placeholder: 'Ex. : demande de logement' })],
    body: (f, c) => [['Attestation', [`Je soussigné(e) ${c.employer_name}, ${c.employer_title || 'représentant'} de l’Entreprise ${c.company}, atteste que ${sal(c)} est employé(e) depuis le ${dFr(f.entree)} en ${f.contrat}, en qualité de ${f.poste}${Number(f.salaire) > 0 ? `, pour une rémunération de ${$$(f.salaire)} par semaine` : ''}.`,
      f.motif ? `Attestation remise à l’intéressé(e) pour : ${f.motif}.` : 'Attestation remise à l’intéressé(e) pour servir et valoir ce que de droit.']]] },
  { key: 'solde', family: 'rh', service: 'Reçu pour solde de tout compte', title: 'Reçu pour solde de tout compte', party: SAL,
    fields: [D('sortie', 'Date de fin du contrat'), TA('detail', 'Détail des sommes (une ligne par somme)', { placeholder: 'Salaire de la dernière semaine : 2 500 $' }), M('total', 'Total versé ($)'), S('mode', 'Mode de paiement', ['virement', 'espèces', 'chèque'])],
    body: (f, c) => [['Reçu', [`Je soussigné(e) ${sal(c)} reconnais avoir reçu de l’Entreprise ${c.company}, à l’occasion de la fin de mon contrat le ${dFr(f.sortie)}, la somme totale de ${$$(f.total)} par ${f.mode}, pour solde de tout compte.`, 'Détail des sommes :', ...bullets(f.detail),
      'Le présent reçu est établi en deux exemplaires. Il peut être contesté dans les 7 jours suivant sa signature. Chaque partie le conserve avec ses justificatifs (CGI, art. 220-3).']]] },
  { key: 'reglement_interieur', sectorRules: true, family: 'rh', service: 'Règlement intérieur d\'entreprise', title: 'Règlement intérieur', party: NONE,
    fields: [TA('horaires', 'Horaires et présence'), TA('tenue', 'Tenue et comportement'), TA('interdits', 'Interdictions (une par ligne)'), TA('sanctions', 'Échelle des sanctions (une par ligne)', { placeholder: 'Rappel à l’ordre\nAvertissement\nMise à pied\nLicenciement' }), D('effet', 'Entrée en vigueur')],
    body: (f, c) => [
      ['Objet', [`Le présent règlement fixe les règles de vie et de travail applicables à tous les membres de l’Entreprise ${c.company}. Il est porté à la connaissance de chacun dès son arrivée.`]],
      ['Horaires et présence', [f.horaires]],
      ['Tenue et comportement', [f.tenue, 'L’Entreprise fournit gratuitement une tenue portant son nom ou son logo, portée au contact du public (décret n° 2026-011).']],
      ['Interdictions', bullets(f.interdits).concat(['Tout vol, détournement de fonds ou faux document est également sanctionné pénalement (Code pénal, art. 410-4 et 340-3).'])],
      ['Sanctions', ['Selon la gravité des faits, l’Employeur peut prononcer :', ...bullets(f.sanctions)]],
      ['Entrée en vigueur', [`Le présent règlement entre en vigueur le ${dFr(f.effet)}. Il peut être modifié par la direction ; chaque modification est communiquée à l’équipe.`]]] },
  { key: 'promotion', family: 'rh', service: 'Lettre de promotion / changement de poste', title: 'Lettre de promotion', party: SAL,
    fields: [T('ancien', 'Poste actuel'), T('nouveau', 'Nouveau poste'), M('salaire', 'Nouveau salaire par semaine ($)'), D('effet', 'Date d’effet'), TA('missions', 'Nouvelles missions (une par ligne)', { required: false })],
    body: (f, c) => [
      ['Objet', [`${ent(c)} a le plaisir d’informer ${sal(c)} de sa nomination au poste de ${f.nouveau}, en remplacement de son poste actuel de ${f.ancien}.`]],
      ['Conditions', [`À compter du ${dFr(f.effet)}, la rémunération est portée à ${$$(f.salaire)} par semaine.`, ...(lines(f.missions).length ? ['Les nouvelles missions sont :', ...bullets(f.missions)] : []), 'Les autres clauses du contrat de travail restent inchangées. La signature du Salarié vaut acceptation.']]] },
  { key: 'mise_en_demeure_salarie', family: 'rh', service: 'Mise en demeure salarié (absence injustifiée)', title: 'Mise en demeure — absence injustifiée', party: SAL_ACK,
    fields: [D('depuis', 'Absent(e) depuis le'), N('delai', 'Délai pour reprendre ou se justifier (heures)', { min: 24, max: 168 })],
    body: (f, c) => [['Mise en demeure', [`${ent(c)} constate que ${sal(c)} est absent(e) de son poste depuis le ${dFr(f.depuis)}, sans justification.`,
      `Le Salarié est mis en demeure de reprendre son poste ou de justifier son absence dans un délai de ${f.delai} heures à compter de la remise de ce courrier.`, 'Sans réponse dans ce délai, l’Employeur pourra engager une procédure disciplinaire pouvant aller jusqu’au licenciement.']]] },
  { key: 'iipp', family: 'rh', service: 'Programme de Prévention des Risques (IIPP)', title: 'Programme de prévention des risques', party: NONE,
    fields: [T('responsable', 'Responsable de la prévention'), TA('risques', 'Risques identifiés (un par ligne)'), TA('mesures', 'Mesures de prévention (une par ligne)'), TA('incident', 'Conduite à tenir en cas d’incident')],
    body: (f, c) => [
      ['Objet', [`Le présent programme organise la prévention des risques pour le personnel de l’Entreprise ${c.company}. ${f.responsable} en est responsable.`]],
      ['Risques identifiés', bullets(f.risques)], ['Mesures de prévention', bullets(f.mesures)], ['En cas d’incident', [f.incident]],
      ['Suivi', ['Le programme est présenté à chaque nouveau membre de l’équipe et revu au moins toutes les 4 semaines.']]] },
  { key: 'accident', family: 'rh', service: 'Déclaration d\'accident du travail (DRI-SA)', title: 'Déclaration d’accident du travail', party: SAL,
    fields: [D('date', 'Date de l’accident'), T('heure', 'Heure', { placeholder: '18:30' }), T('lieu', 'Lieu'), TA('circonstances', 'Circonstances'), TA('lesions', 'Blessures constatées'), T('temoins', 'Témoins', { required: false }), S('soins', 'Prise en charge', ['Aucune', 'Soins sur place', 'Transport à l’hôpital'])],
    body: (f, c) => [['Déclaration', [`${ent(c)} déclare l’accident survenu à ${sal(c)} le ${dFr(f.date)} à ${f.heure}, à : ${f.lieu}.`]], ['Circonstances', [f.circonstances]], ['Blessures', [f.lesions, `Prise en charge : ${f.soins}.`]],
      ...(f.temoins ? [['Témoins', [f.temoins]]] : []), ['Signatures', ['Le Salarié atteste l’exactitude de la présente déclaration.']]] },
  { key: 'convention_collective', family: 'rh', service: 'Convention collective d\'entreprise', title: 'Convention collective d’entreprise', party: NONE,
    fields: [TA('salaires', 'Grille des salaires (une ligne par poste)'), TA('temps', 'Temps de travail et repos'), TA('avantages', 'Primes et avantages'), TA('conges', 'Congés'), D('effet', 'Entrée en vigueur')],
    body: (f, c) => [
      ['Champ d’application', [`La présente convention s’applique à tous les salariés de l’Entreprise ${c.company}, quel que soit leur contrat.`]],
      ['Salaires', [...bullets(f.salaires), 'Les salaires sont versés dans l’enveloppe des salaires de l’Entreprise (CGI, art. 220-4).']],
      ['Temps de travail et repos', [f.temps]], ['Primes et avantages', [f.avantages]], ['Congés', [f.conges]],
      ['Entrée en vigueur', [`La convention entre en vigueur le ${dFr(f.effet)}. Elle ne peut être moins favorable que les contrats individuels déjà signés.`]]] },
  { key: 'promesse', family: 'rh', service: 'Promesse d\'embauche', title: 'Promesse d’embauche', party: SAL,
    fields: [T('poste', 'Poste proposé'), S('contrat', 'Type de contrat', ['CDI', 'CDD', 'CTT']), M('salaire', 'Salaire par semaine ($)'), D('debut', 'Date de prise de fonction'), D('limite', 'Réponse attendue avant le')],
    body: (f, c) => [['Promesse', [`${ent(c)} s’engage à embaucher ${sal(c)} en ${f.contrat}, au poste de ${f.poste}, pour une rémunération de ${$$(f.salaire)} par semaine, à compter du ${dFr(f.debut)}.`,
      `Cette promesse est valable jusqu’au ${dFr(f.limite)}. La signature du candidat vaut acceptation ; le contrat de travail est alors signé avant la prise de fonction.`]]] },

  // ── Rupture du contrat
  { key: 'licenciement_eco', family: 'rupture', service: 'Lettre de licenciement économique', title: 'Lettre de licenciement économique', party: SAL_ACK,
    fields: [TA('motif', 'Motif économique'), N('preavis', 'Préavis (jours)', { min: 0, max: 30 }), M('indemnite', 'Indemnité de licenciement ($)', { required: false })],
    body: (f, c) => [['Notification', [`${ent(c)} notifie à ${sal(c)} son licenciement pour motif économique.`]], ['Motif', [f.motif, 'Aucune solution de reclassement au sein de l’Entreprise n’a pu être trouvée.']],
      ['Préavis et indemnité', [`Le préavis est de ${f.preavis} jour(s) à compter de la remise de cette lettre.${Number(f.indemnite) > 0 ? ` Une indemnité de ${$$(f.indemnite)} est versée avec le solde de tout compte.` : ''}`, 'Le certificat de travail et le reçu pour solde de tout compte sont remis à la fin du contrat.']]] },
  { key: 'licenciement_faute', family: 'rupture', service: 'Lettre de licenciement pour faute', title: 'Lettre de licenciement pour faute', party: SAL_ACK,
    fields: [S('gravite', 'Nature de la faute', ['faute simple', 'faute grave']), TA('faits', 'Faits reprochés'), D('entretien', 'Date de l’entretien préalable'), N('preavis', 'Préavis (jours, 0 pour une faute grave)', { min: 0, max: 30 })],
    body: (f, c) => [['Notification', [`À la suite de l’entretien préalable du ${dFr(f.entretien)}, ${ent(c)} notifie à ${sal(c)} son licenciement pour ${f.gravite}.`]], ['Faits reprochés', [f.faits]],
      ['Effets', [f.gravite === 'faute grave' || Number(f.preavis) === 0 ? 'La faute grave rend impossible le maintien du Salarié dans l’Entreprise : le licenciement prend effet immédiatement, sans préavis.' : `Le contrat prend fin à l’issue d’un préavis de ${f.preavis} jour(s).`,
        'Le certificat de travail et le reçu pour solde de tout compte sont remis au Salarié.']]] },
  { key: 'rupture_conv', family: 'rupture', service: 'Rupture conventionnelle', title: 'Convention de rupture conventionnelle', party: SAL,
    fields: [D('fin', 'Date de fin du contrat'), M('indemnite', 'Indemnité de rupture ($)'), TA('conditions', 'Autres conditions (restitution du matériel…)', { required: false })],
    body: (f, c) => [['Objet', [...parties(c, 'l’Employeur', 'le Salarié'), 'Les parties conviennent d’un commun accord de mettre fin au contrat de travail qui les lie.']],
      ['Conditions', [`Le contrat prend fin le ${dFr(f.fin)}. Le Salarié perçoit une indemnité de rupture de ${$$(f.indemnite)}.`, ...lines(f.conditions)]],
      ['Rétractation', ['Chaque partie peut se rétracter par écrit dans les 72 heures suivant la signature.']], LITIGES] },
  { key: 'demission', family: 'rupture', service: 'Acceptation de démission', title: 'Acceptation de démission', party: SAL_ACK,
    fields: [D('recue', 'Démission reçue le'), D('fin', 'Dernier jour de travail')],
    body: (f, c) => [['Acceptation', [`${ent(c)} accuse réception de la démission de ${sal(c)}, reçue le ${dFr(f.recue)}, et l’accepte.`, `Le dernier jour de travail est fixé au ${dFr(f.fin)}. Le Salarié restitue à cette date la tenue, le matériel et les clés de l’Entreprise.`, 'Le certificat de travail et le reçu pour solde de tout compte lui sont remis à cette date.']]] },
  { key: 'warn', family: 'rupture', service: 'Notification WARN de licenciement collectif', title: 'Notification de licenciement collectif', party: NONE,
    fields: [N('nombre', 'Nombre de postes supprimés', { min: 2 }), TA('postes', 'Postes concernés (un par ligne)'), TA('motif', 'Motif'), D('effet', 'Date d’effet'), TA('mesures', 'Mesures d’accompagnement')],
    body: (f, c) => [['Notification', [`L’Entreprise ${c.company} informe son personnel de la suppression de ${f.nombre} postes à compter du ${dFr(f.effet)}.`]], ['Postes concernés', bullets(f.postes)], ['Motif', [f.motif]], ['Accompagnement', [f.mesures]],
      ['Information', ['Chaque salarié concerné reçoit une lettre individuelle de licenciement. La présente notification est affichée dans les locaux et transmise au Gouvernement.']]] },
  { key: 'convocation_licenciement', family: 'rupture', service: 'Convocation à entretien préalable de licenciement', title: 'Convocation à entretien préalable', party: SAL_ACK,
    fields: [D('date', 'Date de l’entretien'), T('heure', 'Heure', { placeholder: '18:00' }), T('lieu', 'Lieu'), TA('motif', 'Motif envisagé', { required: false })],
    body: (f, c) => [['Convocation', [`${ent(c)} envisage de prononcer le licenciement de ${sal(c)}${f.motif ? ` pour le motif suivant : ${f.motif}` : ''}.`, `Le Salarié est convoqué à un entretien préalable le ${dFr(f.date)} à ${f.heure}, à : ${f.lieu}.`, 'Il peut se faire assister par la personne de son choix, notamment un avocat. Aucune décision n’est prise avant cet entretien.']]] },

  // ── Activité commerciale
  { key: 'sous_traitance', family: 'commercial', service: 'Contrat de sous-traitance', title: 'Contrat de sous-traitance', party: TIERS('LE SOUS-TRAITANT', 'Le sous-traitant'),
    fields: [TA('prestation', 'Prestation confiée'), M('prix', 'Prix ($)'), T('echeance', 'Délai ou échéance'), S('paiement', 'Paiement', ['à la livraison', 'à la commande', '50 % à la commande, 50 % à la livraison'])],
    body: (f, c) => [['Objet', [...parties(c, 'le Donneur d’ordre', 'le Sous-traitant'), `Le Donneur d’ordre confie au Sous-traitant la prestation suivante : ${f.prestation}.`]],
      ['Prix et paiement', [`Le prix est de ${$$(f.prix)}, payé ${f.paiement}. Chaque paiement donne lieu à une facture inscrite au registre des deux parties (CGI, art. 220-3).`]],
      ['Délai', [`La prestation est réalisée : ${f.echeance}.`]], ['Responsabilité', ['Le Sous-traitant exécute la prestation avec ses propres moyens et sous sa responsabilité. Les biens qui lui sont confiés ne sont utilisés que pour la prestation (Code pénal, art. 410-4).']], LITIGES] },
  { key: 'dba', family: 'commercial', service: 'Déclaration de nom commercial fictif (DBA)', title: 'Déclaration de nom commercial', party: NONE,
    fields: [T('nom', 'Nom commercial utilisé'), TA('activite', 'Activité exercée sous ce nom'), T('adresse', 'Adresse d’exploitation')],
    body: (f, c) => [['Déclaration', [`${ent(c)} déclare exercer son activité sous le nom commercial « ${f.nom} ».`, `Activité exercée : ${f.activite}. Adresse d’exploitation : ${f.adresse}.`, 'Le nom commercial ne crée pas de personne distincte : l’Entreprise reste seule responsable des engagements pris sous ce nom.']]] },
  { key: 'cgv', family: 'commercial', service: 'Conditions Générales de Vente (CGV)', title: 'Conditions générales de vente', party: NONE,
    fields: [TA('produits', 'Produits ou services vendus'), TA('prix', 'Prix et paiement'), TA('livraison', 'Livraison ou retrait'), TA('retours', 'Retours et réclamations')],
    body: (f, c) => [['Champ d’application', [`Les présentes conditions s’appliquent à toute vente conclue par l’Entreprise ${c.company}. Toute commande vaut acceptation de ces conditions.`]], ['Produits et services', [f.produits]],
      ['Prix et paiement', [f.prix, 'Chaque vente est inscrite au registre de l’Entreprise (CGI, art. 220-3).']], ['Livraison', [f.livraison]], ['Retours et réclamations', [f.retours]], LITIGES] },
  { key: 'vente_marchandises', family: 'commercial', service: 'Contrat de vente de marchandises', title: 'Contrat de vente de marchandises', party: TIERS('L’ACHETEUR', 'L’acheteur'),
    fields: [TA('marchandises', 'Marchandises (quantités et description)'), M('prix', 'Prix total ($)'), D('livraison', 'Date de livraison'), T('lieu', 'Lieu de livraison'), S('paiement', 'Paiement', ['à la livraison', 'à la commande', 'sous 7 jours'])],
    body: (f, c) => [['Objet', [...parties(c, 'le Vendeur', 'l’Acheteur'), 'Le Vendeur vend à l’Acheteur les marchandises suivantes :', ...bullets(f.marchandises)]],
      ['Prix', [`Le prix total est de ${$$(f.prix)}, payé ${f.paiement}.`]], ['Livraison et transfert', [`Les marchandises sont livrées le ${dFr(f.livraison)} à : ${f.lieu}. La propriété est transférée au paiement complet.`]], LITIGES] },
  { key: 'location_biens', family: 'commercial', service: 'Contrat de location commerciale de biens mobiliers', title: 'Contrat de location de biens', party: TIERS('LE LOCATAIRE', 'Le locataire'),
    fields: [TA('biens', 'Biens loués'), M('loyer', 'Loyer par semaine ($)'), D('debut', 'Début de la location'), T('duree', 'Durée'), M('caution', 'Dépôt de garantie ($)', { required: false })],
    body: (f, c) => [['Objet', [...parties(c, 'le Loueur', 'le Locataire'), 'Le Loueur met à disposition du Locataire les biens suivants :', ...bullets(f.biens)]],
      ['Durée et loyer', [`La location débute le ${dFr(f.debut)} pour ${f.duree}, moyennant ${$$(f.loyer)} par semaine.${Number(f.caution) > 0 ? ` Un dépôt de garantie de ${$$(f.caution)} est versé à la signature.` : ''}`]],
      ['Usage et restitution', ['Le Locataire utilise les biens conformément à leur destination et les restitue en bon état. Tout usage détourné est interdit (Code pénal, art. 410-4).']], LITIGES] },
  { key: 'surete', family: 'commercial', service: 'Accord de sûreté et déclaration UCC-1', title: 'Accord de sûreté', party: TIERS('LE CONSTITUANT', 'Le constituant'),
    fields: [M('dette', 'Montant garanti ($)'), TA('garantie', 'Biens donnés en garantie'), D('echeance', 'Échéance de la dette')],
    body: (f, c) => [['Objet', [...parties(c, 'le Créancier', 'le Constituant'), `Le Constituant affecte en garantie de sa dette de ${$$(f.dette)}, exigible le ${dFr(f.echeance)}, les biens suivants :`, ...bullets(f.garantie)]],
      ['Effets', ['Le Constituant conserve l’usage des biens mais ne peut ni les vendre ni les donner en garantie à un tiers sans l’accord écrit du Créancier.', 'À défaut de paiement à l’échéance, le Créancier peut demander au juge la vente des biens.']], LITIGES] },
  { key: 'vente_bloc', family: 'commercial', service: 'Notification de vente en bloc aux créanciers', title: 'Notification de vente en bloc', party: NONE,
    fields: [T('acquereur', 'Acquéreur'), TA('actifs', 'Actifs cédés'), D('date', 'Date prévue de la vente'), T('contact', 'Contact pour les créanciers')],
    body: (f, c) => [['Notification', [`L’Entreprise ${c.company} informe ses créanciers de la vente en bloc de ses actifs à ${f.acquereur}, prévue le ${dFr(f.date)}.`, 'Actifs cédés :', ...bullets(f.actifs), `Les créanciers peuvent faire valoir leurs droits avant cette date auprès de : ${f.contact}.`]]] },
  { key: 'mise_en_demeure_b2b', family: 'commercial', service: 'Mise en demeure de paiement (B2B)', title: 'Mise en demeure de payer', party: TIERS('LE DÉBITEUR', 'Le débiteur'),
    fields: [M('montant', 'Somme due ($)'), TA('origine', 'Origine de la dette'), N('delai', 'Délai de paiement (jours)', { min: 1, max: 30 })],
    body: (f, c) => [['Mise en demeure', [`${ent(c)} met en demeure ${tiers(c)} de lui régler la somme de ${$$(f.montant)}.`, `Origine de la dette : ${f.origine}.`, `À défaut de paiement dans un délai de ${f.delai} jour(s), l’Entreprise saisira la juridiction compétente, avec l’assistance de son avocat.`]]] },
  { key: 'nda', family: 'commercial', service: 'Accord de confidentialité (NDA)', title: 'Accord de confidentialité', party: TIERS('LE BÉNÉFICIAIRE', 'Le bénéficiaire'),
    fields: [TA('infos', 'Informations protégées'), T('but', 'Objet des échanges'), T('duree', 'Durée de la confidentialité', { placeholder: 'Ex. : 3 mois après la fin des échanges' })],
    body: (f, c) => [['Objet', [...parties(c, 'l’Émetteur', 'le Bénéficiaire'), `Les parties échangent des informations confidentielles dans le cadre suivant : ${f.but}.`]], ['Informations protégées', [f.infos]],
      ['Engagements', ['Le Bénéficiaire n’utilise ces informations que pour l’objet ci-dessus, ne les divulgue à personne et les restitue à première demande.', `L’engagement dure ${f.duree}.`]], LITIGES] },
  { key: 'loi', family: 'commercial', service: 'Lettre d\'intention (LOI / Term Sheet)', title: 'Lettre d’intention', party: TIERS('LE PARTENAIRE', 'Le partenaire'),
    fields: [TA('projet', 'Projet envisagé'), TA('termes', 'Principaux termes (un par ligne)'), D('limite', 'Valable jusqu’au')],
    body: (f, c) => [['Objet', [...parties(c, 'l’Entreprise', 'le Partenaire'), `Les parties expriment leur intention de conclure l’opération suivante : ${f.projet}.`]], ['Principaux termes', bullets(f.termes)],
      ['Portée', [`La présente lettre n’oblige pas les parties à conclure, sauf pour la confidentialité des échanges. Elle est valable jusqu’au ${dFr(f.limite)}.`]]] },
  { key: 'reconnaissance_dette', individual: true, selfLabel: () => 'LE CRÉANCIER', family: 'commercial', service: 'Reconnaissance de dette', title: 'Reconnaissance de dette', party: TIERS('LE DÉBITEUR', 'Le débiteur'),
    fields: [M('montant', 'Montant dû ($)'), TA('origine', 'Origine de la dette'), TA('echeancier', 'Échéancier de remboursement (une échéance par ligne)')],
    body: (f, c) => [['Reconnaissance', [`${tiers(c)} reconnaît devoir à ${c.individual ? c.employer_name : `l’Entreprise ${c.company}`} la somme de ${$$(f.montant)}.`, `Origine : ${f.origine}.`]], ['Remboursement', ['La somme est remboursée selon l’échéancier suivant :', ...bullets(f.echeancier), 'Toute échéance impayée rend immédiatement exigible la totalité de la somme restant due.']], LITIGES] },
  { key: 'transaction', individual: true, selfLabel: () => 'PREMIÈRE PARTIE', family: 'commercial', service: 'Protocole transactionnel', title: 'Protocole transactionnel', party: TIERS('L’AUTRE PARTIE', 'L’autre partie'),
    fields: [TA('litige', 'Litige'), TA('concessions', 'Concessions réciproques (une par ligne)'), M('somme', 'Somme versée ($)', { required: false })],
    body: (f, c) => [['Objet', [...parties(c, c.individual ? 'la Première partie' : 'l’Entreprise', 'l’Autre partie'), `Les parties mettent fin au litige suivant : ${f.litige}.`]], ['Concessions réciproques', [...bullets(f.concessions), ...(Number(f.somme) > 0 ? [`Une somme de ${$$(f.somme)} est versée à la signature.`] : [])]],
      ['Effets', ['Le présent protocole met définitivement fin au litige. Les parties renoncent à toute action pour les mêmes faits.']]] },
  { key: 'contrat_b2b', family: 'commercial', service: 'Contrat commercial B2B', title: 'Contrat commercial', party: TIERS('LE CLIENT', 'Le client'),
    fields: [TA('objet', 'Objet du contrat'), TA('obligations', 'Obligations de chaque partie'), M('prix', 'Prix ($)'), T('modalites', 'Modalités de paiement'), T('duree', 'Durée')],
    body: (f, c) => [['Objet', [...parties(c, 'le Prestataire', 'le Client'), f.objet]], ['Obligations des parties', [f.obligations]],
      ['Prix', [`Le prix est de ${$$(f.prix)}, payé : ${f.modalites}. Chaque paiement est inscrit au registre des parties (CGI, art. 220-3).`]], ['Durée', [`Le contrat est conclu pour ${f.duree}.`]], LITIGES] },
  { key: 'avenant_b2b', family: 'commercial', service: 'Avenant à contrat commercial', title: 'Avenant à contrat commercial', party: TIERS('LE COCONTRACTANT', 'Le cocontractant'),
    fields: [T('contrat', 'Contrat modifié'), TA('modifs', 'Modifications (une par ligne)'), D('effet', 'Date d’effet')],
    body: (f, c) => [['Objet', [...parties(c, 'l’Entreprise', 'le Cocontractant'), `Le présent avenant modifie le contrat suivant : ${f.contrat}.`]], ['Modifications', bullets(f.modifs)],
      ['Prise d’effet', [`Les modifications prennent effet le ${dFr(f.effet)}. Les autres clauses du contrat restent inchangées.`]]] },

  // ── Vie sociale et corporative
  { key: 'statuts', family: 'societe', service: 'Statuts de Corporation (Articles of Incorporation)', title: 'Statuts de société', party: NONE,
    fields: [T('denomination', 'Dénomination'), TA('objet', 'Objet social'), T('siege', 'Siège'), M('capital', 'Capital ($)'), TA('actionnaires', 'Actionnaires et parts (un par ligne)'), T('dirigeant', 'Dirigeant')],
    body: (f, c) => [['Forme et dénomination', [`Il est constitué une société dénommée « ${f.denomination} », dont le siège est fixé à ${f.siege}.`]], ['Objet', [f.objet]],
      ['Capital', [`Le capital est fixé à ${$$(f.capital)}, réparti comme suit :`, ...bullets(f.actionnaires)]], ['Direction', [`La société est dirigée par ${f.dirigeant}, qui la représente à l’égard des tiers.`]],
      ['Obligations fiscales', ['La société tient le registre de ses recettes, dépenses et salaires et déclare son impôt chaque semaine (CGI, art. 220-3).']]] },
  { key: 'llc_articles', family: 'societe', service: 'Articles d\'organisation LLC', title: 'Articles d’organisation (LLC)', party: NONE,
    fields: [T('denomination', 'Dénomination de la LLC'), TA('objet', 'Objet'), T('siege', 'Siège'), TA('membres', 'Membres fondateurs (un par ligne)'), S('gestion', 'Gestion', ['par les membres', 'par un gérant désigné'])],
    body: (f, c) => [['Constitution', [`Il est constitué une société à responsabilité limitée dénommée « ${f.denomination} », dont le siège est à ${f.siege}.`]], ['Objet', [f.objet]], ['Membres fondateurs', bullets(f.membres)], ['Gestion', [`La société est gérée ${f.gestion}.`]]] },
  { key: 'llc_operating', family: 'societe', service: 'Accord d\'exploitation LLC', title: 'Accord d’exploitation (LLC)', party: TIERS('LES MEMBRES', 'Un membre'),
    fields: [TA('repartition', 'Répartition des parts et des bénéfices'), TA('decisions', 'Règles de décision'), TA('sortie', 'Sortie d’un membre')],
    body: (f, c) => [['Objet', [`Le présent accord organise le fonctionnement de ${c.company} entre ses membres.`]], ['Parts et bénéfices', [f.repartition]], ['Décisions', [f.decisions]], ['Sortie d’un membre', [f.sortie]], LITIGES] },
  { key: 'bylaws', family: 'societe', service: 'Règlement intérieur de Corporation (Bylaws)', title: 'Règlement intérieur de société', party: NONE,
    fields: [TA('conseil', 'Conseil d’administration'), TA('assemblees', 'Assemblées et votes'), TA('dirigeants', 'Dirigeants et pouvoirs')],
    body: (f, c) => [['Objet', [`Le présent règlement complète les statuts de ${c.company}.`]], ['Conseil d’administration', [f.conseil]], ['Assemblées', [f.assemblees]], ['Dirigeants', [f.dirigeants]]] },
  { key: 'pv_ag', family: 'societe', service: 'Procès-verbal d\'assemblée générale', title: 'Procès-verbal d’assemblée générale', party: NONE,
    fields: [D('date', 'Date de l’assemblée'), T('lieu', 'Lieu'), TA('presents', 'Présents ou représentés'), TA('resolutions', 'Résolutions adoptées (une par ligne)')],
    body: (f, c) => [['Réunion', [`L’assemblée générale de ${c.company} s’est réunie le ${dFr(f.date)} à ${f.lieu}, sous la présidence de ${c.employer_name}.`, `Présents ou représentés : ${f.presents}.`]], ['Résolutions', bullets(f.resolutions)],
      ['Clôture', ['L’ordre du jour étant épuisé, la séance est levée. Le présent procès-verbal est signé par le président de séance.']]] },
  { key: 'pv_ca', family: 'societe', service: 'Procès-verbal de conseil d\'administration', title: 'Procès-verbal de conseil d’administration', party: NONE,
    fields: [D('date', 'Date du conseil'), TA('presents', 'Administrateurs présents'), TA('decisions', 'Décisions (une par ligne)')],
    body: (f, c) => [['Réunion', [`Le conseil d’administration de ${c.company} s’est réuni le ${dFr(f.date)}.`, `Présents : ${f.presents}.`]], ['Décisions', bullets(f.decisions)], ['Clôture', ['La séance est levée après épuisement de l’ordre du jour.']]] },
  { key: 'convocation_ag', family: 'societe', service: 'Convocation d\'assemblée générale', title: 'Convocation d’assemblée générale', party: NONE,
    fields: [D('date', 'Date'), T('heure', 'Heure'), T('lieu', 'Lieu'), TA('ordre', 'Ordre du jour (un point par ligne)')],
    body: (f, c) => [['Convocation', [`Les associés de ${c.company} sont convoqués en assemblée générale le ${dFr(f.date)} à ${f.heure}, à : ${f.lieu}.`]], ['Ordre du jour', bullets(f.ordre)], ['Participation', ['Chaque associé peut se faire représenter par un autre associé muni d’un pouvoir écrit.']]] },
  { key: 'registre', family: 'societe', service: 'Registre des actionnaires', title: 'Registre des actionnaires', party: NONE,
    fields: [D('date', 'Arrêté au'), TA('actionnaires', 'Actionnaires et nombre de parts (un par ligne)')],
    body: (f, c) => [['Registre', [`Registre des actionnaires de ${c.company}, arrêté au ${dFr(f.date)} :`, ...bullets(f.actionnaires), 'Toute cession de parts est inscrite au présent registre dès sa signature.']]] },
  { key: 'dissolution', family: 'societe', service: 'Certificat de dissolution de société', title: 'Certificat de dissolution', party: NONE,
    fields: [D('date', 'Date de la décision'), D('effet', 'Date d’effet'), T('liquidateur', 'Liquidateur'), TA('motif', 'Motif', { required: false })],
    body: (f, c) => [['Dissolution', [`Par décision du ${dFr(f.date)}, les associés de ${c.company} ont prononcé sa dissolution, avec effet au ${dFr(f.effet)}.${f.motif ? ` Motif : ${f.motif}.` : ''}`, `${f.liquidateur} est nommé(e) liquidateur : il règle les dettes, recouvre les créances et répartit le solde entre les associés.`,
      'La société reste soumise à ses obligations fiscales jusqu’à la clôture de la liquidation.']]] },
  { key: 'pacte', family: 'societe', service: 'Pacte d\'actionnaires', title: 'Pacte d’actionnaires', party: TIERS('L’ACTIONNAIRE', 'L’actionnaire'),
    fields: [TA('gouvernance', 'Gouvernance et décisions importantes'), TA('cession', 'Règles de cession (préemption, agrément)'), TA('dividendes', 'Politique de dividendes')],
    body: (f, c) => [['Objet', [...parties(c, 'la Société', 'l’Actionnaire'), 'Le présent pacte organise les relations entre les actionnaires de la Société.']], ['Gouvernance', [f.gouvernance]], ['Cession des parts', [f.cession]], ['Dividendes', [f.dividendes]], LITIGES] },
  { key: 'cession', family: 'societe', service: 'Cession de parts sociales / actions', title: 'Acte de cession de parts', party: TIERS('LE CESSIONNAIRE', 'Le cessionnaire'),
    fields: [N('parts', 'Nombre de parts cédées', { min: 1 }), M('prix', 'Prix total ($)'), D('date', 'Date de cession'), S('paiement', 'Paiement', ['comptant', 'en plusieurs fois'])],
    body: (f, c) => [['Cession', [...parties(c, 'le Cédant', 'le Cessionnaire'), `Le Cédant cède au Cessionnaire ${f.parts} part(s) de ${c.company}, pour un prix total de ${$$(f.prix)}, payé ${f.paiement}.`]],
      ['Effets', [`La cession prend effet le ${dFr(f.date)} et est inscrite au registre des actionnaires. Le Cessionnaire bénéficie des droits attachés aux parts à compter de cette date.`]], LITIGES] }
,
  // ── Actes immobiliers : signés par une entreprise (agence, société propriétaire) ou par un particulier en son nom propre.
  // Aucun article de LégiFrat n'est cité ici : les règles (préavis, impayés, restitution) sont des clauses fixées par les parties.
  ...IMMO_DOCS
];

// ── Documents du cabinet lui-même (hors catalogue des clients) : convention entre Dominion Law Firm et une entreprise cliente.
// Le cabinet signe en premier (champ « employer »), l'entreprise ensuite (champ « employee ») ; sa signature rend la convention définitive.
const CLIENT = { kind: 'client', label: 'POUR L’ENTREPRISE CLIENTE', who: 'L’entreprise cliente', countersign: true };
const PAY_WHEN = ['Chaque semaine, à la date anniversaire de la convention', 'En une fois, à la signature', 'À chaque prestation réalisée'];
export const CABINET_DOCS = [
  { key: 'convention', family: 'cabinet', kicker: 'Convention d’honoraires', cabinetFirst: true, title: 'Convention de prestations juridiques', titleOf: f => f?.mission === 'generale' ? 'Convention d’assistance et de représentation' : null, service: null, party: CLIENT,
    payWhen: PAY_WHEN,
    body: (f, c) => {
      const P = Array.isArray(f.prestations) ? f.prestations : Object.values(f.prestations || {});
      const rep = `${c.party?.name || '[représentant]'}${c.party?.title ? `, ${c.party.title}` : ''}`;
      const weeks = Number(f.semaines) || 1;
      return [
        ['Parties', ['Entre les soussignés :',
          `Le cabinet Dominion Law Firm - Avocat & Conseil, situé ${c.cabinet_address || 'Eclipse Boulevard, angle Spanish Avenue, Los Santos'}, représenté par ${c.employer_name}${c.employer_title ? `, ${c.employer_title}` : ''}, ci-après « le Cabinet »,`,
          `Et l’Entreprise ${c.company}${c.company_address ? `, ayant son siège à ${c.company_address}` : ''}, représentée par ${rep}, ci-après « le Client ».`]],
        ['Objet', [f.mission === 'generale' ? 'Le Client confie au Cabinet la mission générale définie à l’article 3. Le Cabinet l’exécute avec diligence, dans le respect du droit de l’État de FratWorld.' : 'Le Client confie au Cabinet les prestations juridiques énumérées à l’article 3. Le Cabinet les exécute avec diligence, dans le respect du droit de l’État de FratWorld.']],
        f.mission === 'generale'
          ? ['Mission confiée au Cabinet', [
            'Le Client confie au Cabinet une mission générale de conseil, d’assistance et de représentation dans l’ensemble de ses affaires juridiques courantes. Le Cabinet est son avocat attitré pendant toute la durée de la convention.',
            'Sont notamment compris dans la mission : le conseil juridique courant, la rédaction, la relecture et la validation des contrats et documents de l’Entreprise, les courriers et mises en demeure, et la représentation du Client dans ses litiges courants.',
            ...(P.length || f.autres ? ['La mission comprend en particulier :', ...P.map(p => `• ${p.name}${p.detail ? ` : ${p.detail}` : ''}`), ...(f.autres ? bullets(f.autres) : [])] : []),
            ...(f.exclusions ? ['Sont exclues de la mission et facturées en plus, sur devis accepté par écrit par le Client :', ...bullets(f.exclusions)] : []),
            'En cas de doute sur l’appartenance d’une affaire à la mission, le Cabinet en informe le Client par écrit avant d’engager des frais supplémentaires.']]
          : ['Prestations confiées au Cabinet', [...P.map(p => `• ${p.name}${p.price != null ? ` — ${$$(p.price)}${p.unit ? ` ${p.unit}` : ''}` : ''}${p.detail ? ` : ${p.detail}` : ''}`),
          ...(f.autres ? bullets(f.autres) : []),
          'Toute prestation non listée ci-dessus fait l’objet d’un accord écrit préalable, au tarif en vigueur du Cabinet.']],
        ['Honoraires et paiement', [
          f.forfait ? `En contrepartie, le Client verse au Cabinet un forfait de ${$$(f.forfait)} par semaine, couvrant ${f.mission === 'generale' ? 'la mission de l’article 3, hors exclusions' : 'l’ensemble des prestations de l’article 3'}, soit ${$$(f.forfait * weeks)} pour la durée de la convention.`
            : f.mission === 'generale' ? 'Les honoraires de la mission sont fixés d’un commun accord, par écrit, avant chaque intervention.' : 'Chaque prestation est facturée au tarif indiqué à l’article 3.',
          `Modalités de paiement : ${String(f.paiement || PAY_WHEN[0]).replace(/^./, x => x.toLowerCase())}. Chaque paiement donne lieu à une facture inscrite au registre des deux parties (CGI, art. 220-3).`,
          'Toute somme non réglée à son échéance suspend les prestations du Cabinet jusqu’au paiement, après un rappel écrit resté sans effet pendant 48 heures.']],
        ['Durée', [`La convention prend effet le ${dFr(f.debut)} pour une durée de ${weeks} semaine${weeks > 1 ? 's' : ''}.`,
          f.renouvellement === 'oui' ? 'Elle se renouvelle ensuite par périodes identiques, sauf dénonciation écrite par l’une des parties au moins 48 heures avant son échéance.' : 'Elle prend fin à son terme, sauf nouvelle convention signée par les parties.']],
        ['Avocat référent', [`${f.referent || 'Un avocat du Cabinet'} est l’avocat référent du Client. Il est son interlocuteur pour toute demande et coordonne l’intervention des autres avocats du Cabinet.`]],
        ['Obligations du Cabinet', ['Le Cabinet conseille le Client avec loyauté, l’informe des risques de chaque démarche et respecte le secret professionnel sur toutes les informations reçues.',
          'Il est tenu d’une obligation de moyens : il met en œuvre toute sa compétence, sans garantir l’issue d’une procédure ou d’une négociation.',
          'Il refuse toute mission qui le placerait en conflit d’intérêts avec le Client.']],
        ['Obligations du Client', ['Le Client transmet au Cabinet des informations exactes et complètes, ainsi que les documents demandés dans les délais convenus.',
          'Il règle les honoraires aux échéances prévues et informe le Cabinet de tout changement de représentant, d’adresse ou d’activité.']],
        ['Résiliation', ['Chaque partie peut résilier la convention par écrit, avec un préavis de 7 jours.',
          'En cas de manquement grave, non réparé 48 heures après une notification écrite, l’autre partie peut la résilier sans préavis.',
          'Les prestations déjà réalisées restent dues.']],
        ...(f.particulieres ? [['Clauses particulières', bullets(f.particulieres)]] : []),
        LITIGES];
    } }
];
export const DOC_BY_KEY = Object.fromEntries([...DOCS, ...CABINET_DOCS].map(d => [d.key, d]));
// Clauses réservées à la formule Premium (3 semaines), selon la famille
export const PREMIUM_CLAUSES = {
  travail: [P_RH, P_CONF, P_REF], rh: [P_RH, P_CONF, P_REF], rupture: [P_CONF, P_MED, P_REF],
  commercial: [P_CONF, P_PEN, P_RES, P_MED, P_ARCH, P_REF], societe: [P_CONF, P_MED, P_ARCH, P_REF],
  immobilier: [P_PEN, P_MED, P_CONF, P_ARCH, P_REF]
};
export const DOC_KEYS = DOCS.map(d => d.key);
