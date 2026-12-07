// Fiches de renseignement : identité et coordonnées d'un client particulier, et fiche d'une entreprise cliente avec ses
// dirigeants (patron, co-patrons…) et leurs numéros. Le cabinet lit et met à jour toutes les fiches ; le client tient la
// sienne à jour, les représentants celle de leur entreprise. Les observations du cabinet ne sont jamais montrées au client.
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, update, now } from '../store.mjs';
import { getCompany } from '../companies.mjs';
import { companySectorLabel } from '../../shared/sectors.mjs';

const PHONE = /^[+\d][\d\s.\-()]{2,29}$/;
const phone = (v, label, optional = true) => {
  const p = str(v, label, { max: 30, optional }) || '';
  if (p && !PHONE.test(p)) fail(400, `${label} : numéro invalide (chiffres, espaces, points, tirets).`);
  return p;
};
const date = (v, label) => { const d = String(v || '').trim(); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(400, `${label} : date invalide.`); return d; };
const staff = user => (user?.role ?? 0) >= 1;
const who = u => u.rp_name || u.global_name || u.username || `#${u.id}`;
export const CONTACT_PREFS = ['Téléphone', 'Discord', 'Téléphone ou Discord'];
export const ROLES = ['Patron', 'Co-patron', 'Gérant', 'Directeur', 'Assistant de direction', 'Responsable', 'Autre'];

// Champs à remplir pour qu'une fiche soit complète
const CLIENT_REQ = [['last_name', 'Nom'], ['first_name', 'Prénom'], ['birth_date', 'Date de naissance'], ['phone', 'Téléphone'], ['address', 'Adresse']];
const completion = (f, req) => { const missing = req.filter(([k]) => !String(f[k] ?? '').trim()).map(([, l]) => l); return { percent: Math.round(100 * (req.length - missing.length) / req.length), missing }; };

// ── Client particulier
function clientView(u, withInternal) {
  const f = u.fiche || {};
  const [last, ...first] = String(u.rp_name || '').trim().split(/\s+/).reverse();
  const fiche = {
    last_name: f.last_name ?? (u.rp_name ? last : ''), first_name: f.first_name ?? (u.rp_name ? first.reverse().join(' ') : ''),
    birth_date: f.birth_date || '', birth_place: f.birth_place || '', nationality: f.nationality || '', address: f.address || '',
    profession: f.profession || '', employer: f.employer || '', phone: u.phone || '', phone2: f.phone2 || '',
    contact_pref: f.contact_pref || '', availability: f.availability || '', emergency: f.emergency || '',
    updated_at: f.updated_at || null, updated_by: f.updated_by || null
  };
  return { id: u.id, name: who(u), username: u.username || '', discord_id: u.discord_id || '', fiche, completion: completion(fiche, CLIENT_REQ),
    ...(withInternal ? { observations: u.fiche_internal || '' } : {}) };
}
async function clientFor(id, user) {
  const u = await get('users', id === 'me' ? user.id : int(id, 'id'));
  if (!u) fail(404, 'Compte introuvable.');
  if (u.id !== user.id && !staff(user)) fail(404, 'Fiche introuvable.');
  return u;
}
route('GET', '/api/fiches/client/:id', async ({ params, user }) => {
  const u = await clientFor(params.id, user);
  const cos = (await all('companies')).filter(c => !c.internal && Object.values(c.rep_ids || {}).map(Number).includes(u.id));
  return json({ client: { ...clientView(u, staff(user)), companies: cos.map(c => ({ id: c.id, name: c.name })) }, contact_prefs: CONTACT_PREFS });
}, { auth: 'user' });
route('PUT', '/api/fiches/client/:id', async ({ req, params, user }) => {
  const u = await clientFor(params.id, user);
  const b = await readJson(req, 20000);
  const fiche = {
    last_name: str(b.last_name, 'Nom', { max: 60, optional: true }) || '', first_name: str(b.first_name, 'Prénom', { max: 60, optional: true }) || '',
    birth_date: date(b.birth_date, 'Date de naissance'), birth_place: str(b.birth_place, 'Lieu de naissance', { max: 80, optional: true }) || '',
    nationality: str(b.nationality, 'Nationalité', { max: 60, optional: true }) || '', address: str(b.address, 'Adresse', { max: 160, optional: true }) || '',
    profession: str(b.profession, 'Profession', { max: 80, optional: true }) || '', employer: str(b.employer, 'Employeur', { max: 80, optional: true }) || '',
    phone2: phone(b.phone2, 'Second numéro'), contact_pref: CONTACT_PREFS.includes(b.contact_pref) ? b.contact_pref : '',
    availability: str(b.availability, 'Disponibilités', { max: 200, optional: true }) || '', emergency: str(b.emergency, 'Personne à prévenir', { max: 120, optional: true }) || '',
    updated_at: now(), updated_by: who(user)
  };
  const patch = { fiche, phone: phone(b.phone, 'Téléphone') || null };
  // Nom RP du compte : repris de la fiche s'il n'était pas renseigné
  if (!u.rp_name && fiche.first_name && fiche.last_name) patch.rp_name = `${fiche.first_name} ${fiche.last_name}`;
  if (staff(user) && b.observations !== undefined) patch.fiche_internal = str(b.observations, 'Observations', { max: 2000, optional: true }) || null;
  await update('users', u.id, patch);
  return json({ client: clientView(await get('users', u.id), staff(user)) });
}, { auth: 'user' });

// ── Entreprise
const COMPANY_REQ = [['phone', 'Téléphone de l’entreprise'], ['address', 'Adresse']];
async function companyFor(id, user) {
  const co = await getCompany(int(id, 'id'));
  if (!co || co.internal) fail(404, 'Entreprise introuvable.');
  if (!staff(user) && !co.rep_ids.includes(user.id)) fail(404, 'Fiche introuvable.');
  return co;
}
async function companyView(co, withInternal) {
  const users = new Map((await all('users')).map(u => [u.id, u]));
  const f = co.fiche || {};
  // Dirigeants : ceux de la fiche ; à défaut, les représentants enregistrés (nom et numéro de leur compte)
  const saved = Array.isArray(f.contacts) ? f.contacts : f.contacts ? Object.values(f.contacts) : [];
  const contacts = (saved.length ? saved : co.rep_ids.map((id, n) => ({ user_id: id, role: n === 0 ? 'Patron' : 'Co-patron' }))).map(c => {
    const u = c.user_id ? users.get(Number(c.user_id)) : null;
    return { user_id: u?.id || null, name: c.name || (u ? who(u) : ''), role: c.role || 'Autre', phone: c.phone || u?.phone || '', discord_id: c.discord_id || u?.discord_id || '', main: !!c.main };
  });
  if (contacts.length && !contacts.some(c => c.main)) contacts[0].main = true;
  const fiche = { phone: f.phone || '', email: f.email || '', address: co.address || '', hours: f.hours || '', registration: f.registration || '', updated_at: f.updated_at || null, updated_by: f.updated_by || null };
  const missing = [...completion(fiche, COMPANY_REQ).missing, ...(contacts.length ? [] : ['Dirigeants']), ...(contacts.some(c => !c.phone) ? ['Numéro d’un dirigeant'] : [])];
  return { id: co.id, name: co.name, sector: companySectorLabel(co), activity: co.activity || '', fiche, contacts,
    reps: co.rep_ids.map(id => users.get(id)).filter(Boolean).map(u => ({ id: u.id, name: who(u), phone: u.phone || '' })),
    completion: { percent: Math.round(100 * (COMPANY_REQ.length + 2 - missing.length) / (COMPANY_REQ.length + 2)), missing },
    ...(withInternal ? { observations: co.fiche_internal || '' } : {}) };
}
route('GET', '/api/fiches/company/:id', async ({ params, user }) => {
  const co = await companyFor(params.id, user);
  return json({ company: await companyView(co, staff(user)), roles: ROLES });
}, { auth: 'user' });
route('PUT', '/api/fiches/company/:id', async ({ req, params, user }) => {
  const co = await companyFor(params.id, user);
  const b = await readJson(req, 30000);
  const contacts = (Array.isArray(b.contacts) ? b.contacts : []).slice(0, 12).map((c, n) => {
    const name = str(c.name, `Nom du dirigeant n° ${n + 1}`, { max: 80 });
    const did = String(c.discord_id || '').trim();
    if (did && !/^\d{15,22}$/.test(did)) fail(400, `${name} : identifiant Discord invalide (15 à 22 chiffres).`);
    return { name, role: ROLES.includes(c.role) ? c.role : 'Autre', phone: phone(c.phone, `Téléphone de ${name}`), discord_id: did, user_id: Number(c.user_id) || null, main: !!c.main };
  });
  if (contacts.filter(c => c.main).length > 1) fail(400, 'Un seul contact principal.');
  const fiche = { phone: phone(b.phone, 'Téléphone de l’entreprise'), email: str(b.email, 'E-mail', { max: 120, optional: true }) || '',
    hours: str(b.hours, 'Horaires', { max: 160, optional: true }) || '', registration: str(b.registration, 'Immatriculation', { max: 60, optional: true }) || '',
    contacts, updated_at: now(), updated_by: who(user) };
  const patch = { fiche, address: str(b.address, 'Adresse', { max: 160, optional: true }) || null, updated_at: now() };
  if (staff(user) && b.observations !== undefined) patch.fiche_internal = str(b.observations, 'Observations', { max: 2000, optional: true }) || null;
  await update('companies', co.id, patch);
  return json({ company: await companyView(await getCompany(co.id), staff(user)) });
}, { auth: 'user' });
