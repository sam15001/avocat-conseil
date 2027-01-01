import { rtdb } from './store.mjs';

const env = (k, d = '') => process.env[k] ?? d;

export const DISCORD_API = () => env('DISCORD_API_BASE', 'https://discord.com/api/v10');
export const DISCORD_AUTHORIZE = () => env('DISCORD_AUTHORIZE_URL', 'https://discord.com/oauth2/authorize');
export const SITE_URL = () => env('SITE_URL', 'http://localhost:8888').replace(/\/$/, '');
export const IS_HTTPS = () => SITE_URL().startsWith('https://');

// Clés modifiables depuis Administration > Paramètres. La valeur en base prime sur l'environnement.
export const SETTING_KEYS = {
  channel_requests:     { env: 'DISCORD_CHANNEL_REQUESTS',     label: 'Salon des nouvelles demandes' },
  channel_appointments: { env: 'DISCORD_CHANNEL_APPOINTMENTS', label: 'Salon des rendez-vous' },
  channel_active:       { env: 'DISCORD_CHANNEL_ACTIVE',       label: 'Salon des dossiers en cours' },
  channel_closed:       { env: 'DISCORD_CHANNEL_CLOSED',       label: 'Salon des dossiers clôturés' },
  channel_admin:        { env: 'DISCORD_CHANNEL_ADMIN',        label: 'Salon des notifications administratives' },
  channel_welcome:      { env: 'DISCORD_CHANNEL_WELCOME',      label: 'Salon d’accueil des clients (message avec les liens du site)' },
  channel_actualites:   { env: 'DISCORD_CHANNEL_ACTUALITES',   label: 'Salon des actualités du site (retrouvé par son nom ou créé automatiquement si vide)' },
  channel_reviews:      { env: 'DISCORD_CHANNEL_REVIEWS',      label: 'Salon des avis clients (#avis)' },
  channel_convocations: { env: 'DISCORD_CHANNEL_CONVOCATIONS', label: 'Salon des convocations (#convocation) : un fil privé par convocation, visible du seul client convoqué et de son avocat' },
  channel_assistant:    { env: 'DISCORD_CHANNEL_ASSISTANT',    label: 'Salons de l’assistant (le bot répond aux messages « je veux un CDI », « un rendez-vous »… ; plusieurs identifiants séparés par des virgules)' },
  channel_doc_archives: { env: 'DISCORD_CHANNEL_DOC_ARCHIVES', label: 'Salon « Mes archives » (bouton : chaque patron voit en privé les documents de ses entreprises)' },
  channel_veille:       { env: 'DISCORD_CHANNEL_VEILLE',       label: 'Salon « Nouveautés du droit » (veille LégiFrat, ping des avocats ; à défaut : salon des demandes)' },
  channel_archives:     { env: 'DISCORD_CHANNEL_ARCHIVES',     label: 'Salon privé des archives des dossiers (#archives-dossiers)' },
  channel_bienvenue:    { env: 'DISCORD_CHANNEL_BIENVENUE',    label: 'Salon « Bienvenue » (bouton « Donner mon nom »)' },
  channel_tickets:      { env: 'DISCORD_CHANNEL_TICKETS',      label: 'Salon « Ouvrir un ticket » (créé par le bouton « Installer les tickets »)' },
  channel_tickets_log:  { env: 'DISCORD_CHANNEL_TICKETS_LOG',  label: 'Salon privé des archives des tickets (créé par le bouton « Installer les tickets »)' },
  category_tickets:     { env: 'DISCORD_CATEGORY_TICKETS',     label: 'Catégorie des tickets (créée automatiquement si vide)' },
  category_clients:     { env: 'DISCORD_CATEGORY_CLIENTS',     label: 'Catégorie des salons privés des clients particuliers (créée automatiquement si vide)' },
  category_companies:   { env: 'DISCORD_CATEGORY_COMPANIES',   label: 'Catégorie des salons privés des entreprises (créée automatiquement si vide)' },
  role_avocat:          { env: 'DISCORD_ROLE_AVOCAT',          label: 'Rôle Discord « Avocat »' },
  role_responsable:     { env: 'DISCORD_ROLE_RESPONSABLE',     label: 'Rôle Discord « Responsable juridique »' },
  role_direction:       { env: 'DISCORD_ROLE_DIRECTION',       label: 'Rôle Discord « Direction »' },
  role_citoyen:         { env: 'DISCORD_ROLE_CITOYEN',         label: 'Rôle Discord « Citoyen » (donné par le bouton « Donner mon nom » ; retrouvé par son nom si vide)' },
  role_client:          { env: 'DISCORD_ROLE_CLIENT',          label: 'Rôle Discord « Client » (compte créé sur le site)' },
  role_entreprise:      { env: 'DISCORD_ROLE_ENTREPRISE',      label: 'Rôle Discord « Entreprise » (compte créé sur le site)' }
};

let cache = null;
let cacheAt = 0;

export async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cacheAt < 15000) return cache;
  const out = {};
  for (const [k, def] of Object.entries(SETTING_KEYS)) out[k] = env(def.env).trim();
  try {
    const saved = (await rtdb.get('tables/settings')) || {};
    for (const [key, value] of Object.entries(saved)) {
      if (key in SETTING_KEYS && String(value || '').trim()) out[key] = String(value).trim();
    }
    out.doc_price_display = saved.doc_price_display;
  } catch (e) { console.error('[settings]', e.message); }
  cache = out; cacheAt = Date.now();
  out.doc_price_display = out.doc_price_display === 'mois' ? 'mois' : 'semaine';
  return out;
}

export function invalidateSettings() { cache = null; }

const ids = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);

// Rôle le plus élevé d'après la liste d'identifiants de rôles Discord d'un membre
// Membre affilié au site : badge Client ou Entreprise, ou équipe du cabinet
export const hasSiteBadge = (memberRoles = [], settings) =>
  ['role_client', 'role_entreprise', 'role_avocat', 'role_responsable', 'role_direction'].some(k => ids(settings[k]).some(id => memberRoles.includes(id)));
// Badges Discord du client : « Client » (particulier) et « Entreprise » (représentant d'une personne morale). Les deux sont cumulables.
export const badgesFromRoles = (memberRoles = [], settings) => ({
  client: ids(settings.role_client).some(id => memberRoles.includes(id)), entreprise: ids(settings.role_entreprise).some(id => memberRoles.includes(id)) });
export const badgesConfigured = settings => ids(settings.role_client).length + ids(settings.role_entreprise).length > 0;

export function roleFromDiscordRoles(memberRoles = [], settings) {
  const has = key => ids(settings[key]).some(id => memberRoles.includes(id));
  if (has('role_direction')) return 3;
  if (has('role_responsable')) return 2;
  if (has('role_avocat')) return 1;
  return 0;
}
