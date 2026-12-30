// Abonnements au service documentaire : ce que le client paie pour rédiger ses documents.
// Les prix viennent du catalogue des prestations (Administration › Prestations), jamais du navigateur.
// Deux formules :
//  • Standard — 1 semaine : le document de base, les clauses imposées par la loi et 3 clauses proposées au maximum ;
//  • Premium — 3 semaines : toutes les clauses (modifiables), clause libre, annexes et mention « Édition Premium ».
// Le prix d'une semaine est déduit du tarif du catalogue (mensuel ÷ 4, trimestriel ÷ 12, arrondi à 100 $) ; 3 semaines = 3 × 1 semaine.
import { DOCS, FAMILIES } from './documents.mjs';
import { weekOf } from './domains.mjs';

export const PERIODS = {
  semaine: { label: '1 semaine', tier: 'Standard', days: 7, weeks: 1, premium: false },
  '3semaines': { label: '3 semaines', tier: 'Premium', days: 21, weeks: 3, premium: true }
};
// Anciennes formules (paiements déjà enregistrés)
const LEGACY = { mois: { label: '1 mois', tier: 'Standard', days: 30 }, trimestre: { label: '1 trimestre', tier: 'Standard', days: 90 } };
export const periodInfo = k => PERIODS[k] || LEGACY[k] || null;

const WORK = [['CDI', 'Contrat à Durée Indéterminée (CDI)'], ['CDD', 'Contrat à Durée Déterminée (CDD)'], ['CTT', 'Contrat de Travail Temporaire (CTT)']];
export const OFFERS = [
  { key: 'acces', label: 'Accès au service de rédaction', short: 'Accès', service: 'Accès au service de rédaction', required: true },
  ...WORK.map(([key, service]) => ({ key, label: `Module ${service}`, short: key, service, family: 'travail' })),
  ...DOCS.map(d => ({ key: d.key, label: `Module ${d.service}`, short: d.title, service: d.service, family: d.family, individual: !!d.individual }))
];
// Packs : l'accès et tous les modèles des familles listées, en un seul prix à la semaine
const ALL_FAMS = [...new Set(OFFERS.filter(o => o.family).map(o => o.family))];
export const PACKS = [
  // Employeur et Commerce : volontairement partiels (sans ruptures, sans vie de la société), en Standard : c'est l'Intégral qu'on veut vendre
  { key: 'pack_employeur', label: 'Pack Employeur', short: 'Pack Employeur', service: 'Pack Employeur', families: ['travail', 'rh'],
    perk: 'Contrats de travail et RH (20 modèles), Standard. Sans les licenciements ni la rupture conventionnelle.' },
  { key: 'pack_commerce', label: 'Pack Commerce', short: 'Pack Commerce', service: 'Pack Commerce', families: ['commercial'],
    perk: 'Contrats commerciaux et prestataires (28 modèles), Standard. Sans les statuts, cessions ni PV.' },
  { key: 'pack_integral', label: 'Pack Intégral', short: 'Pack Intégral', service: 'Pack Intégral', families: ALL_FAMS, best: true, premium: true, premiumDiscount: 0.05,
    perk: 'Recommandé · les 86 modèles, licenciements et société compris · clauses Premium dès la 1re semaine · 1 million les 2 semaines, 1.425.000 $ les 3 semaines · moins cher que Employeur + Commerce (649.800 $)' }
].sort((a, b) => (b.best ? 1 : 0) - (a.best ? 1 : 0)).map(p => ({ ...p, family: 'packs', pack: true, covers: OFFERS.filter(o => !o.required && p.families.includes(o.family)).map(o => o.key) }));
OFFERS.push(...PACKS);
export const OFFER_BY_KEY = Object.fromEntries(OFFERS.map(o => [o.key, o]));

// ── Grille des modèles de documents (une seule règle, utilisée partout) :
//   - l'entreprise rédige elle-même avec l'abonnement au modèle : 1 semaine = rédaction illimitée de ce modèle ;
//   - un particulier rédige lui-même : 1 acte = 1 semaine (Standard), 3 semaines (Premium) ;
//   - le cabinet rédige l'acte pour le client (sans abonnement, convention) : 2 semaines (Standard), 4 semaines (Premium).
export const CABINET_ACT_WEEKS = { standard: 2, premium: 4 };
// Seulement les modèles de documents : ni l'accès au service, ni les packs (abonnements à la semaine)
const MODEL_SERVICES = new Set(OFFERS.filter(o => o.family && !o.required && !/^pack_/.test(o.key) && !o.families).map(o => o.service));
export const isModelService = s => !!s && MODEL_SERVICES.has(s.name);
// Prix d'un acte rédigé par le cabinet pour ce modèle (null si ce n'est pas un modèle ou s'il n'a pas de prix)
export const cabinetActPrice = (s, tier = 'standard') => (isModelService(s) && weeklyPrice(s) != null ? weeklyPrice(s) * CABINET_ACT_WEEKS[tier === 'premium' ? 'premium' : 'standard'] : null);
export const MODULE_KEYS = OFFERS.filter(o => !o.required && !o.pack).map(o => o.key);
// Ce que couvre un panier : les packs incluent l'accès et leurs modèles ; seuls les éléments non couverts sont payés en plus
export function expandItems(items) {
  const packs = items.filter(k => OFFER_BY_KEY[k]?.pack), covered = new Set(packs.flatMap(k => OFFER_BY_KEY[k].covers));
  if (packs.length) covered.add('acces');
  const premium = new Set(packs.filter(k => OFFER_BY_KEY[k].premium).flatMap(k => [k, ...OFFER_BY_KEY[k].covers, 'acces']));
  return { packs, covered, premium, paid: items.filter(k => OFFER_BY_KEY[k]?.pack || !covered.has(k)), all: [...new Set([...items, ...covered])] };
}
// Actes qu'un particulier peut rédiger en son nom propre (immobilier, actes entre particuliers) : sans l'accès au service B2B
export const SOLO_KEYS = OFFERS.filter(o => o.individual).map(o => o.key);
export const OFFER_FAMILIES = { packs: 'Packs (accès compris, tout illimité)', ...FAMILIES };
export { FAMILIES };

// Prix d'une semaine d'après une prestation du catalogue { price, price_unit }
export function weeklyPrice(s) {
  return !s || s.price == null ? null : weekOf(s.price, s.price_unit);
}
// Particulier : chaque paiement validé donne droit à un acte par modèle (Standard = prix d'une semaine, Premium = 3 semaines)
export const SOLO_PERIODS = { semaine: { label: '1 acte', tier: 'Standard' }, '3semaines': { label: '1 acte', tier: 'Premium' } };
// Actes encore disponibles d'un particulier pour un modèle
export const credits = (user, key) => ({ std: Math.max(0, Number(user?.acts?.[key]?.std) || 0), prem: Math.max(0, Number(user?.acts?.[key]?.prem) || 0) });

// Prix d'une offre pour une formule, d'après le catalogue (liste de prestations { name, price, price_unit, active })
export function offerPrice(services, key, period) {
  const o = OFFER_BY_KEY[key], p = PERIODS[period];
  if (!o || !p) return null;
  const w = weeklyPrice(services.find(s => s.name === o.service && s.active !== false && s.price != null));
  if (w == null) return null;
  // Remise de fidélité sur la formule 3 semaines (Pack Intégral : 1.425.000 $ au lieu de 1.499.700 $)
  return p.weeks > 1 && o.premiumDiscount ? Math.round(w * p.weeks * (1 - o.premiumDiscount) / 1000) * 1000 : w * p.weeks;
}

// Montant d'un panier : packs + éléments qu'ils ne couvrent pas (null si un prix manque)
export function cartAmount(services, items, period) {
  const prices = expandItems(items).paid.map(k => offerPrice(services, k, period));
  return prices.some(p => p == null) ? null : prices.reduce((t, p) => t + p, 0);
}

// État d'un abonnement. Ancien format : date de fin ; nouveau : { until, premium_until }.
export function subState(v, now = Date.now()) {
  const until = typeof v === 'string' ? v : v?.until || null, pu = typeof v === 'object' && v ? v.premium_until || null : null;
  const t = until ? Date.parse(until) : 0, tp = pu ? Date.parse(pu) : 0;
  return { until, active: t > now, days_left: t > now ? Math.ceil((t - now) / 864e5) : 0, premium: tp > now, premium_until: tp > now ? pu : null };
}

// Prolonge un abonnement après un paiement validé (premium = clauses Premium même en 1 semaine : Pack Intégral)
export function extendSub(v, period, now = Date.now(), premium = false) {
  const s = subState(v, now), p = periodInfo(period), add = (p?.days || 0) * 864e5;
  const until = new Date(Math.max(now, Date.parse(s.until || 0) || 0) + add).toISOString();
  const premium_until = PERIODS[period]?.premium || premium ? new Date(Math.max(now, Date.parse(s.premium_until || 0) || 0) + add).toISOString() : s.premium_until;
  return premium_until ? { until, premium_until } : { until };
}

// Ce que chaque formule apporte (affiché au client)
export const TIER_FEATURES = {
  standard: ['Le document complet, conforme au secteur de votre entreprise', 'Les clauses imposées par la loi, ajoutées d’office', 'Jusqu’à 3 clauses proposées (texte du cabinet)', 'Signature en ligne et validation par un avocat'],
  premium: ['Tout le Standard', 'Toutes les clauses proposées, modifiables', 'Clause libre rédigée par vous', 'Clauses avancées : confidentialité, médiation, pénalités…', 'Annexe « Fiche de poste » sur les contrats de travail', 'Mention « Édition Premium » sur le document']
};
export const STANDARD_MAX_CLAUSES = 3;
