// Visite du site : un sommaire interactif adapté au rôle (visiteur, client, entreprise, avocat, direction).
// On clique sur une rubrique : le site ouvre la bonne page, met l'élément en évidence et l'explique ; « Suivant »
// enchaîne les étapes, même d'une page à l'autre. La progression est mémorisée sur l'appareil.
import { api, getMe, esc } from './app.mjs';

const KEY = 'ac_tour', DONE = 'ac_tour_done';
const ss = { get: () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } }, set: v => { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch { /* */ } } };
const done = { all: () => { try { return new Set(JSON.parse(localStorage.getItem(DONE) || '[]')); } catch { return new Set(); } }, add(id) { const s = this.all(); s.add(id); try { localStorage.setItem(DONE, JSON.stringify([...s])); } catch { /* */ } } };

// ── Étapes. page : adresse à ouvrir ; target : élément à montrer (à défaut, le panneau de l'onglet) ; who : public|client|entreprise|avocat|admin|direction
const A = '/espace-avocat.html', C = '/espace-client.html', AD = '/administration.html';
const S = [
  // Visiteur
  { id: 'p-accueil', who: 'public', sec: 'Découvrir le cabinet', title: 'Bienvenue', page: '/index.html', target: 'main', text: 'La page d’accueil présente Dominion Law Firm, ses domaines et ses avocats. Le bouton « Prendre rendez-vous » est toujours en haut à droite.' },
  { id: 'p-expertises', who: 'public', sec: 'Découvrir le cabinet', title: 'Nos expertises', page: '/expertises.html', target: 'main', text: 'Chaque domaine (pénal, civil, affaires, immobilier…) a sa page : ce que le cabinet fait pour vous et les prestations proposées.' },
  { id: 'p-honoraires', who: 'public', sec: 'Découvrir le cabinet', title: 'Honoraires', page: '/honoraires.html', target: 'main', text: 'Les tarifs du catalogue et les formules d’abonnement pour les entreprises, en toute transparence.' },
  { id: 'p-rdv', who: 'public', sec: 'Vos démarches', title: 'Prendre rendez-vous', page: '/rendez-vous.html', target: 'main', text: 'Choisissez un domaine, un avocat et un créneau libre. Connectez-vous avec Discord : la confirmation arrive en message privé.' },
  { id: 'p-archives', who: 'public', sec: 'Vos démarches', title: 'Archives des dossiers', page: '/archives.html', target: 'main', text: 'Les comptes rendus publics des affaires traitées par le cabinet (décisions, juridictions).' },
  { id: 'p-verifier', who: 'public', sec: 'Vos démarches', title: 'Vérifier un acte', page: '/verifier.html', target: 'main', text: 'Saisissez la référence ou le code d’un acte du cabinet pour vérifier qu’il est authentique et valide.' },
  { id: 'p-connexion', who: 'public', sec: 'Vos démarches', title: 'Se connecter', page: '/connexion.html', target: 'main', text: 'Connexion avec votre compte Discord : vous accédez à votre espace client (dossiers, rendez-vous, documents).' },
  // Client particulier
  { id: 'c-espace', who: 'client', sec: 'Mon espace client', title: 'Mon espace', page: `${C}#tableau`, tab: 'tableau', text: 'Le résumé de votre situation : dossiers en cours, prochain rendez-vous, documents à signer.' },
  { id: 'c-demande', who: 'client', sec: 'Mon espace client', title: 'Nouvelle demande', page: `${C}#nouvelle`, tab: 'nouvelle', text: 'Exposez votre affaire et choisissez la prestation : un dossier est ouvert et confié à votre avocat référent.' },
  { id: 'c-dossiers', who: 'client', sec: 'Mon espace client', title: 'Mes dossiers', page: `${C}#dossiers`, tab: 'dossiers', text: 'Suivez chaque dossier étape par étape, échangez avec votre avocat et déposez vos pièces.' },
  { id: 'c-rdv', who: 'client', sec: 'Rendez-vous', title: 'Mes rendez-vous et convocations', page: `${C}#rendez-vous`, tab: 'rendez-vous', text: 'Vos rendez-vous à venir. Quand votre avocat vous convoque, vous pouvez accepter, demander un report (avec vos disponibilités) ou refuser — ici ou avec les boutons Discord.' },
  { id: 'c-contrats', who: 'client', sec: 'Documents', title: 'Contrats à signer', page: `${C}#contrats`, tab: 'contrats', text: 'Les contrats et conventions qui attendent votre signature : lisez le PDF, puis signez en recopiant votre nom.' },
  { id: 'c-archives', who: 'client', sec: 'Documents', title: 'Archives documentaires', page: `${C}#archives`, tab: 'archives', text: 'Tous vos documents, classés et versionnés. « Impression GTA » donne une adresse d’image par page, à coller dans l’imprimante du jeu.' },
  { id: 'c-profil', who: 'client', sec: 'Mon compte', title: 'Profil et fiche de renseignement', page: `${C}#profil`, tab: 'profil', target: '[data-fiche-client="me"]', text: 'Votre nom RP, votre numéro, et votre fiche de renseignement : tenez-la à jour pour que votre avocat puisse vous joindre.' },
  // Entreprise
  { id: 'e-entreprise', who: 'entreprise', sec: 'Mon entreprise', title: 'Espace de l’entreprise', page: `${C}#entreprise`, tab: 'entreprise', text: 'Les dossiers de votre entreprise, son abonnement et son profil (présentation, hiérarchie, matériel) qui personnalise ses documents.' },
  { id: 'e-contrats', who: 'entreprise', sec: 'Mon entreprise', title: 'Rédiger contrats et documents', page: `${C}#contrats`, tab: 'contrats', text: 'Contrats de travail (salaire fixe, commission ou selon le chiffre d’affaires), règlements, PV d’assemblée… L’assistant remplit automatiquement ce qu’il connaît de l’entreprise.' },
  { id: 'e-archives', who: 'entreprise', sec: 'Mon entreprise', title: 'Archives de l’entreprise', page: `${C}#archives`, tab: 'archives', text: 'Tous les actes de l’entreprise, avec leurs versions, leur état de signature et l’impression en jeu.' },
  { id: 'e-fiche', who: 'entreprise', sec: 'Mon entreprise', title: 'Fiche de l’entreprise', page: `${C}#profil`, tab: 'profil', target: '[data-fiche-co]', text: 'Téléphone, adresse, horaires, et les dirigeants (patron, co-patrons) avec leurs numéros. Désignez le contact principal.' },
  { id: 'e-discord', who: 'entreprise', sec: 'Sur Discord', title: 'Salon de l’entreprise et commandes', page: `${C}#entreprise`, tab: 'entreprise', text: 'Sur Discord : le salon privé de l’entreprise reçoit chaque document ; écrivez « je veux un contrat CDI » ou utilisez /contrat ; le salon « Mes archives » montre vos archives en privé.' },
  // Avocat
  { id: 'a-dossiers', who: 'avocat', sec: 'Dossiers et clients', title: 'Mes dossiers', page: `${A}#dossiers`, tab: 'dossiers', target: '#nc-open', text: '« Ouvrir un dossier » : un client vous expose son affaire en jeu, vous ouvrez son dossier vous-même (droit, prestation, faits) ; il est prévenu sur Discord. Dessous, les dossiers qui vous sont confiés.' },
  { id: 'a-notes', who: 'avocat', sec: 'Dossiers et clients', title: 'Mes notes, classées par dossier', page: `${A}#notes`, tab: 'notes', target: '.nd-layout', text: 'Choisissez un dossier à gauche : ses notes de préparation et tout son suivi s’affichent. Une note versée au dossier le suit, même s’il change d’avocat.' },
  { id: 'a-portefeuille', who: 'avocat', sec: 'Dossiers et clients', title: 'Mon portefeuille', page: `${A}#portefeuille`, tab: 'portefeuille', text: 'Vos clients, leurs numéros et leur fiche de renseignement, leurs dossiers et leur prochain rendez-vous.' },
  { id: 'a-agenda', who: 'avocat', sec: 'Agenda', title: 'Agenda et convocations', page: `${A}#calendrier`, tab: 'calendrier', target: '#cv-new', text: '« Convoquer un client » : date, heure, lieu, objet. Le client accepte, refuse ou demande un report ; vous pouvez reporter ou accepter le créneau qu’il propose.' },
  { id: 'a-dispo', who: 'avocat', sec: 'Agenda', title: 'Disponibilités', page: `${A}#disponibilites`, tab: 'disponibilites', text: 'Vos plages de réception : les clients réservent dans ces créneaux.' },
  { id: 'a-contrats', who: 'avocat', sec: 'Contrats et documents', title: 'À valider et conventions d’honoraires', page: `${A}#contrats`, tab: 'contrats', target: '#new-conv-p', text: 'Validez les contrats signés. « Client particulier » crée la convention d’honoraires et mandat de représentation : vous signez, le client signe en ligne.' },
  { id: 'a-rediger', who: 'avocat', sec: 'Contrats et documents', title: 'Rédiger un acte', page: `${A}#rediger`, tab: 'rediger', text: 'Rédigez n’importe quel acte du catalogue pour un client, avec l’assistant (scénarios, clauses suggérées, cases à compléter).' },
  { id: 'a-archives', who: 'avocat', sec: 'Contrats et documents', title: 'Archives documentaires', page: `${A}#archives`, tab: 'archives', text: 'Les documents de tous les clients, entreprises et particuliers. « Impression GTA » : une adresse d’image par page pour l’imprimante du jeu.' },
  { id: 'a-entreprises', who: 'avocat', sec: 'Entreprises', title: 'Entreprises et abonnements', page: `${A}#entreprises`, tab: 'entreprises', text: 'Les entreprises clientes, leurs abonnements et échéances.' },
  { id: 'a-veille', who: 'avocat', sec: 'Ressources juridiques', title: 'Nouveautés du droit', page: `${A}#veille`, tab: 'veille', text: 'Les nouvelles publications de LégiFrat, relevées chaque jour : vérifiez toujours le texte officiel.' },
  { id: 'a-registre', who: 'avocat', sec: 'Ressources juridiques', title: 'Registre des prestations', page: `${A}#registre`, tab: 'registre', text: 'Le catalogue des prestations du cabinet et leurs tarifs.' },
  { id: 'a-remu', who: 'avocat', sec: 'Mon compte', title: 'Ma rémunération', page: `${A}#remuneration`, tab: 'remuneration', text: 'Vos honoraires encaissés et ce qui vous a été versé, semaine par semaine.' },
  // Responsable juridique et direction
  { id: 'd-tableau', who: 'admin', sec: 'Administration', title: 'Tableau de bord', page: `${AD}#tableau`, tab: 'tableau', text: 'L’activité du cabinet : demandes, dossiers, rendez-vous, chiffre d’affaires.' },
  { id: 'd-dossiers', who: 'admin', sec: 'Administration', title: 'Tous les dossiers', page: `${AD}#dossiers`, tab: 'dossiers', text: 'Recherche, filtres et attribution des dossiers aux avocats.' },
  { id: 'd-rdv', who: 'admin', sec: 'Administration', title: 'Agenda du cabinet', page: `${AD}#rendez-vous`, tab: 'rendez-vous', text: 'Les rendez-vous et convocations de tous les avocats.' },
  { id: 'd-clients', who: 'admin', sec: 'Administration', title: 'Clients', page: `${AD}#clients`, tab: 'clients', text: 'Chaque client : fiche de renseignement, avocat référent, ID de son salon « espace client », convention d’honoraires.' },
  { id: 'd-entreprises', who: 'admin', sec: 'Administration', title: 'Entreprises', page: `${AD}#entreprises`, tab: 'entreprises', text: 'Registre des entreprises : représentants, fiche, salon Discord, abonnement, convention.' },
  { id: 'd-contrats', who: 'admin', sec: 'Administration', title: 'Contrats', page: `${AD}#contrats`, tab: 'contrats', text: 'Tous les contrats et documents ; signature sur place (« vu en jeu ») quand le client a signé en RP.' },
  { id: 'd-compta', who: 'admin', sec: 'Administration', title: 'Comptabilité', page: `${AD}#comptabilite`, tab: 'comptabilite', text: 'Recettes, dépenses, paies des avocats et versements des associés (versé, non versé, renoncé).' },
  { id: 'd-avocats', who: 'admin', sec: 'Administration', title: 'Avocats', page: `${AD}#avocats`, tab: 'avocats', text: 'Fiches des avocats, accès et photos.' },
  { id: 'd-param', who: 'direction', sec: 'Administration', title: 'Paramètres', page: `${AD}#parametres`, tab: 'parametres', text: 'Salons et rôles Discord, assistant, diagnostic du bot, salon « Mes archives ».' }
];

// Profils : direction = tout ; responsable = avocat + administration ; avocat ; entreprise = client + entreprise ; client ; visiteur
async function profile() {
  const me = await getMe();
  if (!me) return { label: 'Visiteur', who: ['public'] };
  if (me.role >= 3) return { label: 'Direction', who: ['avocat', 'admin', 'direction'] };
  if (me.role >= 2) return { label: 'Responsable juridique', who: ['avocat', 'admin'] };
  if (me.role >= 1) return { label: 'Avocat', who: ['avocat'] };
  const cos = await api('/company/dossiers').then(d => d.companies || []).catch(() => []);
  return cos.length ? { label: 'Entreprise', who: ['client', 'entreprise'] } : { label: 'Client', who: ['client'] };
}
const stepsFor = p => S.filter(s => p.who.includes(s.who));

// ── Sommaire interactif
async function openSummary() {
  const p = await profile(), list = stepsFor(p), seen = done.all();
  const secs = [...new Set(list.map(s => s.sec))];
  document.querySelector('.tour-sum')?.remove();
  const el = document.createElement('div');
  el.className = 'tour-sum';
  el.innerHTML = `<div class="tour-sum-card" role="dialog" aria-modal="true" aria-label="Visite du site">
    <div class="tour-sum-head"><div><p class="tour-k">Visite du site · ${esc(p.label)}</p><h3>Sommaire interactif</h3>
      <p class="muted">Cliquez sur une rubrique : le site vous y emmène et vous explique tout. ${list.filter(s => seen.has(s.id)).length}/${list.length} vues.</p></div>
      <button type="button" class="tour-x" aria-label="Fermer">×</button></div>
    <div class="tour-sum-body">${secs.map(sec => `<section><h4>${esc(sec)}</h4><ol>${list.filter(s => s.sec === sec).map(s => `<li><button type="button" data-step="${s.id}" class="${seen.has(s.id) ? 'is-seen' : ''}"><span class="tour-n">${list.indexOf(s) + 1}</span><span><b>${esc(s.title)}</b><small>${esc(s.text.split('. ')[0].replace(/\.$/, ''))}.</small></span>${seen.has(s.id) ? '<span class="tour-ok" aria-label="Vue">✓</span>' : ''}</button></li>`).join('')}</ol></section>`).join('')}</div>
    <div class="tour-sum-foot"><button type="button" class="btn btn-sm" data-step="${list[0]?.id || ''}">Commencer la visite</button>${seen.size ? '<button type="button" class="btn btn-quiet btn-sm" data-reset>Recommencer à zéro</button>' : ''}</div></div>`;
  document.body.append(el);
  const close = () => el.remove();
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('.tour-x')) return close();
    if (e.target.closest('[data-reset]')) { try { localStorage.removeItem(DONE); } catch { /* */ } close(); return openSummary(); }
    const b = e.target.closest('[data-step]'); if (b?.dataset.step) { close(); go(list, list.findIndex(s => s.id === b.dataset.step)); }
  });
  document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc_); } });
}

// ── Aller à une étape (change de page si besoin)
function samePage(step) {
  const [path, hash] = step.page.split('#');
  const here = location.pathname === '/' ? '/index.html' : location.pathname;
  return { same: here === path || (path === '/index.html' && here === '/'), path, hash };
}
function go(list, i) {
  const step = list[i]; if (!step) return end();
  ss.set({ ids: list.map(s => s.id), i });
  const { same, path, hash } = samePage(step);
  if (!same) { location.href = step.page; return; }
  if (hash && location.hash.slice(1) !== hash) { location.hash = hash; return; } // la suite : écouteur hashchange
  show();
}
function end() { ss.set(null); document.querySelectorAll('.tour-hl, .tour-tip, .tour-shade').forEach(x => x.remove()); }

const wait = (sel, ms = 6000) => new Promise(res => {
  const t0 = Date.now();
  const tick = () => { const el = sel && document.querySelector(sel); if (el && el.offsetParent !== null) return res(el); if (Date.now() - t0 > ms) return res(null); setTimeout(tick, 150); };
  tick();
});

async function show() {
  const st = ss.get(); if (!st) return;
  const list = st.ids.map(id => S.find(s => s.id === id)).filter(Boolean), step = list[st.i];
  if (!step) return end();
  document.querySelectorAll('.tour-hl, .tour-tip, .tour-shade').forEach(x => x.remove());
  if (step.tab) document.querySelector(`[data-tab="${step.tab}"]`)?.closest('details')?.setAttribute('open', '');
  const el = await wait(step.target) || await wait(step.tab ? `[data-panel="${step.tab}"]` : 'main', 2500) || document.querySelector('main');
  if (ss.get()?.i !== st.i) return;
  done.add(step.id);
  el?.scrollIntoView({ behavior: 'smooth', block: step.target ? 'center' : 'start' });
  const shade = document.createElement('div'); shade.className = 'tour-shade';
  const hl = document.createElement('div'); hl.className = 'tour-hl';
  const tip = document.createElement('div'); tip.className = 'tour-tip'; tip.setAttribute('role', 'dialog');
  tip.innerHTML = `<p class="tour-k">${esc(step.sec)} · étape ${st.i + 1} / ${list.length}</p><h4>${esc(step.title)}</h4><p>${esc(step.text)}</p>
    <div class="tour-prog"><span style="width:${((st.i + 1) / list.length) * 100}%"></span></div>
    <div class="tour-btns"><button type="button" class="btn btn-quiet btn-sm" data-t="sum">Sommaire</button><span></span>${st.i ? '<button type="button" class="btn btn-ghost btn-sm" data-t="prev">Précédent</button>' : ''}<button type="button" class="btn btn-sm" data-t="next">${st.i + 1 < list.length ? 'Suivant' : 'Terminer'}</button></div>
    <button type="button" class="tour-x" data-t="end" aria-label="Quitter la visite">×</button>`;
  document.body.append(shade, hl, tip);
  const place = () => {
    if (!el) return;
    const r = el.getBoundingClientRect(), big = r.height > innerHeight * .7;
    const box = big ? { top: Math.max(r.top, 70), left: r.left, width: r.width, height: Math.min(r.height, innerHeight - Math.max(r.top, 70) - 10) } : r;
    Object.assign(hl.style, { top: `${box.top - 6}px`, left: `${box.left - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px` });
    const w = Math.min(360, innerWidth - 24);
    tip.style.width = `${w}px`;
    let top = big ? innerHeight - tip.offsetHeight - 20 : r.bottom + 14, left = Math.min(Math.max(12, r.left), innerWidth - w - 12);
    if (!big && top + tip.offsetHeight > innerHeight - 10) top = Math.max(12, r.top - tip.offsetHeight - 14);
    Object.assign(tip.style, { top: `${top}px`, left: `${left}px`, width: `${w}px` });
  };
  place(); setTimeout(place, 350); setTimeout(place, 900);
  const onMove = () => place();
  addEventListener('scroll', onMove, { passive: true }); addEventListener('resize', onMove);
  const cleanup = () => { removeEventListener('scroll', onMove); removeEventListener('resize', onMove); };
  tip.addEventListener('click', e => {
    const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return;
    cleanup();
    if (t === 'end') return end();
    if (t === 'sum') { end(); return openSummary(); }
    go(list, st.i + (t === 'prev' ? -1 : 1));
  });
  shade.onclick = () => { cleanup(); end(); };
}

// ── Points d'entrée : boutons [data-tour-open] (en-tête, menu des espaces, pied de page), reprise après changement de page
document.addEventListener('click', e => { if (e.target.closest('[data-tour-open]')) { e.preventDefault(); openSummary(); } });
addEventListener('hashchange', () => { if (ss.get()) setTimeout(show, 50); });
if (ss.get()) setTimeout(show, 300);
if (location.hash === '#visite') openSummary();
export { openSummary };
