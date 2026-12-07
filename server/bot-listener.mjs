// Messages écrits normalement sur Discord (« je veux un contrat CDI », « je voudrais un rendez-vous ») :
// le bot comprend la demande et répond avec un bouton qui ouvre l'assistant (cases à remplir, visible de la personne seule).
// Le site tourne sans connexion permanente à Discord : une tâche planifiée (chaque minute) relit les nouveaux messages
// des salons de l'assistant, des salons d'entreprise et des salons privés des clients.
import { all, rtdb } from './store.mjs';
import { getSettings } from './config.mjs';
import { discordFetch, postMessage } from './discord.mjs';
import { DOCS } from '../shared/documents.mjs';

const GOLD = 0xB08D57;
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('les des une pour avec dans sur par aux est son ses mon mes ton tes votre vos leur leurs entre acte lettre document contrat'.split(' '));

// Raccourcis du langage courant → documents
const ALIASES = [
  [/\bcdi\b|duree indeterminee/, 'CDI'], [/\bcdd\b|duree determinee/, 'CDD'], [/\bctt\b|interim|travail temporaire/, 'CTT'],
  [/reglement interieur/, 'reglement_interieur'], [/\bpv\b|proces verbal|assemblee generale|\b(une|l|d|en|notre) (age|ago)\b/, 'pv_ag'], [/convocation (a l |d )?(une )?assemblee|convoquer (les )?associes/, 'convocation_ag'],
  [/statuts?\b/, 'statuts'], [/avertissement/, 'avertissement'], [/mise a pied/, 'mise_a_pied'], [/licencie|licenciement/, 'licenciement_faute'], [/demission/, 'demission'],
  [/rupture conventionnelle/, 'rupture_conv'], [/avenant.*(travail|salarie|contrat de travail)|augmentation|changement de poste/, 'avenant_travail'], [/attestation (de travail|employeur)/, 'attestation'],
  [/certificat de travail/, 'certificat'], [/solde de tout compte/, 'solde'], [/promesse d embauche/, 'promesse'], [/stage|stagiaire/, 'stage'], [/alternance|apprenti/, 'alternance'],
  [/bail commercial|local commercial/, 'bail_commercial'], [/\bbail\b|location (d un |d une )?(appart|maison|logement)|louer (un |une |mon |ma )?(appart|maison|logement)/, 'bail_habitation'],
  [/etat des lieux/, 'etat_des_lieux'], [/quittance/, 'quittance_loyer'], [/loyers? impayes?/, 'mise_en_demeure_loyer'], [/vente (d un |d une )?(maison|appart|bien immobilier|terrain|propriete)/, 'vente_immobiliere'],
  [/compromis|promesse de vente/, 'promesse_vente'], [/vente (de |d un |du )?(vehicule|voiture|moto)/, 'vente_vehicule'], [/pret d argent|preter de l argent|reconnaissance de dette/, 'pret_argent'],
  [/mise en demeure/, 'mise_en_demeure'], [/procuration|mandat pour/, 'procuration'], [/confidentialite|\bnda\b/, 'nda'], [/facture/, 'facture'], [/devis/, 'devis'], [/\bcgv\b|conditions generales/, 'cgv'],
  [/partenariat/, 'partenariat'], [/sponsor/, 'sponsoring'], [/fournisseur|approvisionnement|contrat commercial/, 'contrat_b2b'], [/prestation de services?/, 'prestation_services'],
  [/cession (de )?parts|vendre (mes )?parts/, 'cession'], [/pacte d (associes|actionnaires)/, 'pacte'], [/dissolution|fermer (la |ma )?societe/, 'dissolution'], [/franchise/, 'franchise'],
  [/licence (d alcool|alcool)|demande de licence/, 'document_sur_mesure']
];
const RDV = /rendez[ -]?vous|\brdv\b|prendre (un )?(creneau|rdv)|voir un avocat|rencontrer (un |mon )?avocat|consultation/;
const CASE = /\bplainte|amende|contester|garde a vue|tribunal|proces|accuse|poursuivi|defendre|me defendre|avocat pour|probleme (juridique|avec)|litige|arnaque|escroqu|agress|\bvole?e?\b/;
const ASK = /\b(je veux|je voudrais|j aimerais|on voudrait|on veut|nous voulons|il me faut|il nous faut|besoin|faire|etablir|rediger|creer|preparer|demande|demander|aide|aider|svp|s il vous plait|stp|comment|possible|prendre)\b/;

// Ce que la personne demande : un document, un rendez-vous, une demande juridique — ou rien de reconnu
// mentioned : le bot est mentionné (@bot) → on répond même sans formule de demande
export function detectIntent(text, mentioned = false) {
  const t = norm(text);
  if (!t || t.length < 3) return null;
  // Conversation ordinaire : on ne répond qu'à une vraie demande (« je veux », « il me faut », « besoin »…)
  if (!mentioned && !ASK.test(t)) return null;
  const docs = [];
  for (const [re, key] of ALIASES) if (re.test(t) && !docs.includes(key)) docs.push(key);
  if (!docs.length) {
    // À défaut, mots significatifs des titres des modèles (« contrat de sponsoring » → sponsoring)
    const words = new Set(t.split(' '));
    const scored = DOCS.map(d => { const w = norm(`${d.title} ${d.service}`).split(' ').filter(x => x.length > 3 && !STOP.has(x)); const hit = [...new Set(w)].filter(x => words.has(x)).length; return { key: d.key, hit, ratio: hit / Math.max(1, new Set(w).size) }; })
      .filter(x => x.hit >= 2 || x.ratio >= 0.6).sort((a, b) => b.hit - a.hit || b.ratio - a.ratio);
    docs.push(...scored.slice(0, 3).map(x => x.key));
  }
  if (docs.length) return { kind: 'doc', docs: docs.slice(0, 3) };
  if (RDV.test(t)) return { kind: 'rdv' };
  if (CASE.test(t)) return { kind: 'case' };
  if (ASK.test(t) && /avocat|cabinet|juridique|document|papier|contrat/.test(t)) return { kind: 'menu' };
  return null;
}

const WORK = { CDI: 'Contrat à durée indéterminée (CDI)', CDD: 'Contrat à durée déterminée (CDD)', CTT: 'Contrat de travail temporaire (CTT)' };
const docLabel = k => WORK[k] || DOCS.find(d => d.key === k)?.title || k;
const B = (label, custom_id, style = 1, emoji) => ({ type: 2, style, label: label.slice(0, 80), custom_id, ...(emoji ? { emoji: { name: emoji } } : {}) });

export function intentReply(intent, authorId) {
  const who = authorId ? `<@${authorId}> ` : '';
  const foot = { text: 'Le formulaire s’ouvre en privé : vous seul le voyez.' };
  if (intent.kind === 'doc') return { content: who, allowed_mentions: { users: authorId ? [authorId] : [] }, embeds: [{ color: GOLD, title: '📝 Je vous prépare ça', description: intent.docs.length > 1 ? 'Plusieurs documents correspondent à votre message. Choisissez :' : `**${docLabel(intent.docs[0])}** : cliquez pour répondre aux questions, puis signez.`, footer: foot }],
    components: [{ type: 1, components: [...intent.docs.map(k => B(`Remplir : ${docLabel(k)}`, `wz:go:${k}`, 1, '📝')), B('Autre document', 'wz:start:doc', 2)].slice(0, 5) }] };
  if (intent.kind === 'rdv') return { content: who, allowed_mentions: { users: authorId ? [authorId] : [] }, embeds: [{ color: GOLD, title: '📅 Prendre rendez-vous', description: 'Choisissez le domaine, l’avocat et un créneau libre dans son agenda.', footer: foot }], components: [{ type: 1, components: [B('Choisir mon créneau', 'wz:start:rdv', 1, '📅')] }] };
  if (intent.kind === 'case') return { content: who, allowed_mentions: { users: authorId ? [authorId] : [] }, embeds: [{ color: GOLD, title: '📨 Le cabinet peut vous aider', description: 'Déposez votre demande : un avocat l’étudie et vous répond. Vous pouvez aussi prendre directement rendez-vous.', footer: foot }], components: [{ type: 1, components: [B('Déposer ma demande', 'wz:start:case', 1, '📨'), B('Prendre rendez-vous', 'wz:start:rdv', 2, '📅')] }] };
  return { content: who, allowed_mentions: { users: authorId ? [authorId] : [] }, embeds: [{ color: GOLD, title: 'Comment puis-je vous aider ?', description: 'Choisissez ce que vous souhaitez faire :', footer: foot }],
    components: [{ type: 1, components: [B('Rédiger un document', 'wz:start:doc', 1, '📝'), B('Prendre rendez-vous', 'wz:start:rdv', 1, '📅'), B('Déposer une demande', 'wz:start:case', 2, '📨'), B('Mes archives', 'arch:open', 2, '📂')] }] };
}

// Salons surveillés : salons de l'assistant (réglage), salons d'entreprise, salons privés des clients
async function watched() {
  const s = await getSettings();
  const ids = String(s.channel_assistant || '').split(/[\s,;]+/).filter(x => /^\d{15,22}$/.test(x));
  const [cos, users] = await Promise.all([all('companies'), all('users')]);
  for (const c of cos) if (c.channel_id && !c.internal) ids.push(c.channel_id);
  for (const u of users) if (u.channel_id) ids.push(u.channel_id);
  return [...new Set(ids)].slice(0, 60);
}

// Tâche planifiée : nouveaux messages depuis le dernier passage → réponse avec le bon bouton
export async function scanMessages() {
  if (!process.env.DISCORD_BOT_TOKEN) return { ok: false, skipped: 'no-token' };
  const me = process.env.DISCORD_APPLICATION_ID;
  const last = (await rtdb.get('meta/assistant_last').catch(() => null)) || {};
  const out = { channels: 0, replies: 0, errors: 0 };
  for (const ch of await watched()) {
    out.channels++;
    const prev = last[ch];
    const r = await discordFetch(`/channels/${ch}/messages?limit=20${prev ? `&after=${prev}` : ''}`);
    if (!r.ok || !Array.isArray(r.data)) { out.errors++; continue; }
    const msgs = r.data.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    if (msgs.length) last[ch] = msgs.at(-1).id;
    if (!prev) continue; // premier passage : point de départ, aucun ancien message traité
    for (const m of msgs) {
      if (m.author?.bot || m.author?.id === me || m.webhook_id) continue;
      const mentioned = (m.mentions || []).some(x => x.id === me);
      const intent = detectIntent(String(m.content || '').replace(/<@!?\d+>/g, ' '), mentioned) || (mentioned ? { kind: 'menu' } : null);
      if (!intent) continue;
      const sent = await postMessage(ch, { ...intentReply(intent, m.author.id), message_reference: { message_id: m.id, fail_if_not_exists: false } });
      if (sent?.ok) out.replies++; else out.errors++;
    }
  }
  await rtdb.put('meta/assistant_last', last).catch(() => null);
  return { ok: true, ...out };
}

