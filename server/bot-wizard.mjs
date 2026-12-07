// Assistant Discord : rédiger un document, établir un contrat de travail, prendre rendez-vous ou déposer une demande,
// avec des menus et des cases à remplir (fenêtres Discord) au lieu de commandes à options.
// Tout est visible du seul utilisateur (messages éphémères) et passe par les mêmes règles que le site :
// droits d'abonnement, clauses obligatoires du secteur, signatures, créneaux libres, avocat référent.
import { all, get, rtdb } from './store.mjs';
import { SITE_URL } from './config.mjs';
import { editOriginal } from './discord.mjs';
import { HttpError } from './http.mjs';
import { DOCS, DOC_BY_KEY, FAMILIES } from '../shared/documents.mjs';
import { DOMAINS, DOMAIN_BY_SLUG, OTHER_SERVICE } from '../shared/domains.mjs';
import { positionsOf, sectorsOf } from '../shared/sectors.mjs';
import { ASSIST, tokens, fill } from '../shared/doc-assist.mjs';

const GOLD = 0xB08D57, GREEN = 0x8FA67A, RED = 0xB5524B;
const site = p => `${SITE_URL()}${p}`;
const WORK = { CDI: 'Contrat à durée indéterminée (CDI)', CDD: 'Contrat à durée déterminée (CDD)', CTT: 'Contrat de travail temporaire (CTT)' };
const HOLE = /\[[^\]\n]{1,60}\]/;
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const eph = data => ({ type: 4, data: { flags: 64, allowed_mentions: { parse: [] }, ...data } });
const upd = data => ({ type: 7, data: { allowed_mentions: { parse: [] }, ...data } });
const linkRow = (...b) => ({ type: 1, components: b.map(([label, path]) => ({ type: 2, style: 5, label, url: site(path) })) });
const btn = (label, custom_id, style = 2, disabled = false, emoji) => ({ type: 2, style, label: cut(label, 80), custom_id, disabled, ...(emoji ? { emoji: { name: emoji } } : {}) });
const select = (custom_id, placeholder, options, value) => ({ type: 1, components: [{ type: 3, custom_id, placeholder: cut(placeholder, 150), min_values: 1, max_values: 1,
  options: options.slice(0, 25).map(o => ({ label: cut(o.label, 100), value: String(o.value).slice(0, 100), ...(o.description ? { description: cut(o.description, 100) } : {}), ...(value != null && String(value) === String(o.value) ? { default: true } : {}) })) }] });

// ── Brouillon de l'utilisateur (un seul à la fois)
const key = id => `drafts/wizard/${id}`;
// Firebase ne garde pas les objets vides : champs et autre partie recréés au chargement
const load = async id => { const st = await rtdb.get(key(id)).catch(() => null); return st ? { ...st, fields: st.fields || {}, party: st.party || {} } : null; };
const save = (id, st) => rtdb.put(key(id), { ...st, at: new Date().toISOString() });
const drop = id => rtdb.put(key(id), null).catch(() => null);
const discordOf = i => i.member?.user?.id || i.user?.id;

async function siteUser(i) {
  const id = discordOf(i);
  const base = (await all('users')).find(u => u.discord_id === id);
  if (!base || base.disabled) return null;
  const { enrichUser } = await import('./session.mjs');
  return enrichUser(base);
}
const needLogin = () => eph({ content: 'Connectez-vous d’abord une fois sur le site du cabinet avec votre compte Discord : l’assistant reconnaîtra ensuite votre compte, vos entreprises et vos abonnements.', components: [linkRow(['Se connecter', '/connexion.html'])] });
const errText = e => (e instanceof HttpError ? e.message : 'Erreur interne, réessayez.');

// ── Menu d'accueil
export function homeMessage() {
  return { embeds: [{ color: GOLD, title: 'Que souhaitez-vous faire ?', description: '📝 **Rédiger un document** — contrat de travail, règlement, PV d’assemblée, bail, contrat commercial…\n📅 **Prendre rendez-vous** — avec les créneaux libres de nos avocats\n📨 **Déposer une demande** — exposez votre situation, un avocat vous répond\n\nRépondez aux questions : seul vous voyez cet assistant.', footer: { text: 'Dominion Law Firm - Avocat & Conseil' } }],
    components: [{ type: 1, components: [btn('Rédiger un document', 'wz:start:doc', 1, false, '📝'), btn('Prendre rendez-vous', 'wz:start:rdv', 1, false, '📅'), btn('Déposer une demande', 'wz:start:case', 2, false, '📨'), btn('Mes archives', 'arch:open', 2, false, '📂')] }] };
}
export const WIZARD_COMMANDS = [
  { name: 'rediger', description: 'Rédiger un document ou un contrat avec l’assistant (questions à remplir)' },
  { name: 'cabinet', description: 'Assistant du cabinet : document, rendez-vous, demande, archives' }
];

// Point d'entrée : commandes /rediger /contrat /rdv /demande /cabinet
export async function wizardCommand(i) {
  const name = i.data.name;
  if (name === 'cabinet') return eph(homeMessage());
  const u = await siteUser(i);
  // Sans compte sur le site : liens vers le site (rendez-vous, demande) ou ancien formulaire (/contrat)
  if (!u) return ['rdv', 'demande', 'contrat'].includes(name) ? null : needLogin();
  if (name === 'rdv') return eph(await rdvStart(u, i));
  if (name === 'demande') return eph(await caseStart(u, i));
  const employee = i.data.options?.find(o => o.name === 'salarie')?.value || null;
  // /contrat sans entreprise enregistrée au cabinet : ancien formulaire texte (entreprise saisie librement)
  if (name === 'contrat') { const { companiesOf } = await import('./companies.mjs'); if (!(await companiesOf(u)).some(c => !c.internal)) return null; }
  return eph(await docFamilies(u, i, name === 'contrat' ? 'travail' : null, employee));
}

// ════════ Documents
function availableDocs(u) {
  const { draftRights } = rightsMod;
  const R = draftRights(u);
  const out = [];
  for (const [k, label] of Object.entries(WORK)) if (R.modules[k]?.active) out.push({ key: k, family: 'travail', label, work: true });
  for (const d of DOCS) {
    if (R.modules[d.key]?.active && R.access) out.push({ key: d.key, family: d.family, label: d.title.replace(/^./, c => c.toUpperCase()), service: d.service });
    else if (d.individual && R.solo[d.key]?.active) out.push({ key: d.key, family: d.family, label: d.title, service: d.service, soloOnly: true });
  }
  return out;
}
let rightsMod = null;
async function rights() { rightsMod ||= await import('./payments.mjs'); return rightsMod; }

async function docFamilies(u, i, only = null, employee = null) {
  await rights();
  const docs = availableDocs(u);
  if (!docs.length) return { content: '', embeds: [{ color: RED, title: 'Aucun module de rédaction actif', description: 'Pour rédiger, votre entreprise doit être abonnée au service documentaire du cabinet (ou, pour un particulier, avoir payé l’acte). Déclarez votre paiement dans votre espace client : un avocat le valide, puis l’assistant vous propose vos documents.' }], components: [linkRow(['Payer un abonnement', '/espace-client.html#contrats'], ['Nos formules', '/honoraires.html'])] };
  await save(discordOf(i), { kind: 'doc', employee });
  if (only && docs.some(d => d.family === only)) return docList(docs, only);
  const fams = [...new Set(docs.map(d => d.family))];
  return { content: '', embeds: [{ color: GOLD, title: '📝 Rédiger un document', description: 'Choisissez la catégorie, puis le document. Seuls les documents compris dans votre abonnement sont proposés.' }],
    components: [select('wz:fam', 'Catégorie de document…', fams.map(f => ({ label: FAMILIES[f] || f, value: f, description: `${docs.filter(d => d.family === f).length} document(s)` }))), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] };
}
function docList(docs, fam) {
  const list = docs.filter(d => d.family === fam);
  const rows = [];
  for (let k = 0; k < list.length && rows.length < 3; k += 25) rows.push(select(`wz:pick:${rows.length}`, rows.length ? 'Suite de la liste…' : 'Quel document ?', list.slice(k, k + 25).map(d => ({ label: d.label, value: d.key, description: d.work ? 'Contrat de travail signé par le salarié' : d.service }))));
  return { content: '', embeds: [{ color: GOLD, title: `📝 ${FAMILIES[fam] || fam}`, description: 'Choisissez le document à établir.' }], components: [...rows, { type: 1, components: [btn('Retour', 'wz:start:doc'), btn('Annuler', 'wz:cancel', 4)] }] };
}

// Questions d'un document : listes de choix (dans le message) et cases à remplir (fenêtres de 5 questions)
const P = (k, label, o = {}) => ({ k, label, type: 'text', required: true, ...o });
function questions(st, co) {
  if (st.work) {
    const mode = st.fields.salary_mode || 'fixe', fix = mode === 'fixe' || mode === 'mixte';
    const pay = mode.startsWith('ca')
      ? [mode === 'ca_paliers'
          ? P('ca_tiers', 'Paliers « CA à partir de : rémunération »', { type: 'textarea', placeholder: '0 : 50.000 / 1.000.000 : 150.000 (une ligne par palier)' })
          : P('ca_rate', 'Part du chiffre d’affaires (%)', { type: 'number', placeholder: 'Ex. : 5' }),
        P('salary_cap', 'Plafond ($, facultatif)', { type: 'money', required: false, placeholder: 'Ex. : 6000000' })]
      : mode !== 'fixe' ? [P('commission_rate', 'Commission (%)', { type: 'number' }), P('commission_base', 'Base de la commission', { placeholder: 'Ex. : prix de vente des véhicules vendus' })] : [];
    return {
      selects: [
        { k: 'salary_mode', label: 'Rémunération', options: [['fixe', 'Salaire fixe'], ['mixte', 'Fixe + commissions'], ['commission', 'Commissions seules'], ['ca', 'Selon le CA (pourcentage)'], ['ca_paliers', 'Selon le CA (paliers)']], value: 'fixe' },
        { k: 'salary_period', label: 'Salaire versé par', options: [['semaine', 'Semaine'], ['mois', 'Mois']], value: 'semaine' },
        { k: 'hours_mode', label: 'Horaires', options: [['fixe', 'Horaires fixes'], ['variable', 'Horaires variables']], value: 'fixe' }],
      pages: [
        { title: 'Le salarié', q: [P('last_name', 'Nom du salarié'), P('first_name', 'Prénom du salarié'), P('birth_date', 'Date de naissance', { type: 'date' }), P('birth_place', 'Lieu de naissance'), P('discord_id', 'ID Discord du salarié (facultatif)', { required: false, placeholder: 'Clic droit sur son profil › Copier l’identifiant' })] },
        { title: 'Le poste', q: [P('position', 'Intitulé du poste'), P('missions', 'Missions (une par ligne)', { type: 'textarea', required: false }), P('start_date', 'Date de prise de fonction', { type: 'date' }), P('duration', st.doc === 'CDI' ? 'Durée (vide pour un CDI)' : 'Durée du contrat', { required: st.doc !== 'CDI', placeholder: 'Ex. : 4 semaines' }), P('workplace', 'Lieu de travail', { required: false })] },
        { title: 'Salaire et horaires', q: [P('salary', fix ? 'Salaire fixe ($)' : 'Minimum garanti ($, 0 si aucun)', { type: 'money', required: fix }), ...pay,
          ...(st.fields.hours_mode === 'variable' ? [] : [P('hours', 'Heures par semaine', { type: 'number', required: false, placeholder: '40 si vide' })]), P('trial_days', 'Période d’essai (jours)', { type: 'number', required: false, placeholder: '30 si vide' })] }],
      positions: co ? positionsOf(co) : []
    };
  }
  const d = DOC_BY_KEY[st.doc];
  const selects = d.fields.filter(f => f.type === 'select').map(f => ({ k: f.k, label: f.label, options: f.options.map(o => [o, o]), value: f.value, required: f.required }));
  const texts = d.fields.filter(f => f.type !== 'select');
  if (d.party) texts.push(P('party.name', d.party.kind === 'salarie' ? 'Nom du salarié' : `Nom : ${d.party.who.toLowerCase()}`), P('party.discord_id', 'Son ID Discord (facultatif)', { required: false, placeholder: 'Pour qu’il reçoive le document en message privé' }));
  const pages = [];
  for (let k = 0; k < texts.length; k += 5) pages.push({ title: texts.length > 5 ? `Informations ${pages.length + 1}` : 'Informations', q: texts.slice(k, k + 5) });
  return { selects, pages, scenarios: ASSIST[d.key]?.scenarios || [] };
}
const valOf = (st, k) => k.startsWith('party.') ? st.party?.[k.slice(6)] : st.fields?.[k];
const filled = (st, q) => q.filter(x => x.required).every(x => String(valOf(st, x.k) ?? '').trim());

async function companyFor(u, st) {
  if (st.solo) return null;
  const { companiesOf } = await import('./companies.mjs');
  return (await companiesOf(u)).find(c => c.id === st.company_id) || null;
}

// Message central : l'avancement, les listes de choix et un bouton par série de questions
async function hub(u, st) {
  const co = await companyFor(u, st), Q = questions(st, co);
  const title = st.work ? WORK[st.doc] : DOC_BY_KEY[st.doc].title;
  const rows = [];
  if (Q.scenarios?.length && !st.scenario) rows.push(select('wz:scen', 'Partir d’une situation type (facultatif)…', [{ label: 'Aucune : je remplis moi-même', value: '-1' }, ...Q.scenarios.slice(0, 24).map((x, n) => ({ label: x.label, value: n }))]));
  if (Q.positions?.length && !st.fields.position) rows.push(select('wz:pos', 'Choisir un poste proposé (missions préremplies)…', Q.positions.map((p, n) => ({ label: p.title, value: n, description: (p.missions || []).join(' · ') }))));
  for (const s of Q.selects) if (rows.length < 4) rows.push(select(`wz:sel:${s.k}`, s.label, s.options.map(([v, l]) => ({ label: l, value: v })), st.fields[s.k] ?? s.value));
  const steps = Q.pages.map((p, n) => ({ n, title: p.title, done: filled(st, p.q), any: p.q.some(x => String(valOf(st, x.k) ?? '').trim()) }));
  const ready = steps.every(s => s.done);
  const buttons = steps.slice(0, 3).map(s => btn(`${s.n + 1}. ${s.title}`, `wz:page:${s.n}`, s.done ? 3 : 1, false, s.done ? '✅' : '✍️'));
  buttons.push(btn('Signer et envoyer', 'wz:send', 3, !ready, '🖋️'), btn('Annuler', 'wz:cancel', 4));
  rows.push({ type: 1, components: buttons.slice(0, 5) });
  const preview = Q.pages.flatMap(p => p.q).filter(x => String(valOf(st, x.k) ?? '').trim()).slice(0, 12)
    .map(x => `**${cut(x.label, 40)}** : ${cut(String(valOf(st, x.k)).replace(/\n/g, ' · '), 90)}`);
  const holes = Q.pages.flatMap(p => p.q).filter(x => HOLE.test(String(valOf(st, x.k) ?? ''))).map(x => x.label);
  return { content: '', embeds: [{ color: ready ? GREEN : GOLD, title: `📝 ${title}`, description: [
    co ? `Entreprise : **${co.name}**` : 'En votre nom propre',
    '', ...steps.map(s => `${s.done ? '✅' : s.any ? '🟡' : '⬜'} ${s.n + 1}. ${s.title}`),
    ...(preview.length ? ['', ...preview] : []),
    ...(holes.length ? ['', `⚠️ Passages [entre crochets] à compléter : ${holes.map(h => cut(h, 30)).join(', ')}`] : []),
    '', ready ? 'Tout est rempli : vérifiez, puis **Signer et envoyer**.' : 'Cliquez sur chaque étape pour répondre aux questions.'].join('\n'), footer: { text: 'Visible par vous seul · Dominion Law Firm' } }],
    components: rows.slice(0, 5) };
}

function modalFor(st, Q, n) {
  const page = Q.pages[n];
  return { type: 9, data: { custom_id: `wz:modal:${n}`, title: cut(`${n + 1}. ${page.title}`, 45), components: page.q.map(x => ({ type: 1, components: [{
    type: 4, custom_id: x.k, label: cut(x.label, 45), style: x.type === 'textarea' ? 2 : 1, required: !!x.required,
    max_length: x.type === 'textarea' ? 2000 : 200,
    placeholder: cut(x.placeholder || (x.type === 'date' ? 'JJ/MM/AAAA' : x.type === 'money' ? 'Montant en $, ex. : 150000' : x.label.length > 45 ? x.label : ''), 100) || undefined,
    ...(String(valOf(st, x.k) ?? '') ? { value: cut(String(valOf(st, x.k)), x.type === 'textarea' ? 2000 : 200) } : {}) }] })) } };
}

async function startDoc(u, i, key) {
  const id = discordOf(i), prev = await load(id) || {};
  const work = !!WORK[key], d = DOC_BY_KEY[key];
  const R = (await rights()).draftRights(u);
  const solo = !work && d?.individual && !(R.modules[key]?.active && R.access) && R.solo[key]?.active;
  const st = { kind: 'doc', doc: key, work, solo: !!solo, fields: {}, party: {}, employee: prev.employee || null };
  if (work && prev.employee) st.fields.discord_id = prev.employee;
  if (!solo) {
    const { companiesOf } = await import('./companies.mjs');
    const cos = (await companiesOf(u)).filter(c => !c.internal);
    if (!cos.length) return { content: '', embeds: [{ color: RED, description: 'Aucune entreprise n’est liée à votre compte : demandez au cabinet de vous ajouter comme représentant.' }], components: [] };
    if (cos.length > 1) { await save(id, st); return { content: '', embeds: [{ color: GOLD, title: '🏢 Pour quelle entreprise ?', description: `Document : **${work ? WORK[key] : d.title}**` }], components: [select('wz:co', 'Entreprise…', cos.map(c => ({ label: c.name, value: c.id }))), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] }; }
    st.company_id = cos[0].id;
  }
  await prefill(u, st);
  await save(id, st);
  return hub(u, st);
}
// Préremplissage depuis la fiche de l'entreprise (comme sur le site)
async function prefill(u, st) {
  if (st.work) return;
  const co = await companyFor(u, st), t = tokens({ company: co, signataire: u.rp_name || '' });
  for (const [k, v] of Object.entries(ASSIST[st.doc]?.auto || {})) { const val = fill(v, t); if (val && !/\{\w+\}/.test(val) && !st.fields[k]) st.fields[k] = val; }
  for (const f of DOC_BY_KEY[st.doc].fields) if (f.type === 'select' && f.value && !st.fields[f.k]) st.fields[f.k] = f.value;
}

function bodyOf(u, st) {
  if (st.work) {
    const f = st.fields;
    return { company_id: st.company_id, type: st.doc, employee: { last_name: f.last_name, first_name: f.first_name, birth_date: f.birth_date, birth_place: f.birth_place, discord_id: f.discord_id || '' },
      start_date: f.start_date, duration: f.duration || '', salary_mode: String(f.salary_mode || 'fixe').startsWith('ca') ? 'ca' : f.salary_mode || 'fixe', salary: f.salary, commission_rate: f.commission_rate, commission_base: f.commission_base,
      ca_type: f.salary_mode === 'ca_paliers' ? 'paliers' : 'pourcentage', ca_rate: f.ca_rate, ca_tiers: String(f.ca_tiers || '').replace(/\s*\/\s*/g, '\n'), salary_cap: f.salary_cap,
      salary_period: f.salary_period || 'semaine', workplace: f.workplace || '', trial_days: f.trial_days || 30, hours_mode: f.hours_mode || 'fixe', hours: f.hours || 40,
      position: f.position, missions: String(f.missions || '').split(/\n+/).map(x => x.trim()).filter(Boolean), clauses: [], employer_name: u.rp_name || undefined, source: 'discord' };
  }
  return { doc: st.doc, company_id: st.company_id, as: st.solo ? 'particulier' : undefined, fields: st.fields, party: st.party?.name ? st.party : undefined, employer_name: u.rp_name || undefined, source: 'discord' };
}

async function sendDraft(i, u, st) {
  const Q = questions(st, await companyFor(u, st));
  const hole = Q.pages.flatMap(p => p.q).find(x => HOLE.test(String(valOf(st, x.k) ?? '')));
  if (hole) return eph({ content: `⚠️ Complétez d’abord les passages entre crochets (« ${cut(hole.label, 60)} »).` });
  // La création (PDF, messages privés) peut dépasser 3 secondes : réponse différée, puis mise à jour du message
  return { defer: { type: 6 }, after: async () => {
    let r;
    try {
      const res = st.work ? await (await import('./routes/contracts.mjs')).createWorkContract(u, bodyOf(u, st)) : await (await import('./routes/documents.mjs')).createDocument(u, bodyOf(u, st));
      r = await res.json();
    } catch (e) {
      const h = await hub(u, st);
      return editOriginal(i, { ...h, embeds: [{ ...h.embeds[0], color: RED, description: `❌ ${errText(e)}\n\n${h.embeds[0].description}` }] });
    }
    await drop(discordOf(i));
    const c = r.contract;
    return editOriginal(i, { content: '', embeds: [{ color: GREEN, title: `✅ ${c.type_label || c.type} — ${c.ref}`, description: [
      r.awaiting_company ? `Envoyé à **${c.company}** : son représentant le signe depuis son espace client ou son salon.` : 'Signé pour l’entreprise.',
      r.sign_link ? `${r.dm ? 'L’autre partie l’a reçu en message privé. ' : ''}Si besoin, transmettez-lui le lien ci-dessous : elle signe sans compte ni Discord.` : r.awaiting_company ? '' : 'Transmis au cabinet pour validation.',
      r.case_number ? `Joint au dossier **${r.case_number}**.` : ''].filter(Boolean).join('\n'), footer: { text: 'Suivi dans votre espace client et dans « Mes archives »' } }],
      components: [linkRow(...(r.sign_link ? [['Lien de signature', r.sign_link.replace(SITE_URL(), '')]] : []), ['Mes contrats et documents', '/espace-client.html#contrats']), { type: 1, components: [btn('Rédiger un autre document', 'wz:start:doc', 1, false, '📝')] }] });
  } };
}

// ════════ Rendez-vous
async function rdvStart(u, i) {
  await save(discordOf(i), { kind: 'rdv' });
  return { content: '', embeds: [{ color: GOLD, title: '📅 Prendre rendez-vous', description: 'Dans quel domaine ?' }], components: [select('wz:rdom', 'Domaine…', DOMAINS.map(d => ({ label: d.name, value: d.slug }))), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] };
}
async function servicesOf(domain) { return (await all('services')).filter(s => s.active && s.domain === domain).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id); }
async function rdvLawyers(u, domain) {
  const ls = (await all('lawyers')).filter(l => l.active && l.accepts_appointments && (l.specialties || []).includes(domain));
  if (u.referent_lawyer_id && u.referent_active) return ls.filter(l => l.user_id === u.referent_lawyer_id);
  return ls;
}
async function rdvDays(lawyerId) {
  const { freeSlots } = await import('./services.mjs');
  const { todayInTz, nowTimeInTz } = await import('./routes/public.mjs');
  const today = todayInTz(), now = nowTimeInTz(), out = [];
  const d0 = new Date(`${today}T12:00:00Z`);
  for (let k = 0; k < 21 && out.length < 25; k++) {
    const d = new Date(d0.getTime() + k * 864e5).toISOString().slice(0, 10);
    let slots = await freeSlots(lawyerId, d).catch(() => []);
    if (d === today) slots = slots.filter(s => s.time > now);
    if (slots.length) out.push({ date: d, slots });
  }
  return out;
}
const dayFr = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

// ════════ Demande (dossier)
async function caseStart(u, i) {
  await save(discordOf(i), { kind: 'case' });
  return { content: '', embeds: [{ color: GOLD, title: '📨 Déposer une demande', description: 'Dans quel domaine ?' }], components: [select('wz:cdom', 'Domaine…', DOMAINS.map(d => ({ label: d.name, value: d.slug }))), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] };
}

// ════════ Boutons, listes et fenêtres (custom_id « wz:… »)
export async function wizardComponent(i) {
  const [, kind, a, b] = i.data.custom_id.split(':');
  const id = discordOf(i);
  if (kind === 'cancel') { await drop(id); return upd({ content: 'Assistant fermé. Rien n’a été envoyé.', embeds: [], components: [] }); }
  const u = await siteUser(i);
  if (!u) return needLogin();
  const reply = msg => (i.message?.flags & 64 ? upd(msg) : eph(msg));
  if (kind === 'start') return reply(a === 'rdv' ? await rdvStart(u, i) : a === 'case' ? await caseStart(u, i) : await docFamilies(u, i));
  // Bouton de la réponse du bot à un message (« je veux un CDI ») : document précis
  if (kind === 'go') {
    await rights();
    if (!availableDocs(u).some(d => d.key === a)) return reply({ content: '', embeds: [{ color: RED, title: 'Document non compris dans votre abonnement', description: 'Pour le rédiger, souscrivez le module correspondant (ou un pack) depuis votre espace client : un avocat valide le paiement, puis vous pourrez le remplir ici.' }], components: [linkRow(['Mon abonnement', '/espace-client.html#contrats'], ['Nos formules', '/honoraires.html'])] });
    await save(id, { kind: 'doc' });
    return reply(await startDoc(u, i, a));
  }
  const st = await load(id);
  if (!st) return reply({ content: 'Cet assistant a expiré : recommencez avec /rediger, /rdv ou /demande.', embeds: [], components: [] });
  const v = i.data.values?.[0];

  // Documents
  if (kind === 'fam') { await rights(); return upd(docList(availableDocs(u), v)); }
  if (kind === 'pick') { await rights(); if (!availableDocs(u).some(d => d.key === v)) return eph({ content: 'Ce document n’est pas compris dans votre abonnement.' }); return upd(await startDoc(u, i, v)); }
  if (kind === 'co') {
    const { companiesOf } = await import('./companies.mjs');
    if (!(await companiesOf(u)).some(c => c.id === Number(v))) return eph({ content: 'Vous ne représentez pas cette entreprise.' });
    st.company_id = Number(v); await prefill(u, st); await save(id, st); return upd(await hub(u, st));
  }
  if (st.kind === 'doc' && st.doc) {
    const co = await companyFor(u, st), Q = questions(st, co);
    if (kind === 'scen') {
      st.scenario = true;
      if (v !== '-1') { const sc = Q.scenarios[Number(v)], t = tokens({ company: co, signataire: u.rp_name || '' }); for (const [k, val] of Object.entries(sc?.set || {})) st.fields[k] = fill(val, t); }
      await save(id, st); return upd(await hub(u, st));
    }
    if (kind === 'pos') { const p = Q.positions[Number(v)]; if (p) { st.fields.position = p.title; st.fields.missions = (p.missions || []).join('\n'); } await save(id, st); return upd(await hub(u, st)); }
    if (kind === 'sel') { const s = Q.selects.find(x => x.k === a); if (s && s.options.some(([o]) => o === v)) st.fields[a] = v; await save(id, st); return upd(await hub(u, st)); }
    if (kind === 'page') return Q.pages[Number(a)] ? modalFor(st, Q, Number(a)) : eph({ content: 'Étape inconnue.' });
    if (kind === 'modal') {
      for (const row of i.data.components || []) for (const c of row.components || []) {
        const val = String(c.value ?? '').trim();
        if (c.custom_id.startsWith('party.')) (st.party ||= {})[c.custom_id.slice(6)] = val; else st.fields[c.custom_id] = val;
      }
      await save(id, st); return upd(await hub(u, st));
    }
    if (kind === 'send') return sendDraft(i, u, st);
  }

  // Rendez-vous : domaine → prestation → avocat → jour → heure → téléphone et motif
  if (st.kind === 'rdv') {
    if (kind === 'rdom') {
      st.domain = v; const sv = await servicesOf(v); await save(id, st);
      return upd({ content: '', embeds: [{ color: GOLD, title: `📅 ${DOMAIN_BY_SLUG[v]?.name}`, description: 'Quelle prestation ?' }], components: [select('wz:rsrv', 'Prestation…', [...sv.slice(0, 24).map(s => ({ label: s.name, value: s.id })), { label: OTHER_SERVICE, value: 'other' }]), { type: 1, components: [btn('Retour', 'wz:start:rdv'), btn('Annuler', 'wz:cancel', 4)] }] });
    }
    if (kind === 'rsrv') {
      st.service = v === 'other' ? OTHER_SERVICE : (await servicesOf(st.domain)).find(s => String(s.id) === v)?.name || OTHER_SERVICE;
      const ls = await rdvLawyers(u, st.domain); await save(id, st);
      if (!ls.length) return upd({ content: '', embeds: [{ color: RED, description: u.referent_lawyer_id ? 'Votre avocat référent ne prend pas de rendez-vous dans ce domaine pour le moment. Écrivez-lui depuis votre espace client.' : 'Aucun avocat ne prend de rendez-vous dans ce domaine pour le moment.' }], components: [linkRow(['Mon espace', '/espace-client.html'])] });
      if (ls.length === 1) return rdvPickLawyer(i, st, ls[0].user_id);
      return upd({ content: '', embeds: [{ color: GOLD, title: '📅 Avec quel avocat ?', description: `Prestation : **${st.service}**` }], components: [select('wz:rlaw', 'Avocat…', ls.map(l => ({ label: l.display_name, value: l.user_id, description: l.title || '' }))), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] });
    }
    if (kind === 'rlaw') { if (!(await rdvLawyers(u, st.domain)).some(l => String(l.user_id) === v)) return eph({ content: 'Avocat indisponible.' }); return rdvPickLawyer(i, st, Number(v)); }
    if (kind === 'rday') {
      st.date = v; await save(id, st);
      const { freeSlots } = await import('./services.mjs');
      const { todayInTz, nowTimeInTz } = await import('./routes/public.mjs');
      let slots = await freeSlots(st.lawyer_id, v); if (v === todayInTz()) slots = slots.filter(s => s.time > nowTimeInTz());
      if (!slots.length) return upd({ content: 'Plus aucun créneau ce jour-là : choisissez un autre jour.', embeds: [], components: [{ type: 1, components: [btn('Choisir un autre jour', 'wz:rback', 1)] }] });
      return upd({ content: '', embeds: [{ color: GOLD, title: `📅 ${dayFr(v)}`, description: 'À quelle heure ?' }], components: [select('wz:rtime', 'Créneau…', slots.map(s => ({ label: s.time, value: s.time, description: `${s.duration || 30} min` }))), { type: 1, components: [btn('Autre jour', 'wz:rback'), btn('Annuler', 'wz:cancel', 4)] }] });
    }
    if (kind === 'rback') return rdvPickLawyer(i, st, st.lawyer_id);
    if (kind === 'rtime') {
      st.time = v; await save(id, st);
      return { type: 9, data: { custom_id: 'wz:rmodal', title: 'Votre rendez-vous', components: [
        { type: 1, components: [{ type: 4, custom_id: 'phone', label: 'Votre numéro de téléphone en jeu', style: 1, required: true, max_length: 30, ...(u.phone ? { value: u.phone } : {}) }] },
        { type: 1, components: [{ type: 4, custom_id: 'reason', label: 'Motif du rendez-vous', style: 2, required: true, min_length: 5, max_length: 500, placeholder: 'Ex. : contester une amende, préparer un contrat…' }] }] } };
    }
    if (kind === 'rmodal') {
      const get_ = k => i.data.components?.flatMap(r => r.components).find(c => c.custom_id === k)?.value || '';
      const body = { domain: st.domain, services: st.service && st.service !== OTHER_SERVICE ? [{ domain: st.domain, name: st.service }] : [], lawyer_id: st.lawyer_id, date: st.date, time: st.time, phone: get_('phone'), reason: get_('reason') };
      try { await (await import('./routes/appointments.mjs')).createAppointment(u, body); }
      catch (e) { return upd({ content: `❌ ${errText(e)}`, embeds: [], components: [{ type: 1, components: [btn('Choisir un autre créneau', 'wz:rback', 1), btn('Annuler', 'wz:cancel', 4)] }] }); }
      await drop(id);
      const l = await get('lawyers', st.lawyer_id);
      return upd({ content: '', embeds: [{ color: GREEN, title: '✅ Rendez-vous confirmé', description: `**${dayFr(st.date)} à ${st.time}** avec **${l?.display_name || 'votre avocat'}**\n${st.service && st.service !== OTHER_SERVICE ? `Prestation : ${st.service}\n` : ''}Vous recevez aussi la confirmation en message privé, et un rappel une heure avant.` }], components: [linkRow(['Mes rendez-vous', '/espace-client.html'])] });
    }
  }

  // Demande : domaine → prestation → objet et description
  if (st.kind === 'case') {
    if (kind === 'cdom') {
      st.domain = v; const sv = await servicesOf(v); await save(id, st);
      return upd({ content: '', embeds: [{ color: GOLD, title: `📨 ${DOMAIN_BY_SLUG[v]?.name}`, description: 'Quelle prestation correspond à votre demande ?' }], components: [select('wz:csrv', 'Prestation…', [...sv.slice(0, 24).map(s => ({ label: s.name, value: s.id })), { label: OTHER_SERVICE, value: 'other' }]), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] });
    }
    if (kind === 'csrv') {
      st.service = v === 'other' ? OTHER_SERVICE : (await servicesOf(st.domain)).find(s => String(s.id) === v)?.name || OTHER_SERVICE;
      const { companiesOf } = await import('./companies.mjs');
      st.companies = (await companiesOf({ ...u, role: 0 })).map(c => c.name); await save(id, st);
      if (st.companies.length) return upd({ content: '', embeds: [{ color: GOLD, title: '📨 Pour qui ?', description: `Prestation : **${st.service}**` }], components: [select('wz:cwho', 'La demande concerne…', [{ label: 'Moi, en mon nom (particulier)', value: '-' }, ...st.companies.map(n => ({ label: `L’entreprise ${n}`, value: n }))]), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] });
      return caseModal();
    }
    if (kind === 'cwho') { st.company = v === '-' ? null : v; await save(id, st); return caseModal(); }
    if (kind === 'cmodal') {
      const get_ = k => i.data.components?.flatMap(r => r.components).find(c => c.custom_id === k)?.value || '';
      const body = { domain: st.domain, service: st.service, title: get_('title'), description: get_('description'), client_kind: st.company ? 'entreprise' : 'particulier', company: st.company || undefined };
      let r;
      try { r = await (await (await import('./routes/cases.mjs')).createCase(u, body)).json(); }
      catch (e) { return upd({ content: `❌ ${errText(e)}`, embeds: [], components: [{ type: 1, components: [btn('Recommencer', 'wz:start:case', 1), btn('Annuler', 'wz:cancel', 4)] }] }); }
      await drop(id);
      return upd({ content: '', embeds: [{ color: GREEN, title: `✅ Demande enregistrée — ${r.case.number}`, description: `${r.case.lawyer_name ? `Confiée à votre avocat référent, **${r.case.lawyer_name}**.` : 'Un avocat du cabinet la prend en charge rapidement.'}\nAjoutez vos preuves (captures, documents) depuis votre dossier sur le site.` }], components: [linkRow(['Ouvrir mon dossier', `/dossier.html?n=${r.case.number}`])] });
    }
  }
  return eph({ content: 'Action inconnue : recommencez avec /rediger, /rdv ou /demande.' });
}

function caseModal() {
  return { type: 9, data: { custom_id: 'wz:cmodal', title: 'Votre demande', components: [
    { type: 1, components: [{ type: 4, custom_id: 'title', label: 'Objet de la demande', style: 1, required: true, min_length: 5, max_length: 140, placeholder: 'Ex. : contestation d’une amende de 5 000 $' }] },
    { type: 1, components: [{ type: 4, custom_id: 'description', label: 'Expliquez votre situation', style: 2, required: true, min_length: 30, max_length: 4000, placeholder: 'Faits, dates, personnes concernées, ce que vous attendez du cabinet…' }] }] } };
}

async function rdvPickLawyer(i, st, lawyerId) {
  st.lawyer_id = lawyerId; await save(discordOf(i), st);
  // Calcul des créneaux des 3 prochaines semaines : réponse différée
  return { defer: { type: 6 }, after: async () => {
    const days = await rdvDays(lawyerId), l = await get('lawyers', lawyerId);
    if (!days.length) return editOriginal(i, { content: '', embeds: [{ color: RED, description: `${l?.display_name || 'Cet avocat'} n’a aucun créneau libre dans les 3 prochaines semaines.` }], components: [{ type: 1, components: [btn('Retour', 'wz:start:rdv'), btn('Annuler', 'wz:cancel', 4)] }] });
    return editOriginal(i, { content: '', embeds: [{ color: GOLD, title: `📅 Disponibilités de ${l?.display_name || 'l’avocat'}`, description: days.slice(0, 10).map(d => `**${dayFr(d.date)}** — ${d.slots.slice(0, 8).map(s => s.time).join(' · ')}${d.slots.length > 8 ? ' …' : ''}`).join('\n') }],
      components: [select('wz:rday', 'Choisir le jour…', days.map(d => ({ label: dayFr(d.date).replace(/^./, c => c.toUpperCase()), value: d.date, description: `${d.slots.length} créneau${d.slots.length > 1 ? 'x' : ''} libre${d.slots.length > 1 ? 's' : ''} · dès ${d.slots[0].time}` }))), { type: 1, components: [btn('Annuler', 'wz:cancel', 4)] }] });
  } };
}
