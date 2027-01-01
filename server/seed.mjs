// Contenu de départ, inséré une seule fois dans une base Firebase vide :
// catalogue des prestations (module pénal + actes) et 3 actualités d'exemple.
import { waitUntil } from '@vercel/functions';
import { rtdb } from './store.mjs';
import { seedServiceRows, DOC_MODULES, DOMAINS } from '../shared/domains.mjs';
import { all, insert } from './store.mjs';
import { REVERT, ADDED } from './revert-legal.mjs';

const NEWS = [
  { slug: 'ouverture-cabinet-los-santos', title: 'Le cabinet ouvre ses bureaux à Rockford Hills', category: 'Le cabinet',
    excerpt: 'Après plusieurs mois de préparation, Dominion Law Firm - Avocat & Conseil accueille ses premiers clients dans ses nouveaux locaux.',
    body: "Le cabinet Dominion Law Firm - Avocat & Conseil ouvre officiellement ses portes à Rockford Hills. Nos avocats reçoivent sur rendez-vous, du lundi au samedi.\n\nLes demandes peuvent être déposées directement depuis votre espace client, après connexion avec votre compte Discord. Chaque demande reçoit un numéro de dossier et vous pouvez en suivre l'avancement en temps réel." },
  { slug: 'garde-a-vue-vos-droits', title: 'Garde à vue : ce que vous pouvez exiger', category: 'Droit pénal',
    excerpt: "Droit au silence, droit à un avocat, durée de la retenue : les règles à connaître avant d'être interrogé.",
    body: "Toute personne interpellée par le LSPD ou le BCSO peut demander l'assistance d'un avocat avant son interrogatoire.\n\nDemandez explicitement votre avocat, ne signez aucune déclaration sans l'avoir relue et notez l'heure de votre interpellation. Notre permanence pénale peut être contactée depuis le site ou depuis notre serveur Discord." },
  { slug: 'contester-une-amende', title: 'Contester une amende routière : délais et méthode', category: 'Droit routier',
    excerpt: "Une contravention n'est pas définitive tant que les délais de contestation ne sont pas expirés.",
    body: "Vous avez reçu une amende que vous estimez injustifiée ? Conservez le ticket, les captures et le nom de l'agent.\n\nDéposez une demande dans la catégorie « Droit administratif et routier » en joignant ces éléments. L'avocat attribué vous indiquera la procédure applicable sur le serveur." }
];

const LEGAL_GAV_BODY = "En garde à vue, vous avez droit à un avocat, au silence, à un appel téléphonique et à être informé des faits (CPP 226-3). Votre avocat est contacté immédiatement : vous avez 15 minutes d'entretien confidentiel avec lui, et aucune audition ne peut commencer sans lui avant 30 minutes (CPP 226-4).\n\nLa garde à vue dure 24 heures, prolongeable jusqu'à 96 heures pour les infractions graves (CPP 226-2). Tout manquement à ces règles peut faire annuler la garde à vue et les actes qui en découlent (CPP 226-6). Demandez explicitement votre avocat et ne signez aucune déclaration sans l'avoir relue. Source : Code de procédure pénale de FratWorld, sur LégiFrat.";

let done = false;
export async function ensureSeeded() {
  if (done) return;
  const r = await rtdb.txn('meta/seeded', v => (v ? undefined : new Date().toISOString()));
  if (r.committed) {
    // Une seule écriture groupée (rapide, sous le délai des fonctions Netlify)
    const t = new Date().toISOString();
    const patch = {};
    const rows = seedServiceRows();
    rows.forEach((s, i) => {
      const id = i + 1;
      patch[`tables/services/${id}`] = { id, domain: s.domain, group_name: s.group, name: s.name, description: s.description || null,
        price: s.price, price_unit: s.unit || null, sort_order: s.sort, active: true, created_at: t };
    });
    NEWS.forEach((n, i) => { patch[`tables/news/${i + 1}`] = { id: i + 1, ...n, published: true, created_at: t }; });
    patch['counters/services'] = rows.length;
    patch['counters/news'] = NEWS.length;
    await rtdb.patch('', patch);
  }
  await upgradeCatalog();
  await seedCompanies();
  await fileOldContracts();
  await cleanStaffReps();
  await casinoRestauration();
  await travisNote();
  await travisCase();
  done = true;
  import('./legal-news.mjs').then(m => m.announceLegalNews()).catch(() => null);
  waitUntil(import('./reviews.mjs').then(m => m.connectReviews()).catch(e => console.error('[avis]', e.message)));
}

// Une fois : note de préparation du dossier Travis Miller (PPA saisi en DEFCON 2), dans « Mes notes » de Michael Castellano
async function travisNote() {
  const r = await rtdb.txn('meta/note_travis_v', v => (Number(v) >= 1 ? undefined : 1));
  if (!r.committed) return;
  const u = (await all('users')).find(x => /castellano/i.test(`${x.rp_name || ''} ${x.global_name || ''} ${x.username || ''}`) && Math.max(x.site_role || 0, x.discord_role || 0) >= 1);
  if (!u) return;
  await insert('lawyer_notes', { author_id: u.id, author: u.rp_name || u.global_name || u.username, title: 'Restitution du PPA — rendez-vous au commissariat puis au DOJ', client: 'Travis Miller', case_number: '',
    services: ['Contestation d’une saisie judiciaire', 'Demande de classement sans suite', 'Dépôt de plainte'].map(x => x.replace('’', "'")),
    body: [
      '## Faits',
      '- PPA obtenu le 29/11/2026 (document physique, Government of Los Santos County).',
      '- Ville en DEFCON 2 depuis 4 jours : les civils ne peuvent plus passer le PPA.',
      '- Contrôle FRPD : arme ni sortie ni visible. Arme et PPA retenus, PPA déclaré « non valide ».',
      '- Arme de poing achetée 550.000 $ (argent propre) à un particulier : NON recensée.',
      '## Objectif',
      '- 1. Récupérer le PPA (priorité). 2. Arme : ne pas la réclamer, éviter les poursuites.',
      '## Demandes à faire (par écrit)',
      '- Le texte qui rend le PPA invalide.',
      '- L’acte officiel instaurant le DEFCON 2 et ses mesures (aucun texte trouvé sur LégiFrat ni dans le règlement du serveur).',
      '- Le procès-verbal de la saisie et l’identité des agents (CPP, art. 510-4).',
      '## Arguments PPA',
      '- PPA délivré AVANT le DEFCON : une mesure non publiée ne peut pas annuler un permis déjà délivré.',
      '- CPP, art. 232-1 : désarmement seulement temporaire, pour la durée du contrôle.',
      '- Le Code pénal reconnaît le permis de port civil (art. 360-2, exclusions).',
      '- Séparer les sujets : aucun texte ne dit qu’une arme non recensée annule le PPA.',
      '- Levier, en dernier recours seulement : abus de pouvoir (CP, art. 340-6).',
      '## Arme (défense, pas attaque)',
      '- CP, art. 360-2 : arme non enregistrée = port illégal (jusqu’à 500.000 $ / 10 ans). Saisie justifiée : ne pas la réclamer.',
      '- Si procédure : demander le classement sans suite (CPP, art. 315-2 opportunité ; 315-4 mesures alternatives).',
      '- Bonne foi : argent propre, PPA en règle, arme jamais sortie, coopération.',
      '- Vendeur : vente d’armes sans licence (CP, art. 360-1), délit plus grave. Plainte possible si le client le décide.',
      '## À récupérer auprès du client',
      '- Qui lui a fait passer le PPA (attestation de délivrance).',
      '- Date, heure, lieu du contrôle, matricules des agents, document remis lors de la saisie.',
      '- Nom du vendeur et échanges (seulement s’il veut porter plainte).'
    ].join('\n'), created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
}

// Une fois : le Diamond Casino est passé de « jeux d'argent » à « jeux d'argent et restauration » —
// la restauration devient une activité secondaire (clause alcool CP 430-3/430-4 et postes de restauration dans ses contrats).
async function casinoRestauration() {
  const r = await rtdb.txn('meta/casino_resto_v', v => (Number(v) >= 1 ? undefined : 1));
  if (!r.committed) return;
  const { listCompanies: lc, norm } = await import('./companies.mjs');
  const patch = {};
  for (const co of (await lc()).filter(c => c.sector === 'casino' && norm(c.name).includes('diamond'))) {
    const extra = Array.isArray(co.sectors_extra) ? co.sectors_extra : [];
    if (!extra.includes('restauration')) patch[`tables/companies/${co.id}/sectors_extra`] = [...extra, 'restauration'];
  }
  if (Object.keys(patch).length) await rtdb.patch('', patch);
}

// Une fois : un membre du cabinet inscrit comme représentant d'une entreprise cliente en est retiré,
// et le dossier « Service documentaire » ouvert à son nom passe au représentant de l'entreprise (s'il y en a un).
async function cleanStaffReps() {
  const r = await rtdb.txn('meta/staff_reps_v', v => (Number(v) >= 1 ? undefined : 1));
  if (!r.committed) return;
  const { listCompanies: lc, isStaffUser } = await import('./companies.mjs');
  const U = new Map((await all('users')).map(u => [u.id, u])), patch = {};
  const cos = await lc(), cases = await all('cases');
  for (const co of cos.filter(c => !c.internal)) {
    const keep = co.rep_ids.filter(id => !isStaffUser(U.get(id)));
    if (keep.length !== co.rep_ids.length) patch[`tables/companies/${co.id}/rep_ids`] = keep.length ? keep : null;
    for (const k of cases.filter(k => k.docs_company_id === co.id && isStaffUser(U.get(k.client_id)) && keep.length)) patch[`tables/cases/${k.id}/client_id`] = keep[0];
  }
  if (Object.keys(patch).length) await rtdb.patch('', patch);
}

// Une fois : les contrats déjà rédigés sans dossier rejoignent le dossier « Service documentaire » de leur entreprise
async function fileOldContracts() {
  const r = await rtdb.txn('meta/docs_cases_v', v => (Number(v) >= 1 ? undefined : 1));
  if (!r.committed) return;
  const { listContracts, autoFile } = await import('./contracts.mjs');
  for (const c of (await listContracts()).filter(c => !c.case_id && c.company_id && c.status !== 'refuse').reverse()) await autoFile(c).catch(() => null);
}

// Entreprises du groupe enregistrées d'office (une seule fois) : la direction peut rédiger leurs contrats tout de suite
async function seedCompanies() {
  // Aucune entreprise marquée « le cabinet » : celle qui porte le nom du cabinet l'est d'office
  const { listCompanies: lc } = await import('./companies.mjs');
  const cos = await lc();
  if (cos.length && !cos.some(c => c.internal)) {
    const ours = cos.find(c => /dominion\s+law\s+firm/i.test(c.name));
    if (ours) await (await import('./store.mjs')).update('companies', ours.id, { internal: true });
  }
  let from = 0;
  const r = await rtdb.txn('meta/companies_v', v => { from = Number(v) || 0; return from >= 2 ? undefined : 2; });
  if (!r.committed) return;
  const { findCompanyByName } = await import('./companies.mjs');
  const t = new Date().toISOString();
  for (const c of [
    { name: 'Premium Deluxe Motorsport', sector: 'automobile', activity: 'Vente de véhicules neufs et d’occasion', address: null },
    { name: 'Vanilla Unicorn', sector: 'nuit', activity: 'Club, bar et spectacles', address: null },
    // v2 : le cabinet lui-même, pour les contrats de ses avocats et de son personnel (gratuits)
    { name: 'Dominion Law Firm', sector: 'juridique', activity: 'Avocats et conseil juridique', address: 'Eclipse Boulevard, angle Spanish Avenue', internal: true }
  ].slice(from >= 1 ? 2 : 0)) if (!await findCompanyByName(c.name)) await insert('companies', { ...c, rep_ids: [], created_at: t, updated_at: t });
}

// Mises à jour du catalogue sur une base déjà en ligne (exécutées une seule fois chacune).
//  v3 : retire les références à la législation ajoutées par la v2 (4 novembre 2026).
//  v4 : modules documentaires tarifés, service B2B et grille tarifaire du cabinet.
//  v5 : actes immobiliers complets (bail d'habitation, vente, état des lieux…) et honoraires du droit immobilier.
//  v6 : catalogue élargi (prestataires, partenaires, particuliers, sur mesure) : toute ligne absente est ajoutée.
//  v7 : ce qui se paie au rendez-vous (module pénal, consultations, conseil) est facturé « / acte » et non « / mois ».
//  v8 : grille 2026-12 (prix × 3 à 8 selon la clientèle) : seuls les prix encore à leur valeur d'origine changent.
//  v15 : tarifs incohérents corrigés (demandé par la direction, 1er janvier 2027) : « Audience pénale » masquée, doublon de
//        « Représentation devant le tribunal » (124.900 $) ; audience civile 99.900 $ ; CDI à la semaine ; accès trimestriel (1.099.900 $) au trimestre et non au mois.
//  v14 : Pack Intégral à 1.425.000 $ les 3 semaines (description mise à jour).
//  v13 : Pack Intégral à 499.900 $ la semaine (1 million les 2 semaines), Employeur 299.900 $, Commerce 349.900 $.
//  v12 : packs revus pour faire choisir l'Intégral : Employeur 449.900 $ (sans ruptures), Commerce 549.900 $ (sans société), Intégral 949.900 $ Premium compris.
//  v11 : service documentaire à la semaine (« / semaine »), nouvelle grille et packs Employeur / Commerce / Intégral.
//        Demandé par la direction : tous les prix documentaires sont remis à la grille, même modifiés.
//  v10 : conformité LégiFrat : la grâce relève du Gouverneur (Constitution, art. 8), caution selon le CPP 405-5.
//  v9 : prix d'entrée (consultations, interpellation) et accès B2B revus ; « Heure d'avocat » remplace junior et senior.
// Ce que le cabinet a déjà modifié (prix, texte) n'est jamais écrasé.
async function upgradeCatalog() {
  let from = 0;
  const r = await rtdb.txn('meta/catalog_v', v => { from = Number(v) || 0; return from >= 15 ? undefined : 15; });
  if (!r.committed) return;
  const services = await all('services');
  const key = (d, n) => `${d}|${String(n).toLowerCase()}`;
  const byKey = new Map(services.map(x => [key(x.domain, x.name), x]));
  const patch = {};
  if (from < 3) {
    for (const [d, name, added, original] of REVERT) {
      const cur = byKey.get(key(d, name));
      if (cur && cur.description === added) patch[`tables/services/${cur.id}/description`] = original || null;
    }
    for (const [d, name, added] of ADDED) {
      const cur = byKey.get(key(d, name));
      if (cur && (cur.description || '') === added && (cur.price === null || cur.price === undefined)) patch[`tables/services/${cur.id}`] = null;
    }
    const gav = (await all('news')).find(x => x.slug === 'garde-a-vue-vos-droits' && x.body === LEGAL_GAV_BODY);
    if (gav) patch[`tables/news/${gav.id}/body`] = NEWS[1].body;
  }
  if (from < 4) {
    let next = Math.max(Number(await rtdb.get('counters/services')) || 0, ...services.map(x => Number(x.id) || 0));
    const docGroups = new Set(DOC_MODULES.map(g => g.group));
    const t = new Date().toISOString();
    for (const row of seedServiceRows().filter(x => docGroups.has(x.group))) {
      const cur = byKey.get(key(row.domain, row.name));
      if (cur) {
        if (cur.price === 0 || cur.price === null || cur.price === undefined) {
          patch[`tables/services/${cur.id}/price`] = row.price;
          patch[`tables/services/${cur.id}/price_unit`] = row.unit || null;
          patch[`tables/services/${cur.id}/group_name`] = row.group;
          patch[`tables/services/${cur.id}/sort_order`] = 500 + row.sort;
          if (!cur.description && row.description) patch[`tables/services/${cur.id}/description`] = row.description;
        }
        continue;
      }
      const id = ++next;
      patch[`tables/services/${id}`] = { id, domain: row.domain, group_name: row.group, name: row.name, description: row.description || null,
        price: row.price, price_unit: row.unit || null, sort_order: 500 + row.sort, active: true, created_at: t };
      byKey.set(key(row.domain, row.name), { id });
    }
    patch['counters/services'] = next;
  }
  if (from < 6) {
    // Ajoute seulement les lignes absentes : un prix déjà modifié par le cabinet n'est jamais touché
    let next = Math.max(Number(await rtdb.get('counters/services')) || 0, Number(patch['counters/services']) || 0, ...services.map(x => Number(x.id) || 0));
    const groups = new Set(DOC_MODULES.map(g => g.group));
    const t = new Date().toISOString();
    for (const row of seedServiceRows().filter(x => groups.has(x.group))) {
      if (byKey.has(key(row.domain, row.name))) continue;
      const id = ++next;
      patch[`tables/services/${id}`] = { id, domain: row.domain, group_name: row.group, name: row.name, description: row.description || null,
        price: row.price, price_unit: row.unit || null, sort_order: 500 + row.sort, active: true, created_at: t };
      byKey.set(key(row.domain, row.name), { id });
    }
    patch['counters/services'] = next;
  }
  if (from < 7) {
    // Seulement les lignes encore à leur unité d'origine : une unité choisie par le cabinet n'est jamais touchée
    const was = { penal: '/ mois', 'Analyse de contrat': '', 'Rédaction d’acte sur mesure': '', 'Consultation en droit immobilier': '' };
    for (const row of seedServiceRows().filter(x => x.unit === '/ acte' && (x.domain === 'penal' || x.name in was))) {
      const cur = byKey.get(key(row.domain, row.name));
      const old = row.domain === 'penal' ? was.penal : was[row.name];
      if (cur && (cur.price_unit || '') === old) patch[`tables/services/${cur.id}/price_unit`] = '/ acte';
    }
  }
  if (from < 8) {
    for (const row of seedServiceRows().filter(x => x.price !== x.base)) {
      const cur = byKey.get(key(row.domain, row.name));
      if (cur && Number(cur.price) === Number(row.base) && !patch[`tables/services/${cur.id}`]) patch[`tables/services/${cur.id}/price`] = row.price;
    }
  }
  if (from >= 11 && from < 14) {
    for (const row of seedServiceRows().filter(x => /Packs$/.test(x.group))) {
      const cur = byKey.get(key(row.domain, row.name));
      if (cur && !patch[`tables/services/${cur.id}`]) { patch[`tables/services/${cur.id}/price`] = row.price; patch[`tables/services/${cur.id}/description`] = row.description; }
    }
  }
  if (from >= 14 && from < 15) {
    // Seulement si la ligne est encore à la valeur incohérente relevée sur le site
    const fix = (d, name, price, unit, set) => {
      const cur = byKey.get(key(d, name));
      if (cur && Number(cur.price) === price && (cur.price_unit || '') === unit) for (const [k, v] of Object.entries(set)) patch[`tables/services/${cur.id}/${k}`] = v;
    };
    fix('conseil', 'Audience pénale', 349900, '/ audience', { active: false });
    fix('conseil', 'Audience civile', 249900, '/ audience', { price: 99900 });
    fix('affaires', 'Contrat à Durée Indéterminée (CDI)', 49900, '/ acte', { price_unit: '/ semaine' });
    fix('affaires', 'Accès au service de rédaction — formule trimestrielle', 1099900, '/ mois', { price_unit: '/ trimestre' });
  }
  if (from < 11) {
    const old = byKey.get(key('affaires', 'Accès au service de rédaction — formule mensuelle'));
    if (old && !byKey.has(key('affaires', 'Accès au service de rédaction'))) { patch[`tables/services/${old.id}/name`] = 'Accès au service de rédaction'; byKey.set(key('affaires', 'Accès au service de rédaction'), old); }
    const tri = byKey.get(key('affaires', 'Accès au service de rédaction — formule trimestrielle'));
    if (tri) patch[`tables/services/${tri.id}/active`] = false;
    let next = Math.max(Number(await rtdb.get('counters/services')) || 0, Number(patch['counters/services']) || 0, ...services.map(x => Number(x.id) || 0));
    const t = new Date().toISOString();
    for (const row of seedServiceRows().filter(x => x.doc)) {
      const cur = byKey.get(key(row.domain, row.name));
      if (cur && !patch[`tables/services/${cur.id}`]) {
        patch[`tables/services/${cur.id}/price`] = row.price;
        patch[`tables/services/${cur.id}/price_unit`] = '/ semaine';
        if (/Packs$/.test(row.group) || row.name === 'Accès au service de rédaction') patch[`tables/services/${cur.id}/description`] = row.description;
        continue;
      }
      if (cur) continue;
      const id = ++next;
      patch[`tables/services/${id}`] = { id, domain: row.domain, group_name: row.group, name: row.name, description: row.description || null,
        price: row.price, price_unit: '/ semaine', sort_order: 400 + row.sort, active: true, created_at: t };
      byKey.set(key(row.domain, row.name), { id });
    }
    patch['counters/services'] = next;
  }
  if (from < 10) {
    const g = byKey.get(key('penal', 'Demande de grâce présidentielle'));
    if (g && !byKey.has(key('penal', 'Demande de grâce auprès du Gouverneur'))) patch[`tables/services/${g.id}/name`] = 'Demande de grâce auprès du Gouverneur';
    const c = byKey.get(key('penal', 'Libération sous caution'));
    if (c && c.description === 'Demande de mise en liberté lorsque le règlement du serveur le prévoit.') patch[`tables/services/${c.id}/description`] = DOMAINS[0].services.find(x => x[0] === 'Libération sous caution')[1];
  }
  if (from < 9) {
    // Prix ajustés : seulement s'ils sont encore à la valeur de la grille v8 (ou d'origine)
    for (const row of seedServiceRows().filter(x => x.price !== x.scaled)) {
      const cur = byKey.get(key(row.domain, row.name));
      if (cur && [Number(row.scaled), Number(row.base)].includes(Number(cur.price))) patch[`tables/services/${cur.id}/price`] = row.price;
    }
    const jr = byKey.get(key('conseil', 'Heure d’avocat junior')), sr = byKey.get(key('conseil', 'Heure d’avocat senior'));
    if (jr && !byKey.has(key('conseil', 'Heure d’avocat'))) {
      patch[`tables/services/${jr.id}/name`] = 'Heure d’avocat';
      patch[`tables/services/${jr.id}/description`] = 'Travail d’un avocat du cabinet, taux horaire.';
      if ([9900, 49900].includes(Number(jr.price))) patch[`tables/services/${jr.id}/price`] = 49900;
    }
    if (sr && sr.active !== false) patch[`tables/services/${sr.id}/active`] = false;
    const as = byKey.get(key('conseil', 'Heure d’avocat associé'));
    if (as && as.description === 'Travail d’un avocat associé, taux horaire.') patch[`tables/services/${as.id}/description`] = 'Travail d’un associé fondateur, taux horaire.';
  }
  if (Object.keys(patch).length) await rtdb.patch('', patch);
}

// Une fois : Travis Miller = compte « ZAZA » ; sa note devient un dossier confié à Michael Castellano (affaires en cours)
async function travisCase() {
  const users = await all('users');
  const zaza = users.filter(x => [x.username, x.global_name, x.rp_name].some(v => /^\s*zaza\s*$/i.test(String(v || ''))));
  const note = (await all('lawyer_notes')).find(n => /travis/i.test(n.client || '') && !n.case_number);
  if (zaza.length !== 1 || !note) return; // compte introuvable ou ambigu : bouton « Ouvrir un dossier » sur la note
  const r = await rtdb.txn('meta/case_travis_v', v => (Number(v) >= 1 ? undefined : 1));
  if (!r.committed) return;
  const author = users.find(u => u.id === note.author_id);
  if (!author) return;
  const { caseFromNote } = await import('./routes/notes.mjs');
  const { enrichUser } = await import('./session.mjs');
  await caseFromNote(note, await enrichUser(author), { client_id: zaza[0].id, domain: 'penal' }).catch(e => console.error('travisCase', e.message));
}
