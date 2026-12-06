// Registre des entreprises clientes : nom, secteur d'activité, activité précise, adresse, représentants autorisés.
import { all, get, insert, now } from './store.mjs';
import { SECTOR_BY_KEY } from '../shared/sectors.mjs';
import { fail } from './http.mjs';
import { draftRights } from './payments.mjs';

const asList = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === 'object' ? Object.values(v) : [];
export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fix = c => c && { ...c, rep_ids: asList(c.rep_ids).map(Number) };

// Le cabinet lui-même en tête de liste, puis l'ordre alphabétique
export const listCompanies = async () => (await all('companies')).map(fix).sort((a, b) => (b.internal ? 1 : 0) - (a.internal ? 1 : 0) || String(a.name).localeCompare(String(b.name), 'fr'));
export const getCompany = async id => fix(await get('companies', id));
export const findCompanyByName = async name => (await listCompanies()).find(c => norm(c.name) === norm(name)) || null;

// Entreprises pour lesquelles un utilisateur peut rédiger : l'équipe du cabinet voit tout, un client ses entreprises
export async function companiesOf(user) {
  const list = await listCompanies();
  // Le cabinet lui-même (interne) : réservé aux responsables et à la direction, qui rédigent les contrats de l'équipe
  const role = user.role ?? 0;
  return role >= 1 ? list.filter(c => !c.internal || role >= 2) : list.filter(c => c.rep_ids.includes(user.id) && !c.internal);
}
export const canDraftOnSite = user => draftRights(user).access;

// Un membre du cabinet (avocat, responsable, direction) n'est jamais représentant d'une entreprise cliente :
// il rédige pour elle, et ce sont ses représentants qui signent.
export const isStaffUser = u => Math.max(Number(u?.site_role) || 0, Number(u?.discord_role) || 0, Number(u?.role) || 0) >= 1;
export async function dropStaffReps(data, internal = false) {
  if (internal || !data.rep_ids?.length) return { data, dropped: [] };
  const users = await all('users'), U = new Map(users.map(u => [u.id, u]));
  const dropped = data.rep_ids.filter(id => isStaffUser(U.get(id)));
  return { data: { ...data, rep_ids: data.rep_ids.filter(id => !dropped.includes(id)) }, dropped: dropped.map(id => U.get(id)?.rp_name || U.get(id)?.global_name || U.get(id)?.username || `#${id}`) };
}

// Représentants ajoutés par leur identifiant Discord, même avant leur première connexion : un compte d'attente est créé,
// et la connexion Discord le reprend tel quel (même identifiant), entreprise comprise.
export async function resolveNewReps(b) {
  const list = (Array.isArray(b.rep_new) ? b.rep_new : []).slice(0, 10);
  if (!list.length) return b;
  const users = await all('users'), ids = [];
  for (const r of list) {
    const did = String(r?.discord_id || '').trim();
    if (!/^\d{15,22}$/.test(did)) fail(400, `Identifiant Discord invalide : « ${did} » (15 à 22 chiffres).`);
    const name = String(r?.name || '').trim().slice(0, 60) || null;
    let u = users.find(x => String(x.discord_id) === did);
    if (!u) { u = await insert('users', { discord_id: did, username: null, rp_name: name, source: 'invite', invited_at: now() }); users.push(u); }
    ids.push(u.id);
  }
  return { ...b, rep_ids: [...(Array.isArray(b.rep_ids) ? b.rep_ids : []), ...ids] };
}

// Identifiant Discord d'une personne retrouvé par son nom (nom RP sur le site ou pseudo sur le serveur) : seulement si un seul compte correspond
export async function discordIdByName(...names) {
  const wanted = new Set(names.filter(Boolean).map(norm).filter(n => n.length >= 3));
  if (!wanted.size) return null;
  const hits = (await all('users')).filter(u => !u.disabled && /^\d{15,22}$/.test(String(u.discord_id || '')) && [u.rp_name, u.global_name, u.username].some(n => n && wanted.has(norm(n))));
  const ids = [...new Set(hits.map(u => String(u.discord_id)))];
  return ids.length === 1 ? ids[0] : null;
}

export function cleanCompany(b, existing = []) {
  const name = String(b.name || '').trim();
  if (name.length < 2 || name.length > 80) fail(400, 'Nom de l’entreprise : 2 à 80 caractères.');
  if (existing.some(c => norm(c.name) === norm(name))) fail(409, `Une entreprise « ${name} » existe déjà.`);
  if (!SECTOR_BY_KEY[b.sector]) fail(400, 'Choisissez un secteur d’activité.');
  const activity = String(b.activity || '').trim().slice(0, 140);
  if (b.sector === 'autre' && activity.length < 3) fail(400, 'Pour « Autre activité », précisez l’activité exacte.');
  // Activités secondaires (ex. un casino qui fait aussi restaurant) : leurs obligations s'ajoutent aux contrats
  const sectors_extra = [...new Set((Array.isArray(b.sectors_extra) ? b.sectors_extra : []).filter(k => SECTOR_BY_KEY[k] && k !== b.sector && k !== 'autre'))].slice(0, 3);
  const rep_ids = [...new Set((Array.isArray(b.rep_ids) ? b.rep_ids : []).map(Number).filter(Number.isInteger))].slice(0, 20);
  const channel = String(b.channel_id ?? '').trim();
  if (channel && !/^\d{15,22}$/.test(channel)) fail(400, 'Salon Discord : collez l’identifiant du salon (15 à 22 chiffres), ou laissez vide.');
  return { name, sector: b.sector, sectors_extra, activity: activity || null, address: String(b.address || '').trim().slice(0, 160) || null, rep_ids, ...(b.channel_id !== undefined ? { channel_id: channel || null } : {}) };
}
