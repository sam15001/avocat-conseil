// Actualités automatiques du droit de FratWorld : rédigées chaque jour par la veille (shared/auto-news.json, commit → redéploiement)
// à partir des publications officielles relevées dans shared/legal-news.json (LégiFrat, site du DOJ). Chaque article a un titre,
// la branche du droit concernée, un résumé, le contenu complet, ses sources et une illustration générée par IA.
// L'illustration : la veille enregistre un aperçu dans le dépôt (shared/news-images/<slug>.webp) et l'adresse temporaire
// de l'image en taille réelle ; le site télécharge celle-ci à la première visite et la garde (blobs/news_auto/<slug>).
import fs from 'node:fs';
import { rtdb, getBlob, putBlob } from './store.mjs';

export const LAW_BRANCHES = ['Droit pénal', 'Procédure pénale', 'Droit fiscal', 'Droit des affaires', 'Droit du travail', 'Droit immobilier', 'Droit administratif', 'Droit constitutionnel', 'Droit routier', 'Déontologie', 'Jurisprudence'];
const SLUG = /^[a-z0-9-]{3,100}$/;
const PREVIEW = slug => new URL(`../shared/news-images/${slug}.webp`, import.meta.url);

function readAll() {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(new URL('../shared/auto-news.json', import.meta.url), 'utf8')); } catch { list = []; }
  if (process.env.VERCEL_EMULATE) { try { list = list.concat(JSON.parse(fs.readFileSync(new URL('../tests/fixtures/auto-news.json', import.meta.url), 'utf8'))); } catch {} }
  return (Array.isArray(list) ? list : []).filter(n => n && SLUG.test(n.slug || '') && n.title && n.excerpt && n.body && n.created_at);
}
const hiddenSet = async () => new Set(Object.keys((await rtdb.get('auto_news_hidden').catch(() => null)) || {}));
const hasPreview = slug => { try { return fs.statSync(PREVIEW(slug)).size > 0; } catch { return false; } };
const view = n => ({ id: `auto-${n.slug}`, auto: true, slug: n.slug, title: String(n.title).slice(0, 160), category: LAW_BRANCHES.includes(n.category) ? n.category : 'Actualité juridique',
  excerpt: String(n.excerpt).slice(0, 300), body: String(n.body).slice(0, 20000), created_at: n.created_at, published: true,
  sources: (Array.isArray(n.sources) ? n.sources : []).filter(s => s && /^https:\/\//.test(s.url || '')).slice(0, 6).map(s => ({ label: String(s.label || s.url).slice(0, 120), url: s.url })),
  image: n.image?.url || hasPreview(n.slug) ? `/api/public/news/auto/${n.slug}/image` : null });

export async function autoNews({ withHidden = false } = {}) {
  const hidden = await hiddenSet();
  return readAll().map(n => ({ ...view(n), hidden: hidden.has(n.slug) })).filter(n => withHidden || !n.hidden);
}
export const setAutoHidden = (slug, hidden) => rtdb.put(`auto_news_hidden/${slug}`, hidden ? true : null);

// Image : version pleine taille gardée en base ; sinon téléchargée depuis l'adresse temporaire ; sinon l'aperçu du dépôt
export async function autoNewsImage(slug) {
  const n = SLUG.test(slug) ? readAll().find(x => x.slug === slug) : null;
  if (!n) return null;
  const cached = await getBlob(`news_auto/${slug}`).catch(() => null);
  if (cached?.data) return { mime: cached.mime, data: Buffer.from(cached.data, 'base64') };
  if (n.image?.url && /^https:\/\/[a-z0-9.-]+\.cloudfront\.net\//.test(n.image.url) && !process.env.VERCEL_EMULATE) {
    try {
      const r = await fetch(n.image.url, { signal: AbortSignal.timeout(8000) });
      const mime = (r.headers.get('content-type') || '').split(';')[0];
      if (r.ok && /^image\/(png|jpeg|webp)$/.test(mime)) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 6 * 1024 * 1024) { await putBlob(`news_auto/${slug}`, { mime, data: buf.toString('base64') }).catch(() => {}); return { mime, data: buf }; }
      }
    } catch {}
  }
  if (hasPreview(slug)) return { mime: 'image/webp', data: fs.readFileSync(PREVIEW(slug)) };
  return null;
}

// Appelé par la tâche de rappels (toutes les 5 à 10 min) : récupère au plus tôt les illustrations en taille réelle, avant que leur adresse temporaire n'expire
export async function warmAutoNewsImages() {
  let done = 0;
  for (const n of readAll().filter(x => x.image?.url).slice(0, 10)) {
    if (await getBlob(`news_auto/${n.slug}`).catch(() => null)) continue;
    const exp = (() => { try { return JSON.parse(Buffer.from(n.image.url.split('_jwt=')[1].split('.')[1], 'base64url')).exp * 1000; } catch { return Infinity; } })();
    if (exp < Date.now()) continue;
    const img = await autoNewsImage(n.slug); if (img && img.mime !== 'image/webp') done++;
    if (done >= 2) break;
  }
  return { fetched: done };
}
