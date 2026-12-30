import { reglementSections } from './company-profile.mjs';
import { reglementBody } from './reglement.mjs';
import { sectorsOf } from './sectors.mjs';
// Modules documentaires du cabinet (hors CDI/CDD/CTT) : champs à remplir et texte de chaque document.
// Partagé entre le serveur (PDF) et le navigateur (formulaire). Le nom « service » est celui du catalogue des prestations :
// il fixe le prix du module. Seuls des textes publiés sur LégiFrat sont cités (CGI 220-3, 220-4 ; Code pénal 340-3, 410-4 ;
// décret 2026-011). Tout le reste est une règle contractuelle librement fixée par les parties.

export const FAMILIES = {
  travail: 'Contrats de travail', rh: 'Documents RH', rupture: 'Rupture du contrat de travail',
  commercial: 'Activité commerciale', societe: 'Vie sociale et corporative', immobilier: 'Actes immobiliers',
  particuliers: 'Actes entre particuliers', sur_mesure: 'Sur mesure'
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

// Assemblées : nature de la décision, votes, numérotation des résolutions
const AG_NATURES = ['Assemblée générale ordinaire', 'Assemblée générale extraordinaire', 'Assemblée générale mixte (ordinaire et extraordinaire)'];
const AG_UNIQUE = 'Décision de l’associé unique';
const VOTES = ['À l’unanimité', 'À la majorité des voix'];
const ORDS = ['Première', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième', 'Sixième', 'Septième', 'Huitième', 'Neuvième', 'Dixième'];
const ORD = i => ORDS[i] || `${i + 1}e`;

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
// Code de la propriété immobilière de FratWorld (legifrat.fr) : références vérifiées le 5 décembre 2026
const CPI = a => `(Code de la propriété immobilière, art. ${a})`;
const GRACE = ['24 heures', '48 heures', '72 heures'];
const NATURES = ['Appartement', 'Maison', 'Villa', 'Local commercial', 'Entrepôt', 'Garage', 'Terrain', 'Autre bien'];
const COPIES = ['Exemplaires', ['Le présent acte est établi par écrit, en deux exemplaires, et signé électroniquement par les parties. Chaque partie conserve le sien et le présente sur demande des autorités ou d’un juge ; la version validée par le cabinet Dominion Law Firm fait foi.']];
const NO_SELF_HELP = `Le Bailleur s’interdit tout changement de serrure, toute coupure d’accès et toute expulsion de sa propre initiative : la libération forcée des lieux ne peut résulter que d’une décision de justice ${CPI('710-4 et 710-5')}.`;
const depotTxt = (f, who) => Number(f.depot) > 0 ? [`${who} verse à la signature un dépôt de garantie de ${$$(f.depot)}, qui n’excède pas une semaine de loyer ${CPI('610-3')}. Il est restitué dans les 72 heures suivant la remise des clés, déduction faite des seules sommes restant dues et des réparations justifiées par l’état des lieux de sortie.`] : ['Aucun dépôt de garantie n’est demandé.'];
const bailEnd = f => ['Résiliation', [
  `Chaque partie peut mettre fin au bail à tout moment par écrit, avec un préavis de 72 heures à compter de la remise du congé ${CPI('610-4')}.`,
  `Tout loyer impayé à son échéance permet au Bailleur de résilier le bail par écrit, sans préavis ${CPI('610-5')}. Il s’engage toutefois à adresser d’abord une mise en demeure et à laisser au Locataire ${f.grace || '48 heures'} pour payer.`,
  NO_SELF_HELP]];
// Dépôt de garantie plafonné à une semaine de loyer
const depotMax = f => Number(f.depot) > Number(f.loyer) ? 'Le dépôt de garantie ne peut pas dépasser une semaine de loyer (Code de la propriété immobilière, art. 610-3).' : null;
const isLandlord = f => !/locataire|preneur/i.test(String(f.auteur || ''));

const IMMO_DOCS = [
  { key: 'bail_habitation', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Bail d\'habitation', title: 'Bail d’habitation', check: depotMax, party: TIERS('LE LOCATAIRE', 'Le locataire'),
    fields: [T('logement', 'Adresse du logement'), S('nature', 'Type de logement', NATURES.slice(0, 3).concat(['Autre bien'])), S('meuble', 'Logement', ['Vide', 'Meublé']),
      TA('designation', 'Description (pièces, équipements, place de stationnement…)'), M('loyer', 'Loyer par semaine ($)'), opt(T('charges', 'Charges comprises dans le loyer', { placeholder: 'Ex. : eau et électricité' })),
      opt(M('depot', 'Dépôt de garantie ($)')), D('debut', 'Entrée dans les lieux'), T('duree', 'Durée du bail', { placeholder: 'Ex. : 4 semaines, renouvelable' }),
      S('grace', 'Délai laissé après mise en demeure pour impayé', GRACE, { value: '48 heures' }), opt(N('occupants', 'Nombre maximal d’occupants', { min: 1, max: 20 }))],
    body: (f, c) => [
      ['Parties', [...parties(c, 'le Bailleur', 'le Locataire')]],
      ['Objet et désignation', [`Le Bailleur donne en location au Locataire, à usage exclusif d’habitation, le logement ${f.meuble === 'Meublé' ? 'meublé ' : ''}suivant : ${String(f.nature).toLowerCase()} situé${/^(maison|villa)/i.test(f.nature) ? 'e' : ''} à ${f.logement}.`, ...bullets(f.designation),
        ...(f.occupants ? [`Le logement est occupé par ${f.occupants} personne(s) au plus.`] : [])]],
      ['Durée', [`Le bail prend effet le ${dFr(f.debut)} pour une durée de ${f.duree}.`]],
      ['Loyer', [`Le loyer est de ${$$(f.loyer)} par semaine, payable d’avance${f.charges ? `, charges comprises (${f.charges})` : ''}. Le Bailleur remet une quittance au Locataire sur simple demande.`]],
      ['Dépôt de garantie', depotTxt(f, 'Le Locataire')],
      ['Obligations du Bailleur', ['Le Bailleur remet un logement en bon état d’usage, en garantit la jouissance paisible et effectue les réparations qui ne relèvent pas de l’entretien courant.']],
      ['Obligations du Locataire', ['Le Locataire paie le loyer aux échéances, use paisiblement du logement, l’entretient, répond des dégradations qu’il cause et ne le sous-loue pas sans l’accord écrit du Bailleur.']],
      ['Accès au logement', [`Le Bailleur n’entre dans le logement qu’avec l’accord du Locataire, sauf urgence ${CPI('610-6')}.`]],
      ['État des lieux', ['Un état des lieux est établi contradictoirement à l’entrée et à la sortie. À défaut d’état des lieux d’entrée, le logement est présumé remis en bon état.']],
      bailEnd(f), COPIES, LITIGES] },
  { key: 'bail_commercial', individual: true, selfLabel: () => 'LE BAILLEUR', family: 'immobilier', service: 'Bail commercial immobilier', title: 'Bail commercial', check: depotMax, party: TIERS('LE PRENEUR', 'Le preneur'),
    fields: [T('local', 'Local loué (adresse)'), opt(TA('designation', 'Description du local')), T('usage', 'Activité autorisée'), M('loyer', 'Loyer par semaine ($)'), opt(M('depot', 'Dépôt de garantie ($)')),
      D('debut', 'Prise d’effet'), T('duree', 'Durée'), S('grace', 'Délai laissé après mise en demeure pour impayé', GRACE, { value: '48 heures' }),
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
      D('date', 'Date de remise du congé'), opt(TA('motif', 'Motif (facultatif)'))],
    body: (f, c) => { const me = isLandlord(f) ? 'le Bailleur' : 'le Locataire', other = isLandlord(f) ? 'le Locataire' : 'le Bailleur';
      return [['Parties', parties(c, me, other)],
        ['Congé', [`Par la présente, ${me} met fin au bail${f.bail ? ` du ${f.bail}` : ''} portant sur le bien situé à ${f.logement}.`, ...(f.motif ? [`Motif : ${f.motif}.`] : [])]],
        ['Date de fin', [`Le congé est remis par écrit le ${dFr(f.date)}. Le bail prend fin 72 heures après cette remise ${CPI('610-4')}.`]],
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
      ['Acte de vente', [`L’acte de vente, écrit et signé par les deux parties en deux exemplaires ${CPI('210-2')}, est signé au plus tard le ${dFr(f.limite)}. Jusque-là, le Vendeur s’interdit de vendre, louer ou engager le bien au profit d’un tiers.`]],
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
      ['Paiement du prix', [`Le paiement se prouve par tout moyen, notamment un virement ou un reçu signé du Vendeur ${CPI('210-6')}.`]],
      ['Enregistrement', [`La vente est inscrite au registre foncier tenu par le Bureau du Gouverneur dans les 7 jours suivant la signature ${CPI('310-2')}. À défaut, elle reste valable entre les parties mais n’est pas opposable aux tiers ${CPI('310-3')}. Le cabinet peut s’en charger à la demande des parties.`]],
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
        ['Offres', [`L’Agence communique au Mandant toutes les offres reçues et le prix proposé par l’autre partie ${CPI('510-3')}. Ni l’Agence ni ses employés ne peuvent acquérir le bien sans l’accord écrit du Mandant ${CPI('510-4')}.`]],
        ['Fonds reçus', ['Les sommes reçues par l’Agence pour le compte du Mandant lui sont reversées sans délai et ne peuvent être utilisées à d’autres fins.']], LITIGES]; } }
];

// ── Catalogue élargi : prestataires, partenariats, distribution, événementiel, actes entre particuliers et documents sur mesure.
// Aucun article de LégiFrat n'est cité : ce sont des clauses librement convenues entre les parties.
const roleIs = (f, re) => re.test(String(f?.role || ''));
const pay2 = f => f.paiement?.startsWith('En plusieurs') && f.echeancier ? ['Échéancier :', ...bullets(f.echeancier), 'Toute échéance impayée rend immédiatement exigible le solde.'] : [];
// Texte libre découpé en articles : paragraphes séparés par une ligne vide ; un paragraphe de plusieurs lignes prend sa première ligne pour titre
const freeArticles = (txt, fallback = 'Disposition') => String(txt || '').split(/\n\s*\n/).map(p => p.split('\n').map(x => x.trim()).filter(Boolean)).filter(p => p.length)
  .map(p => p.length > 1 && p[0].length <= 80 ? [p[0].replace(/\s*:\s*$/, ''), p.slice(1)] : [fallback, p]);
const ARTICLES_HELP = 'Un article par paragraphe : la première ligne est son titre, les lignes suivantes son contenu. Séparez les articles par une ligne vide.';

const EXTRA_DOCS = [
  // Travail
  { key: 'freelance', family: 'travail', service: 'Contrat de prestataire indépendant', title: 'Contrat de prestataire indépendant', party: TIERS('LE PRESTATAIRE', 'Le prestataire'),
    fields: [TA('missions', 'Missions confiées (une par ligne)'), M('remuneration', 'Rémunération ($)'), S('base', 'Base de la rémunération', ['Par semaine', 'Par mission', 'Forfait global']),
      D('debut', 'Début'), T('duree', 'Durée', { placeholder: 'Ex. : 4 semaines' }), S('preavis', 'Préavis de résiliation', PREAVIS, { value: '7 jours' })],
    body: (f, c) => [['Parties', parties(c, 'le Client', 'le Prestataire')], ['Missions', bullets(f.missions)],
      ['Indépendance', ['Le Prestataire exerce en toute indépendance, sans lien de subordination : il organise librement son travail, utilise ses propres moyens et peut travailler pour d’autres clients.']],
      ['Rémunération', [`Le Prestataire perçoit ${$$(f.remuneration)} ${f.base.toLowerCase()}, sur facture. Il déclare lui-même ses revenus et acquitte ses propres impôts.`]],
      ['Durée et résiliation', [`Le contrat commence le ${dFr(f.debut)} pour ${f.duree}. Chaque partie peut y mettre fin par écrit avec un préavis de ${f.preavis}.`]],
      ['Confidentialité', ['Le Prestataire garde confidentielles les informations du Client dont il a connaissance, pendant le contrat et après sa fin.']], LITIGES] },
  { key: 'non_concurrence', family: 'rh', service: 'Accord de non-concurrence', title: 'Accord de non-concurrence', party: TIERS('LA PERSONNE ENGAGÉE', 'La personne engagée'),
    fields: [T('activite', 'Activité interdite'), T('zone', 'Zone', { placeholder: 'Ex. : Los Santos et Blaine County' }), T('duree', 'Durée de l’engagement'), opt(M('contrepartie', 'Contrepartie financière ($)')), opt(M('penalite', 'Pénalité en cas de violation ($)'))],
    body: (f, c) => [['Parties', parties(c, 'l’Entreprise', 'la Personne engagée')],
      ['Engagement', [`La Personne engagée s’interdit d’exercer, directement ou par personne interposée, l’activité suivante : ${f.activite}, dans la zone suivante : ${f.zone}, pendant ${f.duree}.`]],
      ['Contrepartie', [Number(f.contrepartie) > 0 ? `En contrepartie, l’Entreprise verse ${$$(f.contrepartie)} à la Personne engagée.` : 'Les parties déclarent que l’engagement est consenti sans contrepartie financière distincte.']],
      ['Violation', [Number(f.penalite) > 0 ? `Toute violation entraîne le paiement d’une pénalité de ${$$(f.penalite)}, sans préjudice de dommages et intérêts.` : 'Toute violation ouvre droit à réparation du préjudice subi.']], LITIGES] },

  // Activité commerciale
  { key: 'prestation_services', individual: true, selfLabel: () => 'LE PRESTATAIRE', family: 'commercial', service: 'Contrat de prestation de services', title: 'Contrat de prestation de services', party: TIERS('LE CLIENT', 'Le client'),
    fields: [TA('prestations', 'Prestations (une par ligne)'), M('prix', 'Prix ($)'), S('paiement', 'Paiement', ['À la commande', 'À la livraison', '50 % à la commande, solde à la livraison', 'Chaque semaine']),
      D('debut', 'Début'), opt(T('delai', 'Délai d’exécution')), opt(T('duree', 'Durée (prestation continue)'))],
    body: (f, c) => [['Parties', parties(c, 'le Prestataire', 'le Client')], ['Prestations', bullets(f.prestations)],
      ['Exécution', [`Les prestations commencent le ${dFr(f.debut)}${f.delai ? ` et sont réalisées dans un délai de ${f.delai}` : ''}${f.duree ? `, pour une durée de ${f.duree}` : ''}. Le Prestataire les exécute avec soin et informe le Client de toute difficulté.`]],
      ['Prix', [`Le prix est de ${$$(f.prix)}, payable ${f.paiement.toLowerCase()}. Tout travail supplémentaire fait l’objet d’un accord écrit.`]],
      ['Réception', ['Le Client vérifie la prestation à sa remise et signale par écrit toute réserve dans les 48 heures ; à défaut, la prestation est réputée acceptée.']], LITIGES] },
  { key: 'partenariat', family: 'commercial', service: 'Contrat de partenariat', title: 'Contrat de partenariat', party: TIERS('LE PARTENAIRE', 'Le partenaire'),
    fields: [TA('objet', 'Objet du partenariat'), TA('apports_a', 'Engagements de votre entreprise (un par ligne)'), TA('apports_b', 'Engagements du partenaire (un par ligne)'), T('partage', 'Partage des recettes ou des coûts'), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'l’Entreprise', 'le Partenaire')], ['Objet', [f.objet]], ['Engagements de l’Entreprise', bullets(f.apports_a)], ['Engagements du Partenaire', bullets(f.apports_b)],
      ['Partage', [f.partage]], ['Durée', [`Le partenariat est conclu pour ${f.duree}. Chaque partie peut y mettre fin par écrit avec un préavis de 7 jours. Il ne crée aucune société entre les parties.`]], LITIGES] },
  { key: 'sponsoring', individual: true, selfLabel: f => roleIs(f, /sponsoris/i) ? 'LE SPONSORISÉ' : 'LE SPONSOR', family: 'commercial', service: 'Contrat de sponsoring', title: 'Contrat de sponsoring', party: TIERS('L’AUTRE PARTIE', 'L’autre partie'),
    fields: [S('role', 'Vous signez en tant que', ['Sponsor (vous financez)', 'Sponsorisé (vous êtes financé)']), T('objet', 'Événement, équipe ou personne sponsorisée'), TA('visibilite', 'Contreparties de visibilité (une par ligne)'), M('montant', 'Montant ($)'), T('versement', 'Modalités de versement'), T('duree', 'Durée')],
    body: (f, c) => { const [A, B] = roleIs(f, /sponsoris/i) ? ['le Sponsorisé', 'le Sponsor'] : ['le Sponsor', 'le Sponsorisé'];
      return [['Parties', parties(c, A, B)], ['Objet', [`Le Sponsor soutient financièrement : ${f.objet}.`]], ['Contreparties', bullets(f.visibilite)],
        ['Montant', [`Le Sponsor verse ${$$(f.montant)}, ${f.versement}.`]], ['Durée et image', [`Le contrat est conclu pour ${f.duree}. Chaque partie s’abstient de tout comportement qui nuirait à l’image de l’autre ; un manquement grave permet la résiliation immédiate.`]], LITIGES]; } },
  { key: 'franchise', family: 'commercial', service: 'Contrat de franchise', title: 'Contrat de franchise', party: TIERS('LE FRANCHISÉ', 'Le franchisé'),
    fields: [T('enseigne', 'Enseigne'), T('territoire', 'Territoire'), M('droit', 'Droit d’entrée ($)'), T('redevance', 'Redevance', { placeholder: 'Ex. : 5 % du chiffre d’affaires par semaine' }), TA('savoir', 'Savoir-faire et assistance transmis (un par ligne)'), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'le Franchiseur', 'le Franchisé')], ['Objet', [`Le Franchiseur autorise le Franchisé à exploiter l’enseigne « ${f.enseigne} » sur le territoire suivant : ${f.territoire}.`]],
      ['Savoir-faire et assistance', bullets(f.savoir)], ['Conditions financières', [`Droit d’entrée : ${$$(f.droit)}, payé à la signature. Redevance : ${f.redevance}.`]],
      ['Obligations du Franchisé', ['Le Franchisé respecte les normes de l’enseigne, sa présentation et ses prix conseillés, et ne divulgue pas le savoir-faire transmis.']],
      ['Durée', [`Le contrat est conclu pour ${f.duree}. À sa fin, le Franchisé cesse d’utiliser l’enseigne et ses signes distinctifs.`]], LITIGES] },
  { key: 'distribution', family: 'commercial', service: 'Contrat de distribution', title: 'Contrat de distribution', party: TIERS('LE DISTRIBUTEUR', 'Le distributeur'),
    fields: [TA('produits', 'Produits distribués (un par ligne)'), T('territoire', 'Territoire'), S('exclusif', 'Exclusivité', ['Non exclusif', 'Exclusif sur le territoire']), T('conditions', 'Prix ou remise accordée au distributeur'), opt(T('objectifs', 'Objectifs de vente')), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'le Fournisseur', 'le Distributeur')], ['Produits', bullets(f.produits)],
      ['Territoire', [`Le Distributeur revend les produits sur le territoire suivant : ${f.territoire}, à titre ${f.exclusif === 'Non exclusif' ? 'non exclusif' : 'exclusif'}.`]],
      ['Conditions commerciales', [f.conditions, ...(f.objectifs ? [`Objectifs : ${f.objectifs}.`] : [])]],
      ['Durée', [`Le contrat est conclu pour ${f.duree}. Chaque partie peut y mettre fin par écrit avec un préavis de 7 jours.`]], LITIGES] },
  { key: 'agent_commercial', family: 'commercial', service: 'Contrat d\'agent commercial', title: 'Contrat d’agent commercial', party: TIERS('L’AGENT COMMERCIAL', 'L’agent commercial'),
    fields: [TA('produits', 'Produits ou services à vendre'), T('secteur', 'Secteur confié'), T('commission', 'Commission', { placeholder: 'Ex. : 10 % des ventes conclues' }), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'le Mandant', 'l’Agent')], ['Mission', [`L’Agent négocie et conclut des ventes au nom et pour le compte du Mandant sur le secteur suivant : ${f.secteur}.`, ...bullets(f.produits)]],
      ['Commission', [`L’Agent perçoit ${f.commission}, versée chaque semaine sur relevé des ventes. Il ne perçoit aucune autre rémunération.`]],
      ['Loyauté', ['L’Agent respecte les prix et conditions fixés par le Mandant et l’informe de l’état du marché. Les fonds encaissés sont reversés sans délai.']],
      ['Durée', [`Le contrat est conclu pour ${f.duree}. Chaque partie peut y mettre fin par écrit avec un préavis de 7 jours.`]], LITIGES] },
  { key: 'licence_marque', family: 'commercial', service: 'Licence de marque', title: 'Licence de marque', party: TIERS('LE LICENCIÉ', 'Le licencié'),
    fields: [T('marque', 'Marque, nom ou logo'), TA('usages', 'Usages autorisés (un par ligne)'), T('territoire', 'Territoire'), T('redevance', 'Redevance'), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'le Concédant', 'le Licencié')], ['Objet', [`Le Concédant autorise le Licencié à utiliser « ${f.marque} » sur le territoire suivant : ${f.territoire}, pour les seuls usages suivants :`, ...bullets(f.usages)]],
      ['Redevance', [f.redevance]], ['Qualité', ['Le Licencié respecte la présentation de la marque et soumet au Concédant tout nouveau support avant diffusion.']],
      ['Durée', [`La licence est consentie pour ${f.duree}. Elle n’est ni exclusive ni cessible, sauf accord écrit. À son terme, tout usage cesse.`]], LITIGES] },
  { key: 'evenementiel', individual: true, selfLabel: f => roleIs(f, /client/i) ? 'LE CLIENT' : 'LE PRESTATAIRE', family: 'commercial', service: 'Contrat de prestation événementielle', title: 'Contrat de prestation événementielle', party: TIERS('L’AUTRE PARTIE', 'L’autre partie'),
    fields: [S('role', 'Vous signez en tant que', ['Prestataire (vous organisez)', 'Client (vous commandez)']), T('evenement', 'Événement'), D('date', 'Date'), T('lieu', 'Lieu'), TA('prestations', 'Prestations (une par ligne)'),
      M('prix', 'Prix total ($)'), opt(M('acompte', 'Acompte ($)')), S('annulation', 'En cas d’annulation par le client', ['Acompte conservé à moins de 48 h de l’événement', 'Acompte toujours remboursé', 'Aucun remboursement'])],
    body: (f, c) => { const [A, B] = roleIs(f, /client/i) ? ['le Client', 'le Prestataire'] : ['le Prestataire', 'le Client'];
      return [['Parties', parties(c, A, B)], ['Événement', [`${f.evenement}, le ${dFr(f.date)} à ${f.lieu}.`]], ['Prestations', bullets(f.prestations)],
        ['Prix', [`Le prix total est de ${$$(f.prix)}.${Number(f.acompte) > 0 ? ` Un acompte de ${$$(f.acompte)} est versé à la signature, le solde le jour de l’événement.` : ' Il est payé le jour de l’événement.'}`]],
        ['Annulation', [`${f.annulation}. Si le Prestataire annule, il rembourse l’intégralité des sommes reçues.`]],
        ['Sécurité et responsabilité', ['Le Client répond des dégradations causées par ses invités. Le Prestataire peut refuser l’entrée ou faire sortir toute personne au comportement dangereux.']], LITIGES]; } },
  { key: 'transport', family: 'commercial', service: 'Contrat de transport et de livraison', title: 'Contrat de transport', party: TIERS('LE TRANSPORTEUR', 'Le transporteur'),
    fields: [TA('marchandises', 'Marchandises transportées'), T('depart', 'Lieu de prise en charge'), T('arrivee', 'Lieu de livraison'), D('date', 'Date'), M('prix', 'Prix ($)'), opt(M('valeur', 'Valeur déclarée ($)'))],
    body: (f, c) => [['Parties', parties(c, 'le Donneur d’ordre', 'le Transporteur')], ['Marchandises', bullets(f.marchandises)],
      ['Trajet', [`Prise en charge à ${f.depart} et livraison à ${f.arrivee}, le ${dFr(f.date)}.`]], ['Prix', [`Le prix du transport est de ${$$(f.prix)}, payé à la livraison.`]],
      ['Responsabilité', [`Le Transporteur répond de la perte ou de l’avarie des marchandises jusqu’à leur remise${Number(f.valeur) > 0 ? `, dans la limite de la valeur déclarée de ${$$(f.valeur)}` : ''}. Le destinataire signale toute réserve à la réception.`]], LITIGES] },
  { key: 'maintenance', family: 'commercial', service: 'Contrat d\'entretien et de maintenance', title: 'Contrat d’entretien et de maintenance', party: TIERS('LE PRESTATAIRE', 'Le prestataire'),
    fields: [TA('equipements', 'Équipements ou locaux concernés'), T('frequence', 'Fréquence des interventions'), T('delai', 'Délai d’intervention en cas de panne'), M('prix', 'Prix par semaine ($)'), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'le Client', 'le Prestataire')], ['Objet', bullets(f.equipements)],
      ['Interventions', [`Interventions préventives : ${f.frequence}. En cas de panne, le Prestataire intervient dans un délai de ${f.delai}.`]],
      ['Prix', [`Le prix est de ${$$(f.prix)} par semaine. Les pièces remplacées sont facturées à part, sur devis accepté.`]], ['Durée', [`Le contrat est conclu pour ${f.duree}, résiliable par écrit avec un préavis de 7 jours.`]], LITIGES] },
  { key: 'securite', family: 'commercial', service: 'Contrat de sécurité privée', title: 'Contrat de sécurité privée', party: TIERS('LA SOCIÉTÉ DE SÉCURITÉ', 'La société de sécurité'),
    fields: [T('site', 'Site à protéger'), TA('missions', 'Missions (une par ligne)'), N('effectif', 'Nombre d’agents', { min: 1, max: 50 }), T('horaires', 'Horaires'), M('prix', 'Prix par semaine ($)'), T('duree', 'Durée')],
    body: (f, c) => [['Parties', parties(c, 'le Client', 'la Société de sécurité')], ['Site et missions', [`Site : ${f.site}. Effectif : ${f.effectif} agent(s). Horaires : ${f.horaires}.`, ...bullets(f.missions)]],
      ['Cadre', ['Les agents agissent dans le strict respect de la loi : ils ne disposent d’aucun pouvoir de police et remettent toute personne interpellée en flagrant délit aux forces de l’ordre.']],
      ['Prix', [`Le prix est de ${$$(f.prix)} par semaine.`]], ['Durée', [`Le contrat est conclu pour ${f.duree}, résiliable par écrit avec un préavis de 7 jours.`]], LITIGES] },
  { key: 'cession_fonds', family: 'commercial', service: 'Cession de fonds de commerce', title: 'Acte de cession de fonds de commerce', party: TIERS('LE CESSIONNAIRE', 'Le cessionnaire'),
    fields: [T('fonds', 'Fonds cédé (nom et adresse)'), TA('elements', 'Éléments cédés (un par ligne : enseigne, clientèle, matériel, stock…)'), M('prix', 'Prix ($)'), D('date', 'Date de prise de possession'), opt(T('non_concurrence', 'Non-concurrence du cédant'))],
    body: (f, c) => [['Parties', parties(c, 'le Cédant', 'le Cessionnaire')], ['Objet', [`Le Cédant cède au Cessionnaire le fonds suivant : ${f.fonds}, comprenant :`, ...bullets(f.elements)]],
      ['Prix', [`Le prix est de ${$$(f.prix)}, payé à la signature.`]], ['Prise de possession', [`Le Cessionnaire prend possession du fonds le ${dFr(f.date)}. Les dettes nées avant cette date restent à la charge du Cédant.`]],
      ...(f.non_concurrence ? [['Non-concurrence', [f.non_concurrence]]] : []), COPIES, LITIGES] },
  { key: 'devis', individual: true, selfLabel: () => 'L’ÉMETTEUR', family: 'commercial', service: 'Devis', title: 'Devis', party: TIERS('LE CLIENT', 'Le client — bon pour accord'),
    fields: [TA('lignes', 'Lignes (une par ligne : désignation — quantité — prix)'), M('total', 'Total ($)'), T('validite', 'Validité du devis', { placeholder: 'Ex. : 7 jours' }), opt(T('delai', 'Délai de réalisation')), opt(TA('conditions', 'Conditions particulières'))],
    body: (f, c) => [['Émetteur et client', [`Émis par ${ent(c)}, à l’attention de ${tiers(c)}.`]], ['Détail', bullets(f.lignes)], ['Total', [`Total : ${$$(f.total)}.${f.delai ? ` Délai de réalisation : ${f.delai}.` : ''}`]],
      ...(f.conditions ? [['Conditions', bullets(f.conditions)]] : []), ['Validité', [`Le devis est valable ${f.validite}. Signé par le client, il vaut commande ferme.`]]] },
  { key: 'facture', individual: true, selfLabel: () => 'L’ÉMETTEUR', family: 'commercial', service: 'Facture', title: 'Facture', party: { kind: 'tiers', label: 'LE CLIENT', who: 'Le client', countersign: false },
    fields: [D('date', 'Date'), TA('lignes', 'Lignes (une par ligne : désignation — quantité — prix)'), M('total', 'Total à payer ($)'), opt(D('echeance', 'Échéance')), opt(T('commande', 'Référence de commande ou de devis'))],
    body: (f, c) => [['Facture', [`Émise le ${dFr(f.date)} par ${ent(c)}, à ${tiers(c)}.${f.commande ? ` Référence : ${f.commande}.` : ''}`]], ['Détail', bullets(f.lignes)],
      ['Montant', [`Total à payer : ${$$(f.total)}${f.echeance ? `, au plus tard le ${dFr(f.echeance)}` : ', à réception'}.`]]] },

  // Actes entre particuliers (aussi utilisables par une entreprise)
  { key: 'vente_vehicule', individual: true, selfLabel: () => 'LE VENDEUR', family: 'particuliers', service: 'Acte de vente de véhicule', title: 'Acte de vente de véhicule', party: TIERS('L’ACHETEUR', 'L’acheteur'),
    fields: [T('modele', 'Marque et modèle'), T('plaque', 'Plaque d’immatriculation'), opt(T('couleur', 'Couleur')), S('etat', 'État', ['Neuf', 'Très bon état', 'Bon état', 'Usagé', 'Pour pièces']), opt(TA('defauts', 'Défauts connus (un par ligne)')),
      M('prix', 'Prix ($)'), S('paiement', 'Paiement', ['Comptant, à la signature', 'En plusieurs versements']), opt(TA('echeancier', 'Échéancier (si plusieurs versements)')), D('remise', 'Remise du véhicule')],
    body: (f, c) => [['Parties', parties(c, 'le Vendeur', 'l’Acheteur')],
      ['Véhicule', [`${f.modele}${f.couleur ? `, ${f.couleur}` : ''}, immatriculé ${f.plaque}, vendu en l’état suivant : ${f.etat.toLowerCase()}.`, ...(f.defauts ? ['Défauts déclarés par le Vendeur :', ...bullets(f.defauts)] : ['Le Vendeur déclare ne connaître aucun défaut caché.'])]],
      ['Prix', [`Le prix est de ${$$(f.prix)}, payé ${f.paiement.toLowerCase()}.`, ...pay2(f)]],
      ['Remise et propriété', [`Le véhicule, ses clés et ses documents sont remis le ${dFr(f.remise)}. La propriété et les risques passent à l’Acheteur à cette date ; les parties accomplissent ensemble le changement de propriétaire.`]],
      ['Déclarations', ['Le Vendeur déclare être propriétaire du véhicule, qu’il n’est ni volé, ni gagé, ni saisi. Les amendes antérieures à la remise restent à sa charge.']], COPIES, LITIGES] },
  { key: 'location_vehicule', individual: true, selfLabel: () => 'LE LOUEUR', family: 'particuliers', service: 'Contrat de location de véhicule', title: 'Contrat de location de véhicule', party: TIERS('LE LOCATAIRE', 'Le locataire'),
    fields: [T('vehicule', 'Véhicule (marque et modèle)'), T('plaque', 'Plaque d’immatriculation'), D('debut', 'Début'), D('fin', 'Restitution'), M('prix', 'Prix total ($)'), opt(M('caution', 'Caution ($)')), opt(T('usage', 'Usage autorisé'))],
    body: (f, c) => [['Parties', parties(c, 'le Loueur', 'le Locataire')], ['Véhicule', [`${f.vehicule}, immatriculé ${f.plaque}${f.usage ? `, pour l’usage suivant : ${f.usage}` : ''}.`]],
      ['Durée et prix', [`Location du ${dFr(f.debut)} au ${dFr(f.fin)}, pour ${$$(f.prix)}.${Number(f.caution) > 0 ? ` Une caution de ${$$(f.caution)} est versée et restituée au retour du véhicule en bon état.` : ''}`]],
      ['Obligations du Locataire', ['Le Locataire conduit prudemment, ne prête pas le véhicule et le restitue à la date prévue, dans l’état où il l’a reçu. Amendes, dégâts et frais de fourrière pendant la location sont à sa charge.']], LITIGES] },
  { key: 'vente_bien', individual: true, selfLabel: () => 'LE VENDEUR', family: 'particuliers', service: 'Contrat de vente d\'un bien', title: 'Contrat de vente', party: TIERS('L’ACHETEUR', 'L’acheteur'),
    fields: [TA('bien', 'Bien vendu (description)'), T('etat', 'État'), M('prix', 'Prix ($)'), S('paiement', 'Paiement', ['Comptant, à la signature', 'En plusieurs versements']), opt(TA('echeancier', 'Échéancier (si plusieurs versements)')), D('remise', 'Remise du bien')],
    body: (f, c) => [['Parties', parties(c, 'le Vendeur', 'l’Acheteur')], ['Bien vendu', [...bullets(f.bien), `État : ${f.etat}.`]], ['Prix', [`Le prix est de ${$$(f.prix)}, payé ${f.paiement.toLowerCase()}.`, ...pay2(f)]],
      ['Remise', [`Le bien est remis le ${dFr(f.remise)}. Le Vendeur déclare en être propriétaire et ne connaître aucun défaut caché.`]], LITIGES] },
  { key: 'pret_argent', individual: true, selfLabel: () => 'LE PRÊTEUR', family: 'particuliers', service: 'Contrat de prêt d\'argent', title: 'Contrat de prêt', party: TIERS('L’EMPRUNTEUR', 'L’emprunteur'),
    fields: [M('montant', 'Montant prêté ($)'), D('versement', 'Date du versement'), S('interets', 'Intérêts', ['Sans intérêt', 'Avec intérêts']), opt(T('taux', 'Intérêts convenus', { placeholder: 'Ex. : 5 % du montant au total' })), TA('echeancier', 'Remboursement (une échéance par ligne)'), opt(T('garantie', 'Garantie donnée'))],
    body: (f, c) => [['Parties', parties(c, 'le Prêteur', 'l’Emprunteur')], ['Prêt', [`Le Prêteur prête à l’Emprunteur la somme de ${$$(f.montant)}, versée le ${dFr(f.versement)}.`]],
      ['Intérêts', [f.interets === 'Avec intérêts' && f.taux ? `Le prêt porte intérêts : ${f.taux}.` : 'Le prêt est consenti sans intérêt.']], ['Remboursement', bullets(f.echeancier)],
      ['Défaut de paiement', ['Une échéance impayée après mise en demeure restée sans effet pendant 48 heures rend immédiatement exigible la totalité des sommes restant dues.', ...(f.garantie ? [`Garantie : ${f.garantie}.`] : [])]], LITIGES] },
  { key: 'procuration', individual: true, selfLabel: () => 'LE MANDANT', family: 'particuliers', service: 'Procuration', title: 'Procuration', party: TIERS('LE MANDATAIRE', 'Le mandataire'),
    fields: [TA('objet', 'Pouvoirs donnés (un par ligne)'), T('duree', 'Durée'), opt(TA('limites', 'Limites (un par ligne)'))],
    body: (f, c) => [['Parties', parties(c, 'le Mandant', 'le Mandataire')], ['Pouvoirs', ['Le Mandant donne pouvoir au Mandataire, qui l’accepte, d’agir en son nom pour :', ...bullets(f.objet)]],
      ...(f.limites ? [['Limites', bullets(f.limites)]] : []), ['Durée', [`La procuration est donnée pour ${f.duree}. Le Mandant peut la révoquer à tout moment par écrit. Le Mandataire rend compte de ses actes.`]]] },
  { key: 'depot_garde', individual: true, selfLabel: () => 'LE DÉPOSANT', family: 'particuliers', service: 'Contrat de dépôt et de garde', title: 'Contrat de dépôt', party: TIERS('LE DÉPOSITAIRE', 'Le dépositaire'),
    fields: [TA('bien', 'Bien confié (description)'), opt(M('valeur', 'Valeur déclarée ($)')), D('debut', 'Début'), T('fin', 'Fin du dépôt'), opt(M('prix', 'Prix de la garde ($)'))],
    body: (f, c) => [['Parties', parties(c, 'le Déposant', 'le Dépositaire')], ['Bien confié', [...bullets(f.bien), ...(Number(f.valeur) > 0 ? [`Valeur déclarée : ${$$(f.valeur)}.`] : [])]],
      ['Garde', [`Le Dépositaire garde le bien du ${dFr(f.debut)} jusqu’à : ${f.fin}. Il ne l’utilise pas et le restitue à première demande, dans l’état où il l’a reçu.`, Number(f.prix) > 0 ? `La garde est rémunérée ${$$(f.prix)}.` : 'La garde est gratuite.']], LITIGES] },
  { key: 'attestation_honneur', individual: true, selfLabel: () => 'LE DÉCLARANT', family: 'particuliers', service: 'Attestation sur l\'honneur', title: 'Attestation sur l’honneur', party: null,
    fields: [TA('declaration', 'Ce que vous attestez'), D('date', 'Fait le'), opt(T('lieu', 'Fait à'))],
    body: (f, c) => [['Déclaration', [`Je soussigné(e) ${ent(c)}, atteste sur l’honneur :`, ...bullets(f.declaration)]],
      ['Engagement', [`Fait${f.lieu ? ` à ${f.lieu}` : ''} le ${dFr(f.date)}, pour servir et valoir ce que de droit. Je sais qu’une fausse attestation engage ma responsabilité.`]]] },
  { key: 'mise_en_demeure', individual: true, selfLabel: () => 'L’EXPÉDITEUR', family: 'particuliers', service: 'Mise en demeure (courrier)', title: 'Mise en demeure', party: { ...TIERS('LE DESTINATAIRE', 'Le destinataire'), ack: true },
    fields: [TA('faits', 'Les faits (un par ligne)'), TA('demande', 'Ce que vous exigez'), S('delai', 'Délai accordé', ['24 heures', '48 heures', '72 heures', '7 jours']), D('date', 'Date')],
    body: (f, c) => [['Expéditeur et destinataire', [`De ${ent(c)}, à ${tiers(c)}.`]], ['Faits', bullets(f.faits)],
      ['Mise en demeure', [`Je vous mets en demeure, dans un délai de ${f.delai} à compter du ${dFr(f.date)}, de : ${f.demande}`]], ['À défaut', ['Sans réponse satisfaisante dans ce délai, je saisirai la juridiction compétente, avec l’assistance du cabinet Dominion Law Firm.']]] },

  // Sur mesure : tout autre contrat ou document, relu et validé par un avocat
  { key: 'contrat_sur_mesure', individual: true, selfLabel: () => 'PREMIÈRE PARTIE', family: 'sur_mesure', service: 'Contrat sur mesure', title: 'Contrat sur mesure', titleOf: f => f?.titre || null, party: TIERS('L’AUTRE PARTIE', 'L’autre partie'),
    fields: [T('titre', 'Titre du contrat', { placeholder: 'Ex. : Contrat de coaching sportif' }), TA('objet', 'Objet du contrat'), TA('articles', 'Articles', { placeholder: ARTICLES_HELP, maxLength: 8000 }), opt(M('prix', 'Prix ($)')), opt(T('duree', 'Durée'))],
    body: (f, c) => [['Parties', parties(c, c.individual ? 'la Première partie' : 'l’Entreprise', 'l’Autre partie')], ['Objet', [f.objet]], ...freeArticles(f.articles),
      ...(Number(f.prix) > 0 || f.duree ? [['Prix et durée', [...(Number(f.prix) > 0 ? [`Prix convenu : ${$$(f.prix)}.`] : []), ...(f.duree ? [`Durée : ${f.duree}.`] : [])]]] : []), LITIGES] },
  { key: 'document_sur_mesure', individual: true, selfLabel: () => 'L’AUTEUR', family: 'sur_mesure', service: 'Document sur mesure', title: 'Document sur mesure', titleOf: f => f?.titre || null, party: { kind: 'tiers', label: 'LE DESTINATAIRE', who: 'Le destinataire', countersign: false },
    fields: [T('titre', 'Titre du document', { placeholder: 'Ex. : Lettre de réclamation, attestation, courrier officiel' }), TA('contenu', 'Contenu', { placeholder: ARTICLES_HELP, maxLength: 8000 })],
    body: (f, c) => [['Auteur et destinataire', [`De ${ent(c)}, à ${tiers(c)}.`]], ...freeArticles(f.contenu, 'Contenu')] }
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
  { key: 'reglement_interieur', family: 'rh', service: 'Règlement intérieur d\'entreprise', title: 'Règlement intérieur', party: NONE,
    // Contenu complet : hygiène et sécurité, discipline, sanctions, droits de la défense, harcèlement — adapté aux activités de l'entreprise
    fields: [D('effet', 'Date d’entrée en vigueur'), TA('horaires', 'Horaires de service', { required: false, placeholder: 'Laissé vide : repris du profil de l’entreprise, ou règle générale' }),
      TA('tenue', 'Tenue de travail', { required: false, placeholder: 'Laissé vide : repris du profil de l’entreprise, ou règle générale' }),
      TA('interdits', 'Interdictions propres à l’entreprise (une par ligne)', { required: false, placeholder: 'Celles de son activité sont ajoutées automatiquement' }),
      opt(N('map_max', 'Durée maximale d’une mise à pied disciplinaire (jours, 3 si vide)', { min: 1, max: 14, value: 3 })),
      TA('sanctions', 'Échelle des sanctions (une par ligne, de la moins grave à la plus grave)', { required: false, placeholder: 'Laissé vide : observation, avertissement, mise à pied, rétrogradation, licenciement pour faute, pour faute grave' }),
      opt(TA('specifiques', 'Règles complémentaires (une par ligne)'))],
    body: (f, c) => { const P = c.company_profile || {}; return reglementBody(f, c, sectorsOf(c), reglementSections(P, c.company), P, dFr); } },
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
    titleOf: f => f?.version === 'Statuts mis à jour' ? 'Statuts mis à jour' : 'Statuts de société',
    fields: [S('version', 'Version', ['Statuts constitutifs', 'Statuts mis à jour'], { value: 'Statuts constitutifs', legacy: 'Statuts constitutifs' }), opt(D('maj', 'Date de la décision qui les modifie (si mise à jour)')),
      T('denomination', 'Dénomination'), TA('objet', 'Objet social'), T('siege', 'Siège'), M('capital', 'Capital ($)'), TA('actionnaires', 'Actionnaires et parts (un par ligne)'), T('dirigeant', 'Dirigeant'),
      opt(TA('decisions', 'Règles de décision des associés'))],
    check: f => f.version === 'Statuts mis à jour' && !f.maj ? 'Indiquez la date de l’assemblée (ou de la décision) qui modifie les statuts.' : null,
    body: (f, c) => [...(f.version === 'Statuts mis à jour' ? [['Mise à jour', [`Statuts mis à jour à la suite de la décision des associés du ${dFr(f.maj)}. Ils remplacent la version précédente.`]]] : []),
      ['Forme et dénomination', [`Il est constitué une société dénommée « ${f.denomination} », dont le siège est fixé à ${f.siege}.`]], ['Objet', [f.objet]],
      ['Capital', [`Le capital est fixé à ${$$(f.capital)}, réparti comme suit :`, ...bullets(f.actionnaires)]], ['Direction', [`La société est dirigée par ${f.dirigeant}, qui la représente à l’égard des tiers.`]],
      ['Décisions des associés', [f.decisions || 'Les décisions de gestion courante (comptes, nominations) sont prises en assemblée générale ordinaire à la majorité des parts. Toute modification des présents statuts (objet, capital, siège, dénomination) est décidée en assemblée générale extraordinaire à la majorité des deux tiers des parts.']],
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
    titleOf: f => f?.nature === AG_UNIQUE ? 'Procès-verbal des décisions de l’associé unique' : f?.nature ? `Procès-verbal d’${f.nature.replace(/ \(.*\)$/, '').replace(/^A/, 'a')}` : 'Procès-verbal d’assemblée générale',
    fields: [S('nature', 'Nature de la décision', [...AG_NATURES, AG_UNIQUE], { value: AG_NATURES[1], legacy: null, hint: 'Ordinaire : comptes, nominations, gestion courante. Extraordinaire : toute modification des statuts (objet social, capital, siège, dénomination).' }),
      D('date', 'Date'), opt(T('heure', 'Heure', { placeholder: 'Ex. : 20 h 00' })), T('lieu', 'Lieu'), opt(T('president', 'Président de séance (si différent du signataire)')),
      TA('presents', 'Présents ou représentés (associés et parts détenues)'), opt(T('quorum', 'Quorum', { placeholder: 'Ex. : 100 % des parts présentes ou représentées' })),
      TA('resolutions', 'Résolutions (une par ligne)'), S('vote', 'Vote', VOTES, { legacy: null })],
    body: (f, c) => {
      const unique = f.nature === AG_UNIQUE, pres = f.president || c.employer_name, res = lines(f.resolutions);
      return [['Réunion', unique
        ? [`Le ${dFr(f.date)}${f.heure ? ` à ${f.heure}` : ''}, à ${f.lieu}, l’associé unique de ${c.company}, ${f.presents}, a pris les décisions suivantes.`]
        : [`Le ${dFr(f.date)}${f.heure ? ` à ${f.heure}` : ''}, les associés de ${c.company} se sont réunis en ${(f.nature || 'assemblée générale').replace(/^A/, 'a')}, à ${f.lieu}, sous la présidence de ${pres}.`,
          `Présents ou représentés : ${f.presents}.`, ...(f.quorum ? [`Quorum : ${f.quorum}. L’assemblée peut valablement délibérer.`] : [])]],
        ['Résolutions', res.flatMap((r, i) => [`${ORD(i)} ${unique ? 'décision' : 'résolution'} — ${r.replace(/^(première|deuxième|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième)\s+(résolution|décision)\s*[:—-]\s*/i, '')}`,
          ...(unique ? ['Décision prise par l’associé unique.'] : f.vote ? [`Cette résolution est adoptée ${f.vote.toLowerCase()}.`] : [])])],
        ['Clôture', [unique ? 'Le présent procès-verbal est signé par l’associé unique et conservé avec les statuts.' : 'L’ordre du jour étant épuisé, la séance est levée. Le présent procès-verbal est signé par le président de séance et conservé avec les statuts.']]];
    } },
  { key: 'pv_ca', family: 'societe', service: 'Procès-verbal de conseil d\'administration', title: 'Procès-verbal de conseil d’administration', party: NONE,
    fields: [D('date', 'Date du conseil'), opt(T('lieu', 'Lieu')), TA('presents', 'Administrateurs présents'), TA('decisions', 'Décisions (une par ligne)'), S('vote', 'Vote', VOTES, { legacy: null })],
    body: (f, c) => [['Réunion', [`Le conseil d’administration de ${c.company} s’est réuni le ${dFr(f.date)}${f.lieu ? ` à ${f.lieu}` : ''}, sous la présidence de ${c.employer_name}.`, `Présents : ${f.presents}.`]],
      ['Décisions', lines(f.decisions).flatMap((r, i) => [`${ORD(i)} décision — ${r}`, ...(f.vote ? [`Adoptée ${f.vote.toLowerCase()}.`] : [])])], ['Clôture', ['La séance est levée après épuisement de l’ordre du jour.']]] },
  { key: 'convocation_ag', family: 'societe', service: 'Convocation d\'assemblée générale', title: 'Convocation d’assemblée générale', party: NONE,
    titleOf: f => f?.nature ? `Convocation à l’${f.nature.replace(/ \(.*\)$/, '').replace(/^A/, 'a')}` : 'Convocation d’assemblée générale',
    fields: [S('nature', 'Nature de l’assemblée', AG_NATURES, { value: AG_NATURES[1], legacy: null }), D('date', 'Date'), T('heure', 'Heure'), T('lieu', 'Lieu'), TA('ordre', 'Ordre du jour (un point par ligne)'),
      opt(TA('documents', 'Documents mis à disposition des associés'))],
    body: (f, c) => [['Convocation', [`Les associés de ${c.company} sont convoqués en ${(f.nature || 'assemblée générale').replace(/^A/, 'a')} le ${dFr(f.date)} à ${f.heure}, à : ${f.lieu}.`]], ['Ordre du jour', bullets(f.ordre)],
      ...(f.documents ? [['Documents', ['Les documents suivants sont tenus à la disposition des associés avant l’assemblée :', ...bullets(f.documents)]]] : []),
      ['Participation', ['Chaque associé peut se faire représenter par un autre associé muni d’un pouvoir écrit.', 'Un associé empêché peut transmettre son vote par écrit au président avant la séance.']]] },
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
  ...IMMO_DOCS,
  ...EXTRA_DOCS
];

// ── Documents du cabinet lui-même (hors catalogue des clients) : convention entre Dominion Law Firm et une entreprise cliente.
// Le cabinet signe en premier (champ « employer »), l'entreprise ensuite (champ « employee ») ; sa signature rend la convention définitive.
const CLIENT = { kind: 'client', label: 'POUR L’ENTREPRISE CLIENTE', who: 'L’entreprise cliente', countersign: true };
const PAY_WHEN = ['Chaque semaine, à la date anniversaire de la convention', 'En une fois, à la signature', 'À chaque prestation réalisée'];
const NATURES_MISSION = ['Conseil et consultation juridique', 'Assistance lors des auditions et de la garde à vue', 'Représentation devant la juridiction', 'Démarches auprès des autorités (restitution, plainte, recours)', 'Négociation avec la partie adverse', 'Rédaction des actes et courriers de la procédure'];
const PAY_P = ['À la signature de la convention', 'À la fin de la mission', 'Moitié à la signature, solde à la fin de la mission'];
const JURIDICTIONS = ['Cour de District', 'Cour Suprême', 'Department of Justice (DOJ)', 'Autre juridiction', 'Aucune (phase amiable ou administrative)'];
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
          : ['Prestations confiées au Cabinet', [...P.map(p => `• ${p.name}${p.price != null ? ` — ${$$(p.price)}${p.unit ? ` ${p.unit}` : ''}${p.qty ? ` × ${p.qty} = ${$$(p.price * p.qty)}` : ''}` : p.qty > 1 ? ` (× ${p.qty})` : ''}${p.detail ? ` : ${p.detail}` : ''}`),
          ...(f.autres ? bullets(f.autres) : []),
          'Toute prestation non listée ci-dessus fait l’objet d’un accord écrit préalable, au tarif en vigueur du Cabinet.']],
        ['Honoraires et paiement', [
          f.forfait ? `En contrepartie, le Client verse au Cabinet un forfait de ${$$(f.forfait)} par semaine, couvrant ${f.mission === 'generale' ? 'la mission de l’article 3, hors exclusions' : 'l’ensemble des prestations de l’article 3'}, soit ${$$(f.forfait * weeks)} pour la durée de la convention.`
            : f.mission === 'generale' ? 'Les honoraires de la mission sont fixés d’un commun accord, par écrit, avant chaque intervention.'
            : f.a_lacte ? `Les honoraires correspondent au tarif de chaque acte multiplié par le nombre d’actes prévus à l’article 3, soit ${$$(P.reduce((t, p) => t + (p.price || 0) * (p.qty || 1), 0))} au total. Un acte non réalisé n’est pas dû.`
            : 'Chaque prestation est facturée au tarif indiqué à l’article 3.',
          `Modalités de paiement : ${String(f.paiement || PAY_WHEN[0]).replace(/^./, x => x.toLowerCase())}. Chaque paiement donne lieu à une facture inscrite au registre des deux parties (CGI, art. 220-3).`,
          'Toute somme non réglée à son échéance suspend les prestations du Cabinet jusqu’au paiement, après un rappel écrit resté sans effet pendant 48 heures.']],
        ['Durée', f.a_lacte ? [`La convention prend effet le ${dFr(f.debut)}. Elle porte sur les actes énumérés à l’article 3 et prend fin lorsqu’ils ont été réalisés et réglés, sans renouvellement.`,
          'Tout acte supplémentaire fait l’objet d’un avenant ou d’une nouvelle convention signée par les parties.']
          : [`La convention prend effet le ${dFr(f.debut)} pour une durée de ${weeks} semaine${weeks > 1 ? 's' : ''}.`,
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
  ,
  // Convention avec un client particulier : identité, mission précise, honoraires et avance (solde restitué), secret,
  // obligation de moyens, fin du mandat, et intervention urgente avant signature. Références : Code de déontologie du
  // Barreau (LégiFrat), art. DEONTO-I-3 (secret), DEONTO-II-1 (diligence, urgence), DEONTO-II-6 (fin du mandat, restitution).
  { key: 'convention_particulier', family: 'cabinet', kicker: 'Convention d’honoraires', cabinetFirst: true, title: 'Convention d’honoraires et mandat de représentation', service: null,
    party: { kind: 'client', label: 'LE CLIENT', who: 'Le client', countersign: true },
    natures: NATURES_MISSION, jurisdictions: JURIDICTIONS, payWhen: PAY_P,
    body: (f, c) => {
      const p = c.party || {};
      const natures = (Array.isArray(f.natures) ? f.natures : Object.values(f.natures || {})).filter(Boolean);
      const jur = f.juridiction === 'Autre juridiction' ? f.juridiction_autre || 'la juridiction compétente' : f.juridiction || null;
      const avance = Number(f.avance) || 0, hon = Number(f.honoraires) || 0;
      return [
        ['Parties', ['Entre les soussignés :',
          `Le cabinet Dominion Law Firm - Avocat & Conseil, situé ${c.cabinet_address || 'Eclipse Boulevard, angle Spanish Avenue, Los Santos'}, représenté par ${c.employer_name}${c.employer_title ? `, ${c.employer_title}` : ''}, ci-après « le Cabinet »,`,
          `Et ${p.name || '[nom du client]'}${f.naissance ? `, né(e) le ${dFr(f.naissance)}${f.lieu_naissance ? ` à ${f.lieu_naissance}` : ''}` : ''}${f.adresse ? `, demeurant ${f.adresse}` : ''}${f.telephone ? `, joignable au ${f.telephone}` : ''}, agissant en son nom propre, ci-après « le Client ».`]],
        ['Objet de la mission', [
          `Le Client confie au Cabinet, qui l’accepte, la défense de ses intérêts dans l’affaire suivante : ${f.objet || '[objet de l’affaire]'}.`,
          ...(f.dossier ? [`Dossier du Cabinet : ${f.dossier}.`] : []),
          ...(jur ? [`Juridiction ou autorité concernée : ${jur}.`] : []),
          ...(f.adverse ? [`Partie adverse ou autorité en cause : ${f.adverse}.`] : []),
          ...(natures.length ? ['La mission comprend :', ...natures.map(n => `• ${n}`)] : []),
          'Toute autre affaire, tout recours contre la décision rendue ou toute procédure distincte fait l’objet d’un accord écrit complémentaire.']],
        ['Mandat de représentation', [
          'Le Client donne mandat au Cabinet de le représenter et de l’assister pour les besoins de la mission : accomplir en son nom les démarches utiles, échanger avec les autorités, les juridictions et la partie adverse, et présenter sa défense.',
          'Le Cabinet n’accepte aucune transaction, aucun désistement et ne reconnaît aucun fait au nom du Client sans son accord préalable et exprès.',
          ...(f.avocat ? [`${f.avocat} est l’avocat en charge du dossier. Le Cabinet peut faire intervenir un autre de ses avocats, qui est tenu aux mêmes obligations.`] : [])]],
        ['Honoraires', [
          hon ? `Les honoraires du Cabinet pour la mission sont fixés à ${$$(hon)}${f.honoraires_detail ? ` (${f.honoraires_detail})` : ''}.` : 'Les honoraires sont fixés d’un commun accord, par écrit, avant chaque diligence.',
          ...(hon ? [`Ils sont payables ${String(f.paiement || PAY_P[0]).replace(/^./, x => x.toLowerCase())}${avance ? ', déduction faite de l’avance prévue à l’article 5' : ''}.`] : []),
          'Ne sont pas compris dans les honoraires : les amendes, cautions, frais de justice et autres sommes dues à l’État ou à des tiers, qui restent à la charge du Client.',
          `Chaque paiement donne lieu à un reçu et est inscrit au registre du Cabinet (CGI, art. 220-3).`]],
        ['Avance sur honoraires', avance ? [
          `À la signature, le Client verse au Cabinet une avance de ${$$(avance)}, à valoir sur les honoraires.`,
          'Le Cabinet tient le compte des diligences accomplies et le communique au Client à sa demande.',
          'À la fin de la mission, quelle qu’en soit la cause, la part de l’avance qui ne correspond à aucune diligence accomplie est restituée au Client dans un délai de 72 heures, avec le relevé détaillé des sommes retenues (Code de déontologie du Barreau, art. DEONTO-II-6, § 6.4).']
          : ['Aucune avance n’est demandée au Client. Les honoraires sont réglés selon les modalités de l’article 4.']],
        ['Secret professionnel', [
          'Le Cabinet est le confident du Client. Le secret professionnel couvre, en toute matière et sur tout support, les consultations, les correspondances, les pièces du dossier et les sommes reçues. Il est général, absolu et illimité dans le temps (Code de déontologie du Barreau, art. DEONTO-I-3).',
          'Le Cabinet veille à ce que toute personne qui travaille avec lui sur le dossier respecte ce secret. Il ne communique aucune information à un tiers sans l’accord du Client, sauf dans les cas prévus par la loi.']],
        ['Absence de garantie de résultat', [
          'Le Cabinet met en œuvre toute sa compétence et sa diligence au service du Client (Code de déontologie du Barreau, art. DEONTO-II-1). Il est tenu d’une obligation de moyens : il ne peut garantir l’issue de l’affaire, qui dépend notamment de l’appréciation des autorités et des juridictions.',
          'Les honoraires restent dus quelle que soit l’issue de l’affaire.']],
        ['Obligations du Client', ['Le Client transmet au Cabinet des informations exactes et complètes et les pièces utiles, dans les délais demandés. Il l’informe sans délai de tout fait nouveau, de toute convocation et de tout changement de coordonnées.']],
        ['Fin du mandat', [
          'Le Client peut mettre fin au mandat à tout moment, par écrit.',
          'Le Cabinet peut également y mettre fin par écrit, notamment si le Client persiste dans un comportement illicite ou rend la mission déraisonnablement difficile. Il prévient alors le Client en temps utile et prend les mesures raisonnables pour ne pas compromettre ses droits, en particulier à l’approche d’une échéance ou d’une audience (Code de déontologie du Barreau, art. DEONTO-II-6, §§ 6.2 et 6.3).',
          'Dans tous les cas, les diligences accomplies jusqu’à la fin du mandat restent dues, le solde non utilisé de l’avance est restitué comme prévu à l’article 5, et le Cabinet remet dans un délai raisonnable au Client, ou à l’avocat qui lui succède, les pièces nécessaires à la poursuite de la défense (art. DEONTO-II-6, § 6.4).']],
        ['Intervention urgente', [
          'Lorsque l’urgence l’exige (garde à vue, audition, saisie, audience imminente) et que la présente convention n’a pu être signée au préalable, le Cabinet peut intervenir sur l’accord, même verbal, du Client. La convention s’applique alors à ces premières diligences dès sa signature.',
          ...(f.urgence ? [`Le Cabinet est intervenu en urgence avant la signature, le ${dFr(f.urgence_date)}${f.urgence_detail ? ` : ${f.urgence_detail}` : ''}. Le Client approuve ces diligences, qui sont rémunérées selon l’article 4.`] : []),
          'Si le Client refuse ensuite de signer la convention, les diligences urgentes déjà accomplies restent dues au tarif en vigueur du Cabinet.']],
        ...(f.particulieres ? [['Clauses particulières', bullets(f.particulieres)]] : []),
        LITIGES];
    } }
];
export const DOC_BY_KEY = Object.fromEntries([...DOCS, ...CABINET_DOCS].map(d => [d.key, d]));
// Clauses réservées à la formule Premium (3 semaines), selon la famille
export const PREMIUM_CLAUSES = {
  travail: [P_RH, P_CONF, P_REF], rh: [P_RH, P_CONF, P_REF], rupture: [P_CONF, P_MED, P_REF],
  commercial: [P_CONF, P_PEN, P_RES, P_MED, P_ARCH, P_REF], societe: [P_CONF, P_MED, P_ARCH, P_REF],
  immobilier: [P_PEN, P_MED, P_CONF, P_ARCH, P_REF],
  particuliers: [P_PEN, P_MED, P_CONF, P_ARCH, P_REF], sur_mesure: [P_CONF, P_PEN, P_RES, P_MED, P_ARCH, P_REF]
};
export const DOC_KEYS = DOCS.map(d => d.key);
