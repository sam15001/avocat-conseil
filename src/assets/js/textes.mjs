// Générateur de textes (administration) : présentation, appel, rendez-vous, message, proposition, relance, refus.
// Les modèles, les notes internes et les prix viennent de l'API (/admin/text-models) : ce fichier est public, n'y mettre aucune note interne.
import { $, $$, api, esc, toast, fmtDots } from './app.mjs';

const OCC = { pres: 'Présentation orale', appel: 'Appel téléphonique', rdv: 'Rendez-vous', conf: 'Confirmation de RDV', msg: 'Message écrit', prop: 'Proposition chiffrée', rel: 'Relance', refus: 'Refus du dossier' };
const TYPES = { e: 'Une entreprise', p: 'Un particulier' };
const UNITS = { acte: ' l’acte', semaine: ' par semaine', mois: ' par mois', trimestre: ' par trimestre', audience: ' l’audience', heure: ' l’heure' };
const ANSWERS = [['« Combien ça coûte ? »', 'Je vous annonce le prix par écrit avant de commencer. Rien n’est facturé sans votre accord.'], ['« Je vais réfléchir. »', 'Bien sûr. Je vous envoie tout par écrit. On se rappelle quel jour ?'], ['Tu ne sais pas', 'Je vérifie et je reviens vers vous, plutôt que de vous dire une bêtise.']];
const isOral = o => ['pres', 'appel', 'rdv'].includes(o);
const money = n => (n == null ? 'sur devis' : `${fmtDots(n)} $`);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const bul = a => a.map(x => `• ${x}`).join('\n');
const has = (who, type) => who === 'b' || who === type;

let S = null; // conservé tant que la page reste ouverte ; rien n'est enregistré (noms de clients)

export async function textesPanel(p, { me, lawyers }) {
  p.innerHTML = '<span class="loader">Chargement</span>';
  const { domains: D, sectors, firm } = await api('/admin/text-models');
  const names = [...new Set([...firm.directors, ...lawyers.filter(l => l.active).map(l => l.display_name.replace(/^(Maître|Me)\s+/i, ''))])];
  const mine = lawyers.find(l => l.user_id === me.id)?.display_name.replace(/^(Maître|Me)\s+/i, '');
  const blank = () => ({ type: 'e', nom: '', contact: '', sect: Object.keys(sectors)[0], droit: 'affaires', occ: 'pres', date: '', dem: '', av: mine || names[0], long: '1', ne: false, sel: {}, px: {} });
  S = S || blank();
  let edited = false, kept = '';

  const items = () => D[S.droit].t.filter(x => has(x.who, S.type)).map(x => ({ ...x, price: x.key in S.px ? S.px[x.key] : x.price, checked: S.sel[S.type + x.key] ?? has(x.on, S.type) }));

  function build() {
    const d = D[S.droit], ent = S.type === 'e', full = S.long === '1', nom = S.nom.trim(), who = S.contact.trim() || (ent ? '' : nom);
    const pour = nom && ent ? nom : ent ? 'votre entreprise' : 'vous', hello = `Bonjour${who ? ` ${who}` : ''}`, av = `Maître ${S.av}`;
    const others = firm.directors.filter(x => x !== S.av), director = others.length < firm.directors.length;
    const serv = (!ent && d.sp) || d.s, docs = (!ent && d.dp) || d.d, qs = (!ent && d.qp) || d.q;
    const pr = items().filter(x => x.checked), lines = bul(pr.map(x => `${x.label} : ${money(x.price)}${x.price == null ? '' : UNITS[x.unit] || ''}`));
    const raw = S.dem.trim().replace(/[.\s]+$/, '').replace(/^pour\s+/i, ''), dem = raw ? `Vous m’avez contacté pour ${raw}.` : '', demSp = dem ? `${dem} ` : '';
    const why = (ent ? `${sectors[S.sect][1]} ` : '') + d[S.type], quand = S.date.trim();
    const night = `Par transparence, je vous informe aussi que j’ai des liens avec le groupe ${firm.group}. Je vérifie donc que je peux vous représenter en toute indépendance avant de m’engager.`;
    const indep = S.ne ? night : 'Avant de m’engager, je vérifie toujours que rien ne m’empêche de vous représenter en toute indépendance.';
    const sign = `Cordialement,\n${av}\nDominion Law Firm – Avocat & Conseil\nDiscord : ${firm.discord}`;
    const T = {
      pres: () => [`${hello}, et merci de me recevoir. Je suis ${av}${director ? `. Je dirige le cabinet Dominion Law Firm avec ${others.join(' et ')}.` : ', avocat au cabinet Dominion Law Firm.'}`,
        `${demSp}Je vais vous expliquer ce qu’on peut faire pour ${pour}${pr.length ? ', combien ça coûte' : ''} et comment on travaille.`,
        why, `Concrètement, on peut :\n${bul(serv)}`, pr.length && `Côté tarifs :\n${lines}`,
        full && 'Pour démarrer, c’est simple. Vous me dites ce qu’il vous faut, je vous envoie une convention avec le prix écrit, vous signez, et on se met au travail.',
        full ? 'Ce que vous me dites reste entre nous. Tout est fixé par écrit avant de commencer. Et si votre dossier est fragile, je vous le dirai franchement.' : 'Tout est confidentiel, et fixé par écrit avant de commencer.',
        (full || S.ne) && indep, `Maintenant, parlez-moi de vous. ${qs[0]}`],
      appel: () => [`${hello}, ${av}, du cabinet Dominion Law Firm. Je ne vous dérange pas ?`,
        dem || `Je vous appelle pour vous présenter ce que le cabinet peut faire pour ${pour} en ${d.l}.`, full && why,
        `On peut notamment ${serv[0]}, ou encore ${serv[1]}.`, pr.length && `Pour vous donner une idée, voici nos tarifs :\n${lines}`, S.ne && night,
        `Le mieux, c’est qu’on se voie pour en parler tranquillement. ${quand ? `${cap(quand)}, ça vous irait ?` : 'Quel jour vous arrange ?'}`,
        full && `S’il accepte : « Parfait, c’est noté. Pensez à apporter ${docs.join(', ')}. À bientôt. »`],
      rdv: () => [`${hello}, merci d’être venu. Installez-vous. Je suis ${av}.`, 'Tout ce que vous me direz ici reste entre nous.',
        `${demSp}Je vais d’abord vous écouter, puis je vous dirai ce qu’on peut faire.`, `QUESTIONS\n${bul(qs)}`, `PIÈCES À DEMANDER\n${bul(docs)}`,
        'Si je résume : [reformule sa situation en une phrase]. C’est bien ça ?', `Voilà ce que je peux faire pour vous :\n${bul(serv)}`, pr.length && `Voici les tarifs :\n${lines}`,
        full && 'Je ne vous promets pas de résultat. Je vous promets un travail sérieux et un avis franc.', indep,
        'Si tout est bon pour vous, je vous envoie la convention d’honoraires. On commence dès qu’elle est signée. Avez-vous des questions ?'],
      conf: () => [`${hello},`, `Je vous confirme notre rendez-vous ${quand || '[jour et heure]'}, au cabinet Dominion Law Firm, ${firm.address}.`,
        `Nous parlerons de votre situation en ${d.l}${raw ? ', comme convenu' : ''}.`, `Merci d’apporter, si vous les avez :\n${bul(docs)}`,
        full && 'Nos échanges sont confidentiels. Les honoraires vous seront annoncés par écrit avant tout engagement.',
        'En cas d’empêchement, prévenez-moi et nous trouverons un autre moment.', sign],
      msg: () => [`${hello},`, dem || `Je me permets de vous contacter pour vous présenter Dominion Law Firm, dirigé par ${firm.directors.join(' et ')}.`, full && why,
        `**Ce que nous pouvons faire pour ${pour} :**\n${bul(serv)}`, pr.length && `**Nos tarifs :**\n${lines}`,
        full && '**Nos engagements :** confidentialité, prix fixé par écrit avant de commencer et avis franc sur votre dossier.', S.ne && night,
        `Je vous propose un rendez-vous pour en parler. ${quand ? `${cap(quand)}, cela vous conviendrait ?` : 'Quel jour vous conviendrait ?'}`, sign],
      prop: () => {
        const packs = pr.filter(x => /^a[1-4]$/.test(x.key)).length > 1; // packs et CDI à l'unité : des choix, pas une addition
        const sum = !packs && pr.length > 1 && pr.every(x => x.price != null && x.unit === pr[0].unit);
        return [`**PROPOSITION – DOMINION LAW FIRM**\n${nom ? `Client : ${cap(nom)}\n` : ''}Domaine : ${d.l}`, `${hello},`, `${demSp}Voici notre proposition.`,
          `**Prestations${packs ? ' (au choix)' : ''}**\n${lines || '• [coche au moins une prestation]'}`,
          sum && `**Total : ${money(pr.reduce((a, x) => a + x.price, 0))}${['semaine', 'mois', 'trimestre'].includes(pr[0].unit) ? UNITS[pr[0].unit] : ''}**`,
          full && `**Notre accompagnement**\n${bul(serv.slice(0, 3))}`,
          '**Conditions**\n• Le travail commence après signature de la convention d’honoraires et validation du paiement\n• Toute prestation supplémentaire est annoncée et acceptée avant d’être facturée\n• Nos échanges sont couverts par le secret professionnel',
          indep, 'Pour accepter, répondez simplement à ce message : je vous enverrai la convention.', sign];
      },
      rel: () => [`${hello},`, `Je reviens vers vous au sujet de ${raw ? 'votre demande' : 'notre échange'} en ${d.l}${ent && nom ? `, pour ${nom}` : ''}.`, full && d[S.type],
        'Avez-vous pu y réfléchir ? S’il vous manque une information ou si la formule ne vous convient pas, dites-le-moi : nous pouvons l’adapter.',
        full && pr.length && `Pour rappel :\n${lines}`, quand ? `Je peux vous recevoir ${quand}.` : 'Je reste disponible pour un appel ou un rendez-vous.',
        'Si vous ne souhaitez pas donner suite, un simple mot suffit.', sign],
      refus: () => [`${hello},`, `Merci d’avoir pensé à Dominion Law Firm${ent && nom ? ` pour ${nom}` : ''}.`,
        'Après vérification, je ne suis pas en mesure de prendre votre dossier. Je préfère vous le dire maintenant, pour que vous puissiez trouver rapidement un autre avocat.',
        full && 'Nos règles professionnelles ne me permettent pas toujours d’en donner la raison. Ce refus n’est pas un jugement sur votre situation.',
        'Ce que vous m’avez confié reste confidentiel.', full && 'S’il y a une date à respecter dans votre dossier, contactez un autre avocat sans attendre.', sign]
    };
    return T[S.occ]().filter(Boolean).join('\n\n');
  }

  const chips = (k, o) => `<div class="calc-chips tx-chips">${Object.entries(o).map(([v, l]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="false">${esc(l)}</button>`).join('')}</div>`;
  const opts = (o, cur) => o.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  p.innerHTML = `<div class="tx">
    <form class="card tx-form" autocomplete="off">
      <div class="field"><span class="label">C’est pour</span>${chips('type', TYPES)}</div>
      <div class="tx-two"><div class="field"><label for="tx-nom" id="tx-lnom"></label><input class="input" id="tx-nom" data-f="nom" maxlength="80"></div>
        <div class="field" data-ent><label for="tx-contact">Personne à qui tu parles</label><input class="input" id="tx-contact" data-f="contact" maxlength="80" placeholder="Facultatif"></div>
        <div class="field" data-ent><label for="tx-sect">Activité</label><select class="input" id="tx-sect" data-f="sect">${opts(Object.entries(sectors).map(([k, v]) => [k, v[0]]), S.sect)}</select></div></div>
      <div class="field"><span class="label">Type de droit</span>${chips('droit', Object.fromEntries(Object.entries(D).map(([k, d]) => [k, d.n])))}</div>
      <div class="field"><span class="label">Il te faut</span>${chips('occ', OCC)}</div>
      <div class="field" id="tx-bdate"><label for="tx-date">Jour et heure</label><input class="input" id="tx-date" data-f="date" maxlength="80" placeholder="samedi à 21h"></div>
      <div class="field"><label for="tx-dem">Ce qu’il t’a demandé (facultatif)</label><input class="input" id="tx-dem" data-f="dem" maxlength="200" placeholder="savoir si on faisait des contrats"><p class="hint">Complète la phrase « Vous m’avez contacté pour… »</p></div>
      <div class="field"><span class="label">Prestations à annoncer</span><div id="tx-prix"></div><p class="hint">Prix repris de l’onglet Prestations. Les changer ici ne modifie que ce texte.</p></div>
      <div class="tx-two"><div class="field"><label for="tx-av">Avocat</label><select class="input" id="tx-av" data-f="av">${opts(names.map(n => [n, n]), S.av)}</select></div>
        <div class="field"><label for="tx-long">Longueur</label><select class="input" id="tx-long" data-f="long">${opts([['1', 'Complet'], ['0', 'Court']], S.long)}</select></div></div>
      <label class="check"><input type="checkbox" id="tx-ne"> <span>Signaler mes liens avec le groupe ${esc(firm.group)}</span></label>
      <div class="tx-act"><button type="button" class="btn btn-ghost btn-sm" id="tx-raz">Repartir de zéro</button><button type="button" class="btn btn-sm tx-see" id="tx-see">Voir le texte</button></div>
    </form>
    <div class="tx-side">
      <div class="card" id="tx-out"><div class="card-head"><h3 id="tx-title"></h3><span class="muted" id="tx-info" role="status"></span></div>
        <textarea class="input" id="tx-txt" aria-label="Texte généré, modifiable"></textarea>
        <div class="tx-act"><button type="button" class="btn" id="tx-copy">Copier le texte</button><button type="button" class="btn btn-ghost btn-sm" id="tx-back" hidden>Reprendre mon texte modifié</button></div></div>
      <div class="card"><h3>Questions à poser</h3><ul id="tx-q"></ul></div>
      <div class="card"><h3>S’il te répond…</h3><dl id="tx-r"></dl></div>
      <div class="card"><h3>Pour toi, pas pour lui</h3><ul id="tx-n"></ul></div>
    </div></div>`;

  const info = () => { const t = $('#tx-txt', p).value, w = t.split(/\s+/).filter(Boolean).length;
    $('#tx-info', p).textContent = isOral(S.occ) ? `Environ ${Math.max(1, Math.round(w / 140))} min à l’oral` : `${fmtDots(t.length)} caractères${t.length > 2000 ? ' : trop long pour un seul message Discord' : ''}`; };
  const text = () => {
    if (edited) { kept = $('#tx-txt', p).value; $('#tx-back', p).hidden = false; }
    edited = false; $('#tx-txt', p).value = build(); $('#tx-title', p).textContent = OCC[S.occ]; info();
  };
  const prices = () => { $('#tx-prix', p).innerHTML = items().map(x => `<div class="tx-p"><label class="check"><input type="checkbox" data-c="${x.key}"${x.checked ? ' checked' : ''}><span>${esc(x.label)}${x.unit ? `<small>${esc((UNITS[x.unit] || '').trim())}</small>` : ''}</span></label><input class="input" inputmode="numeric" data-x="${x.key}" aria-label="Prix : ${esc(x.label)}" value="${x.price == null ? '' : `${fmtDots(x.price)} $`}" placeholder="Sur devis"></div>`).join('') || '<p class="muted">Aucune prestation active pour ce choix.</p>'; };
  const draw = () => {
    const ent = S.type === 'e', d = D[S.droit], li = a => a.map(x => `<li>${esc(x)}</li>`).join('');
    $$('[data-k]', p).forEach(b => b.setAttribute('aria-pressed', String(S[b.dataset.k] === b.dataset.v)));
    $$('[data-f]', p).forEach(i => { i.value = S[i.dataset.f]; });
    $('#tx-ne', p).checked = S.ne;
    $('#tx-lnom', p).textContent = ent ? 'Nom de l’entreprise' : 'Nom du client'; $('#tx-nom', p).placeholder = ent ? 'le Bahamas' : 'M. Kennedy';
    $$('[data-ent]', p).forEach(x => { x.hidden = !ent; });
    $('#tx-bdate', p).hidden = !['appel', 'conf', 'msg', 'rel'].includes(S.occ);
    $('#tx-q', p).innerHTML = li((!ent && d.qp) || d.q);
    $('#tx-r', p).innerHTML = [...d.r.filter(x => !x[2] || x[2] === S.type), ...ANSWERS].map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('');
    $('#tx-n', p).innerHTML = li([...firm.notes, ...d.w]);
    prices(); text();
  };
  const form = $('.tx-form', p);
  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b || S[b.dataset.k] === b.dataset.v) return;
    if (b.dataset.k === 'type') { S.nom = ''; S.contact = ''; S.dem = ''; }
    if (b.dataset.k === 'droit') S.dem = '';
    S[b.dataset.k] = b.dataset.v; draw();
  });
  form.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.c) S.sel[S.type + t.dataset.c] = t.checked;
    else if (t.dataset.x) { const n = t.value.replace(/\D/g, ''); S.px[t.dataset.x] = n ? Number(n) : null; }
    else if (t.id === 'tx-ne') S.ne = t.checked;
    else if (t.dataset.f) S[t.dataset.f] = t.value;
    text();
  });
  form.addEventListener('change', e => { if (e.target.dataset.x) prices(); });
  $('#tx-raz', p).onclick = () => { S = blank(); draw(); $('#tx-nom', p).focus(); };
  $('#tx-see', p).onclick = () => $('#tx-out', p).scrollIntoView();
  $('#tx-txt', p).addEventListener('input', () => { edited = true; info(); });
  $('#tx-back', p).onclick = () => { $('#tx-txt', p).value = kept; edited = true; $('#tx-back', p).hidden = true; info(); };
  $('#tx-copy', p).onclick = async () => {
    try { await navigator.clipboard.writeText($('#tx-txt', p).value); toast('Texte copié.'); }
    catch { $('#tx-txt', p).select(); toast('Texte sélectionné : copiez-le avec Ctrl + C.', 'error'); }
  };
  draw();
}
