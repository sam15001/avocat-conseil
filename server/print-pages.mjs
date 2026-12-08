// Impression en jeu (GTA RP) : chaque page d'un document est servie en image PNG à une adresse fixe, à coller dans
// l'imprimante du jeu. Rien n'est ajouté au PDF. L'adresse contient un jeton secret propre au document (révocable) et
// un code de version : quand le document change (signature, avenant), de nouvelles adresses sont données.
import crypto from 'node:crypto';

let mu = null;
const mupdf = async () => (mu ||= await import('mupdf'));
const cache = new Map(); // pdf rendu récemment (même instance) : évite de le régénérer pour chaque page
export const SCALE = 2; // 1191 × 1684 px pour une page A4

export const versionOf = c => crypto.createHash('sha1').update(JSON.stringify([c.updated_at, c.status, Object.keys(c.signatures || {}).sort(), c.version || 0])).digest('hex').slice(0, 8);

async function doc(key, pdf) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120000) return hit.doc;
  const m = await mupdf();
  const d = m.Document.openDocument(await pdf(), 'application/pdf');
  cache.set(key, { doc: d, at: Date.now() });
  if (cache.size > 20) cache.delete(cache.keys().next().value);
  return d;
}
export async function pageCount(key, pdf) { return (await doc(key, pdf)).countPages(); }
export async function pagePng(key, pdf, n) {
  const m = await mupdf();
  const d = await doc(key, pdf);
  if (!(n >= 1 && n <= d.countPages())) return null;
  return d.loadPage(n - 1).toPixmap(m.Matrix.scale(SCALE, SCALE), m.ColorSpace.DeviceRGB, false, true).asPNG();
}
export const newPrintToken = () => crypto.randomBytes(15).toString('base64url');
