// Contrats de travail générés depuis Discord (/contrat) : PDF, signatures employeur et salarié, validation du cabinet.
// Le contenu ne cite que des textes publiés de FratWorld (décret 2026-011 sur la tenue de travail, CGI 220-4 sur les salaires).
import site from '../site.config.mjs';
import { all, get, insert, update, now, nextId, addEvent } from './store.mjs';
import { sectorLabel, SECTOR_BY_KEY, companySectorLabel, sectorsOf, payLabel } from '../shared/sectors.mjs';
import { DOC_BY_KEY, FAMILIES } from '../shared/documents.mjs';
import { contractToCompany } from './company-channel.mjs';
import { contractSection } from '../shared/company-profile.mjs';

// Plusieurs postes : « A », « A et B », « A, B et C »
export const joinTitles = t => t.length < 2 ? (t[0] || '') : `${t.slice(0, -1).join(', ')} et ${t[t.length - 1]}`;
export const postsOf = c => c.positions?.length ? c.positions : [{ title: c.position, missions: c.missions || [] }];
const missionLines = c => {
  const P = postsOf(c);
  if (P.length < 2) return P[0].missions.length ? ['Ses missions principales sont les suivantes :', ...P[0].missions.map(m => `• ${m}`)] : [];
  return P.flatMap(p => p.missions.length ? [`Au poste de ${p.title}, ses missions principales sont les suivantes :`, ...p.missions.map(m => `• ${m}`)] : []);
};

export const CONTRACT_TYPES = {
  CDI: 'Contrat à Durée Indéterminée (CDI)',
  CDD: 'Contrat à Durée Déterminée (CDD)',
  CTT: 'Contrat de Travail Temporaire (CTT)'
};
// Documents des autres modules (RH, rupture, commercial, sociétés) : même table, champ « doc »
export const docOf = c => (c?.doc && DOC_BY_KEY[c.doc]) || null;
export const titleOf = c => docOf(c)?.titleOf?.(c.fields) || docOf(c)?.title || CONTRACT_TYPES[c.type] || c.type;
export const partyName = c => c.doc ? (c.party?.name || '') : `${c.employee?.first_name || ''} ${c.employee?.last_name || ''}`.trim();
// Le document attend-il la signature d'une autre partie (salarié, cocontractant) ?
export const needsCounter = c => c.doc ? !!docOf(c)?.party?.countersign : true;
// Modifiable tant que l'entreprise ou le client n'a pas signé : acte préparé par le cabinet en attente de l'entreprise,
// ou acte qui attend encore la signature de l'autre partie (client, salarié, représentant)
export const unsignedByClient = c => c.status === 'entreprise' || (c.status === 'signature' && !c.signatures?.employee);
export const contractStatus = { entreprise: 'À signer par l’entreprise', signature: 'En attente des signatures', validation: 'En attente de validation du cabinet', valide: 'Validé', refuse: 'Refusé' };

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const dateFr = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${Number(d) === 1 ? '1er' : Number(d)} ${MONTHS[Number(m) - 1]} ${y}`; };
// Montants avec un point entre les milliers : 2.500.000 $
const money = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`;
// Les polices standard du PDF ne couvrent que le jeu WinAnsi : on remplace le reste
const clean = s => String(s ?? '').replace(/[  ]/g, ' ').replace(/[^\x20-\x7E¡-ÿ€‘’“”«»–—…•œŒŠšŽžŸ]/g, '').trim();

// « 27/05/2000 », « 27-05-2000 », « 2000-05-27 » → AAAA-MM-JJ (ou null)
export function parseBirth(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? t : null;
}

// Rémunération : fixe, fixe + commissions, ou commissions seules
const PER = p => (p === 'semaine' ? 'par semaine' : 'par mois');
const rate = r => `${String(r).replace('.', ',')} %`;
export function payText(c) {
  const mode = c.salary_mode || 'fixe', per = PER(c.salary_period);
  if (mode === 'fixe') return [`En contrepartie de son travail, le Salarié perçoit une rémunération de ${money(c.salary)} ${per}, versée à terme échu.`];
  if (mode === 'ca') {
    const period = per === 'par semaine' ? 'de la semaine' : 'du mois';
    const tiers = c.ca_tiers || [];
    return [
      c.ca_type === 'paliers'
        ? `En contrepartie de son travail, le Salarié perçoit une rémunération variable, fixée selon le chiffre d’affaires ${period} de l’Entreprise, d’après le barème suivant :`
        : `En contrepartie de son travail, le Salarié perçoit une rémunération variable égale à ${rate(c.ca_rate)} du chiffre d’affaires ${period} de l’Entreprise.`,
      ...(c.ca_type === 'paliers' ? tiers.map((t, i) => `• Chiffre d’affaires ${tiers[i + 1] ? `de ${money(t.from)} à moins de ${money(tiers[i + 1].from)}` : `à partir de ${money(t.from)}`} : ${money(t.pay)} ${per}.`) : []),
      `Le chiffre d’affaires s’entend des recettes encaissées par l’Entreprise au cours de la période et inscrites à son registre des recettes (CGI, art. 220-3). Le Salarié peut demander à consulter le relevé qui sert au calcul.`,
      ...(c.salary > 0 ? [`Quel que soit le chiffre d’affaires, l’Employeur garantit au Salarié une rémunération minimale de ${money(c.salary)} ${per}.`] : [c.ca_type === 'paliers' && tiers[0]?.from > 0 ? `En dessous de ${money(tiers[0].from)} de chiffre d’affaires, aucune rémunération variable n’est due pour la période.` : 'Une période sans chiffre d’affaires ne donne lieu à aucune rémunération variable.']),
      ...(c.salary_cap ? [`La rémunération du Salarié est plafonnée à ${money(c.salary_cap)} ${per}.`] : []),
      `La rémunération est calculée et versée ${per === 'par semaine' ? 'chaque semaine' : 'chaque mois'}, à terme échu, avec le détail du calcul. Elle entre dans l’enveloppe des salaires de l’Entreprise, qui ne peut dépasser le bénéfice brut diminué de l’impôt (CGI, art. 220-4).`
    ];
  }
  const com = `une commission de ${rate(c.commission_rate)} calculée sur ${c.commission_base}`;
  return [
    mode === 'mixte'
      ? `En contrepartie de son travail, le Salarié perçoit une rémunération composée d’une partie fixe de ${money(c.salary)} ${per} et d’une partie variable : ${com}.`
      : `En contrepartie de son travail, le Salarié est rémunéré exclusivement à la commission : ${com}.${c.salary > 0 ? ` Si le total des commissions d’une période est inférieur à ${money(c.salary)}, l’Employeur lui verse ce montant minimum garanti.` : ''}`,
    `Les commissions sont calculées à partir des ventes inscrites au registre de l’Entreprise (CGI, art. 220-3). Elles sont versées ${per === 'par semaine' ? 'chaque semaine' : 'chaque mois'}, avec le détail des ventes concernées. Une vente annulée ou non payée par le client ne donne pas lieu à commission.`
  ];
}

// ── Texte du contrat (articles)
function articles(c) {
  const T = c.type, emp = `${c.employee.first_name} ${c.employee.last_name}`;
  const nature = {
    CDI: 'un Contrat de Travail à Durée Indéterminée. La relation de travail se poursuit sans terme prédéterminé ; chacune des parties peut y mettre fin dans le respect du préavis prévu à l’article Rupture du contrat.',
    CDD: `un Contrat de Travail à Durée Déterminée${c.duration ? `, conclu pour une durée de ${c.duration}` : ''}. Le contrat prend fin à l’échéance de ce terme, sauf renouvellement par avenant écrit signé des deux parties.`,
    CTT: `un Contrat de Travail Temporaire${c.duration ? ` pour une mission d’une durée de ${c.duration}` : ''}. Le contrat prend fin à l’issue de la mission, sauf prolongation par avenant écrit signé des deux parties.`
  }[T];
  const out = [
    ['Engagement et nature du contrat', [
      'Entre les soussignés :',
      `L’Entreprise ${c.company}${c.company_address ? `, ayant son siège à ${c.company_address}` : ''}, représentée par ${c.employer_name}, ci-après dénommée « l’Employeur »,`,
      `Et ${emp}, né(e) le ${dateFr(c.employee.birth_date)} à ${c.employee.birth_place}, ci-après dénommé(e) « le Salarié »,`,
      `Il est conclu ${nature}`,
      ...(c.sector ? [`L’Entreprise exerce son activité dans ${sectorsOf(c).length > 1 ? `les secteurs « ${sectorsOf(c).map(k => SECTOR_BY_KEY[k].label).join(' » et « ')} »` : `le secteur « ${SECTOR_BY_KEY[c.sector]?.label || 'Autre activité'} »`}${c.activity ? ` : ${c.activity}` : ''}. Le Salarié exerce ses fonctions exclusivement dans le cadre de ${sectorsOf(c).length > 1 ? 'ces activités' : 'cette activité'}.`] : []),
      'Le présent contrat est la convention par laquelle l’Employeur engage le Salarié à accomplir un travail sous sa subordination, contre une rémunération.'
    ]],
    ['Fonctions et missions', [
      postsOf(c).length > 1
        ? `Le Salarié est engagé pour occuper ${postsOf(c).length} postes au sein de l’Entreprise : ${joinTitles(postsOf(c).map(p => p.title))}. Il exerce l’ensemble de ces fonctions sous l’autorité hiérarchique de l’Employeur, dans le cadre d’un seul contrat et d’une seule rémunération.`
        : `Le Salarié est engagé en qualité de ${c.position} et exercera ses fonctions sous l’autorité hiérarchique de l’Employeur.`,
      ...missionLines(c),
      'Le Salarié s’engage à exécuter ses missions avec diligence, loyauté et probité. Toute modification substantielle de la qualification, de la rémunération ou du lieu de travail nécessite un avenant écrit signé des deux parties.'
    ]],
    ['Prise de fonction et période d’essai', [
      `La prise de fonction effective du Salarié intervient le ${dateFr(c.start_date)}.`,
      c.trial_days > 0
        ? `Le contrat est soumis à une période d’essai de ${c.trial_days} jours calendaires à compter de la prise de fonction. Pendant cette période, chacune des parties peut mettre fin au contrat sans motif ni indemnité, par notification écrite.`
        : 'Le contrat n’est soumis à aucune période d’essai.'
    ]],
    ['Lieu de travail', [
      `Le lieu d’exécution habituel du contrat est situé à : ${c.workplace || c.company_address || 'le siège de l’Entreprise'}. Les déplacements nécessaires aux missions sont pris en charge par l’Employeur.`
    ]],
    ['Durée du travail', [
      c.hours_mode === 'variable'
        ? 'Le Salarié occupe un poste de cadre : ses horaires sont variables. Il organise librement son temps de travail en fonction de ses missions, des heures d’ouverture et des besoins de l’Entreprise, sans nombre d’heures fixe par semaine.'
        : `La durée de travail du Salarié est fixée à ${c.hours} heures par semaine, selon les horaires en vigueur dans l’Entreprise. L’Employeur tient un registre des heures effectuées.`
    ]],
    ['Rémunération', [
      ...payText(c),
      'Conformément au Code général des impôts de FratWorld (art. 220-4), les salaires sont payés sur le bénéfice de l’Entreprise après impôt. Toute évolution de la rémunération fait l’objet d’un avenant écrit.'
    ]],
    ['Tenue de travail', [
      'Conformément au décret n° 2026-011, l’Employeur fournit gratuitement au Salarié une tenue identifiable portant le logo ou le nom de l’Entreprise. Le Salarié la porte lorsqu’il est au contact du public ou visible depuis la voie publique.'
    ]],
    ['Obligations du Salarié', [
      'Le Salarié respecte le règlement intérieur et les consignes de l’Employeur, ainsi que ses obligations de loyauté, de discrétion et de confidentialité. Il ne divulgue aucune information confidentielle de l’Entreprise.',
      'Cumul d’emplois : le Salarié peut occuper un ou plusieurs autres emplois dans d’autres entreprises, à condition que ses horaires restent compatibles avec le présent contrat. Il informe l’Employeur de ces emplois et ne travaille pas pour une entreprise concurrente directe sans son accord écrit.',
      'Il signale sans délai tout incident ou risque pour la sécurité du lieu de travail, des personnes ou des biens.'
    ]],
    ['Obligations de l’Employeur', [
      'L’Employeur fournit au Salarié le travail convenu et les moyens de l’exécuter, verse la rémunération aux échéances prévues, garantit un environnement de travail sûr et respecte la dignité du Salarié, sans discrimination ni harcèlement.'
    ]],
    ['Congés et absences', [
      'Le Salarié bénéficie de congés selon les usages de l’Entreprise. Toute absence est signalée au plus tôt à la direction et, si nécessaire, justifiée.'
    ]],
    ['Rupture du contrat', [
      T === 'CDI'
        ? 'Hors période d’essai et sauf faute grave, chacune des parties peut mettre fin au contrat par notification écrite, en respectant un préavis de 7 jours. À la fin du contrat, l’Employeur remet au Salarié un certificat de travail et un reçu pour solde de tout compte.'
        : 'Hors période d’essai, le contrat ne peut être rompu avant son terme que d’un commun accord, pour faute grave ou en cas de force majeure. À la fin du contrat, l’Employeur remet au Salarié un certificat de travail et un reçu pour solde de tout compte.'
    ]]
  ];
  const fonctionnement = contractSection(c.company_profile);
  if (fonctionnement) out.push(fonctionnement);
  if (c.required_clauses?.length) out.push(['Obligations liées à l’activité de l’Entreprise', c.required_clauses.map(k => `${k.title}. ${k.text}`)]);
  const extra = [...(c.clause_list || []).map(k => `${k.title} : ${k.text}`), ...String(c.clauses || '').split(/\n+/).map(s => s.trim()).filter(Boolean)];
  if (extra.length) out.push(['Clauses particulières', extra]);
  out.push(['Loi applicable et litiges', [
    'Le présent contrat est régi par le droit de l’État de FratWorld. Les parties s’engagent à rechercher une solution amiable avant tout recours ; à défaut, le litige relève des juridictions compétentes de l’État.',
    'Le présent contrat prend effet à la date de signature par les deux parties et constitue l’intégralité de leur accord.'
  ]]);
  if (c.tier === 'premium') out.push(['Annexe — Fiche de poste', [
    `Poste${postsOf(c).length > 1 ? 's' : ''} : ${c.position}. Rattachement : ${c.employer_name}${c.employer_title ? `, ${c.employer_title}` : ''}.`,
    `Rémunération : ${c.salary_mode === 'ca' ? payLabel(c).replace(/^./, x => x.toLowerCase()) : (c.salary_mode || 'fixe') === 'fixe' ? `${money(c.salary)} ${PER(c.salary_period)}` : `${c.salary_mode === 'mixte' ? `${money(c.salary)} ${PER(c.salary_period)} + ` : ''}${rate(c.commission_rate)} de commission`}.`,
    `Lieu de travail : ${c.workplace || c.company_address || 'le siège de l’Entreprise'}. ${c.hours_mode === 'variable' ? 'Horaires : variables (cadre).' : `Durée hebdomadaire : ${c.hours} heures.`} Prise de fonction : ${dateFr(c.start_date)}.`,
    ...(c.missions.length ? ['Missions et résultats attendus :', ...(postsOf(c).length > 1
      ? postsOf(c).filter(p => p.missions.length).map(p => `• ${p.title} : ${p.missions.join(' ; ')}.`)
      : c.missions.map(m => `• ${m}`))] : []),
    `Un entretien de suivi a lieu dans les 14 jours suivant la prise de fonction${c.trial_days > 0 ? ', avant la fin de la période d’essai' : ''}. Il fait l’objet d’un compte rendu écrit remis au Salarié.`
  ]]);
  return out;
}

// Texte d'un document des autres modules : corps du modèle, obligations du secteur, clauses choisies
function docArticles(c) {
  const d = docOf(c);
  const out = d ? d.body(c.fields || {}, c).map(([n, p]) => [n, p.flatMap(x => String(x ?? '').split(/\n+/)).map(x => x.trim()).filter(Boolean)]) : [];
  if (c.required_clauses?.length) out.push(['Obligations liées à l’activité de l’Entreprise', c.required_clauses.map(k => `${k.title}. ${k.text}`)]);
  const extra = [...(c.clause_list || []).map(k => `${k.title} : ${k.text}`), ...String(c.clauses || '').split(/\n+/).map(s => s.trim()).filter(Boolean)];
  if (extra.length) out.push(['Clauses particulières', extra]);
  // La loi applicable reste le dernier article
  const law = out.findIndex(([n]) => n === 'Loi applicable et litiges');
  if (law >= 0 && law < out.length - 1) out.push(...out.splice(law, 1));
  return out;
}

// ── Mise en page PDF (A4)

export async function contractPdf(c) {
  // pdf-lib n'est chargé qu'ici : les commandes Discord répondent vite, même au démarrage à froid
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const GOLD = rgb(0.69, 0.55, 0.34), INK = rgb(0.1, 0.1, 0.12), MUTED = rgb(0.42, 0.42, 0.45), SOFT = rgb(0.98, 0.97, 0.95), LINE = rgb(0.85, 0.8, 0.72);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${titleOf(c)} — ${c.ref}`); pdf.setAuthor(site.name); pdf.setCreator(site.name);
  const F = { r: await pdf.embedFont(StandardFonts.Helvetica), b: await pdf.embedFont(StandardFonts.HelveticaBold), i: await pdf.embedFont(StandardFonts.HelveticaOblique),
    s: await pdf.embedFont(StandardFonts.TimesRomanBold), si: await pdf.embedFont(StandardFonts.TimesRomanItalic) };
  const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M;
  let page, y;
  const newPage = () => {
    page = pdf.addPage([W, H]); y = H - M;
    const wm = clean(site.name).toUpperCase(), ws = Math.min(64, (640 / F.s.widthOfTextAtSize(wm, 64)) * 64);
    page.drawText(wm, { x: W / 2 - F.s.widthOfTextAtSize(wm, ws) * 0.41, y: H / 2 - F.s.widthOfTextAtSize(wm, ws) * 0.29, size: ws, font: F.s, color: GOLD, opacity: 0.05, rotate: { type: 'degrees', angle: 35 } });
  };
  const wrap = (text, font, size, width) => {
    const words = clean(text).split(/\s+/), lines = []; let line = '';
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (font.widthOfTextAtSize(t, size) > width && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    return lines;
  };
  const ensure = h => { if (y - h < M + 30) newPage(); };
  const para = (text, { font = F.r, size = 10, color = INK, indent = 0, gap = 6, lh = 1.45 } = {}) => {
    for (const l of wrap(text, font, size, CW - indent)) { ensure(size * lh); page.drawText(l, { x: M + indent, y: y - size, size, font, color }); y -= size * lh; }
    y -= gap;
  };
  newPage();
  // En-tête : entreprise · préparé par le cabinet
  page.drawRectangle({ x: M, y: y - 62, width: CW, height: 62, color: SOFT });
  page.drawRectangle({ x: M, y: y - 64, width: CW, height: 2, color: GOLD });
  page.drawText(clean(c.company || c.party?.name || ''), { x: M + 16, y: y - 28, size: 17, font: F.s, color: INK });
  const sub = c.company ? [c.sector && companySectorLabel(c), c.company_address].filter(Boolean).join('  ·  ') : c.client_user_id ? 'Client particulier' : '';
  const prep = 'PRÉPARÉ PAR', cab = clean(site.name);
  if (sub) { // le sous-titre s'arrête avant le nom du cabinet, à droite
    const room = CW - 48 - F.s.widthOfTextAtSize(cab, 11); let t = clean(sub);
    while (t.length > 4 && F.r.widthOfTextAtSize(t, 9) > room) t = t.slice(0, -2).trimEnd() + '…';
    page.drawText(t, { x: M + 16, y: y - 46, size: 9, font: F.r, color: MUTED });
  }
  page.drawText(prep, { x: M + CW - 16 - F.b.widthOfTextAtSize(prep, 7.5), y: y - 24, size: 7.5, font: F.b, color: GOLD });
  page.drawText(cab, { x: M + CW - 16 - F.s.widthOfTextAtSize(cab, 11), y: y - 40, size: 11, font: F.s, color: INK });
  y -= 100;
  const d = docOf(c);
  const kicker = clean(d ? (d.kicker || FAMILIES[d.family]) : 'Contrat de travail').toUpperCase();
  page.drawText(kicker, { x: W / 2 - F.b.widthOfTextAtSize(kicker, 8) / 2, y, size: 8, font: F.b, color: GOLD }); y -= 26;
  const title = clean(titleOf(c)), ts = Math.min(20, (CW / Math.max(1, F.s.widthOfTextAtSize(title, 20))) * 20);
  page.drawText(title, { x: W / 2 - F.s.widthOfTextAtSize(title, ts) / 2, y, size: ts, font: F.s, color: INK }); y -= 14;
  page.drawRectangle({ x: W / 2 - 30, y, width: 60, height: 1.5, color: GOLD }); y -= 22;
  const ref = `Référence : ${c.ref}  ·  Établi le ${dateFr(c.created_at)}`;
  page.drawText(clean(ref), { x: M + CW - F.r.widthOfTextAtSize(clean(ref), 8.5), y, size: 8.5, font: F.r, color: MUTED });
  if (c.tier === 'premium') {
    const pt = 'ÉDITION PREMIUM', pw = F.b.widthOfTextAtSize(pt, 7.5) + 16;
    page.drawRectangle({ x: M, y: y - 5, width: pw, height: 16, color: GOLD });
    page.drawText(pt, { x: M + 8, y: y, size: 7.5, font: F.b, color: rgb(1, 1, 1) });
  }
  y -= 26;
  // Les lettres et attestations n'ont pas d'articles numérotés
  const numbered = !d || (d.party?.countersign && !d.party.ack);

  (d ? docArticles(c) : articles(c)).forEach(([name, paras], k) => {
    ensure(60);
    page.drawText(clean(numbered && !/^Annexe/.test(name) ? `ARTICLE ${k + 1} — ${name.toUpperCase()}` : name.toUpperCase()), { x: M, y: y - 12, size: 11.5, font: F.s, color: INK }); y -= 18;
    page.drawRectangle({ x: M, y, width: CW, height: 0.8, color: LINE }); y -= 10;
    for (const p of paras) para(p.startsWith('• ') ? p : p, { indent: p.startsWith('• ') ? 12 : 0, gap: p.startsWith('• ') ? 1 : 6 });
    y -= 6;
  });

  // Signatures
  ensure(170);
  y -= 6;
  const st = 'SIGNATURES';
  page.drawText(st, { x: W / 2 - F.s.widthOfTextAtSize(st, 12) / 2, y: y - 12, size: 12, font: F.s, color: INK }); y -= 22;
  page.drawRectangle({ x: M, y, width: CW, height: 1, color: GOLD }); y -= 20;
  const cols = needsCounter(c) && !d?.cabinetFirst ? 3 : 2, colW = (CW - (cols - 1) * 16) / cols;
  const { drawSignatureCard, signatureCard } = await import('./signatures.mjs');
  const sig = async (k, label, name, sub, s, pending, cabinet = false) => {
    const x = M + k * (colW + 16);
    page.drawText(label, { x, y, size: 7.5, font: F.b, color: GOLD });
    const by = y - 76;
    // Carte de signature (fondu) : posée directement sur la page, sans cadre ni fond
    if (!(cabinet && s && !s.offline && signatureCard(s.name))) page.drawRectangle({ x, y: by, width: colW, height: 64, borderColor: LINE, borderWidth: 0.8, borderDashArray: [3, 2], color: s ? SOFT : undefined });
    // Signature d'un avocat pour le cabinet : sa carte de signature dans le cadre, la date en dessous
    const card = cabinet && s && !s.offline ? await drawSignatureCard(pdf, page, s.name, { x: x + 3, y: by + 3, width: colW - 6, height: 58 }) : 0;
    if (card) {
      const d = `Signé électroniquement le ${dateFr(s.at)}`;
      page.drawText(clean(d), { x: x + colW / 2 - F.r.widthOfTextAtSize(clean(d), 7) / 2, y: by - 40, size: 7, font: F.r, color: MUTED });
    } else if (s) {
      const n = clean(s.name), d = s.offline ? `Signé hors site le ${dateFr(s.at)} (${clean(s.mode)}, attesté par ${clean(s.witness)})` : `Signé électroniquement le ${dateFr(s.at)}`;
      const fs = Math.min(15, ((colW - 14) / Math.max(1, F.si.widthOfTextAtSize(n, 15))) * 15);
      page.drawText(n, { x: x + colW / 2 - F.si.widthOfTextAtSize(n, fs) / 2, y: by + 36, size: fs, font: F.si, color: INK });
      wrap(d, F.r, 7.5, colW - 12).forEach((l, i) => page.drawText(l, { x: x + colW / 2 - F.r.widthOfTextAtSize(l, 7.5) / 2, y: by + 20 - i * 10, size: 7.5, font: F.r, color: MUTED }));
    } else {
      wrap(pending, F.i, 8, colW - 12).forEach((l, i) => page.drawText(l, { x: x + colW / 2 - F.i.widthOfTextAtSize(l, 8) / 2, y: by + 36 - i * 11, size: 8, font: F.i, color: MUTED }));
    }
    const nm = clean(name), sb = clean(sub);
    const ns = Math.min(11, ((colW - 4) / Math.max(1, F.s.widthOfTextAtSize(nm, 11))) * 11);
    page.drawText(nm, { x: x + colW / 2 - F.s.widthOfTextAtSize(nm, ns) / 2, y: by - 16, size: ns, font: F.s, color: INK });
    if (sb) page.drawText(sb, { x: x + colW / 2 - F.r.widthOfTextAtSize(sb, 8) / 2, y: by - 28, size: 8, font: F.r, color: MUTED });
  };
  const S = c.signatures || {};
  const via = c.source === 'site' ? 'En attente de signature en ligne' : 'En attente de signature sur Discord';
  if (d?.cabinetFirst) {
    // Convention du cabinet : le cabinet signe, puis l'entreprise cliente ; sa signature rend l'acte définitif
    await sig(0, 'POUR LE CABINET', c.employer_name, c.employer_title || 'Associé', S.employer, 'En attente de la signature du cabinet', true);
    await sig(1, clean(d.party.label).slice(0, 40), partyName(c), c.party?.title || (c.company ? 'Représentant' : 'En son nom propre'), S.employee, 'En attente de signature en ligne');
  } else {
  // Acte signé en son nom propre (particulier) : la qualité du signataire tient lieu de « pour l'entreprise »
  if (c.individual) await sig(0, clean(d?.selfLabel?.(c.fields) || 'PREMIÈRE PARTIE').slice(0, 40), c.employer_name, 'En son nom propre', S.employer, via);
  else await sig(0, "POUR L'ENTREPRISE", c.employer_name, c.employer_title || (d ? 'Représentant' : 'Employeur'), S.employer, via);
  if (cols === 3) {
    const pt = d?.party, label = pt ? (pt.ack ? `${pt.label} — REÇU EN MAIN PROPRE` : pt.label) : 'LE SALARIÉ';
    await sig(1, clean(label).slice(0, 40), partyName(c), d ? (c.party?.title || (pt.kind === 'salarie' ? 'Salarié' : '')) : (postsOf(c).length > 1 ? postsOf(c).map(p => p.title).join(' / ') : c.position).slice(0, 60), S.employee, via);
  }
  }
  if (!d?.cabinetFirst) await sig(cols - 1, 'POUR LE CABINET', S.cabinet ? S.cabinet.name : site.name, S.cabinet ? 'Avocat — validation' : 'Validation du cabinet', S.cabinet && { ...S.cabinet, name: S.cabinet.name }, 'En attente de validation par un avocat du cabinet', true);
  y -= 128;
  page.drawRectangle({ x: M, y, width: CW, height: 1, color: GOLD }); y -= 16;
  const foot = `${clean(site.name)}  ·  Document ${c.ref}${c.tier === 'premium' ? '  ·  Édition Premium' : ''}  ·  Signatures recueillies ${c.source === 'site' ? 'sur le site du cabinet' : 'via Discord'}`;
  page.drawText(foot, { x: W / 2 - F.r.widthOfTextAtSize(foot, 7.5) / 2, y, size: 7.5, font: F.r, color: MUTED });

  const pages = pdf.getPages();
  const { officialMention } = await import('./letters.mjs');
  const om = clean(officialMention(c.ref));
  pages.forEach((p, i) => { const t = `${c.ref}  ·  Page ${i + 1} / ${pages.length}`; p.drawText(t, { x: W - M - F.r.widthOfTextAtSize(t, 7), y: 28, size: 7, font: F.r, color: MUTED });
    p.drawText(om, { x: M, y: 16, size: 6.5, font: F.i || F.r, color: MUTED }); });
  return Buffer.from(await pdf.save());
}

// ── Enregistrement
export async function createContract(data) {
  const seq = await nextId('contract_ref');
  const t = now();
  return insert('contracts', { ...data, ref: `${data.doc ? 'AC-DOC' : 'AC-CT'}-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, status: 'signature', signatures: {}, created_at: t, updated_at: t });
}
// Firebase supprime les listes et objets vides (missions, signatures) : on les remet à la lecture
const asList = v => Array.isArray(v) ? v.filter(x => x != null) : v && typeof v === 'object' ? Object.values(v) : [];
const fix = c => c && { ...c, missions: asList(c.missions), signatures: c.signatures || {}, employee: c.employee || {}, clauses: c.clauses || '',
  required_clauses: asList(c.required_clauses), clause_list: asList(c.clause_list), fields: c.fields || {}, party: c.party || null, client_ids: asList(c.client_ids).map(Number) };
export const getContract = async id => fix(await get('contracts', id));
export const listContracts = async () => (await all('contracts')).map(fix).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
export async function signContract(c, party, who) {
  const signatures = { ...(c.signatures || {}), [party]: { name: who.name, discord_id: who.discord_id, at: now() } };
  const status = docOf(c)?.cabinetFirst ? (signatures.employer && signatures.employee ? 'valide' : 'signature')
    : party === 'cabinet' ? 'valide' : (signatures.employer && (signatures.employee || !needsCounter(c)) ? 'validation' : 'signature');
  await update('contracts', c.id, { signatures, status, updated_at: now() });
  const out = { ...c, signatures, status };
  // Salon Discord de l'entreprise : chaque étape, avec le PDF à jour
  await contractToCompany(out, docOf(c)?.cabinetFirst ? (status === 'valide' ? 'conv_done' : 'conv_created') : { employer: 'created', employee: 'signed', cabinet: 'validated' }[party]).catch(() => null);
  return out;
}
export async function refuseContract(c, who) {
  await update('contracts', c.id, { status: 'refuse', refused_by: who.name, updated_at: now() });
  const out = { ...c, status: 'refuse', refused_by: who.name };
  await contractToCompany(out, 'refused').catch(() => null);
  return out;
}

// ── Rattachement à un dossier du cabinet (client particulier, ou entreprise représentée par un citoyen)
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const CLOSED = ['cloture', 'refuse'];
// Étapes de signature propres à chaque acte (contrat de travail, document, convention du cabinet)
const bare = w => { const t = String(w || '').replace(/^(Le |La |Les |L’|L')/i, ''); return t.charAt(0).toUpperCase() + t.slice(1); };
export function signSteps(c) {
  const d = docOf(c), sig = c.signatures || {};
  const who = c.doc ? bare(d?.party?.who) || 'Autre partie' : 'Salarié';
  const steps = d?.cabinetFirst ? [['employer', 'Cabinet'], ['employee', who]]
    : [['employer', c.individual ? bare(d?.selfLabel?.(c.fields || {})) || 'Signataire' : 'Entreprise'], ...(needsCounter(c) ? [['employee', `${who}${d?.party?.ack ? ' (réception)' : ''}`]] : []), ['cabinet', 'Validation du cabinet']];
  return steps.map(([k, label]) => ({ k, label, done: !!sig[k], by: sig[k]?.name || null, offline: !!sig[k]?.offline }));
}
export const contractSummary = c => ({ steps: signSteps(c), id: c.id, ref: c.ref, type: c.doc ? titleOf(c) || c.doc : c.type, type_label: titleOf(c), doc: c.doc || null, family: docOf(c)?.family || 'travail', tier: c.tier || 'standard',
  counter: needsCounter(c), ack: !!docOf(c)?.party?.ack, party_label: c.doc ? docOf(c)?.party?.who || null : 'Le salarié', company: c.company, company_id: c.company_id ?? null, sector: c.sector || null, sector_label: c.sector ? companySectorLabel(c) : null, source: c.source || 'discord', position: c.doc ? (c.fields?.poste || c.fields?.nouveau || '') : c.position,
  employee_name: partyName(c), status: c.status, status_label: contractStatus[c.status],
  signatures: Object.fromEntries(Object.entries(c.signatures || {}).map(([k, v]) => [k, { name: v.name, at: v.at }])), created_at: c.created_at });
export const contractsOfCase = async caseId => (await listContracts()).filter(c => c.case_id === caseId);

// Dossier indiqué dans /contrat (numéro), ou à défaut le seul dossier ouvert « entreprise » du demandeur portant ce nom d'entreprise
export async function findCaseForContract({ number, company, siteUserId, staff }) {
  const cases = await all('cases');
  if (number) {
    const k = cases.find(c => c.number === String(number).trim().toUpperCase());
    if (!k) return { err: `Dossier : aucun dossier ${String(number).trim().toUpperCase()}` };
    if (!staff && k.client_id !== siteUserId) return { err: 'Dossier : ce dossier n’est pas à votre nom sur le site' };
    if (CLOSED.includes(k.status)) return { err: `Dossier : ${k.number} est clôturé` };
    return { kase: k };
  }
  if (!siteUserId) return {};
  const mine = cases.filter(c => c.client_id === siteUserId && c.client_kind === 'entreprise' && !CLOSED.includes(c.status) && norm(c.company) === norm(company));
  return mine.length === 1 ? { kase: mine[0] } : {};
}

// Sans dossier choisi, les contrats d'une entreprise cliente sont rangés dans son dossier « Service documentaire » (créé au besoin).
// Client du dossier : l'auteur s'il représente l'entreprise, sinon son premier représentant. Avocat : le référent du client, sinon l'avocat qui a rédigé.
export async function ensureDocsCase(contract) {
  if (contract.case_id || !contract.company_id) return null;
  const co = await get('companies', contract.company_id);
  if (!co || co.internal) return null;
  const { isStaffUser } = await import('./companies.mjs');
  const users = new Map((await all('users')).map(u => [u.id, u]));
  // Le client du dossier est un représentant de l'entreprise, jamais un membre du cabinet
  const reps = (Array.isArray(co.rep_ids) ? co.rep_ids : Object.values(co.rep_ids || {})).map(Number).filter(id => id && !isStaffUser(users.get(id)));
  const author = users.get(contract.employer_user_id), authorOk = author && !isStaffUser(author);
  const clientId = reps.includes(contract.employer_user_id) ? contract.employer_user_id : reps[0] || (authorOk ? contract.employer_user_id : null);
  if (!clientId) return null;
  const cases = await all('cases');
  const open = cases.find(k => k.docs_company_id === co.id && !CLOSED.includes(k.status));
  if (open && isStaffUser(users.get(open.client_id))) await update('cases', open.id, { client_id: clientId, updated_at: now() });
  if (open) return { ...open, client_id: clientId };
  const client = users.get(clientId);
  const lawyerId = client?.referent_lawyer_id || (author && isStaffUser(author) ? author.id : null);
  const seq = await nextId('case_number'), t = now();
  const k = await insert('cases', { number: `AC-${t.slice(0, 4)}-${String(seq).padStart(4, '0')}`, client_id: clientId, client_kind: 'entreprise', company: co.name,
    domain: 'affaires', category: 'contrat', service: null, title: `Service documentaire — ${co.name}`, docs_company_id: co.id,
    description: `Dossier ouvert automatiquement : contrats de travail et documents de ${co.name} rédigés avec le cabinet (${companySectorLabel(co)}).`,
    status: lawyerId ? 'en_cours' : 'recue', lawyer_id: lawyerId || null, lawyer_accepted: lawyerId ? true : null, updated_at: t });
  await addEvent(k.id, { type: 'created', to_status: k.status, message: `Dossier « Service documentaire » ouvert pour ${co.name}` });
  return k;
}
export async function autoFile(contract, actorId = null) {
  if (contract.case_id) return contract;
  const k = await ensureDocsCase(contract);
  return k ? attachToCase(contract, k, actorId) : contract;
}

export async function attachToCase(contract, kase, actorId = null) {
  await update('contracts', contract.id, { case_id: kase.id, updated_at: now() });
  await addEvent(kase.id, { actor_id: actorId, type: 'contract', message: `${contract.doc ? 'Document' : 'Contrat'} joint au dossier : ${contract.ref} (${contract.doc ? titleOf(contract) : contract.type}${partyName(contract) ? ` — ${partyName(contract)}` : ''}${contract.doc ? '' : `, ${contract.position}`})` });
  await update('cases', kase.id, { updated_at: now() });
  return { ...contract, case_id: kase.id };
}
export async function detachFromCase(contract, kase, actorId) {
  await update('contracts', contract.id, { case_id: null, updated_at: now() });
  await addEvent(kase.id, { actor_id: actorId, type: 'contract', message: `Contrat retiré du dossier : ${contract.ref}`, internal: true });
}
// Trace dans le dossier quand le contrat change d'état (signé, validé, refusé)
export async function caseNote(contract, message) {
  if (!contract.case_id) return;
  await addEvent(contract.case_id, { type: 'contract', message: `${contract.ref} : ${message}` });
  await update('cases', contract.case_id, { updated_at: now() });
}
