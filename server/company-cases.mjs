// Dossiers des entreprises : chaque entreprise retrouve ses dossiers sur le site (reconnue par l'ID Discord de ses représentants)
// et dans son salon privé Discord (en-tête épinglé « Espace … » + suivi de chaque dossier). Jamais de salon commun : secret professionnel.
import { all, get, update } from './store.mjs';
import { listCompanies } from './companies.mjs';
import { discordFetch } from './discord.mjs';
import { SITE_URL } from './config.mjs';
import { postToCompany } from './company-channel.mjs';
import { STATUS_BY_KEY, categoryOf, CATEGORY_BY_KEY, DOMAIN_BY_SLUG } from '../shared/domains.mjs';

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const CLOSED = ['cloture', 'refuse'];
const GOLD = 0xB08D57;

// Entreprise d'un dossier : lien explicite, dossier de suivi du service documentaire, ou nom d'entreprise donné à la demande
export function companyIdOf(c, companies) {
  if (c.company_id) return Number(c.company_id);
  if (c.docs_company_id) return Number(c.docs_company_id);
  if (c.client_kind === 'entreprise' && c.company) return companies.find(x => norm(x.name) === norm(c.company))?.id || null;
  return null;
}

// Un représentant voit les dossiers de son entreprise (lecture, documents)
export async function isCompanyRep(user, c) {
  if (!user || !c) return false;
  const companies = await listCompanies(), id = companyIdOf(c, companies);
  const co = id && companies.find(x => x.id === id);
  return !!(co && !co.internal && (user.role ?? 0) < 1 && co.rep_ids.includes(user.id));
}

export async function companiesOfRep(user) {
  if ((user.role ?? 0) >= 1) return [];
  return (await listCompanies()).filter(c => !c.internal && c.rep_ids.includes(user.id));
}

// Vue des dossiers pour l'espace client de l'entreprise
export async function companyDossiers(user) {
  const [cos, cases, lawyers, archives] = await Promise.all([listCompanies(), all('cases'), all('lawyers'), all('archives')]);
  const L = new Map(lawyers.map(l => [l.user_id, l.display_name]));
  return cos.filter(c => !c.internal && (user.role ?? 0) < 1 && c.rep_ids.includes(user.id)).map(co => {
    const list = cases.filter(k => !k.archived && companyIdOf(k, cos) === co.id).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    return { id: co.id, name: co.name, channel: !!co.channel_id, profile: co.profile || null, sector: co.sector, activity: co.activity || '',
      open: list.filter(k => !CLOSED.includes(k.status)).length, closed: list.filter(k => CLOSED.includes(k.status)).length,
      cases: list.map(k => { const ar = archives.find(a => a.case_id === k.id);
        return { number: k.number, title: k.title, status: k.status, status_label: STATUS_BY_KEY[k.status]?.label || k.status, category: categoryOf(k), category_label: CATEGORY_BY_KEY[categoryOf(k)]?.label || '',
          domain: DOMAIN_BY_SLUG[k.domain]?.name || null, lawyer: L.get(k.lawyer_id) || null, created_at: k.created_at, updated_at: k.updated_at, mine: k.client_id === user.id,
          archive: ar ? { code: ar.code, outcome: ar.outcome, jurisdiction: ar.jurisdiction === 'Autre juridiction' ? ar.jurisdiction_other : ar.jurisdiction, fine: ar.fine ?? null, prison: ar.prison || null, decided_on: ar.decided_on } : null }; }) };
  });
}

// En-tête épinglé du salon de l'entreprise, mis à jour à chaque évolution d'un de ses dossiers
export async function companyHeader(coOrId) {
  const co = typeof coOrId === 'object' ? coOrId : await get('companies', Number(coOrId));
  if (!co?.channel_id || co.internal || !process.env.DISCORD_BOT_TOKEN) return { ok: false, skipped: 'no-channel' };
  const [cos, cases, lawyers] = await Promise.all([listCompanies(), all('cases'), all('lawyers')]);
  const list = cases.filter(k => !k.archived && companyIdOf(k, cos) === co.id);
  const open = list.filter(k => !CLOSED.includes(k.status));
  const L = new Map(lawyers.map(l => [l.user_id, l.display_name]));
  const lawyersOf = [...new Set(open.map(k => L.get(k.lawyer_id)).filter(Boolean))];
  const body = { allowed_mentions: { parse: [] },
    embeds: [{ color: GOLD, title: `📁 Espace ${co.name}`,
      description: `Salon privé entre **${co.name}** et Dominion Law Firm : seuls vos représentants et le cabinet le voient.\nVos dossiers, contrats, documents, paiements et rappels arrivent ici. Posez vos questions directement dans ce salon.`,
      fields: [{ name: 'Dossiers en cours', value: String(open.length), inline: true }, { name: 'Dossiers clôturés', value: String(list.length - open.length), inline: true },
        { name: 'Vos avocats', value: lawyersOf.join(', ') || '—', inline: true },
        ...(open.length ? [{ name: 'En ce moment', value: open.slice(0, 8).map(k => `• **${k.number}** — ${String(k.title).slice(0, 60)} · ${STATUS_BY_KEY[k.status]?.label || k.status}`).join('\n') }] : [])],
      footer: { text: 'Dominion Law Firm - Avocat & Conseil · Mis à jour' }, timestamp: new Date().toISOString() }],
    components: [{ type: 1, components: [
      { type: 2, style: 5, label: 'Nos dossiers', emoji: { name: '📁' }, url: `${SITE_URL()}/espace-client.html#entreprise` },
      { type: 2, style: 5, label: 'Nos contrats', emoji: { name: '✍️' }, url: `${SITE_URL()}/espace-client.html#contrats` },
      { type: 2, style: 5, label: 'Nouvelle demande', emoji: { name: '📝' }, url: `${SITE_URL()}/espace-client.html?nouvelle=1` },
      { type: 2, style: 5, label: 'Vérifier un acte', emoji: { name: '🔎' }, url: `${SITE_URL()}/verifier.html` }] }] };
  if (co.header_message_id) {
    const r = await discordFetch(`/channels/${co.channel_id}/messages/${co.header_message_id}`, { method: 'PATCH', body });
    if (r.ok) return { ok: true, edited: true };
  }
  const r = await discordFetch(`/channels/${co.channel_id}/messages`, { method: 'POST', body });
  if (!r.ok) return { ok: false, status: r.status };
  await update('companies', co.id, { header_message_id: r.data.id });
  await discordFetch(`/channels/${co.channel_id}/pins/${r.data.id}`, { method: 'PUT' }).catch(() => null);
  return { ok: true, created: true };
}

// Une étape d'un dossier d'entreprise : message dans son salon + en-tête à jour
export async function caseToCompany(c, { title, description, color = GOLD, file = null }) {
  const cos = await listCompanies(), id = companyIdOf(c, cos);
  if (!id) return { ok: false, skipped: 'no-company' };
  const r = await postToCompany({ company_id: id }, { color, title, description, fields: [{ name: 'Dossier', value: `\`${c.number}\` — ${String(c.title || '').slice(0, 120)}` }] }, file,
    { buttons: [['Voir le dossier', `/dossier.html?n=${encodeURIComponent(c.number)}`], ['Nos dossiers', '/espace-client.html#entreprise']] });
  await companyHeader(id).catch(() => null);
  return r;
}
