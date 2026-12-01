// Abonnements au service documentaire : ce que le client paie pour rédiger ses contrats.
// Les prix viennent du catalogue des prestations (Administration › Prestations), jamais du navigateur.
// Conditions du cabinet : l'accès est obligatoire, chaque type de contrat est un module souscrit à part,
// trimestre = 3 × le prix mensuel (sauf l'accès, qui a son propre tarif trimestriel).

export const PERIODS = { mois: { label: '1 mois', days: 30, factor: 1 }, trimestre: { label: '1 trimestre', days: 90, factor: 3 } };

export const OFFERS = [
  { key: 'acces', label: 'Accès au service de rédaction', short: 'Accès', service: { mois: 'Accès au service de rédaction — formule mensuelle', trimestre: 'Accès au service de rédaction — formule trimestrielle' }, required: true },
  { key: 'CDI', label: 'Module Contrat à Durée Indéterminée (CDI)', short: 'CDI', service: 'Contrat à Durée Indéterminée (CDI)' },
  { key: 'CDD', label: 'Module Contrat à Durée Déterminée (CDD)', short: 'CDD', service: 'Contrat à Durée Déterminée (CDD)' },
  { key: 'CTT', label: 'Module Contrat de Travail Temporaire (CTT)', short: 'CTT', service: 'Contrat de Travail Temporaire (CTT)' }
];
export const OFFER_BY_KEY = Object.fromEntries(OFFERS.map(o => [o.key, o]));

// Prix d'une offre pour une période, d'après le catalogue (liste de prestations { name, price, active })
export function offerPrice(services, key, period) {
  const o = OFFER_BY_KEY[key], p = PERIODS[period];
  if (!o || !p) return null;
  const find = name => services.find(s => s.name === name && s.active !== false && s.price != null);
  if (typeof o.service === 'object') return find(o.service[period])?.price ?? null;
  const s = find(o.service);
  return s ? s.price * p.factor : null;
}

// État d'un abonnement : { until, active, days_left }
export function subState(until, now = Date.now()) {
  const t = until ? Date.parse(until) : 0;
  return { until: until || null, active: t > now, days_left: t > now ? Math.ceil((t - now) / 864e5) : 0 };
}
