// Salon « Mes archives » sur Discord : un message épinglé avec un bouton. Chaque patron qui clique voit, en privé (message
// éphémère, visible de lui seul), les contrats et documents de SES entreprises — jamais la liste des autres clients.
// Les avocats et la direction voient toutes les entreprises clientes.
import { all, get, insert, rtdb } from './store.mjs';
import { getSettings, SITE_URL } from './config.mjs';
import { postMessage, discordFetch } from './discord.mjs';
import { archiveGroups } from './doc-owners.mjs';

const GOLD = 0xB08D57;
const STATE = { entreprise: '🖋️ À signer par l’entreprise', signature: '✍️ En attente de signature', validation: '⏳ En validation au cabinet', valide: '✅ Signé et validé', refuse: '❌ Refusé' };
const dFr = iso => iso ? new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) : '';
const ephemeral = data => ({ type: 4, data: { flags: 64, allowed_mentions: { parse: [] }, ...data } });
const update = data => ({ type: 7, data: { allowed_mentions: { parse: [] }, ...data } });
const site = path => `${SITE_URL()}${path}`;

export function panelMessage() {
  return { embeds: [{ color: GOLD, title: '📂 Archives de vos documents', description: 'Contrats de travail, règlements, statuts, procès-verbaux, contrats commerciaux… Tous les documents rédigés avec **Dominion Law Firm** pour votre entreprise, avec leur état et leur PDF.\n\nCliquez sur le bouton : **vous seul voyez la réponse**. Chaque patron ne voit que les documents de ses propres entreprises.', footer: { text: 'Dominion Law Firm - Avocat & Conseil' } }],
    components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Voir mes archives', emoji: { name: '📂' }, custom_id: 'arch:open' }, { type: 2, style: 5, label: 'Archives sur le site', url: site('/espace-client.html#archives') }] }] };
}

// Publie (ou met à jour) le message du salon, et l'épingle
export async function ensureArchivePanel() {
  const s = await getSettings();
  if (!s.channel_doc_archives) return { ok: false, skipped: 'no-channel' };
  const meta = await rtdb.get('meta/doc_archive_panel').catch(() => null);
  if (meta?.channel_id === s.channel_doc_archives && meta?.message_id) {
    const r = await discordFetch(`/channels/${meta.channel_id}/messages/${meta.message_id}`, { method: 'PATCH', body: panelMessage() });
    if (r.ok) return { ok: true, created: false };
  }
  const r = await postMessage(s.channel_doc_archives, panelMessage());
  if (!r.ok) return { ok: false, status: r.status, code: r.data?.code ?? null };
  await discordFetch(`/channels/${s.channel_doc_archives}/pins/${r.data.id}`, { method: 'PUT' }).catch(() => null);
  await rtdb.put('meta/doc_archive_panel', { channel_id: s.channel_doc_archives, message_id: r.data.id }).catch(() => null);
  return { ok: true, created: true };
}

// Archives que cette personne peut consulter : ses entreprises et ses documents personnels (cabinet : tous les clients)
async function scope(actor) {
  if (!actor || (!actor.id && !(actor.role >= 1))) return [];
  return archiveGroups(actor);
}

function companyPicker(groups) {
  const sel = (kind, ph) => {
    const list = groups.filter(g => g.kind === kind);
    return list.length ? [{ type: 1, components: [{ type: 3, custom_id: `arch:co:${kind}`, placeholder: ph, min_values: 1, max_values: 1,
      options: list.slice(0, 25).map(g => ({ label: g.name.slice(0, 100), description: `${g.docs.length} document${g.docs.length > 1 ? 's' : ''}`, value: g.key })) }] }] : [];
  };
  return { content: 'De quel client voulez-vous voir les archives ?', embeds: [], components: [...sel('entreprise', 'Une entreprise…'), ...sel('particulier', 'Un client particulier…')] };
}

async function companyView(co, actor) {
  const docs = co.docs.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const { contractSummary } = await import('./contracts.mjs');
  const rows = docs.slice(0, 25).map(c => ({ c, s: contractSummary(c) }));
  const lines = rows.slice(0, 12).map(({ c, s }) => `**${c.ref}** · ${s.type_label}${s.employee_name ? ` — ${s.employee_name}` : ''}\n${STATE[c.status] || c.status}${c.archived_at ? ' · archivé' : ''} · ${dFr(c.created_at)}`);
  const back = actor.role >= 1 || (await scope(actor)).length > 1;
  return { content: '', embeds: [{ color: GOLD, title: `📂 Archives — ${co.name}`, description: docs.length ? `${lines.join('\n\n')}${docs.length > 12 ? `\n\n… et ${docs.length - 12} autre${docs.length - 12 > 1 ? 's' : ''} : choisissez dans la liste ou ouvrez les archives sur le site.` : ''}` : 'Aucun document pour le moment.',
    footer: { text: `${docs.length} document${docs.length > 1 ? 's' : ''} · visible par vous seul` } }],
    components: [
      ...(rows.length ? [{ type: 1, components: [{ type: 3, custom_id: `arch:doc:${co.key}`, placeholder: 'Ouvrir un document…', min_values: 1, max_values: 1,
        options: rows.map(({ c, s }) => ({ label: `${c.ref} · ${s.type_label}`.slice(0, 100), description: `${(STATE[c.status] || c.status).replace(/^\S+\s/, '')}${s.employee_name ? ` · ${s.employee_name}` : ''}`.slice(0, 100), value: String(c.id) })) }] }] : []),
      { type: 1, components: [{ type: 2, style: 5, label: 'Toutes les archives sur le site', url: site('/espace-client.html#archives') }, ...(back ? [{ type: 2, style: 2, label: 'Autre client', custom_id: 'arch:back' }] : [])] }] };
}

async function docView(c, co, actor) {
  const { contractSummary } = await import('./contracts.mjs');
  const s = contractSummary(c);
  if (actor.id) await insert('contract_access', { contract_id: c.id, user_id: actor.id, name: actor.rp_name || actor.global_name || actor.username, version: null, at: new Date().toISOString(), via: 'discord' }).catch(() => null);
  const sig = c.signatures || {};
  return { content: '', embeds: [{ color: GOLD, title: `${c.ref} — ${s.type_label}`, fields: [
    { name: co.kind === 'particulier' ? 'Client' : 'Entreprise', value: co.name, inline: true }, ...(s.employee_name ? [{ name: 'Autre partie', value: s.employee_name, inline: true }] : []),
    { name: 'État', value: STATE[c.status] || c.status, inline: true }, { name: 'Créé le', value: dFr(c.created_at), inline: true },
    { name: 'Signatures', value: [sig.employer?.at ? `Entreprise : ${dFr(sig.employer.at)}` : 'Entreprise : —', ...(s.employee_name ? [sig.employee?.at ? `Autre partie : ${dFr(sig.employee.at)}` : 'Autre partie : —'] : []), sig.cabinet?.at ? `Cabinet : ${dFr(sig.cabinet.at)}` : 'Cabinet : —'].join('\n') }],
    footer: { text: 'Le PDF s’ouvre sur le site, connecté avec votre compte Discord.' } }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ouvrir le PDF', url: site(`/api/contracts/${c.id}/pdf`) }, { type: 2, style: 5, label: 'Historique et versions', url: site('/espace-client.html#archives') }, { type: 2, style: 2, label: 'Retour à la liste', custom_id: `arch:list:${co.key}` }] }] };
}

// Boutons et listes du salon (custom_id arch:…)
export async function archiveComponent(interaction, actor) {
  const [, kind, raw] = interaction.data.custom_id.split(':');
  if (!actor) return ephemeral({ content: 'Utilisez ce bouton sur le serveur du cabinet.' });
  const cos = await scope(actor);
  if (!cos.length) return ephemeral({ content: actor.id ? 'Aucun document à votre nom pour le moment. Si vous représentez une entreprise, demandez au cabinet de vous ajouter comme représentant.' : 'Connectez-vous d’abord une fois sur le site avec Discord : vos archives apparaîtront ensuite ici.',
    components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Se connecter au site', url: site('/connexion.html') }] }] });
  const allowed = key => cos.find(c => c.key === (/^\d+$/.test(String(key)) ? `c${key}` : String(key))); // anciens messages : identifiant d'entreprise seul
  if (kind === 'open') return ephemeral(cos.length === 1 ? await companyView(cos[0], actor) : companyPicker(cos));
  if (kind === 'back') return update(companyPicker(cos));
  if (kind === 'co' || kind === 'list') {
    const co = allowed(kind === 'co' ? interaction.data.values?.[0] : raw);
    return co ? update(await companyView(co, actor)) : ephemeral({ content: 'Vous n’avez pas accès à ces archives.' });
  }
  if (kind === 'doc') {
    const co = allowed(raw), c = co && await get('contracts', Number(interaction.data.values?.[0]));
    if (!co || !c || !co.docs.some(d => d.id === c.id)) return ephemeral({ content: 'Document introuvable ou réservé à une autre entreprise.' });
    return update(await docView(c, co, actor));
  }
  return ephemeral({ content: 'Action inconnue.' });
}
