// Carte de signature des avocats : quand l'avocat signe pour le cabinet (courrier, convention, validation d'un acte),
// le PDF affiche sa carte au lieu de son nom manuscrit. Les cartes sont dans shared/signatures (index.json).
import fs from 'node:fs';

const DIR = new URL('../shared/signatures/', import.meta.url);
const key = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\s*(me|maitre)\.?\s+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
let INDEX = null;
const index = () => { if (!INDEX) { try { INDEX = JSON.parse(fs.readFileSync(new URL('index.json', DIR), 'utf8')); } catch { INDEX = {}; } } return INDEX; };
const cache = new Map();

export function signatureCard(name) {
  const file = index()[key(name)];
  if (!file || file.startsWith('_') || !/^[\w.-]+\.png$/.test(file)) return null;
  if (!cache.has(file)) { try { cache.set(file, fs.readFileSync(new URL(file, DIR))); } catch { cache.set(file, null); } }
  return cache.get(file);
}

// Dessine la carte dans un cadre (x, y = coin bas gauche), centrée et à l'échelle ; renvoie la hauteur utilisée, ou 0
export async function drawSignatureCard(pdf, page, name, { x, y, width, height }) {
  const png = signatureCard(name); if (!png) return 0;
  const img = await pdf.embedPng(png), sc = Math.min(width / img.width, height / img.height);
  const w = img.width * sc, h = img.height * sc;
  page.drawImage(img, { x: x + (width - w) / 2, y: y + (height - h) / 2, width: w, height: h });
  return h;
}
