// Pièces (preuves, captures, témoignages…) : jointes à un dossier ou à un document de la rédaction libre.
import { str, fail } from './http.mjs';

export const PIECE_NATURES = ['Preuve', 'Capture d’écran', 'Contrat', 'Relevé / facture', 'Témoignage', 'Courrier', 'Décision', 'Photo / vidéo', 'Autre'];
export const PIECE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'];
export const MAX_PIECE = 3 * 1024 * 1024; // Vercel : 4,5 Mo par requête, base64 compris

// Nature, intitulé et date du fait (partial : seuls les champs envoyés, pour une modification)
export function pieceFields(b, partial = false) {
  const out = {};
  if (!partial || b.nature !== undefined) out.nature = PIECE_NATURES.includes(b.nature) ? b.nature : 'Autre';
  if (!partial || b.label !== undefined) out.label = str(b.label, 'Intitulé de la pièce', { max: 160, optional: true }) || null;
  if (!partial || b.fact_date !== undefined) { const d = String(b.fact_date || '').slice(0, 10); out.fact_date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; }
  return out;
}

// Contenu envoyé : un fichier (base64) ou, pour une pièce sans fichier (témoignage, lien), son texte conservé en .txt
export function pieceContent(b, piece) {
  const textOnly = !b.data && b.text != null;
  if (textOnly && !piece.label) fail(400, 'Donnez un intitulé à la pièce.');
  const filename = (textOnly ? `${piece.label}.txt` : str(b.filename, 'Nom du fichier', { max: 160 })).replace(/[^\w.\-() àâäéèêëîïôöùûüç]/gi, '_');
  const mime = textOnly ? 'text/plain' : str(b.mime, 'Type', { max: 80 });
  if (!PIECE_MIMES.includes(mime)) fail(400, 'Format non accepté. Formats acceptés : PNG, JPG, WEBP, GIF, PDF, TXT.');
  const data = textOnly ? Buffer.from(str(b.text, 'Contenu de la pièce', { max: 20000 }), 'utf8') : Buffer.from(str(b.data, 'Fichier', { max: 6 * 1024 * 1024 }), 'base64');
  if (!data.length) fail(400, 'Fichier vide.');
  if (data.length > MAX_PIECE) fail(413, 'Fichier trop lourd (3 Mo maximum).');
  return { filename, mime, data };
}

export const fileResponse = (data, mime, filename, inline) => new Response(data, { headers: {
  'content-type': mime,
  'content-disposition': `${inline && (mime.startsWith('image/') || mime === 'application/pdf') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(filename)}`,
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  'cache-control': 'private, no-store'
} });
