// Registre des entreprises clientes : nom, secteur d'activité, activité précise, adresse, représentants autorisés.
import { all, get } from './store.mjs';
import { SECTOR_BY_KEY } from '../shared/sectors.mjs';
import { fail } from './http.mjs';
import { draftRights } from './payments.mjs';

const asList = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === 'object' ? Object.values(v) : [];
export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fix = c => c && { ...c, rep_ids: asList(c.rep_ids).map(Number) };

export const listCompanies = async () => (await all('companies')).map(fix).sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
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

export function cleanCompany(b, existing = []) {
  const name = String(b.name || '').trim();
  if (name.length < 2 || name.length > 80) fail(400, 'Nom de l’entreprise : 2 à 80 caractères.');
  if (existing.some(c => norm(c.name) === norm(name))) fail(409, `Une entreprise « ${name} » existe déjà.`);
  if (!SECTOR_BY_KEY[b.sector]) fail(400, 'Choisissez un secteur d’activité.');
  const activity = String(b.activity || '').trim().slice(0, 140);
  if (b.sector === 'autre' && activity.length < 3) fail(400, 'Pour « Autre activité », précisez l’activité exacte.');
  const rep_ids = [...new Set((Array.isArray(b.rep_ids) ? b.rep_ids : []).map(Number).filter(Number.isInteger))].slice(0, 20);
  const channel = String(b.channel_id ?? '').trim();
  if (channel && !/^\d{15,22}$/.test(channel)) fail(400, 'Salon Discord : collez l’identifiant du salon (15 à 22 chiffres), ou laissez vide.');
  return { name, sector: b.sector, activity: activity || null, address: String(b.address || '').trim().slice(0, 160) || null, rep_ids, ...(b.channel_id !== undefined ? { channel_id: channel || null } : {}) };
}
