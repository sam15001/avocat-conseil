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
  { key: 'acces', label: 'Accès au service de rédaction', short: 'Accès', service: 'Accès au service de rédaction — formule mensuelle', required: true },
  ...WORK.map(([key, service]) => ({ key, label: `Module ${service}`, short: key, service, family: 'travail' })),
  ...DOCS.map(d => ({ key: d.key, label: `Module ${d.service}`, short: d.title, service: d.service, family: d.family, individual: !!d.individual }))
];
export const OFFER_BY_KEY = Object.fromEntries(OFFERS.map(o => [o.key, o]));
export const MODULE_KEYS = OFFERS.filter(o => !o.required).map(o => o.key);
// Actes qu'un particulier peut rédiger en son nom propre (immobilier, actes entre particuliers) : sans l'accès au service B2B
export const SOLO_KEYS = OFFERS.filter(o => o.individual).map(o => o.key);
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
  return w == null ? null : w * p.weeks;
}

// État d'un abonnement. Ancien format : date de fin ; nouveau : { until, premium_until }.
export function subState(v, now = Date.now()) {
  const until = typeof v === 'string' ? v : v?.until || null, pu = typeof v === 'object' && v ? v.premium_until || null : null;
  const t = until ? Date.parse(until) : 0, tp = pu ? Date.parse(pu) : 0;
  return { until, active: t > now, days_left: t > now ? Math.ceil((t - now) / 864e5) : 0, premium: tp > now, premium_until: tp > now ? pu : null };
}

// Prolonge un abonnement après un paiement validé
export function extendSub(v, period, now = Date.now()) {
  const s = subState(v, now), p = periodInfo(period), add = (p?.days || 0) * 864e5;
  const until = new Date(Math.max(now, Date.parse(s.until || 0) || 0) + add).toISOString();
  const premium_until = PERIODS[period]?.premium ? new Date(Math.max(now, Date.parse(s.premium_until || 0) || 0) + add).toISOString() : s.premium_until;
  return premium_until ? { until, premium_until } : { until };
}

// Ce que chaque formule apporte (affiché au client)
export const TIER_FEATURES = {
  standard: ['Le document complet, conforme au secteur de votre entreprise', 'Les clauses imposées par la loi, ajoutées d’office', 'Jusqu’à 3 clauses proposées (texte du cabinet)', 'Signature en ligne et validation par un avocat'],
  premium: ['Tout le Standard', 'Toutes les clauses proposées, modifiables', 'Clause libre rédigée par vous', 'Clauses avancées : confidentialité, médiation, pénalités…', 'Annexe « Fiche de poste » sur les contrats de travail', 'Mention « Édition Premium » sur le document']
};
export const STANDARD_MAX_CLAUSES = 3;
