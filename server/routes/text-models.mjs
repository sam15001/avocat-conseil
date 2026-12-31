// Générateur de textes (Administration › Textes) : modèles internes et prix du catalogue, réservés aux responsables et à la direction.
import { route } from '../router.mjs';
import { json } from '../http.mjs';
import { all } from '../store.mjs';
import { getSettings } from '../config.mjs';
import { displayService } from '../../shared/domains.mjs';
import { cabinetActPrice, offerPrice } from '../../shared/offers.mjs';
import { TEXT_DOMAINS, TEXT_SECTORS, TEXT_FIRM } from '../text-models.mjs';

const norm = s => String(s || '').replace(/’/g, "'").toLowerCase().trim();
const dots = n => `${String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '.')} $`;

route('GET', '/api/admin/text-models', async () => {
  const mode = (await getSettings()).doc_price_display;
  const services = (await all('services')).filter(s => s.active);
  // Même intitulé dans deux domaines : celui du domaine demandé d'abord
  const find = (name, slug) => { const m = services.filter(s => norm(s.name) === norm(name)); return m.find(s => s.domain === slug) || m[0]; };
  const domains = Object.fromEntries(Object.entries(TEXT_DOMAINS).map(([slug, d]) => [slug, { ...d,
    t: d.t.map(([key, name, label, who, on]) => {
      const s = find(name, slug);
      if (!s) return null; // prestation supprimée ou désactivée : elle n'est plus proposée
      // Modèle de document : prix d'un acte rédigé par le cabinet, comme dans le calculateur et les conventions
      const act = cabinetActPrice(s), v = act != null ? { price: act, price_unit: '/ acte' } : displayService(s, mode);
      return v ? { key, label, who, on: on || '', price: v.price ?? null, unit: String(v.price_unit || '').replace(/^\/\s*/, '') } : null;
    }).filter(Boolean) }]));
  const three = offerPrice(services, 'pack_integral', '3semaines');
  if (three) domains.affaires.w = [`Pack Intégral sur 3 semaines : ${dots(three)}.`, ...domains.affaires.w];
  return json({ domains, sectors: TEXT_SECTORS, firm: TEXT_FIRM });
}, { auth: 2 });
