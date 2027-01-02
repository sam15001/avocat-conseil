import site from '../../site.config.mjs';
import { route } from '../router.mjs';
import { json, readJson, str, int, fail } from '../http.mjs';
import { all, get, insert, allAvailability, getBlob, rtdb } from '../store.mjs';
import { notify, embeds } from '../discord.mjs';
import { freeSlots } from '../services.mjs';
import { photoUrl } from './lawyer.mjs';
import { DOMAIN_BY_SLUG, SITE_PHOTOS } from '../../shared/domains.mjs';

route('GET', '/api/public/lawyers', async ({ query }) => {
  const domain = query.get('domain');
  const [lawyers, cases, avail, fees] = await Promise.all([all('lawyers'), all('cases'), allAvailability(), all('fees')]);
  // Pro bono (défense payée par le DOJ, déclarée dans « Déclarer des honoraires ») : compté dans les dossiers menés à terme
  const proBono = id => fees.filter(f => f.pro_bono && f.lawyer_id === id).length;
  const rows = lawyers.filter(l => l.active && (!domain || l.specialties.includes(domain)))
    .sort((a, b) => a.sort_order - b.sort_order || a.display_name.localeCompare(b.display_name))
    .map(l => {
      const slots = avail[l.user_id] || [];
      return {
        id: l.user_id, display_name: l.display_name, first_name: l.first_name, last_name: l.last_name, title: l.title,
        specialties: l.specialties, bio: l.bio, accepts_appointments: l.accepts_appointments,
        photo: photoUrl({ ...l, has_photo: !!l.photo_mime }),
        phone: l.show_contact ? l.phone : null, email: l.show_contact ? l.email : null,
        cases_closed: cases.filter(c => c.lawyer_id === l.user_id && c.status === 'cloture').length + proBono(l.user_id), pro_bono: proBono(l.user_id),
        has_availability: slots.length > 0,
        weekdays: [...new Set(slots.map(s => s.weekday))]
      };
    });
  return json({ lawyers: rows });
});

route('GET', '/api/public/lawyers/:id/photo', async ({ params }) => {
  const id = int(params.id, 'id');
  const l = await get('lawyers', id);
  const data = l && l.active && l.photo_mime ? await getBlob(`photos/${id}`) : null;
  if (!data) fail(404, 'Photo introuvable.');
  return new Response(Buffer.from(data, 'base64'), { headers: {
    'content-type': l.photo_mime, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox"
  } });
});

const imageResponse = (data, mime) => new Response(Buffer.from(data, 'base64'), { headers: {
  'content-type': mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; sandbox" } });

// Photos du site (locaux, bureaux…) envoyées depuis l'administration : { clé: version }
route('GET', '/api/public/site-photos', async () => {
  const meta = (await rtdb.get('site_photos')) || {};
  const photos = Object.fromEntries(Object.entries(meta).filter(([k, v]) => v && SITE_PHOTOS.some(p => p.key === k)).map(([k, v]) => [k, v.v]));
  return json({ photos });
});

// Galerie « Les lieux » de la page Le cabinet
route('GET', '/api/public/gallery', async () => {
  const items = Object.entries((await rtdb.get('site_gallery')) || {}).filter(([, v]) => v && v.title)
    .map(([id, v]) => ({ id, title: v.title, caption: v.caption || '', order: v.order ?? 0, url: `/api/public/gallery/${id}/image?v=${v.v}` })).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return json({ items });
});
route('GET', '/api/public/gallery/:id/image', async ({ params }) => {
  const meta = /^g\d{10,16}$/.test(params.id) ? await rtdb.get(`site_gallery/${params.id}`) : null;
  const data = meta ? await getBlob(`gallery/${params.id}`) : null;
  if (!data) fail(404, 'Photo introuvable.');
  return imageResponse(data, meta.mime);
});

route('GET', '/api/public/site-photo/:key', async ({ params }) => {
  if (!SITE_PHOTOS.some(p => p.key === params.key)) fail(404, 'Photo introuvable.');
  const meta = await rtdb.get(`site_photos/${params.key}`);
  const data = meta ? await getBlob(`site/${params.key}`) : null;
  if (!data) fail(404, 'Photo introuvable.');
  return imageResponse(data, meta.mime);
});

// Chiffres clés de l'accueil : données réelles uniquement ; en dessous du seuil, la statistique n'est pas affichée
route('GET', '/api/public/reviews', async () => json(await (await import('../reviews.mjs')).publicReviews()));

route('GET', '/api/public/stats', async () => {
  const [cases, lawyers, fees] = await Promise.all([all('cases'), all('lawyers'), all('fees')]);
  const live = cases.filter(c => !c.archived);
  return json({ min: { closed: 10, clients: 10, lawyers: 3, ...(site.homeStatsMin || {}) }, stats: {
    closed: live.filter(c => c.status === 'cloture').length + fees.filter(f => f.pro_bono).length,
    clients: new Set(live.map(c => c.client_id).filter(Boolean)).size,
    lawyers: lawyers.filter(l => l.active).length } });
});

route('GET', '/api/public/news/auto/:slug/image', async ({ params }) => {
  const { autoNewsImage } = await import('../auto-news.mjs');
  const img = await autoNewsImage(params.slug);
  if (!img) fail(404, 'Image introuvable.');
  return new Response(img.data, { headers: { 'content-type': img.mime, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
});

route('GET', '/api/public/news/:id/image', async ({ params }) => {
  const n = await get('news', int(params.id, 'id'));
  const data = n && n.published && n.image_mime ? await getBlob(`news/${n.id}`) : null;
  if (!data) fail(404, 'Image introuvable.');
  return imageResponse(data, n.image_mime);
});

export const newsImage = n => n.image_mime ? `/api/public/news/${n.id}/image?v=${n.image_v || 1}` : null;

// Articles du cabinet + actualités automatiques de la veille (masquables par la direction)
const publishedNews = async () => {
  const { autoNews } = await import('../auto-news.mjs');
  const own = (await all('news')).filter(n => n.published).map(n => ({ ...n, image: newsImage(n) }));
  return [...own, ...await autoNews()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
};

route('GET', '/api/public/news', async ({ query }) => {
  const limit = Math.min(int(query.get('limit') || 20, 'limit'), 50);
  const news = (await publishedNews()).slice(0, limit).map(n => ({ slug: n.slug, title: n.title, category: n.category, excerpt: n.excerpt, created_at: n.created_at, image: n.image, auto: !!n.auto }));
  return json({ news });
});

route('GET', '/api/public/news/:slug', async ({ params }) => {
  const n = (await publishedNews()).find(x => x.slug === params.slug);
  if (!n) fail(404, 'Article introuvable.');
  const { slug, title, category, excerpt, body, created_at } = n;
  return json({ article: { slug, title, category, excerpt, body, created_at, image: n.image, auto: !!n.auto, sources: n.sources || [] } });
});

route('GET', '/api/public/slots', async ({ query }) => {
  const lawyer = int(query.get('lawyer'), 'avocat');
  const date = query.get('date');
  const today = todayInTz();
  if (date < today) return json({ slots: [] });
  let slots = await freeSlots(lawyer, date);
  if (date === today) { const now = nowTimeInTz(); slots = slots.filter(s => s.time > now); }
  return json({ slots });
});

route('POST', '/api/public/contact', async ({ req, user }) => {
  const b = await readJson(req, 20000);
  if (b.website) return json({ ok: true }); // pot de miel anti-robot
  const m = {
    name: str(b.name, 'Nom', { max: 80 }),
    contact: str(b.contact, 'Moyen de contact', { max: 120 }),
    subject: str(b.subject, 'Objet', { max: 120 }),
    message: str(b.message, 'Message', { min: 10, max: 3000 })
  };
  await insert('contact_messages', { user_id: user?.id || null, ...m, handled: false });
  await notify('admin', embeds.contact(m));
  return json({ ok: true }, 201);
});

route('POST', '/api/public/applications', async ({ req, user }) => {
  const b = await readJson(req, 20000);
  if (b.website) return json({ ok: true });
  const a = {
    rp_name: str(b.rp_name, 'Nom RP', { max: 80 }),
    contact: str(b.contact, 'Contact', { max: 120 }),
    position: str(b.position, 'Poste', { max: 80 }),
    experience: str(b.experience, 'Expérience', { max: 3000, optional: true }) || '',
    motivation: str(b.motivation, 'Motivation', { min: 30, max: 4000 })
  };
  await insert('applications', { user_id: user?.id || null, ...a, status: 'nouvelle' });
  await notify('admin', embeds.application(a));
  return json({ ok: true }, 201);
});

route('GET', '/api/public/domains/:slug', async ({ params }) => {
  if (!DOMAIN_BY_SLUG[params.slug]) fail(404, 'Domaine inconnu.');
  return json({ domain: DOMAIN_BY_SLUG[params.slug] });
});

// Date / heure dans le fuseau du cabinet
export function todayInTz() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: process.env.CABINET_TIMEZONE || 'Europe/Paris' }).format(new Date());
}
export function nowTimeInTz() {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: process.env.CABINET_TIMEZONE || 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
}
