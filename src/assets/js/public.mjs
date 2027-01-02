import { api, $, $$, esc, fmtDate, domainName, initials, toast, withLoading } from './app.mjs';
import { ICONS } from './icons.mjs';
import { loadServices, groupServices } from './app.mjs';
import { DOMAINS, fmtPrice } from './domains.mjs';

const page = document.body.dataset.page;

// ── Équipe (accueil, page équipe, pages domaines)
export const maitre = n => /^(Me|Ma[iî]tre)\s/i.test(n) ? n.replace(/^Me\s/i, 'Maître ') : `Maître ${n}`;

function lawyerCard(l, { bio = false, portrait = false } = {}) {
  const img = l.photo ? `<img src="${esc(l.photo)}" alt="Portrait de ${esc(l.display_name)}" loading="lazy">` : `<span class="monogram">${esc(initials(l.display_name))}</span>`;
  const specs = l.specialties.map(domainName).map(esc).join(', ') || 'Généraliste';
  if (portrait) return `<a class="lawyer-card" href="/rendez-vous.html?avocat=${l.id}" aria-label="Prendre rendez-vous avec ${esc(maitre(l.display_name))}">
    <div class="lawyer-portrait">${img}</div>
    <div class="lawyer-meta"><h3>${esc(maitre(l.display_name))}</h3><div class="title">${esc(l.title)}</div></div></a>`;
  return `<div class="lawyer-card">
    <a href="/rendez-vous.html?avocat=${l.id}" class="lawyer-portrait" style="display:grid" aria-label="Prendre rendez-vous avec ${esc(maitre(l.display_name))}">${img}</a>
    <h3>${esc(maitre(l.display_name))}</h3>
    <div class="title">${esc(l.title)}</div>
    <div class="specs">${specs}</div>
    ${bio && l.bio ? `<p class="bio">${esc(l.bio)}</p>` : ''}
    ${l.phone || l.email ? `<div class="lawyer-contact">${l.phone ? `<span>${ICONS.phone}${esc(l.phone)}</span>` : ''}${l.email ? `<span>${ICONS.mail}${esc(l.email)}</span>` : ''}</div>` : ''}
    <div class="specs" style="margin-top:10px">${l.cases_closed} dossier${l.cases_closed > 1 ? 's' : ''} mené${l.cases_closed > 1 ? 's' : ''} à terme${l.pro_bono ? ` · dont ${l.pro_bono} pro bono` : ''}</div>
    ${l.accepts_appointments && l.has_availability ? `<a class="link-more" href="/rendez-vous.html?avocat=${l.id}">Prendre rendez-vous${ICONS.arrow}</a>` : ''}
  </div>`;
}

async function loadTeams() {
  const grids = $$('[data-team]');
  if (!grids.length && !$('[data-stat]')) return;
  let lawyers = [];
  try { lawyers = (await api('/public/lawyers')).lawyers; } catch { /* affichage vide */ }
  $('[data-stat="lawyers"]') && ($('[data-stat="lawyers"]').textContent = lawyers.length);
  $('[data-stat="closed"]') && ($('[data-stat="closed"]').textContent = lawyers.reduce((s, l) => s + l.cases_closed, 0));
  for (const g of grids) {
    const scope = g.dataset.team;
    let list = scope === 'home' ? lawyers.slice(0, 4) : scope === 'all' ? lawyers : lawyers.filter(l => l.specialties.includes(scope));
    g.innerHTML = list.length ? list.map(l => lawyerCard(l, { bio: g.hasAttribute('data-bio'), portrait: g.classList.contains('team-portraits') })).join('')
      : `<p class="muted">${scope === 'home' || scope === 'all' ? "L'équipe sera présentée ici dès que les fiches avocats seront publiées." : "Aucun avocat n'est encore rattaché à ce pôle. Vos demandes sont tout de même traitées par le cabinet."}</p>`;
  }
}

// ── Actualités
async function loadNews() {
  const list = $('[data-news]');
  if (!list) return;
  const slug = new URLSearchParams(location.search).get('a');
  if (slug && page === 'actualites') return showArticle(slug);
  try {
    const { news } = await api(`/public/news?limit=${list.dataset.news}`);
    list.innerHTML = news.length ? news.map(n => `<a class="news-item" href="/actualites.html?a=${encodeURIComponent(n.slug)}">
      ${n.image ? `<figure class="news-img"><img src="${esc(n.image)}" alt="" loading="lazy"></figure>` : ''}<span class="cat">${esc(n.category)}</span><h3>${esc(n.title)}</h3><p>${esc(n.excerpt)}</p><time datetime="${esc(n.created_at)}">${fmtDate(n.created_at)}</time></a>`).join('')
      : '<p class="muted">Aucune actualité publiée pour le moment.</p>';
  } catch { list.innerHTML = '<p class="muted">Les actualités sont momentanément indisponibles.</p>'; }
}

async function showArticle(slug) {
  const root = $('#news-root');
  try {
    const { article: a } = await api(`/public/news/${encodeURIComponent(slug)}`);
    document.title = `${a.title} — Dominion Law Firm - Avocat & Conseil`;
    $('#news-head .wrap').innerHTML = `<nav class="breadcrumb" aria-label="Fil d'Ariane"><a href="/">Accueil</a><span>/</span><a href="/actualites.html">Actualités</a><span>/</span><span>${esc(a.category)}</span></nav>
      <h1>${esc(a.title)}</h1><p class="lede">${esc(a.excerpt)}</p><p class="muted">${fmtDate(a.created_at)}</p>`;
    root.innerHTML = `${a.image ? `<figure class="photo article-cover"><img src="${esc(a.image)}" alt=""></figure>` : ''}<article class="prose article-body" style="max-width:720px">${a.body.split(/\n{2,}/).map(p => /^##\s+/.test(p) ? `<h2>${esc(p.replace(/^##\s+/, ''))}</h2>` : `<p>${esc(p)}</p>`).join('')}
      ${a.sources?.length ? `<aside class="news-sources"><h3>Sources officielles</h3><ul>${a.sources.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a></li>`).join('')}</ul></aside>` : ''}
</article>
      <p style="margin-top:48px"><a class="btn btn-ghost" href="/actualites.html">Toutes les actualités</a></p>`;
  } catch { root.innerHTML = '<div class="empty"><h3>Article introuvable</h3><a class="btn btn-ghost" href="/actualites.html">Toutes les actualités</a></div>'; }
}

// ── Formulaires publics
function bindForm(id, path, success) {
  const form = $(id);
  if (!form) return;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    $$('[aria-invalid]', form).forEach(el => el.removeAttribute('aria-invalid'));
    const invalid = $$('[required]', form).filter(el => !el.checkValidity());
    if (invalid.length) { invalid.forEach(el => el.setAttribute('aria-invalid', 'true')); invalid[0].focus(); toast('Complétez les champs obligatoires.', 'error'); return; }
    await withLoading($('button[type=submit]', form), async () => {
      try {
        await api(path, { method: 'POST', body: Object.fromEntries(new FormData(form)) });
        form.reset(); toast(success);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

// ── Connexion
function initLogin() {
  const params = new URLSearchParams(location.search);
  // Sans destination demandée : le serveur choisit (espace avocat pour l'équipe, espace client sinon)
  const next = params.get('next');
  $('#login-btn').href = next ? `/api/auth/login?next=${encodeURIComponent(next)}` : '/api/auth/login';
  const msgs = {
    annule: 'Connexion annulée sur Discord.',
    etat: 'La session de connexion a expiré. Réessayez.',
    discord: "Discord n'a pas répondu correctement. Réessayez dans un instant.",
    expire: 'Le lien de connexion a expiré ou a déjà servi (page rechargée, double clic). Cliquez à nouveau sur « Se connecter avec Discord ».',
    nom: 'Votre nom RP manque. Allez dans le salon « bienvenue » de notre Discord, appuyez sur « Donner mon nom », puis revenez vous connecter ici.',
    serveur: "Vous devez être membre du serveur Discord du cabinet pour vous connecter : rejoignez-le avec le bouton ci-dessous, puis reconnectez-vous.",
    desactive: 'Ce compte a été désactivé par le cabinet.'
  };
  const err = params.get('erreur');
  if (err && msgs[err]) { const c = params.get('code'); $('#login-error').textContent = msgs[err] + (c ? ` (code ${c === 'secret' ? 'secret OAuth2 refusé' : c})` : ''); $('#login-error').hidden = false; }
  // Nom RP manquant : bouton direct vers le salon « bienvenue » du serveur
  const salon = (params.get('salon') || '').match(/^(\d{15,22})-(\d{15,22})$/);
  if (err === 'nom' && salon) $('#login-error').insertAdjacentHTML('afterend', `<a class="btn" id="go-name" href="https://discord.com/channels/${salon[1]}/${salon[2]}" target="_blank" rel="noopener">1. Donner mon nom sur Discord</a>`);
  if (err === 'nom') $('#login-btn').lastChild.textContent = ' 2. Se connecter avec Discord';
}

loadTeams();
loadNews();
if (page === 'index') initHome();
// Page Le cabinet : photos ajoutées depuis l'administration, à la suite des lieux
if (page === 'cabinet') api('/public/gallery').then(({ items }) => {
  const box = $('#places'); if (!box || !items.length) return;
  box.insertAdjacentHTML('beforeend', items.map(g => `<figure class="place"><img src="${esc(g.url)}" alt="${esc(g.title)}" loading="lazy"><figcaption><b>${esc(g.title)}</b>${g.caption ? `<span>${esc(g.caption)}</span>` : ''}</figcaption></figure>`).join(''));
}).catch(() => {});

// ── Accueil : en-tête transparent sur la façade, portraits des associés, chiffres réels, 3 dernières actualités
function initHome() {
  const head = $('.site-header');
  const onScroll = () => head?.classList.toggle('scrolled', scrollY > 40);
  onScroll(); addEventListener('scroll', onScroll, { passive: true });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Portraits : la photo de la fiche avocat de chaque associé, sinon ses initiales
  api('/public/lawyers').then(({ lawyers }) => {
    for (const card of $$('[data-partner]')) {
      const l = lawyers.find(x => x.display_name.toLowerCase().includes(card.dataset.partner.toLowerCase()));
      if (!l) continue;
      if (l.photo) $('.hv-portrait', card).innerHTML = `<img src="${esc(l.photo)}" alt="Portrait de ${esc(l.display_name)}" loading="lazy">`;
      if (l.accepts_appointments && l.has_availability) $('.hv-link', card).insertAdjacentHTML('beforebegin', `<a class="hv-link" href="/rendez-vous.html?avocat=${l.id}">Prendre rendez-vous <b aria-hidden="true">→</b></a>`);
    }
  }).catch(() => {});
  // Chiffres clés : seulement les vrais, et seulement au-delà d'un seuil
  api('/public/stats').then(({ stats, min }) => {
    const shown = Object.entries(stats).filter(([k, v]) => v >= (min[k] ?? 1));
    if (shown.length < 2) return; // une statistique seule fait vide : la section attend d'en avoir au moins deux
    const sec = $('#hv-figures'); sec.hidden = false;
    for (const [k, v] of shown) { const el = $(`[data-fig="${k}"]`, sec); if (el) { el.hidden = false; $('[data-count]', el).dataset.target = v; $('[data-count]', el).textContent = reduce ? v : 0; } }
    if (reduce) return;
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; io.disconnect();
      const t0 = performance.now();
      const step = t => { const p = Math.min(1, (t - t0) / 1200), k = 1 - Math.pow(1 - p, 3);
        $$('[data-count]', sec).forEach(b => { b.textContent = Math.round((+b.dataset.target || 0) * k).toLocaleString('fr-FR'); });
        if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }), { threshold: .4 });
    io.observe(sec);
  }).catch(() => {});
  // Actualités : les 3 derniers articles publiés ; aucune actualité = section masquée
  api('/public/reviews').then(({ reviews, count, average }) => {
    if (!reviews.length) return;
    $('[data-home-reviews]').innerHTML = reviews.map(r => `<figure class="hv-review">
      <span class="hv-stars" role="img" aria-label="${r.rating} sur 5">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
      <blockquote>${esc(r.comment)}</blockquote>
      <figcaption><b>${esc(r.name || 'Client anonyme')}</b><span>${fmtDate(r.at)}${r.recorded_by ? ` · Avis recueilli en jeu par ${esc(r.recorded_by)}` : ''}</span></figcaption></figure>`).join('');
    if (average !== null) $('[data-reviews-note]').textContent = `${average.toFixed(1).replace('.', ',')} / 5 sur ${count} avis déposés par les clients. Les derniers avis commentés, sans tri selon la note.`;
    $('#hv-reviews').hidden = false;
  }).catch(() => {});
  api('/public/news?limit=3').then(({ news }) => {
    if (!news.length) return;
    $('#hv-news').hidden = false;
    const card = (n, big) => `<a class="hv-article${big ? ' big' : ''}" href="/actualites.html?a=${encodeURIComponent(n.slug)}">
      <figure class="hv-cover">${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy">` : `<img src="${esc($('.hv-hero-bg img')?.getAttribute('src') || '')}" alt="" loading="lazy" class="hv-cover-fallback">`}</figure>
      <div><p class="hv-meta">${esc(n.category || 'Vie du cabinet')} · <time datetime="${esc(n.created_at)}">${fmtDate(n.created_at)}</time></p>
      <h3>${esc(n.title)}</h3>${big && n.excerpt ? `<p class="hv-excerpt">${esc(n.excerpt)}</p>` : ''}<span class="hv-read">Lire la suite</span></div></a>`;
    $('[data-home-news]').innerHTML = `${card(news[0], true)}${news.length > 1 ? `<div class="hv-news-side">${news.slice(1).map(n => card(n, false)).join('')}</div>` : ''}`;
  }).catch(() => {});
}
// Recherche d'accueil : suggestions « Accès direct » (établir un contrat, prendre rendez-vous…)
import('./quick.mjs').then(m => m.attachQuick($('#hero-q'), $('.hero-search'))).catch(() => {});
bindForm('#contact-form', '/public/contact', 'Message envoyé. Le cabinet vous répondra rapidement.');
bindForm('#apply-form', '/public/applications', 'Candidature envoyée. La direction vous recontactera.');
if (page === 'connexion') initLogin();

// ── Prestations et tarifs (pages domaines et honoraires), depuis la base
const priceRow = x => `<div class="price-row"><div><strong>${esc(x.name)}</strong>${x.description ? `<p>${esc(x.description)}</p>` : ''}</div>
  <span class="price-tag${x.price === 0 ? ' free' : ''}">${esc(fmtPrice(x.price, x.price_unit))}</span></div>`;

async function loadPriceLists() {
  const lists = $$('[data-services]');
  const fees = $('#fees');
  if (!lists.length && !fees) return;
  const all = await loadServices();
  for (const el of lists) {
    const groups = groupServices(all, el.dataset.services);
    el.innerHTML = groups.length ? groups.map(g => `<h3 class="price-group">${esc(g.group)}</h3>${g.items.map(priceRow).join('')}`).join('')
      : '<p class="muted">Les prestations de ce pôle sont présentées lors de la consultation.</p>';
  }
  if (fees) {
    const doms = DOMAINS.filter(d => all.some(s => s.domain === d.slug));
    $('#fee-nav').innerHTML = doms.map(d => `<a href="#tarifs-${d.slug}">${esc(d.name)}</a>`).join('');
    fees.innerHTML = doms.map(d => `<section class="fee-block" id="tarifs-${d.slug}"><h2>${esc(d.name)}</h2>
      ${groupServices(all, d.slug).map(g => `<h3 class="price-group">${esc(g.group)}</h3>${g.items.map(priceRow).join('')}`).join('')}
      <p style="margin-top:18px"><a class="link-more" href="/rendez-vous.html?domaine=${d.slug}">Prendre rendez-vous${ICONS.arrow}</a></p></section>`).join('');
    feeCalculator(all, doms);
  }
}

// Calculateur d'honoraires : droit concerné → prestation → quantité ; total par unité (à l'acte, par mois…)
function feeCalculator(all, doms) {
  const box = $('#fee-calc'); if (!box) return;
  const lines = [];
  const dots = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  box.hidden = false;
  box.innerHTML = `<h2 id="calc-title">Calculateur d’honoraires</h2>
    <div class="calc-row">
      <div class="field"><label for="calc-d">Droit concerné</label><select class="input" id="calc-d">${doms.map(d => `<option value="${d.slug}">${esc(d.name)}</option>`).join('')}</select></div>
      <div class="field calc-s"><label for="calc-s">Prestation</label><select class="input" id="calc-s"></select></div>
      <div class="field calc-q"><label for="calc-q">Quantité</label><input class="input" id="calc-q" type="number" min="1" max="99" value="1" inputmode="numeric"></div>
      <button type="button" class="btn" id="calc-add">Ajouter</button>
    </div>
    <div id="calc-lines"></div>`;
  const fillServices = () => {
    const d = $('#calc-d', box).value;
    $('#calc-s', box).innerHTML = groupServices(all, d).map(g => `<optgroup label="${esc(g.group)}">${g.items.map(x => `<option value="${x.id}">${esc(x.name)} — ${esc(fmtPrice(x.price, x.price_unit))}</option>`).join('')}</optgroup>`).join('');
  };
  const draw = () => {
    const tot = new Map(); let quote = 0;
    for (const l of lines) { if (l.s.price === null || l.s.price === undefined) { quote++; continue; } // À l'acte, à l'audience, à l'heure : un montant unique ; un abonnement garde sa période
      const u = /mois|semaine|trimestre/.test(l.s.price_unit || '') ? l.s.price_unit : ''; tot.set(u, (tot.get(u) || 0) + Number(l.s.price) * l.q); }
    const parts = [...tot].filter(([, v]) => v > 0).map(([u, v]) => `<b>${dots(v)}\u00a0$</b>${u ? ` ${esc(u)}` : ''}`);
    $('#calc-lines', box).innerHTML = lines.length ? `<ul class="calc-list">${lines.map((l, i) => `<li><span>${l.q > 1 ? `${l.q} × ` : ''}${esc(l.s.name)} <span class="muted">· ${esc(domainName(l.s.domain))}</span></span>
        <span class="calc-price">${esc(l.s.price === null || l.s.price === undefined ? 'Sur devis' : fmtPrice(Number(l.s.price) * l.q, l.s.price_unit))}</span><button type="button" class="btn btn-quiet btn-sm" data-rm="${i}" aria-label="Retirer ${esc(l.s.name)}">×</button></li>`).join('')}</ul>
      <div class="calc-total"><span>Total</span><span>${parts.join(' + ') || ''}${quote ? `${parts.length ? ' + ' : ''}${quote} sur devis` : ''}</span></div>
      <div class="calc-actions"><button type="button" class="btn btn-ghost btn-sm" id="calc-clear">Vider</button><a class="btn" href="/rendez-vous.html?domaine=${esc(lines[0].s.domain)}">Prendre rendez-vous</a></div>` : '';
    $$('[data-rm]', box).forEach(b => b.onclick = () => { lines.splice(+b.dataset.rm, 1); draw(); });
    $('#calc-clear', box)?.addEventListener('click', () => { lines.length = 0; draw(); });
  };
  $('#calc-d', box).onchange = fillServices;
  $('#calc-add', box).onclick = () => {
    const s = all.find(x => String(x.id) === $('#calc-s', box).value); if (!s) return;
    const q = Math.min(99, Math.max(1, parseInt($('#calc-q', box).value, 10) || 1));
    const same = lines.find(l => l.s.id === s.id); if (same) same.q = Math.min(99, same.q + q); else lines.push({ s, q });
    $('#calc-q', box).value = 1; draw();
  };
  fillServices();
}
loadPriceLists();
