// Rédaction libre de l'espace avocat (courrier, mise en demeure, note, attestation…) : hors catalogue des modules,
// sans prix ni circuit de signature. L'avocat compose son document en sections (un titre + un texte) ; le PDF reprend
// la charte des actes du cabinet (bandeau, filigrane, pied de page numéroté) et se termine par sa signature.
import site from '../site.config.mjs';
import { SITE_URL } from './config.mjs';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dateFr = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${Number(d) === 1 ? '1er' : Number(d)} ${MONTHS[Number(m) - 1]} ${y}`; };
// Les polices standard du PDF ne couvrent que le latin : les autres caractères (émojis…) sont retirés
const clean = s => String(s ?? '').replace(/[  ]/g, ' ').replace(/[^\x20-\x7E¡-ÿ€‘’“”«»–—…•œŒŠšŽžŸ]/g, '').trim();

export const LETTER_KINDS = ['Courrier', 'Mise en demeure', 'Note', 'Attestation', 'Conclusions', 'Requête', 'Compte rendu', 'Contrat', 'Convention', 'Autre document'];

// Mention officielle (pied de chaque page) : document émis par le cabinet, authenticité vérifiable en ligne
export const officialMention = ref => `Document officiel émis par ${site.name || 'Dominion Law Firm'} — authenticité vérifiable sur ${SITE_URL().replace(/^https?:\/\//, '')}/verifier.html avec la référence ${ref}`;

export async function letterPdf(l) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const GOLD = rgb(0.69, 0.55, 0.34), INK = rgb(0.1, 0.1, 0.12), MUTED = rgb(0.42, 0.42, 0.45), SOFT = rgb(0.98, 0.97, 0.95), LINE = rgb(0.85, 0.8, 0.72);
  const pdf = await PDFDocument.create();
  const ref = l.ref || 'BROUILLON';
  pdf.setTitle(`${clean(l.title)} — ${ref}`); pdf.setAuthor(site.name); pdf.setCreator(site.name);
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
    const words = clean(text).split(/\s+/).filter(Boolean), lines = []; let line = '';
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (font.widthOfTextAtSize(t, size) > width && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    return lines;
  };
  const ensure = h => { if (y - h < M + 30) newPage(); };
  const para = (text, { font = F.r, size = 10, color = INK, indent = 0, gap = 6, lh = 1.45, right = false } = {}) => {
    for (const ln of wrap(text, font, size, CW - indent)) {
      ensure(size * lh);
      page.drawText(ln, { x: right ? M + CW - font.widthOfTextAtSize(ln, size) : M + indent, y: y - size, size, font, color });
      y -= size * lh;
    }
    y -= gap;
  };
  // Texte d'une section : une ligne vide sépare les paragraphes, « - » ou « • » en début de ligne fait une puce,
  // une ligne entourée de ** (ex. **4 403 690 $ × 25 %**) est mise en gras
  const body = txt => {
    for (const raw of String(txt || '').split('\n')) {
      const t = raw.trim();
      if (!t) { y -= 4; continue; }
      const bullet = /^[-•]\s+/.test(t), bold = /^\*\*(.+)\*\*$/.exec(t);
      if (bullet) para(`• ${t.replace(/^[-•]\s+/, '')}`, { indent: 12, gap: 2 });
      else if (bold) para(bold[1], { font: F.b, gap: 6 });
      else para(t.replace(/\*\*/g, ''), { gap: 4 });
    }
  };

  newPage();
  // Bandeau : le cabinet, son adresse et son numéro
  page.drawRectangle({ x: M, y: y - 62, width: CW, height: 62, color: SOFT });
  page.drawRectangle({ x: M, y: y - 64, width: CW, height: 2, color: GOLD });
  page.drawText(clean(site.name), { x: M + 16, y: y - 28, size: 15, font: F.s, color: INK });
  page.drawText(clean([...(site.address || []), site.phone && `Tél. ${site.phone}`].filter(Boolean).join('  ·  ')), { x: M + 16, y: y - 46, size: 8.5, font: F.r, color: MUTED });
  y -= 92;

  // Expéditeur à gauche, destinataire à droite
  const top = y;
  const sender = [l.signer && `Me ${clean(l.signer).replace(/^Me\s+/i, '')}`, l.signer_title, l.case_number && `Dossier : ${l.case_number}`].filter(Boolean);
  sender.forEach((t, i) => page.drawText(clean(t), { x: M, y: top - 10 - i * 13, size: i ? 9 : 10, font: i ? F.r : F.b, color: i ? MUTED : INK }));
  if (l.recipient) {
    const rx = M + CW * 0.52, rw = CW * 0.48; let ry = top;
    page.drawText('DESTINATAIRE', { x: rx, y: ry - 8, size: 7.5, font: F.b, color: GOLD }); ry -= 14;
    for (const line of String(l.recipient).split('\n').map(s => s.trim()).filter(Boolean))
      for (const ln of wrap(line, F.r, 10, rw)) { page.drawText(ln, { x: rx, y: ry - 10, size: 10, font: F.r, color: INK }); ry -= 14; }
    y = Math.min(top - 10 - sender.length * 13, ry) - 14;
  } else y = top - 10 - sender.length * 13 - 14;
  const placeDate = `${l.place ? `${clean(l.place)}, le ` : 'Le '}${dateFr(l.date)}`;
  para(placeDate, { size: 9.5, color: MUTED, right: true, gap: 14 });

  // Nature, titre et objet
  const kicker = clean(l.kind || 'Courrier').toUpperCase();
  ensure(80);
  page.drawText(kicker, { x: W / 2 - F.b.widthOfTextAtSize(kicker, 8) / 2, y: y - 8, size: 8, font: F.b, color: GOLD }); y -= 30;
  const title = clean(l.title), ts = Math.min(20, (CW / Math.max(1, F.s.widthOfTextAtSize(title, 20))) * 20);
  page.drawText(title, { x: W / 2 - F.s.widthOfTextAtSize(title, ts) / 2, y, size: ts, font: F.s, color: INK }); y -= 14;
  page.drawRectangle({ x: W / 2 - 30, y, width: 60, height: 1.5, color: GOLD }); y -= 22;
  if (l.object) { para(`Objet : ${l.object}`, { font: F.b, size: 10.5, gap: 12 }); }
  if (l.intro) { body(l.intro); y -= 6; }

  // Sections
  for (const s of l.sections || []) {
    if (s.title) {
      ensure(60);
      page.drawText(clean(s.title).toUpperCase(), { x: M, y: y - 12, size: 11.5, font: F.s, color: INK }); y -= 18;
      page.drawRectangle({ x: M, y, width: CW, height: 0.8, color: LINE }); y -= 10;
    }
    body(s.text);
    y -= 8;
  }
  if (l.closing) { body(l.closing); y -= 6; }

  // Signature de l'avocat
  ensure(110);
  y -= 10;
  const sx = M + CW - 220;
  page.drawText(`POUR ${clean(site.name.split(' - ')[0]).toUpperCase()}`, { x: sx, y: y - 8, size: 7.5, font: F.b, color: GOLD }); y -= 18;
  // Carte de signature de l'avocat s'il en a une (shared/signatures), sinon son nom dans le cadre
  const { drawSignatureCard } = await import('./signatures.mjs');
  const cw = 280, cx = M + CW - cw;
  const ch = await drawSignatureCard(pdf, page, l.signer, { x: cx, y: y - 72, width: cw, height: 72 });
  if (ch) y -= 84;
  else {
    page.drawRectangle({ x: sx, y: y - 52, width: 220, height: 52, borderColor: LINE, borderWidth: 0.8, borderDashArray: [3, 2] });
    const sn = clean(l.signer || '');
    if (sn) page.drawText(sn, { x: sx + 110 - F.si.widthOfTextAtSize(sn, 15) / 2, y: y - 32, size: 15, font: F.si, color: INK });
    y -= 66;
    const st = clean(l.signer_title || 'Avocat');
    page.drawText(st, { x: sx + 110 - F.r.widthOfTextAtSize(st, 8.5) / 2, y, size: 8.5, font: F.r, color: MUTED });
  }

  y -= 18;

  // Liste des pièces jointes (bordereau), puis les pièces elles-mêmes en annexe
  const pieces = l.pieces || [];
  const fr = iso => iso ? iso.split('-').reverse().join('/') : '';
  if (pieces.length) {
    ensure(60);
    page.drawText('PIÈCES JOINTES', { x: M, y: y - 12, size: 11.5, font: F.s, color: INK }); y -= 18;
    page.drawRectangle({ x: M, y, width: CW, height: 0.8, color: LINE }); y -= 10;
    for (const pc of pieces) para(`Pièce n° ${pc.num} — ${pc.nature} : ${pc.label || pc.filename}${pc.fact_date ? ` (${fr(pc.fact_date)})` : ''}`, { gap: 2 });
  }
  const foreign = new Set(); // pages copiées d'un PDF joint : pas de pied de page par-dessus
  for (const a of l.annexes || []) {
    newPage();
    page.drawText(clean(`PIÈCE N° ${a.num} — ${a.nature}`).toUpperCase(), { x: M, y: y - 12, size: 12, font: F.s, color: INK }); y -= 18;
    page.drawRectangle({ x: M, y, width: CW, height: 1, color: GOLD }); y -= 12;
    para(`${a.label || a.filename}${a.fact_date ? ` — fait du ${fr(a.fact_date)}` : ''}`, { font: F.b, gap: 2 });
    para(`Fichier : ${a.filename}`, { size: 8.5, color: MUTED, gap: 12 });
    try {
      if (!a.data) throw new Error('absent');
      if (a.mime === 'text/plain') body(a.data.toString('utf8'));
      else if (a.mime === 'application/pdf') {
        const src = await PDFDocument.load(a.data, { ignoreEncryption: true });
        const copied = await pdf.copyPages(src, src.getPageIndices());
        para(`Document de ${copied.length} page${copied.length > 1 ? 's' : ''}, reproduit à la suite.`, { size: 9, color: MUTED });
        for (const cp of copied) { pdf.addPage(cp); foreign.add(cp); }
      } else {
        const img = a.mime === 'image/png' ? await pdf.embedPng(a.data) : await pdf.embedJpg(a.data);
        const maxH = y - M - 30, sc = Math.min(CW / img.width, maxH / img.height, 1.5);
        page.drawImage(img, { x: M + (CW - img.width * sc) / 2, y: y - img.height * sc, width: img.width * sc, height: img.height * sc });
        page.drawRectangle({ x: M + (CW - img.width * sc) / 2, y: y - img.height * sc, width: img.width * sc, height: img.height * sc, borderColor: LINE, borderWidth: 0.6 });
      }
    } catch {
      para('Cette pièce ne peut pas être reproduite ici (format ou taille) : elle est consultable sur le site du cabinet.', { font: F.i, color: MUTED });
    }
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    if (foreign.has(p)) return;
    const t = `${clean(site.name)}  ·  ${ref}  ·  Page ${i + 1} / ${pages.length}`;
    p.drawRectangle({ x: M, y: 42, width: CW, height: 0.6, color: GOLD });
    p.drawText(t, { x: W / 2 - F.r.widthOfTextAtSize(t, 7) / 2, y: 28, size: 7, font: F.r, color: MUTED });
    const o = clean(officialMention(ref));
    p.drawText(o, { x: W / 2 - F.i.widthOfTextAtSize(o, 6.5) / 2, y: 17, size: 6.5, font: F.i, color: MUTED });
  });
  return Buffer.from(await pdf.save());
}
