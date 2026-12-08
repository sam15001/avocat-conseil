// Archives documentaires : à qui « appartient » un document. Entreprise cliente (company_id) ou client particulier :
// auteur d'un acte en son nom propre, client d'une convention du cabinet, ou autre partie d'un acte sans entreprise.
// Les membres du cabinet ne sont jamais « propriétaires » d'une archive client.
import { all } from './store.mjs';
import { listCompanies, isStaffUser } from './companies.mjs';

const nameOf = u => u.rp_name || u.global_name || u.username || `Compte #${u.id}`;
export function personalOwner(c, U, byDiscord) {
  if (c.company_id) return null;
  const ok = id => { const u = U.get(Number(id)); return u && !isStaffUser(u) ? u : null; };
  return ok(c.client_user_id) || (c.individual ? ok(c.employer_user_id) : null) || ok(c.employee_user_id)
    || (c.employee_discord_id ? (u => u && !isStaffUser(u) ? u : null)(byDiscord.get(c.employee_discord_id)) : null);
}
// Groupes visibles : entreprises (c<id>) puis clients particuliers (p<id>). Cabinet : tout ; client : les siens.
export async function archiveGroups(user, contracts = null) {
  const [cos, users, docs] = await Promise.all([listCompanies(), all('users'), contracts ? Promise.resolve(contracts) : all('contracts')]);
  const U = new Map(users.map(u => [u.id, u])), byDiscord = new Map(users.filter(u => u.discord_id).map(u => [u.discord_id, u]));
  const staff = (user?.role ?? 0) >= 1;
  const companies = cos.filter(c => !c.internal && (staff || c.rep_ids.includes(user?.id)))
    .map(co => ({ key: `c${co.id}`, id: co.id, kind: 'entreprise', name: co.name, docs: docs.filter(c => c.company_id === co.id) }));
  const people = new Map();
  for (const c of docs) {
    const u = personalOwner(c, U, byDiscord);
    if (!u || (!staff && u.id !== user?.id)) continue;
    if (!people.has(u.id)) people.set(u.id, { key: `p${u.id}`, id: u.id, kind: 'particulier', name: staff ? nameOf(u) : 'Mes documents personnels', docs: [] });
    people.get(u.id).docs.push(c);
  }
  const persons = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return [...companies, ...persons];
}
