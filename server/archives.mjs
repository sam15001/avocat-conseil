// Archives des dossiers (sur le modèle des archives des jugements du Département de la Justice) :
// chaque dossier clôturé peut recevoir un compte-rendu, publié dans le salon privé des archives et sur la page Archives.
// Secret professionnel : par défaut une archive est réservée à l'équipe ; elle n'est publique qu'anonymisée ou avec l'accord du client.
import crypto from 'node:crypto';
import site from '../site.config.mjs';
import { all, rtdb } from './store.mjs';
import { getSettings, SITE_URL } from './config.mjs';
import { discordFetch, sendFile } from './discord.mjs';
import { DOMAIN_BY_SLUG } from '../shared/domains.mjs';

export const JURISDICTIONS = ['Cour de District', 'Cour Suprême', 'Autre juridiction', 'Sans audience'];
export const OUTCOMES = ['Acquitté / relaxé', 'Condamné', 'Plaider-coupable homologué', 'Peine réduite', 'Accord / transaction', 'Classement sans suite', 'Affaire gagnée', 'Affaire perdue', 'Conseil rendu', 'Autre'];
const GOLD = 0xB08D57;

export const initials = n => String(n || '').replace(/^(Me|Ma[iî]tre)\s+/i, '').split(/[\s-]+/).filter(Boolean).map(w => `${w[0].toUpperCase()}.`).join(' ') || '—';
export const newCode = () => `DLF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
export const money = n => (n == null ? null : `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} $`);
const dFr = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
export const jurisdictionOf = a => a.jurisdiction === 'Autre juridiction' && a.jurisdiction_other ? a.jurisdiction_other : a.jurisdiction;
export const clientOf = a => (a.anonymized ? a.client_initials : a.client_name);

// Vue d'une archive : l'équipe voit tout ; le public ne voit que les archives publiques, et les initiales si elles sont anonymisées
export function archiveView(a, staff) {
  return { id: a.id, code: a.code, case_number: a.case_number, decided_on: a.decided_on, jurisdiction: jurisdictionOf(a), audience: a.audience || null, judge: a.judge || null,
    outcome: a.outcome, charges: a.charges || [], fine: a.fine ?? null, prison: a.prison || null, summary: a.summary, client: clientOf(a), anonymized: !!a.anonymized,
    lawyer: a.lawyer_name || null, domain: DOMAIN_BY_SLUG[a.domain]?.name || null, public: !!a.public, has_pdf: !a.anonymized,
    ...(staff ? { client_name: a.client_name, consent: !!a.consent, by: a.created_by_name, case_link: `/dossier.html?n=${encodeURIComponent(a.case_number)}` } : {}) };
}

export const embedOf = a => ({
  color: GOLD, title: '📄 Compte-rendu de dossier',
  description: `${clientOf(a)} · ${a.case_number} · ${jurisdictionOf(a)}`,
  fields: [
    { name: '👤 Client', value: clientOf(a), inline: true }, { name: '📁 Référence', value: `\`${a.case_number}\``, inline: true },
    ...(a.audience ? [{ name: '⚖️ Type d’audience', value: a.audience, inline: true }] : []),
    ...(a.judge ? [{ name: '👨‍⚖️ Juge', value: a.judge, inline: true }] : []),
    { name: '🧑‍💼 Avocat', value: a.lawyer_name || '—', inline: true }, { name: '📅 Date', value: dFr(a.decided_on), inline: true },
    { name: '🏁 Issue', value: a.outcome },
    ...(a.charges?.length ? [{ name: '📋 Chefs d’accusation / objet', value: a.charges.map(x => `• ${x}`).join('\n').slice(0, 1000) }] : []),
    { name: '💵 Amende', value: a.fine ? money(a.fine) : 'Aucune', inline: true }, { name: '🔒 Prison', value: a.prison || 'Aucune', inline: true },
    { name: '📝 Compte-rendu', value: String(a.summary).slice(0, 1000) }
  ],
  footer: { text: `${site.name} · Code de vérification ${a.code}${a.anonymized ? ' · anonymisé' : ''}` }, timestamp: new Date().toISOString()
});

const linkRow = () => [{ type: 1, components: [
  { type: 2, style: 5, label: 'Toutes les archives', emoji: { name: '🗂️' }, url: `${SITE_URL()}/archives.html` },
  { type: 2, style: 5, label: 'Vérifier un acte', emoji: { name: '🔎' }, url: `${SITE_URL()}/verifier.html` }] }];

// Message d'en-tête épinglé, mis à jour à chaque publication (nombre d'archives)
export async function ensureHeader() {
  const channel = (await getSettings()).channel_archives;
  if (!channel) return { ok: false, skipped: 'no-channel' };
  if (!process.env.DISCORD_BOT_TOKEN) return { ok: false, skipped: 'no-token' };
  const count = (await all('archives')).length;
  const body = { allowed_mentions: { parse: [] }, components: linkRow(), embeds: [{ color: GOLD, title: '🗂️ Archives des dossiers',
    description: `Chaque dossier clôturé par un avocat du cabinet paraît ici, avec son compte-rendu. Un dossier anonymisé ne montre que les initiales du client, sans document.\n\n**${count}** dossier${count > 1 ? 's' : ''} archivé${count > 1 ? 's' : ''}`,
    footer: { text: `${site.name} · Mis à jour` }, timestamp: new Date().toISOString() }] };
  const h = await rtdb.get('meta/archives_header');
  if (h?.message_id && h.channel === channel) {
    const r = await discordFetch(`/channels/${channel}/messages/${h.message_id}`, { method: 'PATCH', body });
    if (r.ok) return { ok: true, edited: true };
  }
  const r = await discordFetch(`/channels/${channel}/messages`, { method: 'POST', body });
  if (!r.ok) return { ok: false, status: r.status, error: r.data?.message || 'Discord a refusé le message (droits du bot sur le salon ?)' };
  await rtdb.put('meta/archives_header', { channel, message_id: r.data.id });
  await discordFetch(`/channels/${channel}/pins/${r.data.id}`, { method: 'PUT' }).catch(() => null);
  return { ok: true, created: true };
}

export async function postArchive(a) {
  const channel = (await getSettings()).channel_archives;
  if (!channel) return { ok: false, skipped: 'no-channel' };
  if (!process.env.DISCORD_BOT_TOKEN) return { ok: false, skipped: 'no-token' };
  const payload = { embeds: [embedOf(a)], components: linkRow() };
  const r = a.anonymized ? await discordFetch(`/channels/${channel}/messages`, { method: 'POST', body: { allowed_mentions: { parse: [] }, ...payload } })
    : await sendFile(channel, payload, `compte-rendu-${a.case_number}.pdf`, await archivePdf(a));
  await ensureHeader().catch(() => null);
  return r.ok ? { ok: true, channel, message_id: r.data?.id } : { ok: false, status: r.status };
}

export async function archivePdf(a) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const G = rgb(0.69, 0.55, 0.34), INK = rgb(0.1, 0.1, 0.12), MUTED = rgb(0.42, 0.42, 0.45), SOFT = rgb(0.98, 0.97, 0.95);
  const clean = s => String(s ?? '').replace(/[^\x20-\x7E¡-ÿ€‘’“”«»–—…•œŒ]/g, '').trim();
  const pdf = await PDFDocument.create(); pdf.setTitle(`Compte-rendu ${a.case_number}`); pdf.setAuthor(site.name);
  const R = await pdf.embedFont(StandardFonts.Helvetica), B = await pdf.embedFont(StandardFonts.HelveticaBold), S = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M;
  let page = pdf.addPage([W, H]), y = H - M;
  const wrap = (t, f, s, w) => { const out = []; let l = ''; for (const x of clean(t).split(/\s+/)) { const n = l ? `${l} ${x}` : x; if (f.widthOfTextAtSize(n, s) > w && l) { out.push(l); l = x; } else l = n; } if (l) out.push(l); return out; };
  const text = (t, { f = R, s = 10, c = INK, x = M, w = CW, lh = 1.45 } = {}) => { for (const l of wrap(t, f, s, w)) { if (y < M + 40) { page = pdf.addPage([W, H]); y = H - M; } page.drawText(l, { x, y: y - s, size: s, font: f, color: c }); y -= s * lh; } };
  page.drawRectangle({ x: M, y: y - 62, width: CW, height: 62, color: SOFT }); page.drawRectangle({ x: M, y: y - 64, width: CW, height: 2, color: G });
  page.drawText(clean(site.name), { x: M + 16, y: y - 28, size: 16, font: S, color: INK });
  page.drawText('ARCHIVES DES DOSSIERS', { x: M + 16, y: y - 46, size: 8, font: B, color: G });
  y -= 96;
  text('Compte-rendu de dossier', { f: S, s: 20 }); y -= 4;
  text(`${clientOf(a)}  ·  ${a.case_number}  ·  ${jurisdictionOf(a)}`, { s: 10.5, c: MUTED }); y -= 10;
  const rows = [['Client', clientOf(a)], ['Référence du dossier', a.case_number], ['Date', dFr(a.decided_on)], ['Juridiction', jurisdictionOf(a)], ...(a.audience ? [['Type d’audience', a.audience]] : []),
    ...(a.judge ? [['Juge', a.judge]] : []), ['Avocat', a.lawyer_name || '—'], ['Issue', a.outcome], ['Amende', a.fine ? money(a.fine) : 'Aucune'], ['Prison', a.prison || 'Aucune']];
  for (const [k, v] of rows) { page.drawText(clean(k).toUpperCase(), { x: M, y: y - 9, size: 7.5, font: B, color: G }); const yy = y; text(v, { x: M + 150, w: CW - 150, s: 10.5 }); y = Math.min(y, yy - 18); }
  if (a.charges?.length) { y -= 8; text('CHEFS D’ACCUSATION / OBJET', { f: B, s: 7.5, c: G }); for (const c of a.charges) text(`• ${c}`, { s: 10.5 }); }
  y -= 8; text('COMPTE-RENDU', { f: B, s: 7.5, c: G }); for (const p of String(a.summary).split(/\n+/)) { text(p, { s: 10.5 }); y -= 4; }
  page.drawRectangle({ x: M, y: M + 6, width: CW, height: 0.6, color: G });
  page.drawText(clean(`Code de vérification ${a.code} — ${SITE_URL()}/verifier.html`), { x: M, y: M - 8, size: 8, font: R, color: MUTED });
  return Buffer.from(await pdf.save());
}
