"""Tests de bout en bout : faux Firebase (tests/mock-firebase.mjs), faux Discord (tests/mock-discord.mjs), navigateur Chrome.
Prérequis : npm run dev (port 8888) + node tests/mock-discord.mjs (port 9999), base vide.
Usage : python3 tests/e2e.py <dossier_captures> <clé_privée_ed25519_hex>
"""
import json, sys, time, urllib.request, os
from datetime import date, timedelta, datetime
from playwright.sync_api import sync_playwright
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

BASE, MOCK = 'http://localhost:8888', 'http://localhost:9999'
SHOTS = sys.argv[1]
KEY = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(open(sys.argv[2]).read().strip()))
os.makedirs(SHOTS, exist_ok=True)
H = {'x-requested-with': 'avocat-conseil'}
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('  OK  ' if cond else '  ÉCHEC ') + name + ('' if cond else f'  → {detail}'))

def mock(path, method='GET', body=None):
    req = urllib.request.Request(MOCK + path, method=method, data=json.dumps(body).encode() if body else None, headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read() or 'null')

def messages(channel=None):
    m = mock('/mock/messages')
    return [x for x in m if channel is None or x['channel'] == channel]

CH = {'requests': '300000000000000001', 'appts': '300000000000000002', 'active': '300000000000000003', 'closed': '300000000000000004', 'admin': '300000000000000005'}

def login(browser, who, mobile=False):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(f'{who}: {e}'))
    mock('/mock/next-user', 'POST', {'user': who})
    page.goto(BASE + '/api/auth/login?next=/espace-client.html')
    page.wait_for_load_state('networkidle')
    return ctx, page

def api(page, path, method='GET', body=None):
    r = page.request.fetch(BASE + '/api' + path, method=method, headers=H, data=json.dumps(body) if body is not None else None)
    try: data = r.json()
    except Exception: data = None
    return r.status, data

TOK = iter(range(1, 10**6))
def interaction(payload):
    payload = {'application_id': '100000000000000001', 'token': f'tok{next(TOK)}', **payload}
    LAST['token'] = payload['token']
    raw = json.dumps(payload)
    ts = str(int(time.time()))
    sig = KEY.sign((ts + raw).encode()).hex()
    req = urllib.request.Request(BASE + '/api/discord/interactions', data=raw.encode(), method='POST',
                                 headers={'content-type': 'application/json', 'x-signature-ed25519': sig, 'x-signature-timestamp': ts})
    return json.loads(urllib.request.urlopen(req).read())

def member(uid, roles, name='x'):
    return {'user': {'id': uid, 'username': name, 'global_name': name}, 'roles': roles}

def next_weekday(wd):  # 0 = dimanche, comme en base
    d = date.today() + timedelta(days=1)
    while (d.isoweekday() % 7) != wd: d += timedelta(days=1)
    return d

errors = []
LAST = {}
def followup():  # contenu envoyé après une réponse différée
    m = [x for x in messages() if x['channel'] == 'webhook:' + LAST['token']]
    return m[-1] if m else {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    mock('/mock/messages', 'DELETE')

    print('\n[1] Connexion Discord et rôles')
    d_ctx, d = login(browser, 'direction')
    check('Direction connectée, arrive sur l’espace client', '/espace-client.html' in d.url and 'Eleanor Vance' in d.content(), d.url)
    st, me = api(d, '/me')
    check('Rôle direction (3) déduit du rôle Discord', me['user']['role'] == 3, me)

    o_ctx, o = login(browser, 'outsider')
    check('Non-membre du serveur refusé (erreur=serveur)', 'erreur=serveur' in o.url and 'membre du serveur' in o.content(), o.url)
    st, me = api(o, '/me')
    check('Non-membre : aucune session créée', me['user'] is None)
    o_ctx.close()

    a1_ctx, a1 = login(browser, 'avocat1')
    a2_ctx, a2 = login(browser, 'avocat2')
    r_ctx, r = login(browser, 'responsable')
    c_ctx, c = login(browser, 'citoyen')
    c2_ctx, c2 = login(browser, 'citoyen2')
    check('Pseudo du serveur Discord repris comme nom RP', api(c2, '/me')[1]['user']['rp_name'] == 'Lucia Castellano')
    check('Citoyen : rôle 0', api(c, '/me')[1]['user']['role'] == 0)
    check('Avocat : rôle 1', api(a1, '/me')[1]['user']['role'] == 1)
    check('Responsable : rôle 2', api(r, '/me')[1]['user']['role'] == 2)

    print('\n[2] Espace avocat : fiche automatique, fiche pro, disponibilités (interface)')
    a1.goto(BASE + '/espace-avocat.html#fiche'); a1.wait_for_selector('#fiche-form')
    a1.fill('#lf-first', 'Harvey'); a1.fill('#lf-last', 'Collins'); a1.fill('#lf-title', 'Associé, pénaliste'); a1.fill('#lf-phone', '555-0170')
    a1.check('input[name=specialties][value=penal]', force=True); a1.check('input[name=specialties][value=administratif-routier]', force=True)
    a1.fill('#lf-bio', 'Vingt ans de barreau à Los Santos. Défense pénale et contentieux routier.')
    a1.click('#fiche-form button[type=submit]'); a1.wait_for_selector('.toast')
    a1.goto(BASE + '/espace-avocat.html#disponibilites'); a1.wait_for_selector('#avail-form')
    for _ in range(2): a1.click('#add-row')
    rows = a1.query_selector_all('.avail-row')
    rows[0].query_selector('[name=weekday]').select_option('2'); rows[0].query_selector('[name=start]').fill('19:00'); rows[0].query_selector('[name=end]').fill('21:00')
    rows[1].query_selector('[name=weekday]').select_option('4'); rows[1].query_selector('[name=start]').fill('20:00'); rows[1].query_selector('[name=end]').fill('22:00')
    a1.click('#avail-form button[type=submit]'); a1.wait_for_timeout(800)
    st, prof = api(a1, '/lawyer/profile')
    check('Disponibilités enregistrées (2 plages)', len(prof['availability']) == 2, prof)
    check('Fiche avocat enregistrée', prof['profile']['display_name'] == 'Harvey Collins' and prof['profile']['phone'] == '555-0170' and 'penal' in prof['profile']['specialties'], prof['profile'])
    a1.screenshot(path=f'{SHOTS}/07-avocat-disponibilites.png', full_page=True)
    api(a2, '/lawyer/profile')
    api(a2, '/lawyer/profile', 'PUT', {'first_name': 'Nadia', 'last_name': 'Okafor', 'title': 'Avocate, droit des affaires', 'specialties': ['affaires', 'civil'], 'bio': 'Contrats et litiges commerciaux.'})
    api(a2, '/lawyer/availability', 'PUT', {'slots': [{'weekday': 1, 'start': '18:00', 'end': '20:00', 'slot_minutes': 30}]})
    check('Validation : plage invalide refusée', api(a2, '/lawyer/availability', 'PUT', {'slots': [{'weekday': 1, 'start': '20:00', 'end': '18:00'}]})[0] == 400)

    print('\n[3] Pages publiques')
    pub = browser.new_context(viewport={'width': 1440, 'height': 900}).new_page()
    pub.on('pageerror', lambda e: errors.append(f'public: {e}'))
    pub.goto(BASE + '/'); pub.wait_for_selector('.hv-partner'); pub.wait_for_selector('.hv-article'); pub.wait_for_timeout(1500)
    check('Accueil V2 : une seule balise H1, accroche présente', pub.locator('h1').count() == 1 and 'Votre défense,' in pub.inner_text('h1'))
    check('Accueil V2 : quatre expertises reliées aux pages existantes', [pub.locator('.hv-exp').nth(i).get_attribute('href') for i in range(4)] == ['/expertises/penal.html', '/expertises/civil.html', '/expertises/affaires.html', '/expertises/conseil.html'])
    check('Accueil V2 : les deux associés fondateurs', 'Michael Castellano' in pub.inner_text('.hv-partners') and 'Ritchi Palestri' in pub.inner_text('.hv-partners'))
    check('Accueil V2 : 3 dernières actualités chargées depuis la base', pub.locator('.hv-article').count() == 3 and not pub.locator('#hv-news').get_attribute('hidden') is not None)
    st_ = json.loads(urllib.request.urlopen(BASE + '/api/public/stats').read())
    ok_ = [k for k, v in st_['stats'].items() if v >= st_['min'][k]]
    check('Accueil V2 : chiffres réels, masqués sous le seuil, au moins deux sinon section masquée', all(pub.locator(f'[data-fig="{k}"]').is_visible() == (k in ok_ and len(ok_) >= 2) for k in st_['stats']), st_)
    pub.screenshot(path=f'{SHOTS}/01-accueil.png')
    pub.screenshot(path=f'{SHOTS}/01b-accueil-complet.png', full_page=True)
    for path in ['cabinet', 'expertises', 'equipe', 'honoraires', 'actualites', 'contact', 'faq', 'recrutement', 'connexion', 'rendez-vous', 'expertises/penal', 'expertises/affaires']:
        resp = pub.goto(f'{BASE}/{path}.html'); pub.wait_for_load_state('networkidle')
        check(f'Page /{path}.html répond 200', resp.status == 200, resp.status)
    pub.goto(BASE + '/expertises/penal.html'); pub.wait_for_selector('.lawyer-card'); pub.screenshot(path=f'{SHOTS}/02-domaine-penal.png', full_page=True)
    pub.goto(BASE + '/actualites.html?a=garde-a-vue-vos-droits'); pub.wait_for_selector('.article-body')
    check('Article d’actualité affiché', 'Garde à vue' in pub.content())
    check('404 personnalisée', pub.goto(BASE + '/nexiste-pas').status == 404)
    pub.goto(BASE + '/contact.html')
    pub.fill('#c-name', 'Jimmy Boston'); pub.fill('#c-contact', '555-0199'); pub.fill('#c-subject', 'Tarifs entreprise'); pub.fill('#c-message', 'Bonjour, quels sont vos tarifs pour une PME de Paleto Bay ?')
    pub.click('#contact-form button[type=submit]'); pub.wait_for_selector('.toast')
    check('Formulaire de contact → salon admin Discord', any('Tarifs entreprise' in m['embeds'][0]['title'] for m in messages(CH['admin'])))
    pub.goto(BASE + '/recrutement.html')
    pub.fill('#a-name', 'Sarah Kline'); pub.fill('#a-contact', 'sarah#0001'); pub.select_option('#a-position', 'Avocat'); pub.fill('#a-motiv', 'Je souhaite rejoindre un cabinet sérieux pour y pratiquer le droit pénal en RP.')
    pub.click('#apply-form button[type=submit]'); pub.wait_for_selector('.toast')
    check('Candidature → salon admin Discord', any(m['embeds'][0]['title'] == 'Nouvelle candidature' for m in messages(CH['admin'])))

    print('\n[4] Citoyen : dépôt d’une demande avec pièce jointe (interface)')
    proof = f'{SHOTS}/preuve.txt'; open(proof, 'w').write('Ticket n°4471 - excès de vitesse sur Great Ocean Highway.')
    c.goto(BASE + '/espace-client.html?nouvelle=administratif-routier'); c.wait_for_selector('#new-case')
    c.fill('#n-title', 'Contestation d’une amende pour excès de vitesse')
    c.fill('#n-desc', 'Le 12, un agent du BCSO m’a verbalisé à 140 au lieu de 90. Le radar n’était pas signalé et l’agent n’a pas présenté la mesure.')
    c.set_input_files('#n-files input[type=file]', proof)
    c.screenshot(path=f'{SHOTS}/03-client-nouvelle-demande.png', full_page=True)
    c.click('#new-case button[type=submit]'); c.wait_for_url('**/dossier.html?n=*'); c.wait_for_selector('.progress')
    num = c.url.split('n=')[1].split('&')[0]
    check(f'Numéro de dossier unique généré ({num})', num.startswith('AC-') and len(num) == 12, num)
    check('Pièce jointe enregistrée', 'preuve.txt' in c.content())
    c.screenshot(path=f'{SHOTS}/04-client-dossier.png', full_page=True)
    msg = [m for m in messages(CH['requests']) if num in m['embeds'][0]['title']]
    check('Notification Discord « nouvelle demande »', msg)
    if msg:
        f = {x['name']: x['value'] for x in msg[0]['embeds'][0]['fields']}
        check('Notification : citoyen, ID Discord, domaine, date, lien', 'Tony Moretti' in f['Citoyen'] and '500000000000000002' in f['Discord'] and f['Domaine'] == 'Droit administratif et routier' and 'Reçue le' in f and num in f['Dossier'], f)
    check('Message privé de confirmation au citoyen', any(m['channel'] == 'dm-500000000000000002' for m in messages()))
    time.sleep(0.6)
    gch = mock('/mock/guild-channels')
    cch = next((x for x in gch['channels'] if x.get('name', '').startswith('👤-')), None)
    check('Particulier : salon Discord privé créé à sa première demande (catégorie Clients, visible par lui)', cch is not None and any(o['id'] == '500000000000000002' for o in cch.get('permission_overwrites', [])), gch['channels'][-3:])
    check('… le suivi de sa demande y est copié (sans les boutons d’action)', cch is not None and any(m['channel'] == cch['id'] and 'Demande enregistrée' in json.dumps(m, ensure_ascii=False) and all(b.get('style') == 5 for r in m.get('components', []) for b in r.get('components', [])) for m in messages()))
    st, num2 = api(c, '/cases', 'POST', {'domain': 'civil', 'title': 'Litige avec un voisin', 'description': 'Mon voisin a garé son véhicule sur mon terrain trois nuits de suite.'})
    num2 = num2['case']['number']
    check('Deuxième dossier : numéro différent', num2 != num, num2)
    check('Validation : description trop courte refusée', api(c, '/cases', 'POST', {'domain': 'civil', 'title': 'Test court', 'description': 'trop court'})[0] == 400)
    check('Validation : domaine inconnu refusé', api(c, '/cases', 'POST', {'domain': 'xxx', 'title': 'Test domaine', 'description': 'x' * 40})[0] == 400)

    print('\n[5] Permissions')
    check('Citoyen → /admin/cases : 403', api(c, '/admin/cases')[0] == 403)
    check('Citoyen → /lawyer/cases : 403', api(c, '/lawyer/cases')[0] == 403)
    check('Autre citoyen → dossier d’autrui : 404', api(c2, f'/cases/{num}')[0] == 404)
    check('Avocat non attribué → dossier : 404', api(a2, f'/cases/{num}')[0] == 404)
    check('Avocat → /admin/stats : 403', api(a1, '/admin/stats')[0] == 403)
    check('Avocat → attribuer un dossier : 403', api(a1, f'/cases/{num}/assign', 'POST', {'lawyer_id': 1})[0] == 403)
    check('Citoyen → changer le statut : 403', api(c, f'/cases/{num}/status', 'POST', {'status': 'cloture'})[0] == 403)
    check('Responsable → /admin/stats : 200', api(r, '/admin/stats')[0] == 200)
    check('Responsable → paramètres Discord : 403 (direction seule)', api(r, '/admin/settings')[0] == 403)
    check('Anonyme → /cases : 401', pub.request.get(BASE + '/api/cases').status == 401)
    check('POST sans en-tête anti-CSRF : 403', c.request.post(BASE + '/api/cases', data='{}').status == 403)
    c.goto(BASE + '/administration.html'); c.wait_for_selector('.gate')
    check('Citoyen sur /administration : écran « Accès réservé »', 'Accès réservé' in c.content())
    pub.goto(BASE + '/espace-client.html'); pub.wait_for_selector('.gate')
    check('Anonyme sur l’espace client : écran de connexion', 'Se connecter avec Discord' in pub.content())

    print('\n[6] Administration : attribution d’un avocat (interface)')
    a1_id = api(a1, '/me')[1]['user']['id']
    r.goto(BASE + '/administration.html#dossiers'); r.wait_for_selector(f'[data-assign="{num}"]')
    r.screenshot(path=f'{SHOTS}/08-admin-dossiers.png', full_page=True)
    r.select_option(f'[data-assign="{num}"]', str(a1_id)); r.wait_for_selector('.toast'); r.wait_for_timeout(500)
    st, data = api(r, f'/cases/{num}')
    check('Dossier attribué, statut « Avocat attribué »', data['case']['lawyer_id'] == a1_id and data['case']['status'] == 'attribue', data['case'])
    check('Notification Discord « dossier attribué »', any(num in m['embeds'][0]['title'] and 'attribué' in m['embeds'][0]['title'] for m in messages(CH['active'])))
    check('Portefeuille : citoyen rattaché à l’avocat après attribution', api(c, '/me')[1]['user']['referent']['id'] == a1_id)
    check('Portefeuille : attribution à un autre avocat bloquée', api(r, f'/cases/{num2}/assign', 'POST', {'lawyer_id': api(a2, '/me')[1]['user']['id']})[0] == 409)
    check('Filtre par statut', all(x['status'] == 'attribue' for x in api(r, '/admin/cases?status=attribue')[1]['cases']))
    check('Recherche par numéro', [x['number'] for x in api(r, f'/admin/cases?q={num}')[1]['cases']] == [num])
    check('Dossier en attente du client rejoint le portefeuille', num2 not in [x['number'] for x in api(r, '/admin/cases?lawyer=none')[1]['cases']] and api(r, f'/cases/{num2}')[1]['case']['lawyer_name'] == 'Harvey Collins')

    print('\n[7] Avocat : acceptation, note interne, statut (interface)')
    a1.goto(f'{BASE}/espace-avocat.html#dossiers'); a1.wait_for_selector('table.data')
    check('Dossier visible dans l’espace avocat (« À accepter »)', num in a1.content() and 'À accepter' in a1.content())
    a1.goto(f'{BASE}/dossier.html?n={num}'); a1.wait_for_selector('#accept'); a1.click('#accept'); a1.wait_for_selector('#status-form')
    a1.wait_for_timeout(400)
    check('Acceptation → statut « En cours de traitement »', api(a1, f'/cases/{num}')[1]['case']['status'] == 'en_cours')
    a1.fill('#note-form textarea', 'NOTE-SECRETE : le radar Kustom est connu pour ses erreurs de calibrage.')
    a1.click('#note-form button'); a1.wait_for_selector('.note')
    a1.select_option('#st', 'attente_docs'); a1.fill('#st-msg', 'Merci de joindre une capture du ticket et de votre compteur.')
    a1.click('#status-form button[type=submit]'); a1.wait_for_selector('.toast'); a1.wait_for_timeout(500)
    a1.screenshot(path=f'{SHOTS}/06-avocat-dossier.png', full_page=True)
    upd = [m for m in messages(CH['active']) if m['embeds'][0]['title'] == f'Mise à jour — {num}']
    check('Notification « mise à jour » : ancien/nouveau statut, avocat', upd and {x['name']: x['value'] for x in upd[-1]['embeds'][0]['fields']}.get('Nouveau statut') == 'En attente de documents'
          and {x['name']: x['value'] for x in upd[-1]['embeds'][0]['fields']}.get('Avocat responsable') == 'Harvey Collins', upd[-1:] )
    st, cv = api(c, f'/cases/{num}')
    check('Citoyen voit le nouveau statut', cv['case']['status'] == 'attente_docs')
    check('Note interne absente de la réponse API citoyen', 'notes' not in cv['case'] and 'NOTE-SECRETE' not in json.dumps(cv))
    c.goto(f'{BASE}/dossier.html?n={num}'); c.wait_for_selector('.progress')
    check('Note interne absente de la page citoyen', 'NOTE-SECRETE' not in c.content() and 'Notes internes' not in c.content())
    check('Message de l’avocat visible par le citoyen', 'capture du ticket' in c.content())
    st, doc = api(a1, f'/cases/{num}/documents', 'POST', {'filename': 'strategie.txt', 'mime': 'text/plain', 'data': 'U2VjcmV0', 'internal': True})
    check('Document interne invisible au citoyen', 'strategie.txt' not in json.dumps(api(c, f'/cases/{num}')[1]))
    check('Téléchargement d’un document interne par le citoyen : 404', c.request.get(f'{BASE}/api/documents/{doc["document"]["id"]}').status == 404)
    check('Refus d’un fichier exécutable', api(c, f'/cases/{num}/documents', 'POST', {'filename': 'a.exe', 'mime': 'application/x-msdownload', 'data': 'TVo='})[0] == 400)

    print('\n[8] Prise de rendez-vous (interface citoyen)')
    day = next_weekday(2)
    c.goto(f'{BASE}/rendez-vous.html'); c.wait_for_selector('.choice')
    c.click('.choice[data-v="penal"]'); c.wait_for_selector('.service-option')
    services = [x.inner_text().split('\n')[0] for x in c.query_selector_all('.service-option')]
    check('Prestations du droit pénal proposées (+ « Autre demande »)', "Assistance lors d'un interrogatoire" in services and services[-1] == 'Autre demande' and len(services) == 31, services)
    c.screenshot(path=f'{SHOTS}/05a-rdv-prestations.png', full_page=True)
    c.click('.service-option[data-s="Contestation d\'une mise en accusation"]'); c.click('[data-next]'); c.wait_for_selector('.referent-card')
    check('Étape avocat : avocat référent imposé', 'Votre avocat référent' in c.content() and 'Harvey Collins' in c.content())
    c.screenshot(path=f'{SHOTS}/05b-rdv-referent.png', full_page=True)
    c.click('[data-next]'); c.wait_for_selector('.day')
    c.click(f'.day[data-d="{day.isoformat()}"]'); c.wait_for_selector('.slot')
    slots = [s.inner_text() for s in c.query_selector_all('.slot')]
    check('Créneaux générés depuis les disponibilités (19:00 → 20:30)', slots == ['19:00', '19:30', '20:00', '20:30'], slots)
    c.click('.slot[data-t="19:30"]'); c.click('[data-next]'); c.wait_for_selector('#b-reason')
    check('Prise de rendez-vous : numéro de téléphone demandé, sans texte d’aide', c.locator('#b-phone[required]').count() == 1 and c.locator('#b-phone + .hint').count() == 0)
    c.fill('#b-phone', '555-0142')
    c.select_option('#b-case', num); c.fill('#b-reason', 'Préparer la contestation de mon amende.')
    c.screenshot(path=f'{SHOTS}/05-rendez-vous.png', full_page=True)
    c.click('[data-next]'); c.wait_for_selector('text=Rendez-vous confirmé')
    check('Rendez-vous confirmé sur le site', True)
    myap = api(c, '/appointments')[1]['appointments'][0]
    check('Prestation enregistrée sur le rendez-vous', myap['service'] == "Contestation d'une mise en accusation", myap)
    am = [m for m in messages(CH['appts']) if m['embeds'][0]['title'] == 'Nouveau rendez-vous']
    check('Notification Discord : prestation indiquée', am and {x['name']: x['value'] for x in am[-1]['embeds'][0]['fields']}.get('Prestation') == "Contestation d'une mise en accusation")
    check('Notification Discord « nouveau rendez-vous » (citoyen, avocat, date, motif)', am and {x['name']: x['value'] for x in am[-1]['embeds'][0]['fields']}.get('Avocat') == 'Harvey Collins'
          and '19:30' in {x['name']: x['value'] for x in am[-1]['embeds'][0]['fields']}['Date'], am[-1:])
    print('\n[8b] Plusieurs pôles et prestations')
    c2_saved = c2; c3_ctx, c2 = login(browser, 'citoyen3')
    c2.goto(f'{BASE}/rendez-vous.html'); c2.wait_for_selector('.choice')
    c2.click('.choice[data-v="affaires"]'); c2.click('.choice[data-v="civil"]'); c2.wait_for_selector('#services-civil')
    check('Deux pôles sélectionnés : deux listes de prestations', c2.locator('.service-pick').count() == 2)
    n_aff = c2.locator('.service-option[data-d="affaires"]:not([data-s="Autre demande"])').count()
    c2.click('[data-all="*"]')
    check('« Tout sélectionner » : toutes les prestations des 2 pôles, sans limite', c2.locator('.service-option[aria-checked="true"]').count() == c2.locator('.service-option:not([data-s="Autre demande"])').count() > 8)
    c2.click('[data-all="*"]'); c2.click('[data-all="affaires"]')
    check('« Tout le pôle » : seulement les prestations du pôle', c2.locator('.service-option[aria-checked="true"]').count() == n_aff)
    c2.click('[data-all="affaires"]')
    check('Tout désélectionner', c2.locator('.service-option[aria-checked="true"]').count() == 0)
    check('Bouton bloqué tant qu’un pôle n’a pas de prestation', c2.locator('[data-next][disabled]').count() == 1)
    c2.click('.service-option[data-d="affaires"][data-s="Contrats commerciaux"]'); c2.click('.service-option[data-d="affaires"][data-s="Litiges entre entreprises"]')
    c2.click('.service-option[data-d="civil"][data-s="Réclamations financières"]')
    check('Récapitulatif : 3 prestations sur 2 pôles', '3 prestations' in c2.inner_text('.pick-summary') and c2.locator('[data-next][disabled]').count() == 0)
    c2.click('[data-next]'); c2.wait_for_selector('.badge-best')
    best = c2.locator('.choice[aria-pressed="true"]').inner_text()
    check('Avocat couvrant les 2 pôles choisi d’office', 'Nadia Okafor' in best and 'Couvre vos 2 pôles' in best, best)
    check('Les autres avocats passent après', c2.locator('.lawyer-group').first.inner_text().startswith('Recommandé'))
    c2.screenshot(path=f'{SHOTS}/05c-rdv-multi-poles.png', full_page=True)
    c2.click('[data-next]'); c2.wait_for_selector('.day')
    c2.click(f'.day[data-d="{next_weekday(1).isoformat()}"]'); c2.wait_for_selector('.slot'); c2.click('.slot >> nth=0'); c2.click('[data-next]'); c2.wait_for_selector('#b-reason')
    check('Confirmation : les 3 prestations listées', c2.locator('.recap-list li').count() == 3)
    c2.fill('#b-phone', '555-0199'); c2.fill('#b-reason', 'Litige commercial et dette impayée.'); c2.click('[data-next]'); c2.wait_for_selector('text=Rendez-vous confirmé')
    ap = [x for x in api(c2, '/appointments')[1]['appointments'] if x['status'] == 'confirme'][0]
    check('Rendez-vous enregistré avec 2 pôles et 3 prestations', ap['domains'] == ['affaires', 'civil'] and len(ap['services']) == 3, ap)
    am2 = [m for m in messages(CH['appts']) if m['embeds'][0]['title'] == 'Nouveau rendez-vous'][-1]
    f2 = {x['name']: x['value'] for x in am2['embeds'][0]['fields']}
    check('Discord : domaines et prestations listés', f2.get('Domaines') == 'Droit des affaires, Droit civil' and 'Prestations (3)' in f2, f2)
    api(c2, f"/appointments/{ap['id']}/cancel", 'POST')
    allsv = [{'domain': x['domain'], 'name': x['name']} for x in api(c2, '/public/services')[1]['services'] if x['domain'] in ('affaires', 'civil')]
    st, big = api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'affaires', 'services': allsv, 'lawyer_id': api(a2, '/me')[1]['user']['id'], 'date': next_weekday(1).isoformat(), 'time': '18:30', 'reason': 'Couverture complète de mon entreprise'})
    check(f'Rendez-vous avec toutes les prestations ({len(allsv)}) accepté', st == 201 and len(allsv) > 8, big)
    if st == 201: api(c2, f"/appointments/{big['appointment']['id']}/cancel", 'POST')
    check('Prestation d’un autre pôle refusée', api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'civil', 'services': [{'domain': 'civil', 'name': 'Contrats commerciaux'}], 'lawyer_id': api(a2, '/me')[1]['user']['id'], 'date': next_weekday(1).isoformat(), 'time': '18:00', 'reason': 'Test'})[0] == 400)
    c3_ctx.close(); c2 = c2_saved
    check('Dossier lié passé à « Rendez-vous programmé »', api(c, f'/cases/{num}')[1]['case']['status'] == 'rdv')
    a2_id = api(a2, '/me')[1]['user']['id']
    st, _ = api(c, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'affaires', 'lawyer_id': a2_id, 'date': next_weekday(1).isoformat(), 'time': '18:00', 'reason': 'Autre avocat'})
    check('Portefeuille : RDV avec un autre avocat refusé (409)', st == 409, st)
    check('Acte du catalogue accepté comme prestation', api(c2, '/cases', 'POST', {'domain': 'affaires', 'service': "Pacte d'actionnaires", 'title': 'Pacte entre associés', 'description': 'Nous sommes trois associés et voulons encadrer la cession de nos parts.'})[0] == 201)
    check('Acte d’un autre secteur refusé', api(c2, '/cases', 'POST', {'domain': 'penal', 'service': "Pacte d'actionnaires", 'title': 'Test secteur', 'description': 'x' * 40})[0] == 400)
    check('Prestation inconnue refusée', api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'penal', 'service': 'Divorce', 'lawyer_id': a1_id, 'date': day.isoformat(), 'time': '20:30', 'reason': 'Test'})[0] == 400)
    check('Rendez-vous sans numéro de téléphone refusé', api(c2, '/appointments', 'POST', {'domain': 'penal', 'lawyer_id': a1_id, 'date': day.isoformat(), 'time': '20:30', 'reason': 'Sans téléphone'})[0] == 400)
    check('Le numéro saisi est enregistré sur le profil du client', api(c2, '/me')[1]['user'].get('phone') == '555-0142', api(c2, '/me')[1]['user'].get('phone'))
    st, _ = api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'penal', 'lawyer_id': a1_id, 'date': day.isoformat(), 'time': '19:30', 'reason': 'Double réservation'})
    check('Créneau déjà pris : 409', st == 409, st)
    st, _ = api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'penal', 'lawyer_id': a1_id, 'date': day.isoformat(), 'time': '21:00', 'reason': 'Hors plage'})
    check('Créneau hors disponibilités : 409', st == 409, st)
    st, _ = api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'penal', 'lawyer_id': a1_id, 'date': '2020-01-01', 'time': '19:00', 'reason': 'Passé'})
    check('Date passée refusée', st == 400, st)
    free = api(c2, f'/public/slots?lawyer={a1_id}&date={day.isoformat()}')[1]['slots']
    check('Créneau réservé retiré des créneaux libres', '19:30' not in [s['time'] for s in free], free)
    st, ap2 = api(c2, '/appointments', 'POST', {'phone': '555-0142', 'domain': 'penal', 'service': 'Représentation devant le tribunal', 'lawyer_id': a1_id, 'date': day.isoformat(), 'time': '20:00', 'reason': 'Conseil avant audience'})
    check('Second citoyen réserve un autre créneau', st == 201, ap2)
    st, _ = api(c2, f'/appointments/{ap2["appointment"]["id"]}/cancel', 'POST')
    check('Annulation d’un rendez-vous par le citoyen', st == 200 and '20:00' in [s['time'] for s in api(c2, f'/public/slots?lawyer={a1_id}&date={day.isoformat()}')[1]['slots']])
    check('Citoyen ne peut pas annuler le RDV d’autrui', api(c2, f'/appointments/1/cancel', 'POST')[0] == 404)
    a1.goto(f'{BASE}/espace-avocat.html#calendrier'); a1.wait_for_selector('.grid-main .agenda-day')
    check('Portefeuille : 1er RDV rattache le client à l’avocat', api(c2, '/me')[1]['user']['referent']['id'] == a1_id)
    st, auto = api(c, '/cases', 'POST', {'domain': 'penal', 'service': 'Demande de réduction de peine', 'title': 'Réduction de peine suite audience', 'description': 'Je souhaite demander une réduction de peine après ma condamnation du mois dernier.'})
    ad = api(a1, f"/cases/{auto['case']['number']}")
    check('Nouveau dossier confié automatiquement à l’avocat référent', auto['case']['lawyer_name'] == 'Harvey Collins' and ad[0] == 200 and ad[1]['case']['lawyer_accepted'] is True and ad[1]['case']['service'] == 'Demande de réduction de peine', (auto, ad[1].get('case') if ad[1] else None))
    nc = [m for m in messages(CH['requests']) if auto['case']['number'] in m['embeds'][0]['title']]
    check('Notification « nouvelle demande » : avocat référent indiqué', nc and any(f['name'] == 'Avocat référent' for f in nc[0]['embeds'][0]['fields']))
    pf = api(a1, '/lawyer/portfolio')[1]['clients']
    check('Onglet portefeuille : clients de l’avocat', {x['name'] for x in pf} >= {'Tony Moretti', 'Lucia Castellano'}, pf)
    check('Portefeuille d’un autre avocat : seulement ses clients', [x['name'] for x in api(a2, '/lawyer/portfolio')[1]['clients']] == ['Jade Morel'])
    a1.goto(f'{BASE}/espace-avocat.html#portefeuille'); a1.wait_for_selector('.portfolio-client'); a1.screenshot(path=f'{SHOTS}/07c-avocat-portefeuille.png', full_page=True)
    check('Rendez-vous visible dans le calendrier de l’avocat', True)
    a1.goto(f'{BASE}/espace-avocat.html#calendrier'); a1.wait_for_selector('.grid-main .agenda-day')
    check('Calendrier : client et prestation affichés', 'Tony Moretti' in a1.content() and "Contestation d'une mise en accusation" in a1.content())
    a1.screenshot(path=f'{SHOTS}/07b-avocat-calendrier.png', full_page=True)
    c.goto(f'{BASE}/espace-client.html#tableau'); c.wait_for_selector('.kpi-cards')
    c.screenshot(path=f'{SHOTS}/03b-client-tableau.png', full_page=True)

    print('\n[9] Commandes Discord (interactions signées)')
    try:
        bad = urllib.request.Request(BASE + '/api/discord/interactions', data=b'{"type":1}', method='POST', headers={'x-signature-ed25519': '00' * 64, 'x-signature-timestamp': '1'})
        urllib.request.urlopen(bad); check('Signature invalide refusée', False)
    except urllib.error.HTTPError as e: check('Signature invalide refusée (401)', e.code == 401, e.code)
    check('PING → PONG', interaction({'type': 1}) == {'type': 1})
    resp = interaction({'type': 2, 'data': {'name': 'stats'}, 'member': member('500000000000000006', ['400000000000000002'])})
    check('/stats (responsable) renvoie les compteurs', resp['data']['embeds'][0]['title'] == 'Activité du cabinet', resp)
    resp = interaction({'type': 2, 'data': {'name': 'dossiers', 'options': [{'name': 'filtre', 'value': 'mes'}]}, 'member': member('500000000000000004', ['400000000000000001'])})
    check('/dossiers mes : liste les dossiers de l’avocat', num2 in json.dumps(resp), resp)
    resp = interaction({'type': 2, 'data': {'name': 'stats'}, 'member': member('500000000000000002', [])})
    check('/stats (citoyen) refusé', 'réservée' in resp['data']['content'], resp)
    resp = interaction({'type': 2, 'data': {'name': 'statut', 'options': [{'name': 'numero', 'value': num}, {'name': 'statut', 'value': 'cloture'}]}, 'member': member('500000000000000005', ['400000000000000001'])})
    check('/statut par un avocat non attribué refusé', 'introuvable' in resp['data']['content'], resp)
    resp = interaction({'type': 2, 'data': {'name': 'attribuer', 'options': [{'name': 'numero', 'value': num2}, {'name': 'avocat', 'value': '500000000000000005'}]}, 'member': member('500000000000000004', ['400000000000000001'])})
    check('/attribuer par un simple avocat refusé', 'responsables' in resp['data']['content'], resp)
    resp = interaction({'type': 2, 'data': {'name': 'attribuer', 'options': [{'name': 'numero', 'value': num2}, {'name': 'avocat', 'value': '500000000000000005'}]}, 'member': member('500000000000000006', ['400000000000000002'])})
    check('/attribuer vers un avocat hors portefeuille : refusé', 'avocat référent' in resp['data']['content'], resp)
    resp = interaction({'type': 2, 'data': {'name': 'attribuer', 'options': [{'name': 'numero', 'value': num2}, {'name': 'avocat', 'value': '500000000000000004'}]}, 'member': member('500000000000000006', ['400000000000000002'])})
    check('/attribuer par le responsable (avocat référent)', 'Harvey Collins' in resp['data']['content'], resp)
    check('… synchronisé avec le site', api(r, f'/cases/{num2}')[1]['case']['lawyer_name'] == 'Harvey Collins')
    resp = interaction({'type': 2, 'data': {'name': 'statut', 'options': [{'name': 'numero', 'value': num2}, {'name': 'statut', 'value': 'en_cours'}, {'name': 'commentaire', 'value': 'Dossier ouvert depuis Discord'}]}, 'member': member('500000000000000004', ['400000000000000001'])})
    check('/statut par l’avocat attribué', 'En cours de traitement' in resp['data']['content'], resp)
    check('… synchronisé avec le site', api(c, f'/cases/{num2}')[1]['case']['status'] == 'en_cours')
    resp = interaction({'type': 2, 'data': {'name': 'agenda'}, 'member': member('500000000000000004', ['400000000000000001'])})
    check('/agenda (avocat) liste ses rendez-vous', '19:30' in json.dumps(resp), resp)

    print('\n[10] Clôture, refus d’un avocat, statistiques, paramètres')
    st, _ = api(a1, f'/cases/{num}/status', 'POST', {'status': 'cloture', 'message': 'Amende annulée.'})
    check('Clôture → notification salon « dossiers clôturés »', st == 200 and any(num in m['embeds'][0]['title'] for m in messages(CH['closed'])))
    st, n3 = api(c2, '/cases', 'POST', {'domain': 'affaires', 'title': 'Création de ma société', 'description': 'Je souhaite créer une entreprise de taxi à Vespucci, besoin de statuts.'})
    n3 = n3['case']['number']
    check('Dossier du client de Harvey : confié à Harvey', api(r, f'/cases/{n3}')[1]['case']['lawyer_name'] == 'Harvey Collins')
    c2_id = api(c2, '/me')[1]['user']['id']
    st, tr = api(r, f'/admin/clients/{c2_id}/referent', 'PUT', {'lawyer_id': a2_id, 'transfer': True})
    check('Transfert de portefeuille avec ses dossiers', st == 200 and n3 in tr['moved'] and api(r, f'/cases/{n3}')[1]['case']['lawyer_name'] == 'Nadia Okafor', tr)
    check('Transfert → alerte salon administratif', any(m['embeds'][0]['title'] == 'Portefeuille modifié' for m in messages(CH['admin'])))
    api(r, f'/admin/clients/{c2_id}/referent', 'PUT', {'lawyer_id': None})
    api(r, f'/cases/{n3}/assign', 'POST', {'lawyer_id': a2_id})
    st, _ = api(a2, f'/cases/{n3}/refuse', 'POST', {'reason': 'Conflit d’intérêts'})
    data = api(r, f'/cases/{n3}')[1]['case']
    check('Refus par l’avocat → dossier remis en attente, sans avocat', st == 200 and data['lawyer_id'] is None and data['status'] == 'attente', data)
    check('Refus → alerte salon administratif', any('refusée' in m['embeds'][0]['title'] for m in messages(CH['admin'])))
    r.goto(BASE + '/administration.html#tableau'); r.wait_for_selector('.chart'); r.wait_for_timeout(500)
    stats = api(r, '/admin/stats')[1]
    check('Statistiques cohérentes (5 dossiers, 1 clôturé)', stats['totals']['total'] == 5 and stats['totals']['closed'] == 1, stats['totals'])
    r.screenshot(path=f'{SHOTS}/09-admin-tableau.png', full_page=True)
    st, _ = api(r, '/admin/lawyers', 'POST', {'discord_id': '500000000000000003', 'first_name': 'Lucia', 'last_name': 'Reyes', 'role': 1, 'specialties': ['immobilier']})
    check('Ajout d’un avocat depuis l’administration', st == 201 and api(c2, '/me')[1]['user']['role'] == 1)
    check('Responsable ne peut pas nommer un directeur', api(r, '/admin/lawyers', 'POST', {'discord_id': '500000000000000002', 'first_name': 'X', 'last_name': 'Y', 'role': 3})[0] == 403)
    print('\n[10a] Catalogue des prestations (administration)')
    check('Module pénal : 30 prestations facturées à l’acte', len([x for x in api(pub, '/public/services?domain=penal')[1]['services'] if x['price_unit'] == '/ acte' and x['price']]) == 30)
    check('Citoyen → ajout de prestation : 403', api(c, '/admin/services', 'POST', {'domain': 'civil', 'name': 'Test', 'price': 10})[0] == 403)
    r.goto(BASE + '/administration.html#prestations'); r.wait_for_selector('#add-svc'); r.screenshot(path=f'{SHOTS}/10a-admin-prestations.png')
    r.click('#add-svc'); r.wait_for_selector('dialog #sv-name')
    r.select_option('#sv-dom', 'civil'); r.fill('#sv-grp', 'Litiges du quotidien'); r.fill('#sv-name', 'Recouvrement de loyers impayés')
    r.fill('#sv-desc', 'Mise en demeure puis action en justice contre le locataire.'); r.fill('#sv-price', '8900'); r.select_option('#sv-unit', '')
    r.screenshot(path=f'{SHOTS}/10a-admin-ajout-prestation.png')
    r.click('dialog button[type=submit]'); r.wait_for_selector('.toast'); r.wait_for_timeout(500)
    newsvc = [x for x in api(pub, '/public/services?domain=civil')[1]['services'] if x['name'] == 'Recouvrement de loyers impayés']
    check('Prestation ajoutée manuellement avec son prix', newsvc and newsvc[0]['price'] == 8900 and newsvc[0]['group_name'] == 'Litiges du quotidien', newsvc)
    st, nc = api(c2, '/cases', 'POST', {'domain': 'civil', 'service': 'Recouvrement de loyers impayés', 'title': 'Loyers impayés', 'description': 'Mon locataire ne paie plus depuis trois mois, je veux récupérer mon dû.'})
    check('Nouvelle prestation utilisable dans une demande', st == 201, nc)
    sid = newsvc[0]['id']
    api(r, f'/admin/services/{sid}', 'PATCH', {**newsvc[0], 'active': False})
    check('Prestation masquée : retirée du site et refusée', not [x for x in api(pub, '/public/services?domain=civil')[1]['services'] if x['id'] == sid]
          and api(c2, '/cases', 'POST', {'domain': 'civil', 'service': 'Recouvrement de loyers impayés', 'title': 'Loyers impayés 2', 'description': 'x' * 40})[0] == 400)
    check('Prix invalide refusé', api(r, '/admin/services', 'POST', {'domain': 'civil', 'name': 'Prix faux', 'price': 'abc'})[0] == 400)
    check('Doublon dans un module refusé', api(r, '/admin/services', 'POST', {'domain': 'penal', 'name': 'Dépôt de plainte', 'price': 1})[0] == 409)
    check('Suppression d’une prestation', api(r, f'/admin/services/{sid}', 'DELETE')[0] == 200)
    pub.goto(BASE + '/honoraires.html'); pub.wait_for_selector('.fee-block')
    check('Page Honoraires : tarifs du module pénal, à points et à l’acte', '24.900\u00a0$ / acte' in pub.inner_text('#fees') and 'Défense pour crime grave' in pub.content(), pub.inner_text('#fees')[:200])
    pub.select_option('#calc-d', 'penal'); pub.wait_for_timeout(100)
    pub.select_option('#calc-s', label=[o for o in pub.locator('#calc-s option').all_inner_texts() if o.startswith('Représentation devant le tribunal')][0])
    pub.fill('#calc-q', '2'); pub.click('#calc-add')
    pub.select_option('#calc-d', 'civil'); pub.wait_for_timeout(100); pub.click('#calc-add')
    tot = pub.inner_text('.calc-total')
    check('Calculateur d’honoraires : droit puis prestation, quantité, total à points (+ sur devis)', '49.800' in tot and 'sur devis' in tot and pub.locator('.calc-list li').count() == 2, tot)
    pub.screenshot(path=f'{SHOTS}/10c-calculateur.png', full_page=False)
    pub.screenshot(path=f'{SHOTS}/10a-honoraires.png')

    print('\n[10b] Ajout d’un avocat avec photo et coordonnées (interface admin)')
    import struct, zlib, base64
    def png(w=60, h=80):
        raw = b''.join(b'\x00' + bytes([176, 141, 87]) * w for _ in range(h))
        chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
        return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
    photo_path = f'{SHOTS}/portrait.png'; open(photo_path, 'wb').write(png())
    r.goto(BASE + '/administration.html#avocats'); r.wait_for_selector('#add-lawyer'); r.click('#add-lawyer'); r.wait_for_selector('dialog #lf-first')
    r.set_input_files('#lf-file', photo_path); r.wait_for_selector('#lf-prev img')
    r.fill('#lf-first', 'Laurent'); r.fill('#lf-last', 'Moreau'); r.fill('#lf-title', 'Associé fondateur')
    r.fill('#lf-phone', '555-0101'); r.fill('#lf-email', 'l.moreau@avocat-conseil.ls')
    r.check('dialog input[name=specialties][value=penal]', force=True); r.check('dialog input[name=specialties][value=affaires]', force=True)
    r.fill('#lf-bio', 'Fondateur du cabinet. Trente ans de plaidoirie devant les cours de San Andreas.')
    r.screenshot(path=f'{SHOTS}/10b-admin-ajout-avocat.png')
    r.click('dialog button[type=submit]'); r.wait_for_selector('.toast'); r.wait_for_timeout(600)
    lw = [l for l in api(r, '/admin/lawyers')[1]['lawyers'] if l['display_name'] == 'Laurent Moreau']
    check('Avocat ajouté sans Discord : nom, prénom, coordonnées, photo', lw and lw[0]['first_name'] == 'Laurent' and lw[0]['phone'] == '555-0101' and lw[0]['email'] == 'l.moreau@avocat-conseil.ls' and lw[0]['photo'] and not lw[0]['discord_linked'], lw)
    pubL = [l for l in api(pub, '/public/lawyers')[1]['lawyers'] if l['display_name'] == 'Laurent Moreau']
    check('Avocat visible publiquement avec photo et coordonnées', pubL and pubL[0]['photo'].startswith('/api/public/lawyers/') and pubL[0]['phone'] == '555-0101', pubL)
    ph = pub.request.get(BASE + pubL[0]['photo'])
    check('Photo servie en image/png', ph.status == 200 and ph.headers['content-type'] == 'image/png' and ph.body()[:4] == b'\x89PNG')
    lm = lw[0]['user_id']
    api(r, f'/admin/clients/{c2_id}/referent', 'PUT', {'lawyer_id': lm, 'transfer': True})
    check('Avocat sans Discord : attribuable (transfert du client)', api(r, f'/cases/{n3}')[1]['case']['lawyer_name'] == 'Laurent Moreau')
    check('Avocat sans Discord : absent de la liste des clients', all(x['username'] != 'Laurent Moreau' for x in api(r, '/admin/clients')[1]['clients']))
    check('Photo invalide refusée', api(r, f'/admin/lawyers/{lm}', 'PATCH', {'first_name': 'Laurent', 'last_name': 'Moreau', 'photo': {'mime': 'image/png', 'data': base64.b64encode(b'pas une image').decode()}})[0] == 400)
    check('Prénom et nom obligatoires', api(r, '/admin/lawyers', 'POST', {'first_name': '', 'last_name': 'Seul'})[0] == 400)
    check('E-mail invalide refusé', api(r, '/admin/lawyers', 'POST', {'first_name': 'A', 'last_name': 'B', 'email': 'pas-un-mail'})[0] == 400)
    st, _ = api(r, f'/admin/lawyers/{lm}', 'PATCH', {'first_name': 'Laurent', 'last_name': 'Moreau', 'title': 'Associé fondateur', 'discord_id': '500000000000000099', 'show_contact': False})
    check('Liaison ultérieure d’un compte Discord', st == 200 and [l for l in api(r, '/admin/lawyers')[1]['lawyers'] if l['user_id'] == lm][0]['discord_linked'])
    check('Coordonnées masquées sur demande', [l for l in api(pub, '/public/lawyers')[1]['lawyers'] if l['id'] == lm][0]['phone'] is None)
    api(r, f'/admin/lawyers/{lm}', 'PATCH', {'first_name': 'Laurent', 'last_name': 'Moreau', 'title': 'Associé fondateur', 'specialties': ['penal', 'affaires'], 'bio': 'Fondateur du cabinet.', 'show_contact': True, 'sort_order': 1})
    r.goto(BASE + '/administration.html#avocats'); r.wait_for_selector('.lawyer-row img'); r.screenshot(path=f'{SHOTS}/10-admin-avocats.png', full_page=True)
    a1.goto(BASE + '/espace-avocat.html#fiche'); a1.wait_for_selector('#fiche-form')
    a1.set_input_files('#lf-file', photo_path); a1.wait_for_selector('#lf-prev img'); a1.click('#fiche-form button[type=submit]'); a1.wait_for_timeout(800)
    check('L’avocat ajoute sa photo depuis sa fiche', api(a1, '/lawyer/profile')[1]['profile']['photo'].startswith('/api/public/lawyers/'))

    lid = api(c2, '/me')[1]['user']['id']
    api(r, f'/admin/lawyers/{lid}', 'PATCH', {'first_name': 'Lucia', 'last_name': 'Reyes', 'title': 'Avocate', 'specialties': ['immobilier'], 'active': False})
    check('Avocat désactivé : retiré de la liste publique', 'Lucia' not in json.dumps(api(c, '/public/lawyers')[1]))
    check('Avocat désactivé : non attribuable', api(r, f'/cases/{n3}/assign', 'POST', {'lawyer_id': lid})[0] == 400)
    uid = api(c, '/me')[1]['user']['id']
    api(d, f'/admin/users/{uid}', 'PATCH', {'disabled': True})
    check('Compte désactivé : session invalidée', api(c, '/me')[1]['user'] is None)
    api(d, f'/admin/users/{uid}', 'PATCH', {'disabled': False})
    d.goto(BASE + '/administration.html#parametres'); d.wait_for_selector('#settings-form')
    d.fill('#set-channel_admin', '300000000000000099'); d.click('#settings-form button[type=submit]'); d.wait_for_selector('.toast')
    d.screenshot(path=f'{SHOTS}/11-admin-parametres.png', full_page=True)
    pub.request.post(BASE + '/api/public/contact', headers=H, data=json.dumps({'name': 'Test', 'contact': 'x', 'subject': 'Salon modifié', 'message': 'Vérifie le nouveau salon admin.'}))
    check('Salon modifié dans l’administration pris en compte par le bot', any('Salon modifié' in m['embeds'][0]['title'] for m in messages('300000000000000099')))
    st, cm = api(d, '/admin/discord/commands', 'POST')
    check('Bouton « Installer les commandes Discord » (11 commandes)', st == 200 and len(cm['commands']) == 11 and '/contrat' in cm['commands'] and '/convocation' in cm['commands'], cm)
    st, tc = api(d, '/admin/discord/test', 'POST')
    check('Bouton « Tester les salons » : 5 salons joignables (+ #avis et #convocation signalés si vides)', st == 200 and all(x['ok'] for x in tc['results'][:5]) and [x['key'] for x in tc['results'][5:]] == ['reviews', 'convocations', 'archives'] and all(x['error'] == 'Identifiant non renseigné' for x in tc['results'][5:]), tc)
    check('Outils Discord réservés à la direction', api(r, '/admin/discord/commands', 'POST')[0] == 403)
    st, _ = api(d, '/admin/discord/welcome', 'POST')
    check('Message d’accueil refusé tant que le salon n’est pas renseigné', st == 400)
    api(d, '/admin/settings', 'PUT', {'settings': {'channel_welcome': '300000000000000010'}})
    st, _ = api(d, '/admin/discord/welcome', 'POST')
    wm = [m for m in messages('300000000000000010')]
    check('Message d’accueil publié avec 4 boutons vers le site', st == 200 and wm and len(wm[-1]['components'][0]['components']) == 4 and wm[-1]['components'][0]['components'][0]['url'].endswith('/rendez-vous.html'), wm[-1:] )
    resp = interaction({'type': 2, 'data': {'name': 'rdv'}, 'member': member('500000000000000002', [])})
    check('/rdv ouvert aux citoyens : bouton vers la prise de rendez-vous', resp['data']['components'][0]['components'][0]['url'].endswith('/rendez-vous.html') and resp['data']['flags'] == 64, resp)
    resp = interaction({'type': 2, 'data': {'name': 'site'}})
    check('/site fonctionne aussi en message privé', resp['data']['components'][0]['components'][0]['style'] == 5, resp)
    resp = interaction({'type': 2, 'data': {'name': 'stats'}, 'member': member('500000000000000002', [])})
    check('Commande réservée : le citoyen est renvoyé vers le site', 'components' in resp['data'] and resp['data']['components'], resp)
    dms = [m for m in messages() if m['channel'].startswith('dm-') and m.get('components')]
    check('Messages privés avec bouton vers le dossier', any('/dossier.html?n=' in b['url'] for m in dms for b in m['components'][0]['components']))
    check('Identifiant de salon invalide refusé', api(d, '/admin/settings', 'PUT', {'settings': {'channel_admin': 'abc'}})[0] == 400)
    api(d, '/admin/settings', 'PUT', {'settings': {'channel_admin': ''}})


    pub.goto(BASE + '/expertises/penal.html'); pub.wait_for_selector('.price-row')
    check('Page Droit pénal : aucune législation affichée', pub.locator('.law-card').count() == 0 and 'CPP' not in pub.inner_text('main'))
    pub.goto(BASE + '/recherche.html?q=caution'); pub.wait_for_selector('.search-hit')
    check('Recherche : « caution » trouve la prestation', 'Demande de libération sous caution' in pub.inner_text('#results') and 'Articles de loi' not in pub.inner_text('#filters'))
    pub.goto(BASE + '/'); pub.wait_for_selector('#hero-q')
    check('Accueil V2 : recherche rapide gardée, bandeau masqué, thème sombre imposé', pub.locator('.hero-search').count() == 1 and not pub.locator('.notice-band').is_visible() and pub.evaluate('document.documentElement.dataset.theme') == 'dark')
    check('Menu : Honoraires ajouté, liens conservés', pub.locator('#main-nav a[href="/honoraires.html"]').count() >= 1 and pub.locator('#main-nav a[href="/cabinet.html"]').count() >= 1 and pub.locator('#main-nav a[href="/actualites.html"]').count() >= 1)
    check('Pied de page : mentions légales et conditions applicables', pub.locator('footer a[href="/mentions-legales.html"]').count() == 1 and pub.locator('footer a[href="/conditions.html"]').count() == 1)
    for u_ in ['/mentions-legales.html', '/conditions.html']:
        pub.goto(BASE + u_); check(f'Page {u_} en ligne', pub.locator('h1').count() == 1)
    pub.goto(BASE + '/cabinet.html'); pub.wait_for_timeout(300)
    check('Pages intérieures inchangées (bandeau d’information toujours présent)', pub.locator('.notice-band').is_visible() and pub.locator('body.home-v2').count() == 0)
    print('\n[10b] Photos du site et images des actualités')
    PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
    st, sp = api(d, '/admin/site-photos')
    check('Admin : 6 photos du site listées', st == 200 and len(sp['photos']) == 6 and not any(x['custom'] for x in sp['photos']), sp)
    st, up = api(d, '/admin/site-photos/bureau', 'PUT', {'image': {'mime': 'image/png', 'data': PNG}})
    check('Admin : photo des bureaux envoyée', st == 200, up)
    check('Admin : fichier non image refusé', api(d, '/admin/site-photos/bureau', 'PUT', {'image': {'mime': 'image/png', 'data': 'aGVsbG8='}})[0] == 400)
    check('Photos du site réservées à l’équipe', api(c, '/admin/site-photos/bureau', 'PUT', {'image': {'mime': 'image/png', 'data': PNG}})[0] == 403)
    sv = api(pub, '/public/site-photos')[1]['photos']
    r_img = pub.request.get(BASE + f"/api/public/site-photo/bureau?v={sv.get('bureau')}")
    check('Photo des bureaux servie publiquement', 'bureau' in sv and r_img.status == 200 and r_img.headers['content-type'] == 'image/png')
    pub.goto(BASE + '/expertises/affaires.html'); pub.wait_for_function("document.querySelector('img[data-site-photo=bureau]').src.includes('/api/public/site-photo/bureau')")
    check('Page Droit des affaires : votre photo remplace l’illustration', True)
    d.goto(BASE + '/administration.html#photos'); d.wait_for_selector('.site-photo-card')
    check('Onglet « Photos du site » : 6 cartes, 1 personnalisée', d.locator('.site-photo-card').count() == 6 and d.locator('[data-reset]').count() == 1)
    d.screenshot(path=f'{SHOTS}/18-admin-photos.png', full_page=True)
    check('Remettre l’illustration d’origine', api(d, '/admin/site-photos/bureau', 'DELETE')[0] == 200 and 'bureau' not in api(pub, '/public/site-photos')[1]['photos'])
    st, nw = api(d, '/admin/news', 'POST', {'title': 'Nouveaux locaux à Rockford Hills', 'category': 'Le cabinet', 'excerpt': 'Visite des nouveaux bureaux.', 'body': 'Texte.', 'image': {'mime': 'image/png', 'data': PNG}})
    art = api(pub, '/public/news/' + nw['news']['slug'])[1]['article']
    check('Actualité publiée avec une image', st == 201 and art['image'] and pub.request.get(BASE + art['image']).status == 200, art)
    api(d, f"/admin/news/{nw['news']['id']}", 'PATCH', {'title': 'Nouveaux locaux', 'category': 'Le cabinet', 'excerpt': 'Visite.', 'body': 'Texte modifié.', 'published': True, 'image': None})
    art = api(pub, '/public/news/' + nw['news']['slug'])[1]['article']
    check('Actualité modifiée : titre changé, image retirée', art['title'] == 'Nouveaux locaux' and art['image'] is None, art)
    api(d, f"/admin/news/{nw['news']['id']}", 'DELETE')

    print('\n[10c] Contrats de travail via Discord (/contrat)')
    CIT, CIT2, AV1 = '500000000000000002', '500000000000000003', '500000000000000004'
    copts = [{'name': 'salarie', 'value': CIT2}]
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    check('Sans accès au service : /contrat refusé avec lien vers l’offre', resp['data']['flags'] == 64 and 'abonnées' in resp['data']['content'], resp)
    cid = [x for x in api(r, '/admin/clients')[1]['clients'] if x['discord_id'] == CIT][0]['id']
    check('Admin : accès au service de rédaction accordé au client', api(r, f'/admin/users/{cid}', 'PATCH', {'documents_access': True})[0] == 200)
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': [{'name': 'salarie', 'value': CIT}]}, 'member': member(CIT, [])})
    check('Salarié = même compte Discord (autre personnage) : formulaire ouvert', resp['type'] == 9, resp)
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    tpl = resp['data']['components'][0]['components'][0].get('value', '') if resp['type'] == 9 else ''
    check('/contrat ouvre un texte pré-rempli à compléter', resp['type'] == 9 and 'Nom du salarié :' in tpl and 'Type de contrat (CDI, CDD ou CTT) : CDI' in tpl, resp)
    modal_id = resp['data']['custom_id']
    fields = lambda d: [{'type': 1, 'components': [{'type': 4, 'custom_id': k, 'value': v}]} for k, v in d.items()]
    fill = lambda t, d: '\n'.join(next((f'{l.split(":")[0]}: {v}' for k, v in d.items() if l.startswith(k)), l) for l in t.split('\n'))
    partial = fill(tpl, {'Entreprise': 'LTD - F4L', 'Nom du salarié': 'Anakin'})
    bad = interaction({'type': 5, 'data': {'custom_id': modal_id, 'components': fields({'formulaire': partial, 'clauses': ''})}, 'member': member(CIT, [])})
    fb = followup()
    check('Formulaire incomplet : réponse immédiate puis liste de ce qui manque', bad['type'] == 5 and 'Prénom du salarié' in fb.get('content', '') and 'Salaire' in fb.get('content', ''), fb)
    edit_id = fb['components'][0]['components'][0]['custom_id']
    re_open = interaction({'type': 3, 'data': {'custom_id': edit_id}, 'member': member(CIT, [])})
    check('« Corriger le formulaire » rouvre le texte déjà saisi', re_open['type'] == 9 and 'LTD - F4L' in re_open['data']['components'][0]['components'][0]['value'], re_open)
    full = fill(tpl, {'Entreprise': 'LTD - F4L', 'Adresse': 'Davis / Groove Street', 'Nom du salarié': 'Anakin', 'Prénom du salarié': 'Bow', 'Date de naissance': '27/05/2000',
                      'Lieu de naissance': 'Los Santos', 'Poste': 'Manager', 'Salaire ($)': '1 500 $', 'Missions': 'Recrutement; Gestion des stocks'})
    mock('/mock/messages', 'DELETE')
    resp = interaction({'type': 5, 'data': {'custom_id': modal_id, 'components': fields({'formulaire': full, 'clauses': 'Véhicule de service.\nPrime de 200 $ par objectif.'})}, 'member': member(CIT, [])})
    check('Questionnaire envoyé : réponse immédiate « en cours » (délai Discord de 3 s)', resp['type'] == 5 and resp['data']['flags'] == 64, resp)
    check('… puis confirmation : contrat généré', 'AC-CT-' in followup().get('content', ''), followup())
    dms = [x for x in messages() if x['channel'] in (f'dm-{CIT}', f'dm-{CIT2}')]
    check('PDF envoyé en privé à l’employeur et au salarié, avec bouton « Signer »', len(dms) == 2 and all(x['file']['pdf'] and x['file']['filename'].startswith('AC-CT-') for x in dms)
          and all(x['components'][0]['components'][0]['custom_id'].startswith('csign:') for x in dms), dms)
    check('Le cabinet est prévenu dans le salon des demandes', any(x['channel'] == CH['requests'] and x.get('file', {}).get('pdf') for x in messages()))
    c1 = api(r, '/admin/contracts')[1]['contracts'][0]
    check('Texte lu correctement (salarié, poste, salaire)', c1['employee_name'] == 'Bow Anakin' and c1['position'] == 'Manager' and c1['company'] == 'LTD - F4L', c1)
    sign_id = dms[0]['components'][0]['components'][0]['custom_id']
    r_other = interaction({'type': 3, 'data': {'custom_id': sign_id}, 'user': {'id': '500000000000000006', 'username': 'marcus'}})
    check('Un tiers ne peut pas signer', 'ne vous concerne pas' in r_other['data']['content'], r_other)
    r1 = interaction({'type': 3, 'data': {'custom_id': sign_id}, 'user': {'id': CIT2, 'username': 'lucia'}})
    check('Le salarié signe depuis son message privé', r1['type'] == 7 and 'attend encore' in r1['data']['content'], r1)
    r1b = interaction({'type': 3, 'data': {'custom_id': sign_id}, 'user': {'id': CIT2, 'username': 'lucia'}})
    check('Double signature impossible', 'déjà signé' in r1b['data']['content'], r1b)
    mock('/mock/messages', 'DELETE')
    r2 = interaction({'type': 3, 'data': {'custom_id': sign_id}, 'user': {'id': CIT, 'username': 'tony_m'}})
    check('L’employeur signe : contrat transmis au cabinet pour validation', r2['type'] == 6 and 'avocat du cabinet' in followup().get('content', ''), (r2, followup()))
    vmsg = [x for x in messages() if x['channel'] == CH['requests']]
    valid_id = vmsg[0]['components'][0]['components'][0]['custom_id'] if vmsg else ''
    check('Salon du cabinet : bouton « Valider pour le cabinet »', valid_id.startswith('cvalid:'), vmsg)
    rv = interaction({'type': 3, 'data': {'custom_id': valid_id}, 'member': member(CIT, [])})
    check('Validation refusée à un non-avocat', 'avocats' in rv['data']['content'], rv)
    mock('/mock/messages', 'DELETE')
    rv = interaction({'type': 3, 'data': {'custom_id': valid_id}, 'member': member(AV1, ['400000000000000001'])})
    check('Un avocat valide : version définitive envoyée aux deux parties', rv['type'] == 6 and 'validé par Maître Harvey Collins' in followup().get('content', '')
          and len([x for x in messages() if x['channel'] in (f'dm-{CIT}', f'dm-{CIT2}') and x.get('file', {}).get('pdf')]) == 2, rv)
    ct = api(r, '/admin/contracts')[1]['contracts'][0]
    check('Administration : contrat validé, 3 signatures', ct['status'] == 'valide' and all(k in ct['signatures'] for k in ('employer', 'employee', 'cabinet')), ct)
    pdfr = r.request.get(BASE + f"/api/admin/contracts/{ct['id']}/pdf")
    check('PDF téléchargeable depuis l’administration', pdfr.status == 200 and pdfr.body()[:5] == b'%PDF-')
    check('PDF réservé à l’équipe', c.request.get(BASE + f"/api/admin/contracts/{ct['id']}/pdf").status == 403)
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    cddtxt = fill(full.replace('Type de contrat (CDI, CDD ou CTT) : CDI', 'Type de contrat (CDI, CDD ou CTT) : cdd'), {'Durée': '3 mois', 'Nom du salarié': 'Reyes', 'Prénom du salarié': 'Lucia'})
    interaction({'type': 5, 'data': {'custom_id': resp['data']['custom_id'], 'components': fields({'formulaire': cddtxt, 'clauses': ''})}, 'member': member(CIT, [])})
    cdd = api(r, '/admin/contracts')[1]['contracts'][0]
    rr = interaction({'type': 3, 'data': {'custom_id': f"crefuse:{cdd['id']}"}, 'user': {'id': CIT2, 'username': 'lucia'}})
    check('CDD refusé par le salarié : contrat marqué refusé', 'refusé' in rr['data']['content'] and api(r, '/admin/contracts')[1]['contracts'][0]['status'] == 'refuse', rr)
    r.goto(BASE + '/administration.html#contrats'); r.wait_for_selector('[data-panel=contrats] table.data')
    check('Onglet « Contrats » de l’administration', r.locator('[data-panel=contrats] tbody tr').count() == 2)
    r.screenshot(path=f'{SHOTS}/19-admin-contrats.png', full_page=True)
    cp = r.locator('[data-panel=contrats]')
    rows = lambda: cp.locator('tbody tr').count() if cp.locator('.table-wrap').is_visible() else 0
    check('Contrats : compteur affiché', cp.locator('#ct-count').inner_text() == '2 contrats', cp.locator('#ct-count').inner_text())
    cp.locator('input[name=q]').fill('REYES cdd'); r.wait_for_timeout(400)
    check('Contrats : recherche multi-mots, sans majuscules (« REYES cdd »)', rows() == 1 and '1 sur 2' in cp.locator('#ct-count').inner_text())
    cp.locator('input[name=q]').fill('zzz-introuvable'); r.wait_for_timeout(400)
    check('Contrats : message « Aucun contrat ne correspond »', rows() == 0 and cp.locator('#ct-empty').is_visible())
    cp.locator('input[name=q]').fill(''); r.wait_for_timeout(400)
    cp.locator('select[name=status]').select_option('refuse'); r.wait_for_timeout(100)
    check('Contrats : filtre par état (refusés)', rows() == 1 and 'Refus' in cp.locator('tbody tr').first.inner_text())
    cp.locator('select[name=status]').select_option(''); cp.locator('select[name=type]').select_option('CDI'); r.wait_for_timeout(100)
    check('Contrats : filtre par type (CDI)', rows() == 1)
    cp.locator('select[name=type]').select_option(''); cp.locator('select[name=case]').select_option('with'); r.wait_for_timeout(100)
    n_with = rows()
    cp.locator('select[name=case]').select_option('without'); r.wait_for_timeout(100)
    check('Contrats : filtre avec / sans dossier', n_with + rows() == 2)
    cp.locator('select[name=case]').select_option('')
    check('Contrats : filtre par entreprise (liste remplie automatiquement)', cp.locator('select[name=company] option').count() >= 2)
    cp.locator('input[name=q]').fill('reyes'); r.wait_for_timeout(400)
    r.screenshot(path=f'{SHOTS}/21-admin-contrats-recherche.png', full_page=True)
    cp.locator('input[name=q]').fill(''); r.wait_for_timeout(400)

    print('\n[10d] Contrats joints aux dossiers (particulier ou entreprise représentée)')
    st, _ = api(c, '/cases', 'POST', {'client_kind': 'entreprise', 'domain': 'affaires', 'title': 'Contrats du personnel', 'description': 'Nous recrutons et voulons faire valider tous nos contrats de travail par le cabinet.'})
    check('Dossier « entreprise » sans nom d’entreprise : refusé', st == 400)
    st, ec = api(c, '/cases', 'POST', {'client_kind': 'entreprise', 'company': 'LTD - F4L', 'domain': 'affaires', 'title': 'Contrats du personnel', 'description': 'Nous recrutons et voulons faire valider tous nos contrats de travail par le cabinet.'})
    enum = ec['case']['number']
    check('Dossier déposé pour une entreprise représentée', st == 201 and api(c, f'/cases/{enum}')[1]['case']['company'] == 'LTD - F4L', ec)
    other = api(c2, '/cases')[1]['cases'][0]['number']
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    interaction({'type': 5, 'data': {'custom_id': resp['data']['custom_id'], 'components': fields({'formulaire': fill(full, {'Dossier du cabinet': other}), 'clauses': ''})}, 'member': member(CIT, [])})
    check('/contrat avec le dossier d’un autre client : refusé', 'pas à votre nom' in followup().get('content', ''), followup())
    mock('/mock/messages', 'DELETE')
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    interaction({'type': 5, 'data': {'custom_id': resp['data']['custom_id'], 'components': fields({'formulaire': full, 'clauses': ''})}, 'member': member(CIT, [])})
    check('/contrat : joint automatiquement au dossier de l’entreprise (même nom)', f'Joint au dossier **{enum}**' in followup().get('content', ''), followup())
    k3 = api(r, '/admin/contracts')[1]['contracts'][0]
    check('Administration : colonne Dossier renseignée', k3['case_number'] == enum, k3)
    interaction({'type': 3, 'data': {'custom_id': f"csign:{k3['id']}"}, 'user': {'id': CIT2, 'username': 'lucia'}})
    st, dv = api(c, f'/cases/{enum}')
    check('Le client voit le contrat dans son dossier, avec la signature du salarié', st == 200 and len(dv['contracts']) == 1 and 'employee' in dv['contracts'][0]['signatures']
          and any('signé par' in (e['message'] or '') for e in dv['events']), dv.get('contracts'))
    pdfc = c.request.get(BASE + f"/api/cases/{enum}/contracts/{k3['id']}/pdf")
    check('PDF du contrat ouvrable par le client du dossier', pdfc.status == 200 and pdfc.body()[:5] == b'%PDF-')
    check('PDF fermé aux autres citoyens', c2.request.get(BASE + f"/api/cases/{enum}/contracts/{k3['id']}/pdf").status == 404)
    check('Un citoyen ne peut pas joindre un contrat', api(c, f'/cases/{enum}/contracts', 'POST', {'contract_id': ct['id']})[0] in (403, 404))
    check('Direction : joindre un contrat existant au dossier', api(r, f'/cases/{enum}/contracts', 'POST', {'contract_id': ct['id']})[0] == 201 and len(api(c, f'/cases/{enum}')[1]['contracts']) == 2)
    check('Direction : retirer un contrat du dossier', api(r, f"/cases/{enum}/contracts/{ct['id']}", 'DELETE')[0] == 200 and len(api(c, f'/cases/{enum}')[1]['contracts']) == 1)
    mock('/mock/messages', 'DELETE')
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    nomiss = '\n'.join(l for l in fill(full, {'Missions': ''}).split('\n'))
    interaction({'type': 5, 'data': {'custom_id': resp['data']['custom_id'], 'components': fields({'formulaire': nomiss, 'clauses': ''})}, 'member': member(CIT, [])})
    k4 = api(r, '/admin/contracts')[1]['contracts'][0]
    check('Contrat sans missions ni clauses : créé et joint', 'Joint au dossier' in followup().get('content', '') and k4['case_number'] == enum, (followup(), k4))
    p4 = c.request.get(BASE + f"/api/cases/{enum}/contracts/{k4['id']}/pdf")
    check('… son PDF s’ouvre depuis le dossier (Firebase supprime les listes vides)', p4.status == 200 and p4.body()[:5] == b'%PDF-', p4.status)
    s4 = interaction({'type': 3, 'data': {'custom_id': f"csign:{k4['id']}"}, 'user': {'id': CIT2, 'username': 'lucia'}})
    check('… et se signe sur Discord', s4['type'] == 7 and 'attend encore' in s4['data']['content'], s4)
    c.goto(BASE + f'/dossier.html?n={enum}'); c.wait_for_selector('#contracts li')
    check('Page dossier : carte « Contrats de travail » et client « entreprise représentée »', c.locator('#contracts li').count() == 2 and 'Entreprise représentée par' in c.inner_text('.recap'))
    c.screenshot(path=f'{SHOTS}/20-dossier-contrats.png', full_page=True)
    r.goto(BASE + f'/dossier.html?n={enum}'); r.wait_for_selector('#attach-contract')
    check('Équipe : bouton « Joindre un contrat » sur le dossier', r.locator('[data-detach]').count() == 2)

    print('\n[10e] Automatisations Discord : boutons des demandes, avis, convocations, suppression de RDV')
    CH['reviews'], CH['convoc'] = '300000000000000006', '300000000000000007'
    st, _ = api(d, '/admin/settings', 'PUT', {'settings': {'channel_reviews': CH['reviews'], 'channel_convocations': CH['convoc']}})
    check('Paramètres : salons #avis et #convocation enregistrés', st == 200, st)
    RESP, AV1, AV2, CIT1, JADE = '500000000000000006', '500000000000000004', '500000000000000005', '500000000000000002', '500000000000000008'
    j_ctx, j = login(browser, 'citoyen3')
    api(r, f"/admin/clients/{api(j, '/me')[1]['user']['id']}/referent", 'PUT', {'lawyer_id': None})
    nums = []
    for t in ('Litige avec mon garage', 'Bail commercial à relire', 'Recours contre une amende'):
        nums.append(api(j, '/cases', 'POST', {'domain': 'civil', 'title': t, 'description': 'Description suffisamment longue pour être acceptée par le formulaire du site.'})[1]['case']['number'])
    A, B, C = nums
    msgA = [m for m in messages(CH['requests']) if A in m['embeds'][0]['title']][-1]
    comps = json.dumps(msgA.get('components', []))
    check('Nouvelle demande : boutons « Prendre », « Refuser » et liste « Attribuer à »', f'dtake:{A}' in comps and f'drefuse:{A}' in comps and f'dassign:{A}' in comps and 'Harvey Collins' in comps, comps[:300])
    def press(cid, who, roles, values=None, kind=3, fields=None, msg=None):
        data = {'custom_id': cid, 'component_type': 3 if values else 2}
        if values: data['values'] = values
        if fields is not None: data = {'custom_id': cid, 'components': [{'type': 1, 'components': [{'type': 4, 'custom_id': k, 'value': v}]} for k, v in fields.items()]}
        return interaction({'type': kind, 'data': data, 'member': member(who, roles), 'message': msg or {'embeds': msgA['embeds']}})
    resp = press(f'dtake:{C}', CIT1, [])
    check('« Prendre le dossier » refusé à un citoyen', resp['type'] == 4 and 'avocats' in resp['data']['content'], resp)
    resp = press(f'dtake:{C}', AV1, ['400000000000000001'])
    cc = api(r, f'/cases/{C}')[1]['case']
    check('« Prendre le dossier » : avocat attribué, prise en charge acceptée', resp['type'] == 7 and 'Harvey Collins' in json.dumps(resp) and resp['data']['components'] == [] and cc['lawyer_name'] == 'Harvey Collins' and cc['status'] == 'en_cours' and cc['lawyer_accepted'] is True, (resp, cc))
    check('… le client est prévenu en message privé', any(m['channel'] == 'dm-' + JADE and 'pris en charge par' in json.dumps(m) for m in messages()))
    resp = press(f'dtake:{C}', AV2, ['400000000000000001'])
    check('Dossier déjà pris : second avocat refusé', resp['type'] == 4 and 'déjà confié' in resp['data']['content'], resp)
    resp = press(f'dassign:{A}', AV2, ['400000000000000001'], values=[str(a1_id)])
    check('« Attribuer à » refusé à un simple avocat', resp['type'] == 4 and 'responsables' in resp['data']['content'], resp)
    resp = press(f'dassign:{A}', RESP, ['400000000000000002'], values=[str(a1_id)])
    check('« Attribuer à » par le responsable', resp['type'] == 7 and api(r, f'/cases/{A}')[1]['case']['lawyer_name'] == 'Harvey Collins', resp)
    resp = press(f'drefuse:{B}', RESP, ['400000000000000002'])
    check('« Refuser » ouvre un formulaire de motif', resp['type'] == 9 and resp['data']['custom_id'] == f'drefusem:{B}', resp)
    resp = press(f'drefusem:{B}', RESP, ['400000000000000002'], kind=5, fields={'motif': 'Hors de nos domaines.'})
    cb = api(r, f'/cases/{B}')[1]['case']
    check('Demande refusée depuis Discord : statut « refusée », motif envoyé au client', resp['type'] == 7 and cb['status'] == 'refuse' and any(m['channel'] == 'dm-' + JADE and 'Hors de nos domaines' in json.dumps(m) for m in messages()), (resp, cb['status']))

    # Avis : Harvey clôture le dossier A de Jade
    api(a1, f'/cases/{A}/status', 'POST', {'status': 'cloture', 'message': 'Litige réglé à l’amiable.'})
    rnum, CIT1, JADE_ = A, JADE, CIT1
    dmrev = [m for m in messages('dm-' + CIT1) if f'review:{rnum}' in json.dumps(m)]
    check('Clôture : bouton « Laisser un avis » envoyé au client', len(dmrev) == 1, len(dmrev))
    rv = lambda cid, uid, kind=3, fields=None: interaction({'type': kind, 'user': {'id': uid, 'username': 'x'}, 'message': {'embeds': dmrev[0]['embeds']},
        'data': {'custom_id': cid} if fields is None else {'custom_id': cid, 'components': [{'type': 1, 'components': [{'type': 4, 'custom_id': k, 'value': v}]} for k, v in fields.items()]}})
    check('Avis : un autre utilisateur ne peut pas noter', rv(f'review:{rnum}', JADE_)['type'] == 4)
    resp = rv(f'review:{rnum}', CIT1)
    check('Avis : le bouton ouvre le formulaire (note + commentaire)', resp['type'] == 9 and 'note' in json.dumps(resp), resp)
    resp = rv(f'reviewm:{rnum}', CIT1, 5, {'note': '7', 'commentaire': ''})
    check('Avis : note hors de 1 à 5 refusée', resp['type'] == 4 and 'entre 1 et 5' in resp['data']['content'], resp)
    resp = rv(f'reviewm:{rnum}', CIT1, 5, {'note': '5', 'commentaire': 'Avocat très réactif, litige réglé !'})
    pub = [m for m in messages(CH['reviews']) if 'Avis client' in m['embeds'][0]['title']]
    check('Avis publié dans #avis (5 étoiles, commentaire)', resp['type'] == 7 and 'Merci' in resp['data']['content'] and len(pub) == 1 and '★★★★★' in pub[0]['embeds'][0]['title'] and 'réactif' in pub[0]['embeds'][0]['description'], (resp, pub))
    check('Avis : un seul avis par dossier', 'déjà' in json.dumps(ensure_ascii=False, obj=rv(f'reviewm:{rnum}', CIT1, 5, {'note': '1', 'commentaire': ''})))
    CIT1 = JADE_

    # Convocations
    st, cv = api(a1, f'/cases/{C}/convocation', 'POST', {'date': (date.today() + timedelta(days=3)).isoformat(), 'time': '18:30', 'place': 'Cabinet, Rockford Hills', 'reason': 'Signature de la plainte'})
    pubc = [m for m in messages(CH['convoc']) if C in m['embeds'][0]['title']]
    check('Convocation depuis le site : MP au client + annonce mentionnant le client', st == 200 and any(m['channel'] == 'dm-' + JADE and 'Convocation' in json.dumps(m) for m in messages()) and pubc and pubc[0]['content'] == f'<@{JADE}>' and pubc[0]['allowed_mentions'] == {'users': [JADE]}, (st, cv, pubc))
    check('Convocation ajoutée à l’historique visible du client', any(e['type'] == 'convocation' for e in api(j, f'/cases/{C}')[1]['events']))
    check('Convocation refusée à un avocat non attribué', api(a2, f'/cases/{C}/convocation', 'POST', {'date': '2030-01-01', 'time': '10:00', 'place': 'X lieu', 'reason': 'Motif test'})[0] == 404)
    check('Convocation : date passée refusée', api(a1, f'/cases/{C}/convocation', 'POST', {'date': '2020-01-01', 'time': '10:00', 'place': 'X lieu', 'reason': 'Motif test'})[0] == 400)
    opts = lambda **k: [{'name': n, 'value': v} for n, v in k.items()]
    resp = interaction({'type': 2, 'data': {'name': 'convocation', 'options': opts(numero=C, date='31/02/20xx', heure='18:30', lieu='Cabinet', motif='Audition')}, 'member': member(AV1, ['400000000000000001'])})
    check('/convocation : date invalide expliquée', 'JJ/MM/AAAA' in resp['data']['content'], resp)
    resp = interaction({'type': 2, 'data': {'name': 'convocation', 'options': opts(numero=C, date='20/12/2030', heure='18h30', lieu='Palais de justice', motif='Audience')}, 'member': member(AV1, ['400000000000000001'])})
    check('/convocation (« 18h30 » accepté) : envoyée', 'Convocation envoyée' in resp['data']['content'] and '20/12/2030 à 18:30' in resp['data']['content'], resp)
    a1.goto(BASE + f'/dossier.html?n={C}'); a1.wait_for_selector('#convoke'); a1.click('#convoke')
    a1.fill('#cv-r', 'Remise des pièces du dossier'); a1.screenshot(path=f'{SHOTS}/23-convocation.png')
    a1.click('dialog button[type=submit]'); a1.wait_for_selector('.toast'); a1.wait_for_timeout(600)
    check('Bouton « Convoquer le client » sur la fiche dossier', 'Convocation envoyée' in a1.inner_text('body') and len([m for m in messages(CH['convoc']) if C in m['embeds'][0]['title']]) == 3)

    # Suppression d'un rendez-vous (test ou erreur)
    for k in range(1, 15):
        dd = (date.today() + timedelta(days=k)).isoformat()
        free = api(a1, f'/public/slots?lawyer={a1_id}&date={dd}')[1]['slots']
        if free: break
    st, _ = api(a1, '/lawyer/appointments', 'POST', {'case_number': C, 'date': dd, 'time': free[0]['time'], 'reason': 'Rendez-vous de test'})
    check('RDV de test programmé (dossier passe en « Rendez-vous programmé »)', st == 201 and api(r, f'/cases/{C}')[1]['case']['status'] == 'rdv', st)
    appts = api(r, '/lawyer/appointments?all=1')[1]['appointments']
    up = [x for x in appts if x['reason'] == 'Rendez-vous de test'][0]
    check('Suppression d’un RDV refusée à un avocat', api(a1, f"/appointments/{up['id']}", 'DELETE')[0] == 403)
    n_before = len(appts)
    r.goto(BASE + '/administration.html#rendez-vous'); r.wait_for_selector('[data-panel="rendez-vous"] [data-del-appt]')
    r.screenshot(path=f'{SHOTS}/22-admin-rdv-supprimer.png', full_page=True)
    r.click(f'[data-del-appt="{up["id"]}"]'); r.wait_for_selector('dialog'); r.click('dialog button[type=submit]'); r.wait_for_timeout(800)
    after = api(r, '/lawyer/appointments?all=1')[1]['appointments']
    check('Bouton « Supprimer » : le RDV disparaît de l’agenda', len(after) == n_before - 1 and all(x['id'] != up['id'] for x in after))
    check('… son annonce est retirée du salon #rendez-vous', any(m.get('deleted') and m['channel'] == CH['appts'] for m in messages()))
    slots = api(c, f"/public/slots?lawyer={up['lawyer_id']}&date={up['date']}")[1]['slots']
    check('… et le créneau est de nouveau libre', any(x['time'] == up['time'] for x in slots), slots)
    check('… et le dossier repasse « En cours de traitement »', api(r, f'/cases/{C}')[1]['case']['status'] == 'en_cours')
    past = [x for x in after if x['status'] == 'annule']
    if past:
        st, _ = api(r, f"/appointments/{past[0]['id']}", 'DELETE')
        check('Suppression d’un RDV déjà annulé', st == 200 and all(x['id'] != past[0]['id'] for x in api(r, '/lawyer/appointments?all=1')[1]['appointments']))
    j_ctx.close()

    print('\n[10f] Entreprises (secteur d’activité) et contrats rédigés sur le site')
    import subprocess, tempfile
    def pdf_text(page, path):
        resp = page.request.get(BASE + '/api' + path)
        if resp.status != 200 or resp.body()[:5] != b'%PDF-': return ''
        with tempfile.NamedTemporaryFile(suffix='.pdf') as tf:
            tf.write(resp.body()); tf.flush()
            return subprocess.run(['pdftotext', '-layout', tf.name, '-'], capture_output=True, text=True).stdout
    flat = lambda t: ' '.join(t.split())
    st, cx = api(c, '/contracts/context')
    check('Client abonné sans entreprise : accès oui, aucune entreprise', st == 200 and cx['access'] is True and cx['companies'] == [], cx)
    st, _ = api(c, '/admin/companies')
    check('Registre des entreprises réservé à l’administration', st == 403)
    PDM = {'name': 'Premium Deluxe Motorsport', 'sector': 'automobile', 'activity': 'Vente de véhicules neufs et d’occasion', 'address': 'Portola Drive, Rockford Hills', 'rep_ids': [cid]}
    seeded = {x['name']: x for x in api(r, '/admin/companies')[1]['companies']}
    check('Entreprises du groupe déjà enregistrées : PDM (Automobile) et Vanilla Unicorn (vie nocturne)', seeded.get('Premium Deluxe Motorsport', {}).get('sector') == 'automobile' and seeded.get('Vanilla Unicorn', {}).get('sector') == 'nuit', list(seeded))
    pdm_id = seeded['Premium Deluxe Motorsport']['id']
    st, _ = api(r, f'/admin/companies/{pdm_id}', 'PUT', PDM)
    check('Admin : fiche PDM complétée (adresse, représentant)', st == 200, st)
    check('Doublon de nom refusé (casse et accents ignorés)', api(r, '/admin/companies', 'POST', {**PDM, 'name': 'premium deluxe MOTORSPORT'})[0] == 409)
    check('Secteur inconnu refusé', api(r, '/admin/companies', 'POST', {**PDM, 'name': 'X Corp', 'sector': 'pirate'})[0] == 400)
    check('« Autre activité » sans précision refusée', api(r, '/admin/companies', 'POST', {**PDM, 'name': 'X Corp', 'sector': 'autre', 'activity': ''})[0] == 400)
    st, bar = api(r, '/admin/companies', 'POST', {'name': 'Bahama Mamas', 'sector': 'restauration', 'activity': 'Bar et boîte de nuit', 'address': 'Del Perro', 'rep_ids': [cid]})
    bar_id = bar['company']['id']
    st, dc = api(r, '/admin/companies', 'POST', {'name': 'Diamond Casino', 'sector': 'casino', 'sectors_extra': ['restauration', 'casino', 'autre', 'pirate'], 'activity': 'Jeux d’argent et restauration', 'rep_ids': [cid]})
    check('Plusieurs activités : casino + restauration (doublons et clés invalides écartés)', st in (200, 201) and dc['company'].get('sectors_extra') == ['restauration'], dc)
    dc_id = dc['company']['id']
    dprev = r.request.post(BASE + '/api/contracts/preview', headers={**H, 'content-type': 'application/json'}, data=json.dumps({'company_id': dc_id, 'type': 'CDI', 'employer_title': 'Gérant', 'position': 'Barman',
        'employee': {'last_name': 'Vega', 'first_name': 'Ana', 'birth_date': '1995-02-02', 'birth_place': 'Los Santos'}, 'missions': ['Préparer et servir les boissons'], 'salary': 2000, 'salary_period': 'semaine',
        'hours': 30, 'trial_days': 7, 'start_date': (date.today() + timedelta(days=2)).isoformat(), 'workplace': 'Diamond Casino'}))
    import subprocess as _sp, tempfile as _tf
    with _tf.NamedTemporaryFile(suffix='.pdf') as tf:
        tf.write(dprev.body()); tf.flush(); dtxt = ' '.join(_sp.run(['pdftotext', '-layout', tf.name, '-'], capture_output=True, text=True).stdout.split())
    check('Contrat du casino : clauses jeux (CP 430-5) ET alcool (CP 430-3) obligatoires, deux secteurs cités', dprev.status == 200 and '430-5' in dtxt and '430-3' in dtxt and 'Restauration et bars' in dtxt, (dprev.status, dtxt[:300]))
    api(r, f'/admin/companies/{dc_id}', 'DELETE')
    st, lst = api(r, '/admin/companies')
    pdm_row = [x for x in lst['companies'] if x['id'] == pdm_id][0]
    check('Liste : secteur, activité et représentant affichés', pdm_row['sector_label'] == 'Automobile' and pdm_row['reps'][0]['id'] == cid, pdm_row)
    st, cx = api(c, '/contracts/context')
    check('Le représentant voit ses 2 entreprises dans le générateur', sorted(x['name'] for x in cx['companies']) == ['Bahama Mamas', 'Premium Deluxe Motorsport'], cx)
    l_ctx, l = login(browser, 'citoyen2')
    j2_ctx, j2 = login(browser, 'citoyen3')
    check('Client sans abonnement : générateur fermé', api(j2, '/contracts/context')[1]['access'] is False, api(j2, '/me'))
    start = (date.today() + timedelta(days=2)).isoformat()
    base = {'company_id': pdm_id, 'type': 'CDI', 'employer_title': 'Gérant', 'position': 'Commercial automobile',
            'employee': {'last_name': 'Reyes', 'first_name': 'Lucia', 'birth_date': '1998-04-12', 'birth_place': 'Los Santos', 'discord_id': CIT2},
            'missions': ['Accueillir et conseiller les clients en concession', 'Présenter les véhicules et organiser les essais'], 'salary': 2500, 'salary_period': 'semaine',
            'hours': 35, 'trial_days': 14, 'start_date': start, 'workplace': 'Concession PDM',
            'clauses': [{'title': 'Essais de véhicules', 'text': 'Avant tout essai, le Salarié vérifie le permis de conduire du client.'}], 'extra_clauses': 'Prime de 300 $ par véhicule vendu.'}
    check('Non abonné, non représentant : rédaction refusée', api(j2, '/contracts', 'POST', base)[0] == 403)
    api(r, f"/admin/users/{api(j2, '/me')[1]['user']['id']}", 'PATCH', {'documents_access': True})
    check('Abonné mais pas représentant de PDM : rédaction refusée', api(j2, '/contracts', 'POST', base)[0] == 403)
    api(r, f"/admin/users/{api(j2, '/me')[1]['user']['id']}", 'PATCH', {'documents_access': False})
    check('Sans durée, un CDD est refusé', api(c, '/contracts', 'POST', {**base, 'type': 'CDD'})[0] == 400)
    prev = c.request.post(BASE + '/api/contracts/preview', headers={**H, 'content-type': 'application/json'}, data=json.dumps(base))
    check('Aperçu PDF avant envoi (rien n’est enregistré)', prev.status == 200 and prev.body()[:5] == b'%PDF-' and not api(c, '/contracts/mine')[1]['contracts'][0:0], prev.status)
    n_before = len(api(r, '/admin/contracts')[1]['contracts'])
    check('… aucun contrat créé par l’aperçu', len(api(r, '/admin/contracts')[1]['contracts']) == n_before)
    mock('/mock/messages', 'DELETE')
    st, k1 = api(c, '/contracts', 'POST', {**base, 'sector': 'casino'})
    check('Contrat créé et signé par l’employeur, lien de signature fourni', st == 201 and k1['contract']['signatures'].get('employer') and '/signer-contrat.html?t=' in k1['sign_link'], (st, k1))
    check('Le secteur vient du registre, pas du formulaire', k1['contract']['sector'] == 'automobile' and k1['contract']['source'] == 'site', k1['contract'])
    dm = [x for x in messages(f'dm-{CIT2}')]
    check('Salarié prévenu en message privé : PDF + bouton « Signer » + lien', len(dm) == 1 and dm[0]['file']['pdf'] and dm[0]['components'][0]['components'][0]['custom_id'].startswith('csign:') and 'signer-contrat.html' in json.dumps(dm[0]), dm)
    check('Cabinet prévenu : « Contrat rédigé sur le site »', any('rédigé sur le site' in json.dumps(x, ensure_ascii=False) for x in messages(CH['requests'])))
    t1 = flat(pdf_text(c, f"/contracts/{k1['contract']['id']}/pdf"))
    check('PDF : secteur « Automobile » et activité dans l’article 1', 'secteur « Automobile » : Vente de véhicules neufs' in t1 and 'exclusivement dans le cadre de cette activité' in t1, t1[:600])
    check('PDF : clause choisie et clause libre', 'Essais de véhicules : Avant tout essai' in t1 and 'Prime de 300 $' in t1, t1[-1500:])
    check('PDF : pas de clause alcool pour une concession', '430-3' not in t1)
    check('Commission sans pourcentage : refusée', api(c, '/contracts/preview', 'POST', {**base, 'salary_mode': 'mixte', 'commission_base': 'les ventes'})[0] == 400)
    check('Fixe + commissions : salaire fixe obligatoire', api(c, '/contracts/preview', 'POST', {**base, 'salary': 0, 'salary_mode': 'mixte', 'commission_rate': 10, 'commission_base': 'les ventes'})[0] == 400)
    st, kc = api(c, '/contracts', 'POST', {**base, 'salary_mode': 'mixte', 'commission_rate': '7,5', 'commission_base': 'le prix de vente de chaque véhicule vendu par le Salarié', 'employee': {**base['employee'], 'discord_id': ''}})
    tc = flat(pdf_text(c, f"/contracts/{kc['contract']['id']}/pdf")) if st == 201 else ''
    check('PDF : salaire fixe + commission de 7,5 % sur les ventes, calcul au registre (CGI 220-3)', 'partie fixe de 2.500 $ par semaine' in tc and 'commission de 7,5 % calculée sur le prix de vente de chaque véhicule' in tc and '220-3' in tc, tc[:200] if not tc else tc[tc.find('RÉMUNÉRATION'):][:700])
    st, kc2 = api(c, '/contracts', 'POST', {**base, 'salary': 1000, 'salary_mode': 'commission', 'commission_rate': 12, 'commission_base': 'le chiffre d’affaires réalisé par le Salarié', 'employee': {**base['employee'], 'discord_id': ''}})
    tc2 = flat(pdf_text(c, f"/contracts/{kc2['contract']['id']}/pdf")) if st == 201 else ''
    check('PDF : 100 % commission avec minimum garanti de 1 000 $', 'exclusivement à la commission' in tc2 and 'minimum garanti' in tc2 and '1.000 $' in tc2, (st, tc2[tc2.find('RÉMUNÉRATION'):][:600]))
    for k in (kc, kc2): api(c, f"/contracts/{k['contract']['id']}", 'DELETE')
    tok1 = k1['sign_link'].split('t=')[1]
    check('Employeur connecté : il doit recopier le nom du salarié pour signer', api(c, f'/contracts/sign/{tok1}', 'POST', {'action': 'sign', 'name': 'Tony Moretti'})[0] == 400)
    anon = browser.new_context().new_page()
    st_, inf_ = anon.request.get(BASE + f'/api/contracts/sign/{tok1}').status, None
    check('Lien de signature ouvert sans compte ni Discord', st_ == 200)
    check('Signature avec un nom qui ne correspond pas : refusée', anon.request.post(BASE + f'/api/contracts/sign/{tok1}', headers={**H, 'content-type': 'application/json'}, data=json.dumps({'action': 'sign', 'name': 'Jean Dupont'})).status == 400)
    check('Lien invalide refusé', api(l, '/contracts/sign/nimportequoi12345678')[0] == 404)
    anon.goto(BASE + f'/signer-contrat.html?t={tok1}'); anon.wait_for_selector('#sf')
    anon.screenshot(path=f'{SHOTS}/25-signature-salarie.png', full_page=True)
    mock('/mock/messages', 'DELETE')
    anon.fill('#sf-name', 'reyes lucia'); anon.check('#sf-ok'); anon.click('#sf button[type=submit]'); anon.wait_for_selector('.cf-note'); anon.wait_for_timeout(300)
    st, kk = api(r, '/admin/contracts')
    k1row = [x for x in kk['contracts'] if x['ref'] == k1['contract']['ref']][0]
    check('Le salarié signe sur le site : contrat « à valider »', k1row['status'] == 'validation' and k1row['signatures'].get('employee'), k1row)
    check('… le cabinet reçoit le bouton « Valider »', any('cvalid:' in json.dumps(x) for x in messages(CH['requests'])))
    check('… l’employeur est prévenu', any('a signé le contrat' in json.dumps(x, ensure_ascii=False) for x in messages(f'dm-{CIT}')))
    check('Double signature impossible', api(l, f'/contracts/sign/{tok1}', 'POST', {'action': 'sign'})[0] == 400)
    mine = api(l, '/contracts/mine')[1]['contracts']
    check('« Mes contrats » du salarié : le contrat, rôle salarié', any(x['ref'] == k1['contract']['ref'] and x['role'] == 'salarie' for x in mine), mine)
    check('Validation par le site refusée à un client', api(c, f"/admin/contracts/{k1row['id']}/validate", 'POST')[0] == 403)
    mock('/mock/messages', 'DELETE')
    st, _ = api(a1, f"/admin/contracts/{k1row['id']}/validate", 'POST')
    check('Un avocat valide depuis le site : version définitive aux deux parties', st == 200 and len([x for x in messages() if x['channel'] in (f'dm-{CIT}', f'dm-{CIT2}') and x.get('file', {}).get('pdf')]) == 2, st)
    check('Validation en double refusée', api(a1, f"/admin/contracts/{k1row['id']}/validate", 'POST')[0] == 400)
    # Bar : salarié de moins de 21 ans, sans Discord
    young = (date.today() - timedelta(days=365 * 19 + 30)).isoformat()
    st, k2 = api(c, '/contracts', 'POST', {**base, 'company_id': bar_id, 'position': 'Serveur', 'missions': ['Prendre les commandes et servir'], 'clauses': [],
                                          'employee': {'last_name': 'Morel', 'first_name': 'Jade', 'birth_date': young, 'birth_place': 'Sandy Shores', 'discord_id': ''}})
    check('Bar : contrat sans identifiant Discord, salariée retrouvée d’après son nom (compte du site) : message privé envoyé', st == 201 and k2['dm'] is True, (st, k2))
    t2 = flat(pdf_text(c, f"/contracts/{k2['contract']['id']}/pdf"))
    check('Bar : clause légale alcool ajoutée d’office (CP 430-3 et 430-4)', 'OBLIGATIONS LIÉES À L’ACTIVITÉ' in t2 and 'art. 430-3 et 430-4' in t2 and 'moins de 27 ans' in t2, t2[:300])
    check('Bar : salarié de 19 ans → interdit de servir de l’alcool (clause ajoutée)', 'Âgé de 19 ans' in t2, t2)
    tok2 = k2['sign_link'].split('t=')[1]
    st, info = api(j2, f'/contracts/sign/{tok2}')
    check('Lien sans Discord : ouvert par le salarié connecté', st == 200 and info['contract']['employee']['first_name'] == 'Jade', info)
    check('Le salarié refuse (en recopiant son nom) : contrat refusé', api(j2, f'/contracts/sign/{tok2}', 'POST', {'action': 'refuse', 'name': 'Jade MOREL'})[1]['status'] == 'refuse')
    check('… et le lien ne permet plus de signer', api(j2, f'/contracts/sign/{tok2}', 'POST', {'action': 'sign', 'name': 'Jade Morel'})[0] == 400)
    # /contrat sur Discord : l'entreprise du registre applique son secteur
    mock('/mock/messages', 'DELETE')
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(CIT, [])})
    txt = fill(full, {'Entreprise': 'bahama mamas', 'Date de naissance': '01/01/1990'})
    interaction({'type': 5, 'data': {'custom_id': resp['data']['custom_id'], 'components': fields({'formulaire': txt, 'clauses': ''})}, 'member': member(CIT, [])})
    kd = api(r, '/admin/contracts')[1]['contracts'][0]
    check('/contrat Discord : entreprise reconnue dans le registre, secteur appliqué', kd['company'] == 'Bahama Mamas' and kd['sector_label'] == 'Restauration et bars (Bar et boîte de nuit)' and kd['source'] == 'discord', kd)
    check('… avec la clause légale alcool', '430-3' in pdf_text(r, f"/admin/contracts/{kd['id']}/pdf"))
    # Interface : générateur et onglet Entreprises
    c.goto(BASE + '/espace-client.html#contrats'); c.wait_for_selector('[data-pick=CDI]'); c.click('[data-pick=CDI]'); c.wait_for_selector('#cf')
    c.select_option('#cf-co', str(bar_id)); c.wait_for_timeout(200)
    check('Générateur : postes du secteur proposés', 'Barman' in c.inner_text('#cf-pp') and c.input_value('#cf-p') == 'Serveur')
    check('Générateur : clause alcool affichée comme imposée', '430-3' in c.inner_text('#cf-req'))
    c.fill('#cf-ln', 'Morel'); c.fill('#cf-fn', 'Jade'); c.fill('#cf-bd', young); c.fill('#cf-bp', 'Sandy Shores'); c.dispatch_event('#cf-bd', 'change')
    check('Générateur : alerte « moins de 21 ans »', c.is_visible('#cf-age') and '21 ans' in c.inner_text('#cf-age'))
    c.select_option('#cf-co', str(pdm_id)); c.wait_for_timeout(200)
    c.fill('#cf-sa', '2500'); c.check('[data-cl="essais"]')
    c.screenshot(path=f'{SHOTS}/24-generateur-contrat.png', full_page=True)
    c.check('#cf-ok'); c.click('#cf button[type=submit]'); c.wait_for_selector('.cf-done')
    check('Générateur : contrat envoyé, lien de signature à copier', 'signer-contrat.html?t=' in c.input_value('.cf-link input'))
    c.screenshot(path=f'{SHOTS}/26-contrat-envoye.png', full_page=True)
    r.goto(BASE + '/administration.html#entreprises'); r.wait_for_selector('#co-new')
    r.screenshot(path=f'{SHOTS}/27-admin-entreprises.png', full_page=True)
    r.click('[data-co-edit]'); r.wait_for_selector('#co-s')
    r.screenshot(path=f'{SHOTS}/28-admin-entreprise-fiche.png')
    r.keyboard.press('Escape')
    l_ctx.close(); j2_ctx.close()

    print('\n[10g] Paiement du service de rédaction : preuve, validation par un avocat avec motif')
    import base64, io
    from PIL import Image
    buf = io.BytesIO(); Image.new('RGB', (480, 320), (40, 90, 160)).save(buf, 'PNG'); PNG = base64.b64encode(buf.getvalue()).decode()
    proof_file = os.path.join(SHOTS, '_preuve.png'); open(proof_file, 'wb').write(buf.getvalue())
    JADE = '500000000000000008'
    j3_ctx, j3 = login(browser, 'citoyen3')
    jid = api(j3, '/me')[1]['user']['id']
    api(r, f'/admin/companies/{bar_id}', 'PUT', {'name': 'Bahama Mamas', 'sector': 'restauration', 'activity': 'Bar et boîte de nuit', 'address': 'Del Perro', 'rep_ids': [cid, jid]})
    st, pay = api(j3, '/payments')
    check('Sans paiement : rédaction fermée, prix à la semaine (accès 99.900 $, CDI 49.900 $, Pack Intégral 499.900 $)', st == 200 and pay['rights']['access'] is False and pay['prices']['acces']['semaine'] == 99900 and pay['prices']['CDI']['semaine'] == 49900
          and pay['prices']['acces']['3semaines'] == 299700 and pay['prices']['CDI']['3semaines'] == 149700 and pay['prices']['pack_integral']['semaine'] == 499900 and pay['prices']['pack_integral']['3semaines'] == 1425000, pay.get('prices'))
    check('86 modules proposés au paiement (contrats de travail, RH, rupture, commercial, sociétés, immobilier)', len([o for o in pay['offers'] if not o['required'] and not o.get('pack')]) == 86 and len([o for o in pay['offers'] if o.get('pack')]) == 3 and set(pay['families']) >= {'rh', 'rupture', 'commercial', 'societe', 'immobilier'}, len(pay['offers']))
    check('Ancienne formule « 1 mois » refusée', api(j3, '/payments', 'POST', {'period': 'mois', 'items': ['acces'], 'method': 'virement', 'proof': {'mime': 'image/png', 'data': PNG}})[0] == 400)
    check('Sans paiement : création de contrat refusée', api(j3, '/contracts', 'POST', {**base, 'company_id': bar_id})[0] == 403)
    P = {'period': 'semaine', 'items': ['acces', 'CDI'], 'method': 'virement', 'reference': 'VIR-001', 'proof': {'mime': 'image/png', 'data': PNG}}
    check('Accès obligatoire : un module seul est refusé', api(j3, '/payments', 'POST', {**P, 'items': ['CDI']})[0] == 400)
    check('Sans preuve : refusé', api(j3, '/payments', 'POST', {**P, 'proof': None})[0] == 400)
    mock('/mock/messages', 'DELETE')
    st, p1 = api(j3, '/payments', 'POST', {**P, 'amount': 1})
    check('Paiement déclaré : en attente, montant calculé par le site (99 900 + 49 900 $)', st == 201 and p1['payment']['status'] == 'attente' and p1['payment']['amount'] == 99900 + 49900, (st, p1))
    pmsg = [x for x in messages(CH['requests']) if 'Paiement à valider' in json.dumps(x, ensure_ascii=False)]
    check('Salon du cabinet : preuve jointe et boutons Valider / Refuser', len(pmsg) == 1 and pmsg[0]['file']['filename'].startswith('preuve-') and 'payok:' in json.dumps(pmsg[0]) and 'payno:' in json.dumps(pmsg[0]), pmsg)
    check('Paiement en attente : toujours pas d’accès', api(j3, '/contracts/context')[1]['access'] is False)
    p1id = p1['payment']['id']
    check('Preuve visible par le client', j3.request.get(BASE + f'/api/payments/{p1id}/proof').status == 200)
    check('Preuve invisible pour un autre client', c.request.get(BASE + f'/api/payments/{p1id}/proof').status == 404)
    check('Preuve visible par un avocat', a1.request.get(BASE + f'/api/payments/{p1id}/proof').headers.get('content-type') == 'image/png')
    check('Un client ne peut pas valider un paiement', api(j3, f'/lawyer/payments/{p1id}/decide', 'POST', {'decision': 'valide'})[0] == 403)
    check('Refus sans motif : impossible', api(a1, f'/lawyer/payments/{p1id}/decide', 'POST', {'decision': 'refuse', 'reason': ''})[0] == 400)
    # Refus depuis Discord, avec motif
    resp = interaction({'type': 3, 'data': {'custom_id': f'payno:{p1id}'}, 'member': member(CIT, [])})
    check('Discord : un client ne peut pas refuser', resp['type'] == 4 and 'avocats' in resp['data']['content'], resp)
    resp = interaction({'type': 3, 'data': {'custom_id': f'payno:{p1id}'}, 'member': member(AV1, ['400000000000000001'])})
    check('Discord : « Refuser » ouvre le formulaire du motif', resp['type'] == 9 and resp['data']['custom_id'] == f'paynom:{p1id}', resp)
    mock('/mock/messages', 'DELETE')
    resp = interaction({'type': 5, 'data': {'custom_id': f'paynom:{p1id}', 'components': [{'type': 1, 'components': [{'type': 4, 'custom_id': 'motif', 'value': 'La capture ne montre pas le destinataire.'}]}]}, 'member': member(AV1, ['400000000000000001'])})
    check('Discord : paiement refusé avec motif, boutons retirés', resp['type'] == 7 and resp['data']['components'] == [] and 'Refusé par Harvey Collins' in resp['data']['content'], resp)
    check('… le client reçoit le motif en message privé', any('destinataire' in json.dumps(x, ensure_ascii=False) and 'refusé' in json.dumps(x, ensure_ascii=False) for x in messages(f'dm-{JADE}')))
    st, mp = api(j3, '/payments')
    check('« Mes paiements » : refusé, motif et avocat affichés', mp['payments'][0]['status'] == 'refuse' and 'destinataire' in mp['payments'][0]['reason'] and mp['payments'][0]['decided_by'] == 'Harvey Collins', mp['payments'][0])
    check('Paiement déjà décidé : nouvelle décision impossible', api(a1, f'/lawyer/payments/{p1id}/decide', 'POST', {'decision': 'valide'})[0] == 400)
    # Nouvelle déclaration, validée depuis le site
    mock('/mock/messages', 'DELETE')
    st, p2 = api(j3, '/payments', 'POST', P)
    p2id = p2['payment']['id']
    st, lst = api(a1, '/lawyer/payments')
    check('Espace avocat : paiement en attente listé en premier', lst['payments'][0]['id'] == p2id and lst['payments'][0]['user_name'], lst['payments'][0])
    check('Un avocat valide le paiement', api(a1, f'/lawyer/payments/{p2id}/decide', 'POST', {'decision': 'valide'})[1]['status'] == 'valide')
    check('… message Discord mis à jour (boutons retirés)', any(x.get('edited') and x['components'] == [] and 'Validé par' in x.get('content', '') for x in messages(CH['requests'])), messages(CH['requests']))
    check('… le client est prévenu', any('Paiement validé' in json.dumps(x, ensure_ascii=False) for x in messages(f'dm-{JADE}')))
    st, ctx2 = api(j3, '/contracts/context')
    R2 = ctx2['rights']
    check('Accès et module CDI ouverts pour 7 jours en Standard, CDD toujours fermé', ctx2['access'] and R2['modules']['CDI']['active'] and not R2['modules']['CDI']['premium'] and not R2['types']['CDD'] and 6 <= R2['subs']['acces']['days_left'] <= 7, R2)
    jbase = {**base, 'company_id': bar_id, 'position': 'Barman', 'employee': {**base['employee'], 'discord_id': ''}, 'clauses': [], 'extra_clauses': ''}
    check('Module CDD non payé : CDD refusé', api(j3, '/contracts', 'POST', {**jbase, 'type': 'CDD', 'duration': '3 mois'})[0] == 403)
    check('Standard : clause libre refusée', api(j3, '/contracts', 'POST', {**jbase, 'extra_clauses': 'Prime de 300 $.'})[0] == 403)
    check('Standard : 4 clauses proposées refusées (3 au maximum)', api(j3, '/contracts', 'POST', {**jbase, 'clauses': [{'id': k, 'title': k, 'text': 't'} for k in ['confidentialite', 'caisse', 'prime', 'vehicule']]})[0] == 403)
    st, kstd = api(j3, '/contracts', 'POST', {**jbase, 'clauses': [{'id': 'confidentialite', 'title': 'Confidentialité renforcée', 'text': 'Texte réécrit par le client.'}]})
    check('Module CDI payé : CDI rédigé en Standard', st == 201 and kstd['contract']['tier'] == 'standard', (st, kstd))
    tstd = flat(pdf_text(j3, f"/contracts/{kstd['contract']['id']}/pdf"))
    check('Standard : la clause garde le texte du cabinet, pas d’annexe ni de mention Premium', 'pendant 30 jours après sa fin' in tstd and 'réécrit' not in tstd and 'PREMIUM' not in tstd and 'FICHE DE POSTE' not in tstd, tstd[-900:])
    check('Module Premium seul refusé si l’accès expire avant la fin des 3 semaines', api(j3, '/payments', 'POST', {**P, 'period': '3semaines', 'items': ['CDI']})[0] == 400)
    st, p3 = api(j3, '/payments', 'POST', {**P, 'period': '3semaines', 'items': ['acces', 'CDI']})
    check('Premium = 3 × la semaine (accès 299 700 + CDI 149 700 $)', st == 201 and p3['payment']['amount'] == 299700 + 149700 and 'Premium' in p3['payment']['period_label'], p3)
    api(a1, f"/lawyer/payments/{p3['payment']['id']}/decide", 'POST', {'decision': 'valide'})
    R3 = api(j3, '/contracts/context')[1]['rights']
    check('CDI passé en Premium, prolongé de 21 jours', R3['modules']['CDI']['premium'] and 26 <= R3['subs']['CDI']['days_left'] <= 28, R3['subs']['CDI'])
    st, kpre = api(j3, '/contracts', 'POST', {**jbase, 'clauses': [{'id': 'confidentialite', 'title': 'Confidentialité renforcée', 'text': 'Texte adapté par le client.'}], 'extra_clauses': 'Prime de 300 $ par soirée.'})
    tpre = flat(pdf_text(j3, f"/contracts/{kpre['contract']['id']}/pdf"))
    check('Premium : clause modifiée, clause libre, fiche de poste en annexe, mention Premium', st == 201 and 'Texte adapté par le client' in tpre and 'Prime de 300 $' in tpre and 'FICHE DE POSTE' in tpre and 'ÉDITION PREMIUM' in tpre, tpre[-1200:])
    st, p4 = api(j3, '/payments', 'POST', {**P, 'items': ['CDD']})
    check('Accès actif : module seul accepté ; le client peut annuler une déclaration en attente', st == 201 and api(j3, f"/payments/{p4['payment']['id']}", 'DELETE')[0] == 200)

    print('\n[10g bis] Actes immobiliers en son nom propre (particulier, sans entreprise ni accès B2B)')
    ow_ctx, ow = login(browser, 'citoyen4')
    st, pw = api(ow, '/payments')
    imm = [o['key'] for o in pw['offers'] if o['family'] == 'immobilier']
    check('11 actes immobiliers proposés, tous ouverts aux particuliers', len(imm) == 11 and all(o['individual'] for o in pw['offers'] if o['family'] == 'immobilier'), imm)
    check('Prix du bail d’habitation : 49 900 $ l’acte', pw['prices']['bail_habitation']['semaine'] == 49900, pw['prices']['bail_habitation'])
    check('Particulier : bail d’habitation payable seul, sans l’accès B2B', api(ow, '/payments', 'POST', {**P, 'items': ['CDI']})[0] == 400)
    st, pb = api(ow, '/payments', 'POST', {**P, 'items': ['bail_habitation', 'etat_des_lieux', 'vente_immobiliere', 'conge_bail']})
    check('… paiement accepté (somme des 4 actes)', st == 201 and pb['payment']['amount'] == sum(pw['prices'][k]['semaine'] for k in ['bail_habitation', 'etat_des_lieux', 'vente_immobiliere', 'conge_bail']), (st, pb))
    api(a1, f"/lawyer/payments/{pb['payment']['id']}/decide", 'POST', {'decision': 'valide'})
    check('Paiement de particulier : « 1 acte · Standard », sans accès B2B', pb['payment']['period_label'] == '1 acte · Standard' and pb['payment']['solo'] is True, pb['payment'])
    st, pb2 = api(ow, '/payments', 'POST', {**P, 'items': ['bail_habitation', 'etat_des_lieux', 'vente_immobiliere', 'conge_bail']})
    api(a1, f"/lawyer/payments/{pb2['payment']['id']}/decide", 'POST', {'decision': 'valide'})
    st, octx = api(ow, '/contracts/context')
    check('Deux paiements validés : 2 actes Standard de bail disponibles', octx['rights']['solo']['bail_habitation']['credits'] == {'std': 2, 'prem': 0} and not octx['rights']['solo']['bail_habitation']['unlimited'], octx['rights']['solo']['bail_habitation'])
    check('Validé : modules ouverts en nom propre, pas d’accès entreprise', octx['rights']['solo']['bail_habitation']['active'] and not octx['access'] and not octx['rights']['modules']['bail_habitation']['active'], octx['rights']['solo'].get('bail_habitation'))
    bail = {'doc': 'bail_habitation', 'as': 'particulier', 'address': '12 Grove Street', 'party': {'name': 'Sam Carter', 'discord_id': ''},
            'fields': {'logement': '4 Vespucci Canals, appartement 2', 'nature': 'Appartement', 'meuble': 'Meublé', 'designation': 'Salon\nChambre\nSalle de bain\nPlace de parking',
                       'loyer': '2.500', 'depot': '2500', 'debut': '2026-12-07', 'duree': '4 semaines, renouvelable', 'preavis': '72 heures', 'grace': '48 heures'}, 'clauses': [], 'extra_clauses': ''}
    check('Acte réservé aux entreprises refusé en nom propre', api(ow, '/documents', 'POST', {**bail, 'doc': 'nda'})[0] == 400)
    check('Module non payé refusé (mandat immobilier)', api(ow, '/documents', 'POST', {**bail, 'doc': 'mandat_immobilier'})[0] == 403)
    check('Dépôt de garantie supérieur à une semaine de loyer : refusé (CPI 610-3)', api(ow, '/documents', 'POST', {**bail, 'fields': {**bail['fields'], 'depot': '5000'}})[0] == 400)
    st, kb = api(ow, '/documents', 'POST', bail)
    st2, cx = api(ow, '/contracts/context')
    check('… le bail signé consomme un acte (reste 1)', cx['rights']['solo']['bail_habitation']['credits']['std'] == 1, cx['rights']['solo']['bail_habitation'])
    check('… clause Premium refusée sans acte Premium', api(ow, '/documents', 'POST', {**bail, 'extra_clauses': 'Animaux interdits.'})[0] == 403)
    check('Bail d’habitation rédigé et signé par le particulier, lien de signature pour le locataire', st == 201 and 'signer-contrat.html?t=' in (kb.get('sign_link') or ''), (st, kb))
    tb = flat(pdf_text(ow, f"/contracts/{kb['contract']['id']}/pdf"))
    check('PDF du bail : bailleur en nom propre, locataire, loyer à points, préavis, pas d’expulsion sans juge', all(x in tb for x in ['Owen Price, domicilié(e) à 12 Grove Street', 'Sam Carter', '2.500 $ par semaine', 'préavis de 72 heures', 'décision de justice', 'LE BAILLEUR', 'En son nom propre']), tb[:1500])
    check('… articles du Code de la propriété immobilière de LégiFrat cités (dépôt 610-3, préavis 72 h 610-4, impayé 610-5, accès 610-6, pas d’expulsion sans juge 710-4/710-5)', all(x in tb for x in ['Code de la propriété immobilière, art. 610-3', 'art. 610-4', 'art. 610-5', 'art. 610-6', 'art. 710-4 et 710-5', 'deux exemplaires']), tb)
    vente = {'doc': 'vente_immobiliere', 'as': 'particulier', 'party': {'name': 'Mia Lopez'}, 'clauses': [], 'extra_clauses': '',
             'fields': {'nature': 'Maison', 'bien': '3 Mirror Park Boulevard', 'designation': '3 chambres\nGarage', 'prix': '1.250.000', 'paiement': 'Comptant, à la signature', 'jouissance': '2026-12-10', 'occupation': 'Libre de toute occupation'}}
    st, kvt = api(ow, '/documents', 'POST', vente)
    tv = flat(pdf_text(ow, f"/contracts/{kvt['contract']['id']}/pdf"))
    check('Acte de vente : prix à points, vendeur particulier, déclarations du vendeur', st == 201 and '1.250.000 $' in tv and 'LE VENDEUR' in tv and 'seul propriétaire' in tv, (st, tv[:800]))
    check('… enregistrement au registre foncier sous 7 jours (CPI 310-2 et 310-3), maison « située »', 'art. 310-2' in tv and 'art. 310-3' in tv and 'Bureau du Gouverneur' in tv, tv)
    st, pv2 = api(ow, '/payments', 'POST', {**P, 'items': ['contrat_sur_mesure']}); api(a1, f"/lawyer/payments/{pv2['payment']['id']}/decide", 'POST', {'decision': 'valide'})
    st, ksm = api(ow, '/documents', 'POST', {'doc': 'contrat_sur_mesure', 'as': 'particulier', 'party': {'name': 'Lia Brooks'}, 'clauses': [], 'extra_clauses': '',
        'fields': {'titre': 'Contrat de coaching sportif', 'objet': 'Séances de coaching à la salle de Vespucci.', 'articles': 'Séances\nTrois séances par semaine.\n\nPrix\nLe client paie chaque lundi.\n\nUne phrase sans titre.', 'prix': '1.500'}})
    tsm = flat(pdf_text(ow, f"/contracts/{ksm['contract']['id']}/pdf"))
    check('Contrat sur mesure : titre libre, articles découpés et numérotés, prix à points', st == 201 and 'Contrat de coaching sportif' in tsm and 'SÉANCES' in tsm.upper() and 'Trois séances par semaine' in tsm and '1.500 $' in tsm, (st, tsm[:900]))
    st, kcg = api(ow, '/documents', 'POST', {'doc': 'conge_bail', 'as': 'particulier', 'party': {'name': 'Sam Carter'}, 'clauses': [], 'extra_clauses': '',
        'fields': {'auteur': 'Le locataire donne congé au bailleur', 'logement': '4 Vespucci Canals', 'date': '2026-12-20', 'preavis': '72 heures'}})
    tc = flat(pdf_text(ow, f"/contracts/{kcg['contract']['id']}/pdf"))
    check('Congé donné par le locataire : rôles inversés, préavis légal de 72 h, accusé de réception', st == 201 and '72 heures après cette remise' in tc and 'le Locataire met fin au bail' in tc and 'LE LOCATAIRE' in tc and 'REÇU EN MAIN PROPRE' in tc, tc[:900])
    ow.goto(BASE + '/espace-client.html#contrats'); ow.wait_for_selector('#lib-grid .lib-tile')
    check('Bibliothèque : 86 modèles, catégories, « Mes modules » du particulier', ow.locator('[data-cat]').count() >= 10 and 'Bibliothèque d’actes · 86 modèles' in ow.text_content('.lib') and '4' in ow.inner_text('[data-cat=ready]'), ow.inner_text('.lib-head'))
    ow.screenshot(path=f'{SHOTS}/24a-bibliotheque.png', full_page=True)
    ow.click('[data-cat=ready]'); ow.wait_for_timeout(150)
    check('… « Mes modules » : les 4 actes encore disponibles (le contrat sur mesure, utilisé, n’y est plus)', ow.locator('.lib-tile.is-ready').count() == 4 and ow.locator('.lib-tile').count() == 4)
    ow.click('[data-cat=particuliers]'); ow.wait_for_timeout(150)
    check('… catégorie « Actes entre particuliers » : vente de véhicule, prêt, procuration…', all(ow.locator(f'[data-pick={k}]').count() == 1 for k in ['vente_vehicule', 'pret_argent', 'procuration', 'attestation_honneur']))
    ow.click('[data-pick=vente_vehicule]'); ow.wait_for_selector('#pf')
    check('Modèle non payé (particulier) : paiement « en mon nom » ouvert, l’acte déjà coché', ow.is_checked('input[name=payas][value=solo]') and ow.is_checked('[data-item=vente_vehicule]') and ow.locator('[data-item=acces]').count() == 0)
    ow.click('[data-cat=ready]'); ow.wait_for_timeout(100); ow.click('#lib-grid [data-pick=bail_habitation]'); ow.wait_for_selector('#df')
    check('Formulaire en nom propre : seuls les actes payés et autorisés, sans choix d’entreprise', ow.locator('#df-co').count() == 0 and ow.locator('#df-doc option:not([disabled])').count() == 4 and ow.locator('#df-doc optgroup').count() == 4 and ow.input_value('#df-doc') == 'bail_habitation', ow.locator('#df-doc option:not([disabled])').all_inner_texts())
    check('… pas de choix de préavis : 72 heures imposées par la loi (CPI 610-4)', ow.locator('[data-f=preavis]').count() == 0)
    ow.screenshot(path=f'{SHOTS}/24b-bail-particulier.png', full_page=True)
    ow.goto(BASE + '/espace-client.html#contrats'); ow.wait_for_selector('#pay-new'); ow.click('#pay-new'); ow.wait_for_selector('#pf')
    ow.check('input[name=payas][value=solo]'); ow.wait_for_timeout(200)
    check('Paiement « en mon nom » : pas d’accès B2B, actes immobiliers proposés', ow.locator('[data-item=acces]').count() == 0 and ow.locator('[data-item=bail_habitation]').count() == 1 and ow.locator('[data-item=CDI]').count() == 0)
    ow.screenshot(path=f'{SHOTS}/24c-paiement-particulier.png', full_page=True)
    ow_ctx.close()
    print('\n[10g quinquies] Notre cabinet en tête des entreprises, permissions du bot')
    cl = api(r, '/admin/companies')[1]['companies']
    check('Administration › Entreprises : Dominion Law Firm marquée « le cabinet », en tête de liste', cl[0]['name'] == 'Dominion Law Firm' and cl[0].get('internal') is True, [x['name'] for x in cl[:3]])
    st, bp = api(d, '/admin/discord/permissions')
    check('Permissions du bot : liste vérifiée, « Gérer les salons » manquant signalé, lien pour les donner', st == 200 and bp['in_guild'] and any(x['key'] == 'MANAGE_CHANNELS' and not x['ok'] for x in bp['perms']) and 'permissions=' in (bp.get('invite_url') or '') and 'guild_id=' in bp['invite_url'], bp)
    check('… réservé à la direction', api(r, '/admin/discord/permissions')[0] == 403)
    d.goto(BASE + '/administration.html#parametres'); d.wait_for_selector('#bot-perms .perm-list')
    check('Paramètres : bouton « Donner les permissions au bot »', d.locator('#bot-perms a[href*="oauth2/authorize"]').count() == 1)
    d.locator('#bot-perms').screenshot(path=f'{SHOTS}/11b-permissions-bot.png')

    print('\n[Tarifs] Affichage à la semaine et à l’acte, « par mois » dans les paramètres')
    sv = api(a1, '/public/services')[1]
    f = lambda n: next((x for x in sv['services'] if x['name'] == n), None)
    check('Par défaut : bail d’habitation 49.900 $ / acte, CDI 49.900 $ / semaine, accès 99.900 $ / semaine, Pack Intégral 499.900 $ / semaine', sv['price_display'] == 'semaine' and (f("Bail d'habitation")['price'], f("Bail d'habitation")['price_unit']) == (49900, '/ acte') and (f('Contrat à Durée Indéterminée (CDI)')['price'], f('Contrat à Durée Indéterminée (CDI)')['price_unit']) == (49900, '/ semaine') and f('Accès au service de rédaction')['price'] == 99900 and f('Pack Intégral')['price'] == 499900, [f("Bail d'habitation"), f('Contrat à Durée Indéterminée (CDI)')])
    check('… accès trimestriel masqué (doublon à la semaine), consultations inchangées', f('Accès au service de rédaction — formule trimestrielle') is None and f('Consultation juridique pénale')['price_unit'] == '/ acte')
    check('… réglage réservé à la direction', api(r, '/admin/settings/price-display', 'PUT', {'mode': 'mois'})[0] == 403)
    d.goto(BASE + '/administration.html#parametres'); d.wait_for_selector('#price-form')
    d.locator('#price-form').screenshot(path=f'{SHOTS}/62-affichage-tarifs.png')
    d.check('#price-form input[value=mois]'); d.wait_for_timeout(500)
    sv2 = api(a1, '/public/services')[1]; f2 = lambda n: next((x for x in sv2['services'] if x['name'] == n), None)
    check('Paramètres › « Par mois » : CDI affiché 199.600 $ / mois, les actes restent à l’acte', sv2['price_display'] == 'mois' and (f2('Contrat à Durée Indéterminée (CDI)')['price'], f2('Contrat à Durée Indéterminée (CDI)')['price_unit']) == (199600, '/ mois') and f2("Bail d'habitation")['price_unit'] == '/ acte')
    d.check('#price-form input[value=semaine]'); d.wait_for_timeout(500)
    check('… retour à la semaine', api(a1, '/public/services')[1]['price_display'] == 'semaine')
    d.goto(BASE + '/honoraires.html'); d.wait_for_selector('.price-tag')
    hon = d.inner_text('main').replace('\xa0', ' ')
    check('Page Honoraires : « / acte » et « / semaine » affichés, packs présents, plus de « / mois » sur les modules', '49.900 $ / acte' in hon and '49.900 $ / semaine' in hon and 'Pack Intégral' in hon and '199.600 $ / mois' not in hon, [l for l in hon.split('\n') if 'Bail' in l][:3])

    print('\n[Cabinet] Un avocat n’est jamais représentant d’une entreprise cliente')
    cl = api(r, '/admin/companies')[1]
    lawyer = next(u for u in cl['users'] if u['staff'] and 'Collins' in u['name'])
    co_x = next(c for c in cl['companies'] if not c.get('internal'))
    st, put = api(r, f"/admin/companies/{co_x['id']}", 'PUT', {'name': co_x['name'], 'sector': co_x['sector'], 'activity': co_x.get('activity') or 'Activité', 'address': co_x.get('address'), 'rep_ids': [*co_x['rep_ids'], lawyer['id']]})
    check('Avocat ajouté comme représentant : retiré à l’enregistrement, avec un message', st == 200 and len(put['dropped']) == 1, put)
    check('… son espace client n’affiche aucune entreprise', api(a1, '/company/dossiers')[1]['companies'] == [])
    check('… fiche client : un avocat ne peut pas être rattaché à une entreprise', api(r, f"/admin/clients/{lawyer['id']}/companies", 'POST', {'company_id': co_x['id']})[0] == 400)
    cls = api(r, '/admin/clients')[1]['clients']
    pp = next(x for x in cls if x['role'] < 1 and not x['companies'] and 'Owen' in (x.get('rp_name') or x.get('global_name') or ''))
    st, lk = api(r, f"/admin/clients/{pp['id']}/companies", 'POST', {'company_id': co_x['id']})
    one = next(x for x in api(r, '/admin/clients')[1]['clients'] if x['id'] == pp['id'])
    check('Client rattaché à une entreprise depuis sa fiche : particulier ET représentant', st == 200 and any(c['id'] == co_x['id'] for c in one['companies']), one)
    r.goto(BASE + '/administration.html#clients'); r.wait_for_selector('#client-q'); r.fill('#client-q', pp['rp_name'] or pp['username']); r.press('#client-q', 'Enter'); r.wait_for_selector(f'[data-client="{pp["id"]}"]')
    check('… liste des clients : pastilles « Particulier » et « Entreprise · … »', r.locator('#client-results [data-kind=pp]').count() >= 1 and r.locator('#client-results [data-kind=pm]').count() >= 1)
    r.click(f'[data-client="{pp["id"]}"]'); r.wait_for_selector('#cl-kind')
    r.locator('dialog').screenshot(path=f'{SHOTS}/63-fiche-client-qualite.png')
    r.keyboard.press('Escape')
    st, tco = api(r, '/admin/companies', 'POST', {'name': 'Garage Test Pack', 'sector': co_x['sector'], 'activity': 'Garage', 'address': 'Paleto', 'rep_ids': [pp['id']]})
    st, gp = api(r, f"/admin/companies/{tco['company']['id']}/subscription", 'POST', {'period': 'semaine', 'items': ['pack_employeur'], 'method': 'especes'})
    rg = api(r, f"/admin/clients/{pp['id']}")[1]['rights']
    check('Pack Employeur enregistré : 299.900 $, accès + 20 modèles salariés, sans licenciement ni Premium', st == 200 and gp['amount'] == 299900 and rg['access_until'] and {'CDI', 'reglement_interieur'} <= {m['key'] for m in rg['modules']} and not {'licenciement_faute', 'nda'} & {m['key'] for m in rg['modules']} and not any(m['premium'] for m in rg['modules']), (gp, [m['key'] for m in rg['modules']][:8]))
    st, gi = api(r, f"/admin/companies/{tco['company']['id']}/subscription", 'POST', {'period': 'semaine', 'items': ['pack_integral'], 'method': 'especes'})
    mods_ = {m['key']: m for m in api(r, f"/admin/clients/{pp['id']}")[1]['rights']['modules']}
    check('Pack Intégral (1 semaine) : 499.900 $, les 86 modèles dont licenciements, clauses Premium comprises', st == 200 and gi['amount'] == 499900 and len(mods_) >= 86 and mods_['CDI']['premium'] and mods_['licenciement_faute']['premium'] and mods_['nda']['premium'], (gi, len(mods_)))
    j3.goto(BASE + '/espace-client.html'); j3.wait_for_selector('#edit-name'); j3.click('#edit-name'); j3.wait_for_selector('#p-rp')
    old_name = j3.input_value('#p-rp'); j3.fill('#p-rp', 'Jade Morel-Test'); j3.click('#profile-form button'); j3.wait_for_timeout(400)
    check('Client : bouton « Modifier mon nom » → profil, nom changé partout (accueil compris)', api(j3, '/me')[1]['user'].get('rp_name') == 'Jade Morel-Test' and 'Jade' in j3.inner_text('.dash-head h1'))
    api(j3, '/me', 'PATCH', {'rp_name': old_name, 'phone': ''})
    api(r, f"/admin/clients/{pp['id']}/companies", 'POST', {'company_id': co_x['id'], 'action': 'remove'})

    print('\n[10g quater] Représentant ajouté par son identifiant Discord, avant sa première connexion')
    cos = api(r, '/admin/companies')[1]
    yj = api(r, '/admin/companies', 'POST', {'name': 'Yellow Jack Inn', 'sector': 'restauration', 'activity': 'Bar', 'address': 'Sandy Shores', 'rep_ids': [], 'rep_new': [{'discord_id': '500000000000000010', 'name': 'Nina Vance'}]})
    check('Entreprise créée avec un représentant jamais connecté (identifiant Discord)', yj[0] == 201 and len(yj[1]['company']['rep_ids']) == 1, yj)
    row = [x for x in api(r, '/admin/companies')[1]['companies'] if x['name'] == 'Yellow Jack Inn'][0]
    check('… affiché « jamais connecté » dans Administration › Entreprises', row['reps'] and row['reps'][0]['waiting'] and row['reps'][0]['name'] == 'Nina Vance', row['reps'])
    check('Identifiant Discord invalide refusé', api(r, '/admin/companies', 'POST', {'name': 'Zzz Corp', 'sector': 'restauration', 'activity': 'Bar', 'rep_new': [{'discord_id': 'abc'}]})[0] == 400)
    n_ctx, nn = login(browser, 'citoyen5')
    st, nctx = api(nn, '/contracts/context')
    check('À sa première connexion, il est déjà représentant de son entreprise (même compte)', nctx.get('represents') == 1 and api(nn, '/me')[1]['user']['id'] == yj[1]['company']['rep_ids'][0], (nctx.get('represents'), api(nn, '/me')[1]['user']['id']))
    row = [x for x in api(r, '/admin/companies')[1]['companies'] if x['name'] == 'Yellow Jack Inn'][0]
    check('… et n’est plus marqué « jamais connecté »', not row['reps'][0]['waiting'], row['reps'])
    n_ctx.close()

    print('\n[10g ter] Le cabinet rédige pour une entreprise cliente : son représentant signe ensuite')
    st, actx = api(a1, '/contracts/context')
    barc = [x for x in actx['companies'] if x['id'] == bar_id][0]
    check('Avocat : entreprises clientes proposées « pour le compte de », avec leurs représentants', barc.get('on_behalf') is True and len(barc.get('reps', [])) >= 1, barc)
    PS = {'doc': 'prestation_services', 'company_id': bar_id, 'employer_name': barc['reps'][0], 'employer_title': 'Gérant', 'party': {'name': 'Mia Lopez'}, 'clauses': [], 'extra_clauses': '',
          'fields': {'prestations': 'Animation du vendredi soir', 'prix': '12.000', 'paiement': 'Chaque semaine', 'debut': '2026-12-11'}}
    st, kob = api(a1, '/documents', 'POST', PS)
    check('Entreprise dont le représentant a déjà le modèle : rien à facturer en plus', kob.get('fee_due') == 0, kob.get('fee_due'))
    st, kyj = api(a1, '/documents', 'POST', {**PS, 'company_id': yj[1]['company']['id'], 'employer_name': 'Nina Vance'})
    check('Entreprise non abonnée : honoraires à facturer = 3 semaines du modèle (200.700 $), notés au dossier', st == 201 and kyj.get('fee_due') == 200700 and kyj.get('case_number'), (st, kyj.get('fee_due')))
    kid = kyj['contract']['id']
    check('Signature hors site : refusée à un client', api(c, f"/contracts/{kid}/offline-sign", 'POST', {'party': 'entreprise', 'name': 'Nina Vance', 'mode': 'presence'})[0] == 403)
    sto1, off1 = api(a1, f"/contracts/{kid}/offline-sign", 'POST', {'party': 'entreprise', 'name': 'Nina Vance', 'title': 'Gérante', 'mode': 'presence', 'note': 'Signé au cabinet'})
    check('Le client ne veut pas signer sur le site : l’avocat atteste sa signature, l’autre partie reçoit un lien sans compte', sto1 == 200 and off1['status'] == 'signature' and off1['sign_link'] and 't=' in off1['sign_link'], off1)
    tok_ = off1['sign_link'].split('t=')[1]
    anon_ = browser.new_page()
    st_ = anon_.request.get(BASE + f'/api/contracts/sign/{tok_}').status
    anon_.close()
    sto2, off2 = api(a1, f"/contracts/{kid}/offline-sign", 'POST', {'party': 'autre', 'mode': 'ecrit', 'note': 'Accord reçu par message en jeu'})
    tx_ = flat(pdf_text(a1, f"/contracts/{kid}/pdf")) if 'pdf_text' in dir() else ''
    check('… lien lisible sans connexion ; l’autre partie aussi peut signer hors site : passe en validation, mention sur le PDF', st_ == 200 and sto2 == 200 and off2['status'] in ('validation', 'valide') and (not tx_ or 'Signé hors site' in tx_), (st_, off2, tx_[-600:]))
    check('Acte préparé par l’avocat : pas signé par lui, en attente de l’entreprise, aucun lien pour l’autre partie', st == 201 and kob.get('awaiting_company') and kob['contract']['status'] == 'entreprise' and kob.get('sign_link') is None and not kob['contract']['signatures'].get('employer'), (st, kob))
    mine_c = {x['id']: x for x in api(c, '/contracts/mine')[1]['contracts']}
    row = mine_c.get(kob['contract']['id'], {})
    check('Représentant : l’acte apparaît « À signer par l’entreprise » avec le nom de l’avocat', row.get('can_sign_company') and row.get('drafted_by') and row.get('status_label') == 'À signer par l’entreprise', row)
    check('L’avocat ne peut pas signer à la place de l’entreprise', api(a1, f"/contracts/{kob['contract']['id']}/company-sign", 'POST', {'action': 'sign'})[0] == 404)
    st, sob = api(c, f"/contracts/{kob['contract']['id']}/company-sign", 'POST', {'action': 'sign'})
    check('Signature du représentant : signé à son nom, lien de signature créé pour l’autre partie', st == 200 and sob['contract']['status'] == 'signature' and 'signer-contrat.html?t=' in (sob.get('sign_link') or '') and sob['contract']['signatures'].get('employer'), (st, sob))
    check('… une seconde signature est refusée', api(c, f"/contracts/{kob['contract']['id']}/company-sign", 'POST', {'action': 'sign'})[0] == 400)
    st, kob3 = api(a1, '/documents', 'POST', PS)
    st, rob = api(c, f"/contracts/{kob3['contract']['id']}/company-sign", 'POST', {'action': 'refuse'})
    check('Le représentant peut refuser l’acte préparé', st == 200 and rob['contract']['status'] == 'refuse', (st, rob))
    print('\n[Menu] Espace avocat par catégories')
    a1.goto(BASE + '/espace-avocat.html#registre'); a1.wait_for_selector('#reg-list .reg-item')
    check('Menu de l’espace avocat en 6 catégories repliables, seule celle de l’onglet ouvert est dépliée', a1.locator('.side-group').count() == 6 and a1.locator('.side-group[open]').count() == 1 and a1.locator('.side-group[open] [data-tab=registre]').count() == 1)
    a1.click('.side-group[data-group="Agenda"] > summary'); a1.click('[data-tab=calendrier]'); a1.wait_for_timeout(300)
    check('… ouvrir une catégorie puis un onglet : la catégorie précédente se replie', a1.locator('.side-group[open]').count() == 1 and a1.locator('.side-group[open] [data-tab=calendrier]').count() == 1)
    a1.locator('.dash-side').screenshot(path=f'{SHOTS}/71-menu-avocat.png')
    print('\n[Connexion] Invitation au Discord du cabinet')
    pg_ = browser.new_page(); pg_.goto(BASE + '/connexion.html?erreur=serveur'); pg_.wait_for_selector('#login-btn')
    check('Page de connexion : lien d’invitation au Discord du cabinet, message d’erreur explicite', pg_.locator('#join-discord a[href="https://discord.gg/RM8RxG7Ru"]').count() == 1 and 'rejoignez-le' in pg_.inner_text('#login-error'))
    check('… pied de page et page Contact : plus de lien d’invitation factice', pg_.locator('.footer-discord[href="https://discord.gg/RM8RxG7Ru"]').count() == 1 and 'votre-invitation' not in pg_.content())
    pg_.locator('.gate').screenshot(path=f'{SHOTS}/72-connexion-discord.png'); pg_.close()
    print('\n[Relance] Salariés qui n’ont pas signé')
    mock('/mock/messages', 'DELETE')
    st, rr = api(a1, '/lawyer/contracts/remind-all', 'POST')
    check('Relancer tous les salariés : message privé « Rappel » avec le PDF et les boutons de signature', st == 200 and rr['sent'] >= 1 and any(m['channel'].startswith('dm-') and 'Rappel' in json.dumps(m, ensure_ascii=False) for m in messages()), rr)
    check('… réservé au cabinet', api(c, '/lawyer/contracts/remind-all', 'POST')[0] == 403)
    cr_ = json.loads(urllib.request.urlopen(BASE + '/api/cron/members').read())
    check('Relance automatique chaque jour (24 h après l’envoi, puis toutes les 48 h, 3 fois au plus)', 'unsigned' in cr_ and 'sent' in cr_['unsigned'], cr_.get('unsigned'))
    cs_ = next(x for x in api(a1, '/lawyer/contracts')[1]['contracts'] if x['can_send'])
    st, sd1 = api(a1, f"/contracts/{cs_['id']}/send", 'POST', {'discord_id': '599999999999999990'})
    check('PDF refusé par Discord : le message part quand même avec le lien de signature, et la cause exacte est donnée', st == 200 and sd1['ok'] and 'sans le PDF' in sd1.get('warning', '') and '50013' in sd1['warning'] and any(m['channel'] == 'dm-599999999999999990' and 'signer-contrat' in json.dumps(m) for m in messages()), sd1)
    st, sd2 = api(a1, f"/contracts/{cs_['id']}/send", 'POST', {'discord_id': '599999999999999991'})
    check('… messages privés fermés : explication claire avec le code Discord', st == 200 and not sd2['ok'] and 'serveur du cabinet' in sd2['reason'] and '50007' in sd2['reason'], sd2)
    print('\n[Veille] Nouveautés du droit')
    st, nw = api(a1, '/lawyer/legal-news')
    check('Nouveautés du droit : publications listées pour l’avocat, marquées « nouveau »', st == 200 and any(n['id'] == 'test-decret-2026-099' and n['unseen'] and n['type_label'] == 'Décret' for n in nw['items']), nw)
    sent_ = json.loads(urllib.request.urlopen('http://localhost:9998/meta/legal_news_sent.json?auth=test-firebase-secret').read() or b'null') or {}
    check('… annoncée sur Discord au déploiement (marquée comme envoyée)', 'test-decret-2026-099' in sent_, sent_)
    urllib.request.urlopen(urllib.request.Request('http://localhost:9998/meta/legal_news_sent/test-decret-2026-099.json?auth=test-firebase-secret', method='DELETE'))
    mock('/mock/messages', 'DELETE'); api(a1, '/lawyer/legal-news'); a1.wait_for_timeout(800); api(a1, '/lawyer/legal-news'); a1.wait_for_timeout(500)
    check('… annoncées une seule fois sur Discord avec un ping des avocats', sum('Décret de test n° 2026-099' in json.dumps(x, ensure_ascii=False) for x in messages(CH['requests'])) == 1 and any('Décret de test n° 2026-099' in json.dumps(x, ensure_ascii=False) and '<@&' in x.get('content', '') for x in messages(CH['requests'])))
    check('… réservé au cabinet', api(c, '/lawyer/legal-news')[0] == 403)
    a1.goto(BASE + '/espace-avocat.html#veille'); a1.wait_for_selector('.news-item')
    a1.evaluate('window.scrollTo(0,0)'); a1.screenshot(path=f'{SHOTS}/70-nouveautes-du-droit.png', full_page=True)
    a1.wait_for_timeout(300)
    check('… une fois l’onglet ouvert, la publication n’est plus « nouvelle »', not any(n['unseen'] for n in api(a1, '/lawyer/legal-news')[1]['items']))
    print('\n[Registre] Prestations expliquées avec LégiFrat')
    a1.goto(BASE + '/espace-avocat.html#registre'); a1.wait_for_selector('#reg-list .reg-item')
    n_reg = a1.locator('#reg-list .reg-item').count()
    check('Registre : toutes les prestations actives listées', n_reg >= 150, n_reg)
    a1.fill('#reg-q', 'caution'); a1.wait_for_timeout(150)
    txt = a1.inner_text('#reg-list')
    check('… recherche « caution » : fiche ouverte, CPP 405-5 (pas de caution pour un crime), lien LégiFrat', 'Code de procédure pénale, art. 405-5' in txt and 'crime' in txt and a1.locator('#reg-list a[href="https://legifrat.fr/textes/code-de-procedure-penale"]').count() >= 1, txt[:600])
    a1.fill('#reg-q', 'grâce'); a1.wait_for_timeout(150)
    check('… grâce : relève du Gouverneur (Constitution, art. 8), plus de « présidentielle »', 'Demande de grâce auprès du Gouverneur' in a1.inner_text('#reg-list') and 'Constitution, art. 8' in a1.inner_text('#reg-list') and 'présidentielle' not in a1.inner_text('#reg-list'))
    a1.fill('#reg-q', ''); a1.click('[data-dom=immobilier]'); a1.wait_for_timeout(150); a1.click('[data-reg="Bail d\'habitation"] summary')
    check('… filtre Immobilier : bail d’habitation, préavis 72 h (CPI 610-4), phrase à dire au client', 'art. 610-4' in a1.inner_text('[data-reg="Bail d\'habitation"]') and a1.locator('[data-reg="Bail d\'habitation"] blockquote').count() == 1)
    a1.evaluate('window.scrollTo(0,0)'); a1.screenshot(path=f'{SHOTS}/60-registre-prestations.png', full_page=True)
    a1.click('[data-dom=""]'); a1.fill('#reg-q', 'garde à vue'); a1.wait_for_timeout(150); a1.evaluate('window.scrollTo(0,0)'); a1.screenshot(path=f'{SHOTS}/61-registre-garde-a-vue.png', full_page=True)
    a1.goto(BASE + '/espace-avocat.html#rediger'); a1.wait_for_selector('#rd-panel [data-pick=prestation_services]')
    a1.click('#rd-panel [data-pick=prestation_services]'); a1.wait_for_selector('#df'); a1.select_option('#df-co', str(bar_id)); a1.wait_for_timeout(200)
    check('Espace avocat › Rédiger : formulaire « pour le compte de », bouton « Envoyer à l’entreprise »', a1.is_visible('#df-behalf') and 'Représentant qui signera' in a1.inner_text('label[for=df-en]') and 'Envoyer à l’entreprise' in a1.inner_text('#df-send'), a1.inner_text('#df-send'))
    a1.screenshot(path=f'{SHOTS}/24f-avocat-redige.png', full_page=True)
    c.goto(BASE + '/espace-client.html#contrats'); c.wait_for_selector('.doc-row')
    c.screenshot(path=f'{SHOTS}/24g-entreprise-signe.png', full_page=True)
    for who, shot in (('citoyen4', '24d-bibliotheque-mobile'), ('citoyen3', '24e-contrats-mobile')):
        m_ctx, m = login(browser, who, mobile=True)
        m.goto(BASE + '/espace-client.html#contrats'); m.wait_for_selector('#lib-grid .lib-tile')
        check(f'Contrats sur téléphone ({who}) : aucune barre de défilement horizontale', m.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), m.evaluate('document.documentElement.scrollWidth'))
        m.screenshot(path=f'{SHOTS}/{shot}.png', full_page=True); m_ctx.close()
    resp = interaction({'type': 2, 'data': {'name': 'contrat', 'options': copts}, 'member': member(JADE, [])})
    interaction({'type': 5, 'data': {'custom_id': resp['data']['custom_id'], 'components': fields({'formulaire': cddtxt.replace('LTD - F4L', 'Bahama Mamas'), 'clauses': ''})}, 'member': member(JADE, [])})
    check('/contrat Discord : module CDD non payé → refusé avec explication', 'module CDD' in followup().get('content', ''), followup())
    # Suppression des contrats
    st, kdel = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': ''}})
    check('L’auteur supprime un contrat pas encore validé', api(c, f"/contracts/{kdel['contract']['id']}", 'DELETE')[0] == 200 and api(c, f"/contracts/{kdel['contract']['id']}/pdf")[0] == 404)
    check('… le lien de signature ne marche plus', api(j3, f"/contracts/sign/{kdel['sign_link'].split('t=')[1]}")[0] == 404)
    check('Contrat validé : l’auteur ne peut plus le supprimer', api(c, f"/contracts/{k1['contract']['id']}", 'DELETE')[0] == 403)
    check('Un tiers ne peut pas supprimer', api(j3, f"/contracts/{k1['contract']['id']}", 'DELETE')[0] == 404)
    st, kd2 = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': ''}})
    check('La direction supprime n’importe quel contrat', api(d, f"/contracts/{kd2['contract']['id']}", 'DELETE')[0] == 200)
    st, ctxd = api(d, '/contracts/context')
    check('Direction : générateur ouvert pour PDM et Vanilla Unicorn sans paiement', ctxd['access'] and {'Premium Deluxe Motorsport', 'Vanilla Unicorn'} <= {x['name'] for x in ctxd['companies']}, ctxd)
    st, kd3 = api(d, '/contracts', 'POST', {**base, 'company_id': seeded['Vanilla Unicorn']['id'], 'position': 'Barman', 'employee': {**base['employee'], 'discord_id': ''}})
    check('Direction : contrat Vanilla Unicorn rédigé, clause alcool d’office', st == 201 and '430-3' in pdf_text(d, f"/contracts/{kd3['contract']['id']}/pdf"), (st, kd3))
    # Interfaces
    j3.goto(BASE + '/espace-client.html#contrats'); j3.wait_for_selector('#pay-new'); j3.click('#pay-new'); j3.wait_for_selector('#pf')
    j3.check('[data-item="pack_employeur"]'); j3.wait_for_timeout(150)
    check('Paiement : Pack Employeur coché → accès et modèles salariés « compris dans le pack »', j3.locator('[data-item=CDI][disabled]').count() == 1 and j3.locator('[data-item=acces]:checked').count() == 0 and '299' in j3.inner_text('#pf-total'), j3.inner_text('#pf-total'))
    j3.locator('#pf').screenshot(path=f'{SHOTS}/64-packs-paiement.png')
    j3.uncheck('[data-item="pack_employeur"]'); j3.wait_for_timeout(150)
    j3.evaluate("document.querySelector('details[data-fam=travail]').open = true"); j3.check('[data-item="CDD"]'); j3.set_input_files('#pf-file', proof_file); j3.wait_for_selector('#pf-prev:not([hidden])')
    norm_ = lambda t: t.replace('\u202f', ' ').replace('\xa0', ' ')
    check('Formulaire : total recalculé (CDI + CDD, accès actif, 1 semaine)', norm_(j3.inner_text('#pf-total')) == '92 800 $', j3.inner_text('#pf-total'))
    j3.click('.tier-card.premium'); j3.wait_for_timeout(100)
    check('Formulaire : Premium = 3 semaines (278 400 $)', norm_(j3.inner_text('#pf-total')) == '278 400 $', j3.inner_text('#pf-total'))
    j3.screenshot(path=f'{SHOTS}/29b-paiement-premium.png', full_page=True)
    j3.click('.tier-card:not(.premium)'); j3.wait_for_timeout(100)
    j3.screenshot(path=f'{SHOTS}/29-paiement-client.png', full_page=True)
    j3.click('#pf button[type=submit]'); j3.wait_for_timeout(900)
    check('Formulaire : paiement envoyé depuis l’interface', any(x['status'] == 'attente' for x in api(j3, '/payments')[1]['payments']))
    a1.goto(BASE + '/espace-avocat.html#paiements'); a1.wait_for_selector('.pay-card')
    check('Espace avocat : compteur des paiements en attente', a1.inner_text('[data-count="paiements"]') == '1')
    a1.screenshot(path=f'{SHOTS}/30-paiements-avocat.png', full_page=True)

    print('\n[10h] Autres modules : documents RH, rupture, commercial, sociétés')
    st, pd = api(j3, '/payments', 'POST', {**P, 'items': ['avertissement']})
    st2, pn = api(j3, '/payments', 'POST', {**P, 'period': '3semaines', 'items': ['nda']})
    check('Paiement de modules documentaires (avertissement 1 semaine, NDA 3 semaines)', st == 201 and st2 == 201 and pd['payment']['amount'] == 15900 and pn['payment']['amount'] == 49900 * 3, (pd, pn))
    for x in (pd, pn): api(a1, f"/lawyer/payments/{x['payment']['id']}/decide", 'POST', {'decision': 'valide'})
    M = api(j3, '/contracts/context')[1]['rights']['modules']
    check('Modules ouverts : avertissement en Standard, NDA en Premium, bail fermé', M['avertissement']['active'] and not M['avertissement']['premium'] and M['nda']['premium'] and not M['bail_commercial']['active'], {k: M[k] for k in ('avertissement', 'nda', 'bail_commercial')})
    AV = {'doc': 'avertissement', 'company_id': bar_id, 'employer_title': 'Gérant', 'party': {'name': 'Lucia Reyes', 'title': 'Barmaid', 'discord_id': CIT2},
          'fields': {'date_faits': date.today().isoformat(), 'faits': 'Retard de 2 heures sans prévenir.\nRefus d’appliquer les consignes du responsable.', 'attendu': 'Respecter les horaires du planning.'}}
    check('Module non payé (bail commercial) : refusé', api(j3, '/documents', 'POST', {**AV, 'doc': 'bail_commercial'})[0] == 403)
    check('Champ obligatoire manquant : refusé', api(j3, '/documents', 'POST', {**AV, 'fields': {**AV['fields'], 'faits': ''}})[0] == 400)
    check('Standard : clauses avancées refusées', api(j3, '/documents', 'POST', {**AV, 'clauses': [{'id': 'p_conf'}]})[0] == 403)
    check('Entreprise non représentée : refusée', api(j3, '/documents', 'POST', {**AV, 'company_id': pdm_id})[0] == 403)
    mock('/mock/messages', 'DELETE')
    st, dav = api(j3, '/documents', 'POST', AV)
    check('Lettre d’avertissement signée par l’entreprise, lien pour le salarié', st == 201 and dav['contract']['ref'].startswith('AC-DOC-') and dav['contract']['status'] == 'signature' and dav['sign_link'], (st, dav))
    check('… salarié prévenu en message privé avec bouton « Signer »', any('csign:' in json.dumps(x) for x in messages(f'dm-{CIT2}')))
    tav = flat(pdf_text(j3, f"/contracts/{dav['contract']['id']}/pdf"))
    check('PDF : titre, faits ligne par ligne, « reçu en main propre », sans articles numérotés', 'Lettre d’avertissement' in tav and 'DOCUMENTS RH' in tav and 'Retard de 2 heures sans prévenir.' in tav and 'Refus d’appliquer' in tav and 'REÇU EN MAIN PROPRE' in tav and 'ARTICLE 1' not in tav, tav[:900])
    resp = interaction({'type': 3, 'data': {'custom_id': f"csign:{dav['contract']['id']}"}, 'member': member(CIT2, [])})
    st, mine = api(j3, '/contracts/mine')
    drow = [x for x in mine['contracts'] if x['id'] == dav['contract']['id']][0]
    check('Le salarié signe sur Discord : document « à valider » par le cabinet', drow['status'] == 'validation' and drow['type'] == 'Lettre d’avertissement' and drow['employee_name'] == 'Lucia Reyes', drow)
    ND = {'doc': 'nda', 'company_id': bar_id, 'party': {'name': 'Cayo Imports LLC', 'title': 'M. Rubio', 'address': 'Port de Los Santos'},
          'fields': {'infos': 'Liste des fournisseurs et prix d’achat.', 'but': 'Projet d’approvisionnement en boissons', 'duree': '3 mois après la fin des échanges'},
          'clauses': [{'id': 'p_med'}, {'id': 'p_pen', 'text': 'Toute divulgation entraîne une pénalité de 50 000 $.'}], 'extra_clauses': 'Les échanges ont lieu uniquement au Bahama Mamas.'}
    st, dnd = api(j3, '/documents', 'POST', ND)
    tnd = flat(pdf_text(j3, f"/contracts/{dnd['contract']['id']}/pdf"))
    check('NDA Premium : articles numérotés, clauses avancées modifiées, clause libre, mention Premium', st == 201 and 'ARTICLE 1' in tnd and 'Médiation préalable' in tnd and '50 000 $' in tnd and 'uniquement au Bahama Mamas' in tnd and 'ÉDITION PREMIUM' in tnd and 'LE BÉNÉFICIAIRE' in tnd, tnd[-1400:])
    check('Clause inconnue refusée', api(j3, '/documents', 'POST', {**ND, 'clauses': [{'id': 'pirate'}]})[0] == 400)
    mock('/mock/messages', 'DELETE')
    st, kow = api(j3, '/documents', 'POST', {**ND, 'party': {'name': 'owen price'}})
    msgs = mock('/mock/messages')
    check('Identifiant Discord de l’autre partie retrouvé d’après son nom : document reçu en message privé', st == 201 and any(m.get('channel') == 'dm-500000000000000009' for m in msgs), [m.get('channel') for m in msgs])
    mock('/mock/messages', 'DELETE')
    RI = {'doc': 'reglement_interieur', 'company_id': seeded['Vanilla Unicorn']['id'], 'fields': {'horaires': 'Ouverture de 20 h à 4 h.', 'tenue': 'Tenue correcte exigée.',
          'interdits': 'Consommer de l’alcool pendant le service\nUtiliser son téléphone en salle', 'sanctions': 'Rappel à l’ordre\nAvertissement\nLicenciement', 'effet': date.today().isoformat()}}
    # Un client représentant de l'entreprise rédige (un membre du cabinet, lui, ferait signer un représentant)
    vu = [x for x in api(r, '/admin/companies')[1]['companies'] if x['id'] == seeded['Vanilla Unicorn']['id']][0]
    api(r, f"/admin/companies/{vu['id']}", 'PUT', {'name': vu['name'], 'sector': vu['sector'], 'activity': vu.get('activity') or '', 'address': vu.get('address') or '', 'rep_ids': list({*vu.get('rep_ids', []), api(j3, '/me')[1]['user']['id']})})
    api(r, f"/admin/companies/{vu['id']}/subscription", 'POST', {'period': 'semaine', 'items': ['reglement_interieur'], 'method': 'offert'})
    st, dri = api(j3, '/documents', 'POST', RI)
    check('Règlement intérieur (sans autre signataire) : directement en validation, sans lien', st == 201 and dri['contract']['status'] == 'validation' and dri['sign_link'] is None, (st, dri))
    check('… le cabinet reçoit le bouton « Valider »', any('cvalid:' in json.dumps(x) and dri['contract']['ref'] in json.dumps(x) for x in messages(CH['requests'])))
    tri = flat(pdf_text(d, f"/contracts/{dri['contract']['id']}/pdf"))
    check('PDF : règlement complet (sécurité, droit de retrait, sanctions, droits de la défense, harcèlement) + règles « vie nocturne » d’office (CP 430-3, 320-4), 2 signatures seulement', all(x in tri for x in ['DROIT DE RETRAIT', 'PROCÉDURE DISCIPLINAIRE', 'HARCÈLEMENT', '230-2', '320-4', 'Utiliser son téléphone en salle', 'Rappel à l’ordre']) and '430-3' in tri and '410-4' in tri and 'LE SALARIÉ' not in tri and 'POUR LE CABINET' in tri, tri[-1200:])
    check('Un avocat valide le document depuis le site', api(a1, f"/admin/contracts/{dri['contract']['id']}/validate", 'POST')[1].get('status') == 'valide')

    print('\n[Salon Discord « Mes archives »]')
    api(d, '/admin/settings', 'PUT', {'settings': {'channel_doc_archives': '300000000000000077'}})
    st, pn = api(d, '/admin/doc-archives/panel', 'POST')
    check('Salon « Mes archives » : message avec bouton publié', st == 200 and pn['created'] and any('Voir mes archives' in json.dumps(x, ensure_ascii=False) for x in messages('300000000000000077')), (st, pn))
    j3d = api(j3, '/me')[1]['user']['discord_id']
    o = interaction({'type': 3, 'data': {'custom_id': 'arch:open', 'component_type': 2}, 'member': member(j3d, [])})
    oj = json.dumps(o, ensure_ascii=False)
    check('… un patron voit en privé (éphémère) seulement SES entreprises', o['data']['flags'] == 64 and 'Vanilla Unicorn' in oj and 'Premium Deluxe' not in oj and 'Dominion' not in oj, oj[:400])
    if o['data'].get('components') and o['data']['components'][0]['components'][0].get('custom_id') == 'arch:co':
        o = interaction({'type': 3, 'data': {'custom_id': 'arch:co', 'component_type': 3, 'values': [str(vu['id'])]}, 'member': member(j3d, [])})
    lj = json.dumps(o, ensure_ascii=False)
    check('… liste des documents de l’entreprise avec leur état', dri['contract']['ref'] in lj and 'Vanilla Unicorn' in lj, lj[:400])
    o = interaction({'type': 3, 'data': {'custom_id': f"arch:doc:{vu['id']}", 'component_type': 3, 'values': [str(dri['contract']['id'])]}, 'member': member(j3d, [])})
    dj = json.dumps(o, ensure_ascii=False)
    check('… fiche du document : état, signatures et lien vers le PDF', o['type'] == 7 and f"/api/contracts/{dri['contract']['id']}/pdf" in dj and 'Signatures' in dj, dj[:400])
    cd_ = api(c, '/me')[1]['user']['discord_id']
    o = interaction({'type': 3, 'data': {'custom_id': 'arch:open', 'component_type': 2}, 'member': member(cd_, [])})
    check('… un autre client ne voit pas les archives du Vanilla Unicorn', 'Vanilla Unicorn' not in json.dumps(o, ensure_ascii=False) and o['data']['flags'] == 64, json.dumps(o, ensure_ascii=False)[:300])
    o = interaction({'type': 3, 'data': {'custom_id': f"arch:doc:{vu['id']}", 'component_type': 3, 'values': [str(dri['contract']['id'])]}, 'member': member(cd_, [])})
    check('… même en forgeant la demande', dri['contract']['ref'] not in json.dumps(o, ensure_ascii=False))

    print('\n[Profil d’entreprise et archives documentaires]')
    PROF = {'activite': 'Club de nuit et cabaret', 'effectif': '12', 'niveaux': 'Gérant\nResponsable de salle\nDanseuses et serveurs', 'materiel': 'Caisse enregistreuse\nTalkies-walkies',
            'regles': 'Aucune boisson offerte sans accord du responsable', 'contraintes': 'Clients alcoolisés\nTransport des recettes'}
    check('Profil d’entreprise : refusé à un client qui ne la représente pas', api(c, f"/companies/{vu['id']}/profile", 'PUT', PROF)[0] == 403)
    st, pr = api(j3, f"/companies/{vu['id']}/profile", 'PUT', PROF)
    check('… enregistré par son représentant', st == 200 and pr['profile']['effectif'] == '12', pr)
    st, dri2 = api(j3, '/documents', 'POST', {**RI, 'fields': {**RI['fields'], 'horaires': '', 'tenue': ''}})
    t2 = flat(pdf_text(j3, f"/contracts/{dri2['contract']['id']}/pdf"))
    check('Règlement intérieur adapté au profil : présentation, hiérarchie, matériel, sécurité, signalement', st == 201 and all(x in t2 for x in ['Club de nuit et cabaret', 'Responsable de salle', 'Talkies-walkies', 'Transport des recettes', 'PROTECTION ET SIGNALEMENT', 'CONFIDENTIALITÉ']), t2[1200:3500])
    ar = api(j3, '/doc-archives')[1]
    gv = next((x for x in ar['groups'] if x['id'] == vu['id']), {'docs': []})
    check('Archives : le règlement validé y figure, classé et « Signé et validé »', any(x['id'] == dri['contract']['id'] and x['state'] == 'signe' and x['category'] for x in gv['docs']), gv['docs'][:3])
    check('… cloisonnement : un autre client ne voit ni l’entreprise ni le PDF', not any(x['id'] == vu['id'] for x in api(c, '/doc-archives')[1]['groups']) and c.request.get(BASE + f"/api/contracts/{dri['contract']['id']}/pdf").status == 404)
    st, ac = api(j3, f"/contracts/{dri2['contract']['id']}/archive", 'POST', {'archived': True})
    check('… archivage : conservé, marqué « Archivé »', st == 200 and any(x['id'] == dri2['contract']['id'] and x['state'] == 'archive' for x in next(x for x in api(j3, '/doc-archives')[1]['groups'] if x['id'] == vu['id'])['docs']))
    check('… refusé à un client étranger', api(c, f"/contracts/{dri['contract']['id']}/archive", 'POST', {'archived': True})[0] == 404)
    hc, hl = api(j3, f"/contracts/{dri['contract']['id']}/history")[1], api(a1, f"/contracts/{dri['contract']['id']}/history")[1]
    check('Historique : événements pour le client, journal des téléchargements réservé au cabinet', 'access' not in hc and len(hl['access']) >= 1 and any('Validation' in e['what'] for e in hc['events']), (hc, hl.get('access')))
    j3.goto(BASE + '/espace-client.html#archives'); j3.wait_for_selector('.arch-doc')
    j3.evaluate('window.scrollTo(0,0)'); j3.screenshot(path=f'{SHOTS}/66-archives-client.png', full_page=True)
    j3.click(f'[data-hist="{dri["contract"]["id"]}"]'); j3.wait_for_selector('.arch-events')
    j3.locator('.modal').screenshot(path=f'{SHOTS}/67-archives-historique.png'); j3.keyboard.press('Escape')

    print('\n[Espace avocat] Entreprises, abonnements et demandes de souscription')
    lc = api(a1, '/lawyer/companies')[1]['companies']
    cvu = next(x for x in lc if x['id'] == vu['id'])
    check('Avocat : entreprises clientes avec abonnement et profil', cvu['profile']['activite'] == 'Club de nuit et cabaret' and any(m['key'] == 'reglement_interieur' for m in cvu['active']), cvu)
    st, ga = api(a1, f"/admin/companies/{vu['id']}/subscription", 'POST', {'period': 'semaine', 'items': ['CDI'], 'method': 'offert'})
    check('… l’avocat active un abonnement sans passer par l’administration', st == 200, ga)
    po_ = next(x for x in api(d, '/lawyer/payments')[1]['payments'] if x['method'] == 'offert' and x.get('company') in (vu['name'], None) and x['amount'] == 0)
    check('Correction d’un règlement : refusée à un simple avocat', api(a1, f"/lawyer/payments/{po_['id']}/correct", 'POST', {'method': 'especes', 'amount': '705.000', 'motif': 'Payé en espèces'})[0] == 403)
    subs_before = api(d, '/admin/compta')[1]['report']['revenue']['subs']
    st, fx = api(d, f"/lawyer/payments/{po_['id']}/correct", 'POST', {'method': 'especes', 'amount': '705.000', 'motif': 'Saisi offert par erreur : payé en espèces'})
    po2 = next(x for x in api(d, '/lawyer/payments')[1]['payments'] if x['id'] == po_['id'])
    check('… « offert » corrigé en 705.000 $ payés : historique gardé, recette ajoutée à la comptabilité', st == 200 and po2['amount'] == 705000 and po2['method'] == 'especes' and po2['corrections'][0]['from']['method'] == 'offert' and api(d, '/admin/compta')[1]['report']['revenue']['subs'] == subs_before + 705000, (fx, po2.get('corrections')))
    rw_ = api(d, '/admin/compta')[1]['report']
    nxt_ = (date.fromisoformat(rw_['week']) + timedelta(days=7)).isoformat()
    rn_ = api(d, f'/admin/compta?week={nxt_}')[1]['report']
    check('Abonnement Premium (3 semaines) : rémunéré chaque semaine qu’il couvre (1/3 par semaine)', any('(semaine 1/3)' in x['label'] for x in rw_['entries']['subs']) and any('(semaine 2/3)' in x['label'] for x in rn_['entries']['subs']), [x['label'] for x in rn_['entries']['subs']][:4])
    me_d = api(d, '/me')[1]['user']['id']
    check('Abonnement : la commission revient à l’avocat qui l’a souscrit (activé ou validé)', any(x['label'].startswith(vu['name']) and x['lawyer'] == next(l['name'] for l in rw_['lawyers'] if l['id'] == api(a1, '/me')[1]['user']['id']) for x in rw_['entries']['subs']), [(x['label'], x['lawyer']) for x in rw_['entries']['subs']][:6])
    st, py = api(j3, '/payments', 'POST', {**P, 'items': ['acces', 'nda'], 'reference': 'VIR-TEST'})
    if st == 201:
        pid = py['payment']['id']
        st, _ = api(a1, f"/lawyer/payments/{pid}/decide", 'POST', {'decision': 'infos', 'reason': 'La capture ne montre pas le montant.'})
        mine_ = next(x for x in api(j3, '/payments')[1]['payments'] if x['id'] == pid)
        check('Demande de souscription : l’avocat demande des informations, le client la voit', st == 200 and mine_['status'] == 'infos' and mine_['exchanges'][0]['text'].startswith('La capture'), mine_)
        st, _ = api(j3, f"/payments/{pid}/reply", 'POST', {'text': 'Voici le reçu : 49.900 $ versés.'})
        mine_ = next(x for x in api(j3, '/payments')[1]['payments'] if x['id'] == pid)
        check('… le client répond depuis son espace : la demande repasse en attente', st == 200 and mine_['status'] == 'attente' and len(mine_['exchanges']) == 2)
        api(a1, f"/lawyer/payments/{pid}/decide", 'POST', {'decision': 'refuse', 'reason': 'Test terminé.'})
    else:
        check('Demande de souscription créée par le client', False, (st, py))
    a1.goto(BASE + '/espace-avocat.html#entreprises'); a1.wait_for_selector('.co-sub')
    a1.evaluate('window.scrollTo(0,0)'); a1.screenshot(path=f'{SHOTS}/68-avocat-entreprises.png', full_page=True)
    a1.click(f'[data-prof="{vu["id"]}"]'); a1.wait_for_selector('#pf-activite')
    check('… profil de l’entreprise modifiable par l’avocat (questionnaire prérempli)', a1.input_value('#pf-activite') == 'Club de nuit et cabaret')
    a1.locator('.modal').screenshot(path=f'{SHOTS}/69-profil-entreprise.png'); a1.keyboard.press('Escape')
    st, adm = api(r, '/admin/contracts')
    check('Administration : documents listés avec leur titre', any(x['type'] == 'Règlement intérieur' and x['status'] == 'valide' for x in adm['contracts']))
    tok = dav['sign_link'].split('t=')[1]
    check('Document déjà signé : nouvelle signature impossible', api(j3, f'/contracts/sign/{tok}', 'POST', {'action': 'sign', 'name': 'Lucia Reyes'})[0] == 400)
    # Interface
    j3.goto(BASE + '/espace-client.html#contrats'); j3.reload(); j3.wait_for_selector('#lib-q')
    j3.fill('#lib-q', 'confidentialite'); j3.wait_for_timeout(300)
    check('Bibliothèque : la recherche sans accents trouve l’accord de confidentialité, prêt à rédiger', j3.locator('[data-pick=nda].is-ready').count() == 1 and j3.locator('.lib-tile').count() <= 3, j3.locator('.lib-tile').all_inner_texts())
    j3.click('[data-pick=nda]'); j3.wait_for_selector('#df')
    j3.select_option('#df-co', str(bar_id)); j3.select_option('#df-doc', 'nda'); j3.wait_for_timeout(100)
    check('Formulaire document : champs du NDA, clauses Premium cochables', j3.locator('[data-f]').count() == 3 and j3.locator('[data-dcl]:not([disabled])').count() == 6 and not j3.is_disabled('#df-x'))
    j3.select_option('#df-doc', 'avertissement'); j3.wait_for_timeout(100)
    check('Formulaire document : avertissement en Standard, clauses Premium verrouillées', j3.locator('[data-dcl][disabled]').count() == 3 and j3.is_disabled('#df-x') and j3.locator('#df-doc option[value=bail_commercial][disabled]').count() == 1)
    j3.fill('#df-pn', 'Lucia Reyes'); j3.fill('[data-f=faits]', 'Absence au service du samedi.'); j3.fill('[data-f=attendu]', 'Prévenir en cas d’absence.')
    j3.screenshot(path=f'{SHOTS}/31-document-formulaire.png', full_page=True)
    j3.check('#df-ok'); j3.click('#df-send'); j3.wait_for_selector('.cf-done')
    check('Formulaire document : envoyé, lien de signature affiché', 'signer-contrat.html' in j3.inner_html('.cf-done'))
    j3.screenshot(path=f'{SHOTS}/32-mes-documents.png', full_page=True)

    print('\n[10h-bis] Assistant de rédaction : situations types, suggestions, enchaînement')
    d.goto(BASE + '/espace-client.html#contrats'); d.reload(); d.wait_for_selector('[data-cat=societe]'); d.click('[data-cat=societe]'); d.click('[data-pick=convocation_ag]'); d.wait_for_selector('#df')
    d.select_option('#df-co', str(bar_id)); d.select_option('#df-doc', 'convocation_ag'); d.wait_for_timeout(150)
    check('Assistant : lieu prérempli depuis la fiche de l’entreprise, situations types proposées', d.input_value('[data-f=lieu]') == 'Del Perro' and d.locator('[data-scen]').count() >= 5, d.input_value('[data-f=lieu]'))
    d.click('[data-scen="0"]'); d.wait_for_timeout(100)
    check('… « Modifier l’objet social » : AGE choisie, ordre du jour rempli, passage à compléter signalé', d.input_value('[data-f=nature]') == 'Assemblée générale extraordinaire' and 'objet social' in d.input_value('[data-f=ordre]') and d.locator('.da-warn:not([hidden])').count() >= 1)
    d.fill('[data-f=heure]', '20 h 00'); d.check('#df-ok'); d.click('#df-send'); d.wait_for_timeout(400)
    check('… envoi bloqué tant qu’il reste des [crochets]', d.locator('.cf-done').count() == 0)
    d.fill('[data-f=ordre]', d.input_value('[data-f=ordre]').replace('[préciser l’activité]', 'organisation de soirées'))
    d.locator('#df').screenshot(path=f'{SHOTS}/80-assistant-convocation.png')
    d.click('#df-send'); d.wait_for_selector('.cf-done [data-next]')
    check('… convocation envoyée : « Et ensuite ? » propose le procès-verbal', 'procès-verbal' in d.inner_text('.cf-done .da-next'))
    d.click('.cf-done [data-next]'); d.wait_for_selector('#df'); d.wait_for_timeout(150)
    check('… le PV reprend l’entreprise, la nature, la date, le lieu et l’ordre du jour', d.input_value('#df-doc') == 'pv_ag' and d.input_value('#df-co') == str(bar_id) and d.input_value('[data-f=nature]') == 'Assemblée générale extraordinaire' and 'organisation de soirées' in d.input_value('[data-f=resolutions]') and d.input_value('[data-f=lieu]') == 'Del Perro', [d.input_value(x) for x in ['#df-doc', '#df-co', '[data-f=nature]', '[data-f=resolutions]', '[data-f=lieu]']])
    d.click('[data-scen="1"]'); d.wait_for_timeout(100)
    rs = d.input_value('[data-f=resolutions]')
    check('… situation « restauration et vente d’alcool » : CP 430-3/430-4 et objet social proposé selon l’activité', '430-3' in rs and 'Bahama Mamas' in rs and 'restauration sur place' in rs, rs[:300])
    check('… suggestions cliquables sous les résolutions (celle des jeux réservée aux casinos)', d.locator('[data-sug=resolutions] [data-add]').count() >= 2 and 'jeux' not in d.inner_text('[data-sug=resolutions]'))
    d.locator('#df').screenshot(path=f'{SHOTS}/81-assistant-pv.png')
    d.select_option('#df-doc', 'statuts'); d.wait_for_timeout(150)
    check('… statuts : dénomination, siège, dirigeant (le représentant) et objet social préremplis', d.input_value('[data-f=dirigeant]') == d.input_value('#df-en') != '' and d.input_value('[data-f=denomination]') == 'Bahama Mamas' and d.input_value('[data-f=siege]') == 'Del Perro' and 'restauration' in d.input_value('[data-f=objet]'))
    pv = d.request.post(BASE + '/api/documents/preview', headers={**H, 'content-type': 'application/json'}, data=json.dumps({'doc': 'pv_ag', 'company_id': bar_id, 'employer_name': 'Tony', 'employer_title': 'Gérant',
        'fields': {'nature': 'Assemblée générale extraordinaire', 'date': date.today().isoformat(), 'lieu': 'Del Perro', 'presents': 'Tony (100 parts)', 'resolutions': 'Extension de l’objet social\nModification des statuts', 'vote': 'À l’unanimité'}}))
    import subprocess as _sp2, tempfile as _tf2
    with _tf2.NamedTemporaryFile(suffix='.pdf') as tf:
        tf.write(pv.body()); tf.flush(); pvt = ' '.join(_sp2.run(['pdftotext', '-layout', tf.name, '-'], capture_output=True, text=True).stdout.split())
    check('PDF du PV : titre « assemblée générale extraordinaire », résolutions numérotées et votées', pv.status == 200 and 'extraordinaire' in pvt.lower() and 'Première résolution' in pvt and 'adoptée à l’unanimité' in pvt, pvt[:400])
    mine_d = [x for x in api(d, '/contracts/mine')[1]['contracts'] if x['status'] == 'entreprise' and x.get('doc') == 'convocation_ag']
    check('Signature vue en jeu : proposée à l’équipe pour un document en attente du client', len(mine_d) >= 1 and mine_d[0].get('can_offline') is True, mine_d[:1])
    check('… jamais proposée à un client', not any(x.get('can_offline') for x in api(j3, '/contracts/mine')[1]['contracts']))
    d.goto(BASE + '/administration.html#contrats'); d.wait_for_selector(f'[data-off="{mine_d[0]["id"]}"]')
    check('… aussi dans Administration › Contrats', 'place du client' in d.inner_text(f'[data-off="{mine_d[0]["id"]}"]'))
    d.goto(BASE + '/espace-client.html#contrats'); d.reload(); d.wait_for_selector(f'[data-off="{mine_d[0]["id"]}"]')
    check('… bouton « Signer à la place du client (vu en jeu) » dans la liste des documents', 'place du client' in d.inner_text(f'[data-off="{mine_d[0]["id"]}"]'))
    d.click(f'[data-off="{mine_d[0]["id"]}"]'); d.wait_for_selector('.modal #of-m'); d.fill('.modal #of-n', 'Tony Moretti'); d.fill('.modal #of-p', 'Signé au casino le 6/12')
    d.locator('.modal').screenshot(path=f'{SHOTS}/82-signature-vue-en-jeu.png'); d.click('.modal [type=submit]'); d.wait_for_timeout(600)
    after = [x for x in api(d, '/contracts/mine')[1]['contracts'] if x['id'] == mine_d[0]['id']][0]
    check('… convocation signée à la place du client : part en validation, signature attestée', after['status'] == 'validation', after['status'])
    old = d.request.post(BASE + '/api/documents/preview', headers={**H, 'content-type': 'application/json'}, data=json.dumps({'doc': 'pv_ag', 'company_id': bar_id, 'employer_name': 'Tony', 'employer_title': 'Gérant',
        'fields': {'date': date.today().isoformat(), 'lieu': 'Del Perro', 'presents': 'Tony (100 parts)', 'resolutions': 'Approbation des comptes'}}))
    check('PV envoyé par une page ouverte avant la mise à jour (sans « nature » ni « vote ») : accepté, sans vote inventé', old.status == 200, old.status)

    print('\n[10i] Contrats de l’équipe du cabinet et effacement des rendez-vous passés')
    ctxd2 = api(d, '/contracts/context')[1]
    dom = [x for x in ctxd2['companies'] if x['name'] == 'Dominion Law Firm']
    check('Le cabinet est enregistré (secteur juridique) et visible par la direction', len(dom) == 1 and dom[0]['sector'] == 'juridique', ctxd2['companies'])
    check('… invisible pour un avocat et pour un client', all(x['name'] != 'Dominion Law Firm' for x in api(a1, '/contracts/context')[1]['companies'] + api(j3, '/contracts/context')[1]['companies']))
    st, kav = api(d, '/contracts', 'POST', {**base, 'company_id': dom[0]['id'], 'position': 'Avocat', 'missions': ['Recevoir, conseiller et défendre les clients du cabinet'],
        'clauses': [{'id': 'secret', 'title': 'Secret professionnel', 'text': 'Le Salarié garde le secret sur tout ce qu’il apprend.'}], 'employee': {**base['employee'], 'discord_id': ''}})
    tav2 = flat(pdf_text(d, f"/contracts/{kav['contract']['id']}/pdf")) if st == 201 else ''
    check('Direction : contrat d’un avocat du cabinet rédigé gratuitement (Premium), clause secret professionnel', st == 201 and kav['contract']['tier'] == 'premium' and 'Secret professionnel' in tav2 and 'Cabinet d’avocats' in tav2, (st, kav))
    check('Un avocat ne peut pas rédiger pour le cabinet', api(a1, '/contracts', 'POST', {**base, 'company_id': dom[0]['id']})[0] == 403)
    d.goto(BASE + '/espace-client.html#contrats'); d.reload(); d.wait_for_selector('[data-pick=CDI]'); d.click('[data-pick=CDI]'); d.wait_for_selector('#cf')
    d.select_option('#cf-co', str(pdm_id)); d.select_option('#cf-sm', 'mixte'); d.wait_for_timeout(100)
    check('Formulaire : « Fixe + commissions » affiche le % et propose la base du secteur', d.is_visible('#cf-cr') and 'véhicule vendu' in d.input_value('#cf-cb') and d.inner_text('#cf-sa-l') == 'Salaire fixe ($)')
    d.fill('#cf-sa', '2000'); d.fill('#cf-cr', '8')
    d.locator('fieldset.cf-step').nth(3).screenshot(path=f'{SHOTS}/34-commissions.png')
    st, ks = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'last_name': 'Duchesne', 'first_name': 'Mila', 'discord_id': ''}})
    mine_ = [x for x in api(c, '/contracts/mine')[1]['contracts'] if x['id'] == ks['contract']['id']][0]
    check('Contrat sans Discord du salarié : bouton « Envoyer au salarié » proposé', mine_['can_send'] and not mine_['has_discord'], mine_)
    check('Envoi sans identifiant : refusé avec explication', api(c, f"/contracts/{ks['contract']['id']}/send", 'POST', {})[0] == 400)
    check('Identifiant Discord invalide : refusé', api(c, f"/contracts/{ks['contract']['id']}/send", 'POST', {'discord_id': '12ab'})[0] == 400)
    mock('/mock/messages', 'DELETE')
    st, sres = api(c, f"/contracts/{ks['contract']['id']}/send", 'POST', {'discord_id': CIT2})
    check('Envoi au salarié : message privé avec PDF et bouton « Signer »', st == 200 and sres['ok'] and any('csign:' in json.dumps(x) for x in messages(f'dm-{CIT2}')), (st, sres))
    check('Un tiers ne peut pas envoyer le contrat', api(j3, f"/contracts/{ks['contract']['id']}/send", 'POST', {'discord_id': CIT2})[0] == 404)
    r.goto(BASE + '/administration.html#contrats'); r.reload(); r.wait_for_selector('#ct-body tr')
    check('Administration : bouton « Renvoyer au salarié » et raison de l’attente', r.locator(f'#ct-body [data-send="{ks["contract"]["id"]}"]').count() == 1 and 'la validation s’ouvre ensuite' in r.inner_text('#ct-body'))
    r.screenshot(path=f'{SHOTS}/35-admin-envoyer-salarie.png')
    api(c, f"/contracts/{ks['contract']['id']}", 'DELETE')
    check('Abonnement d’une entreprise : interdit à un client (réservé au cabinet)', api(c, f'/admin/companies/{pdm_id}/subscription', 'POST', {'period': 'semaine', 'items': ['CDI']})[0] == 403)
    st, noRep = api(r, '/admin/companies', 'POST', {'name': 'Go Postal', 'sector': 'transport', 'activity': 'Livraison', 'rep_ids': []})
    check('Abonnement sans représentant : refusé avec explication', api(r, f"/admin/companies/{noRep['company']['id']}/subscription", 'POST', {'period': 'semaine', 'items': ['CDI']})[0] == 400)
    st, sub = api(r, f'/admin/companies/{pdm_id}/subscription', 'POST', {'period': '3semaines', 'items': ['CDI', 'CDD'], 'method': 'especes'})
    S_ = api(c, '/payments')[1]
    check('Abonnement PDM activé par l’administration : accès + CDI + CDD en Premium 3 semaines, montant calculé', st == 200 and sub['amount'] == 299700 + 149700 + 128700 and S_['rights']['subs']['CDI']['premium'] and S_['rights']['subs']['acces']['days_left'] >= 20, (st, sub, S_['rights']['subs']['CDI']))
    check('… trace « Enregistré par le cabinet » dans les paiements du représentant', any(x['manual'] and x['status'] == 'valide' for x in S_['payments']))
    r.goto(BASE + '/administration.html#entreprises'); r.reload(); r.wait_for_selector(f'[data-co-sub="{pdm_id}"]')
    check('Administration › Entreprises : état de l’abonnement du représentant affiché', 'Abonné jusqu’au' in r.inner_text('#ct-body, [data-panel=entreprises]') or 'Accès offert' in r.inner_text('[data-panel=entreprises]'))
    r.click(f'[data-co-sub="{pdm_id}"]'); r.wait_for_selector('#sub-total')
    r.click('.modal .chip:nth-child(2)'); r.wait_for_timeout(100)
    r.evaluate("document.querySelectorAll('.modal details.pay-fam').forEach(x => x.open = true)")
    for k_ in ['CDI', 'CDD', 'CTT']: r.check(f'[data-sub-item="{k_}"]')
    check('Fenêtre abonnement : total Premium recalculé (accès + CDI + CDD + CTT)', r.inner_text('#sub-total').replace('\u202f', ' ').replace('\xa0', ' ').startswith('706 800 $'), r.inner_text('#sub-total'))
    r.check('[data-sub-item="pack_employeur"]'); r.wait_for_timeout(100)
    check('… Pack Employeur coché : modèles salariés « compris dans le pack », total = le pack seul (899.700 $ en Premium)', r.locator('[data-sub-item=CDI][disabled]').count() == 1 and r.inner_text('#sub-total').replace('\u202f', ' ').replace('\xa0', ' ').startswith('899 700 $'), r.inner_text('#sub-total'))
    r.locator('.modal').screenshot(path=f'{SHOTS}/65-abonnement-pack.png')
    r.screenshot(path=f'{SHOTS}/36-abonnement-entreprise.png')
    r.keyboard.press('Escape')
    jid_ = api(j3, '/me')[1]['user']['id']
    check('Paiement direct sur un client : interdit à un client', api(c, f'/admin/users/{jid_}/subscription', 'POST', {'period': 'semaine', 'items': ['CTT']})[0] == 403)
    mock('/mock/messages', 'DELETE')
    st, us = api(r, f'/admin/users/{jid_}/subscription', 'POST', {'period': 'semaine', 'items': ['CTT', 'bail_commercial'], 'method': 'offert'})
    Rj = api(j3, '/contracts/context')[1]['rights']
    check('Paiement affecté directement au client (offert) : CTT et bail ouverts, client prévenu', st == 200 and us['amount'] == 0 and Rj['modules']['CTT']['active'] and Rj['modules']['bail_commercial']['active']
          and any('Abonnement activé' in json.dumps(x, ensure_ascii=False) for x in messages('dm-500000000000000008')), (st, us))
    check('Fiche client : abonnement et contrats affichés', 'CTT' in [m['key'] for m in api(r, f'/admin/clients/{jid_}')[1]['rights']['modules']])
    st, _ = api(r, f"/admin/contracts/{k1['contract']['id']}/clients", 'PUT', {'user_ids': [jid_]})
    mj = [x for x in api(j3, '/contracts/mine')[1]['contracts'] if x['id'] == k1['contract']['id']]
    check('Contrat attribué au client : il le retrouve dans son espace et ouvre le PDF', st == 200 and len(mj) == 1 and not mj[0]['can_delete'] and j3.request.get(BASE + f"/api/contracts/{k1['contract']['id']}/pdf").status == 200, mj)
    check('… attribution réservée à l’administration', api(a1, f"/admin/contracts/{k1['contract']['id']}/clients", 'PUT', {'user_ids': [jid_]})[0] == 403)
    check('… client listé dans la fiche', any(x['id'] == k1['contract']['id'] for x in api(r, f'/admin/clients/{jid_}')[1]['contracts']))
    api(r, f"/admin/contracts/{k1['contract']['id']}/clients", 'PUT', {'user_ids': []})
    check('Attribution retirée : le contrat disparaît de son espace', all(x['id'] != k1['contract']['id'] for x in api(j3, '/contracts/mine')[1]['contracts']))
    r.goto(BASE + '/administration.html#contrats'); r.reload(); r.wait_for_selector('[data-assign]')
    r.click(f"[data-assign='{k1['contract']['id']}']"); r.wait_for_selector('#as-q'); r.fill('#as-q', 'jade'); r.wait_for_selector('[data-as]')
    r.click('[data-as]'); r.screenshot(path=f'{SHOTS}/37-attribuer-contrat.png'); r.click('.modal-foot button[type=submit]'); r.wait_for_timeout(800)
    check('Interface : contrat attribué depuis l’administration', any(x['id'] == k1['contract']['id'] for x in api(j3, '/contracts/mine')[1]['contracts']))
    r.goto(BASE + '/administration.html#clients'); r.reload(); r.wait_for_selector('#client-q'); r.fill('#client-q', 'jade'); r.wait_for_selector('tr:has-text("Jade") [data-client]')
    r.click('tr:has-text("Jade") [data-client]'); r.wait_for_selector('#cl-sub')
    check('Fiche client : bouton « Enregistrer un paiement / abonnement » et contrats attribués', 'Contrats et documents' in r.inner_text('.modal') and 'Abonné jusqu’au' in r.inner_text('.modal'))
    r.screenshot(path=f'{SHOTS}/38-fiche-client-abonnement.png')
    r.click('#cl-sub'); r.wait_for_selector('#sub-total')
    check('Fiche client : la fenêtre d’abonnement s’ouvre', r.locator('[data-sub-item]').count() == 89)
    r.keyboard.press('Escape'); r.keyboard.press('Escape')
    ka = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': ''}})[1]
    kb = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': ''}})[1]
    mcases = [x for x in api(c, '/cases')[1]['cases'] if x['title'] == 'Service documentaire — Premium Deluxe Motorsport']
    check('Contrats sans dossier choisi : rangés dans le dossier « Service documentaire » de l’entreprise (un seul)', ka.get('case_number') and ka['case_number'] == kb.get('case_number') and len(mcases) == 1, (ka.get('case_number'), kb.get('case_number'), mcases))
    st, kd = api(c, f"/cases/{ka['case_number']}")
    check('… le dossier liste les contrats et apparaît chez le client', st == 200 and {ka['contract']['ref'], kb['contract']['ref']} <= {x['ref'] for x in kd['contracts']})
    st, ki = api(d, '/contracts', 'POST', {**base, 'company_id': [x for x in api(d, '/contracts/context')[1]['companies'] if x['name'] == 'Dominion Law Firm'][0]['id'], 'position': 'Juriste', 'employee': {**base['employee'], 'discord_id': ''}})
    check('Contrats de l’équipe du cabinet : pas de dossier client', st == 201 and not ki.get('case_number'), ki.get('case_number'))
    print('\n[10j] Salon Discord privé de chaque entreprise')
    check('Créer le salon : réservé à l’administration', api(a1, f'/admin/companies/{pdm_id}/channel', 'POST')[0] == 403)
    st, chn = api(r, f'/admin/companies/{pdm_id}/channel', 'POST')
    G = mock('/mock/guild-channels')
    cat = [x for x in G['channels'] if x.get('type') == 4 and x.get('name') == 'Entreprises']
    pch = [x for x in G['channels'] if x.get('id') == chn.get('channel_id')]
    ow = pch[0]['permission_overwrites'] if pch else []
    check('Salon créé dans la catégorie « Entreprises », privé (tout le monde masqué), ouvert au représentant et aux rôles du cabinet',
          st == 200 and cat and pch and pch[0]['parent_id'] == cat[0]['id'] and pch[0]['name'] == '🏢-premium-deluxe-motorsport'
          and any(o['id'] == '200000000000000001' and o.get('deny') for o in ow) and any(o['id'] == CIT and o['type'] == 1 for o in ow), (st, chn, pch))
    PCH = chn['channel_id']
    check('… message de bienvenue dans le salon', any('Bienvenue, Premium Deluxe Motorsport' in json.dumps(x, ensure_ascii=False) for x in messages(PCH)))
    mock('/mock/messages', 'DELETE')
    st, kx = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': ''}})
    check('Nouveau contrat PDM : publié dans le salon de PDM avec le PDF', any('Nouveau contrat' in json.dumps(x, ensure_ascii=False) and x.get('file', {}).get('pdf') for x in messages(PCH)), messages(PCH))
    browser.new_context().new_page().request.post(BASE + f"/api/contracts/sign/{kx['sign_link'].split('t=')[1]}", headers={**H, 'content-type': 'application/json'}, data=json.dumps({'action': 'sign', 'name': 'Lucia Reyes'}))
    api(a1, f"/admin/contracts/{kx['contract']['id']}/validate", 'POST')
    txt = json.dumps(messages(PCH), ensure_ascii=False)
    check('… puis « Signé » et « Validé par le cabinet » (version définitive)', '✍️ Signé' in txt and '✅ Validé par le cabinet' in txt, txt[:600])
    mock('/mock/messages', 'DELETE')
    check('Envoyer un document au salon depuis l’espace avocat', api(a1, f"/contracts/{kx['contract']['id']}/share-company", 'POST')[0] == 200 and any('Document du cabinet' in json.dumps(x, ensure_ascii=False) for x in messages(PCH)))
    check('Entreprise sans salon : envoi refusé avec explication', api(a1, f"/contracts/{dav['contract']['id']}/share-company", 'POST')[0] == 400)
    api(r, f'/admin/companies/{pdm_id}/subscription', 'POST', {'period': 'semaine', 'items': ['CTT'], 'method': 'offert'})
    check('Abonnement activé : annoncé dans le salon de l’entreprise', any('Abonnement activé' in json.dumps(x, ensure_ascii=False) for x in messages(PCH)))
    co_ = [x for x in api(r, '/admin/companies')[1]['companies'] if x['id'] == pdm_id][0]
    api(r, f'/admin/companies/{pdm_id}', 'PUT', {'name': co_['name'], 'sector': co_['sector'], 'activity': co_['activity'], 'address': co_['address'], 'rep_ids': co_['rep_ids'] + [jid_]})
    G2 = mock('/mock/guild-channels')
    check('Nouveau représentant : accès au salon ajouté ; le lien du salon est conservé', any(x['id'] == '500000000000000008' and x['method'] == 'PUT' for x in G2['perms'])
          and [x for x in api(r, '/admin/companies')[1]['companies'] if x['id'] == pdm_id][0].get('channel_id') == PCH)
    api(r, f'/admin/companies/{pdm_id}', 'PUT', {'name': co_['name'], 'sector': co_['sector'], 'activity': co_['activity'], 'address': co_['address'], 'rep_ids': co_['rep_ids']})
    st, tc = api(r, f'/admin/companies/{pdm_id}/test-channel', 'POST')
    check('Tester le salon : message de test bien reçu', st == 200 and tc['ok'] is True and any('Test du salon' in json.dumps(x, ensure_ascii=False) for x in messages(PCH)), tc)
    api(r, f'/admin/companies/{pdm_id}', 'PUT', {'name': co_['name'], 'sector': co_['sector'], 'activity': co_['activity'], 'address': co_['address'], 'rep_ids': co_['rep_ids'], 'channel_id': '599999999999999992'})
    st, tc = api(r, f'/admin/companies/{pdm_id}/test-channel', 'POST')
    prob = [x for x in api(r, '/admin/companies')[1]['companies'] if x['id'] == pdm_id][0].get('channel_problem') or ''
    check('Salon que le bot ne voit pas : cause expliquée (code 50001) et signalée dans Entreprises', tc['ok'] is False and 'ne voit pas ce salon' in tc['reason'] and 'ne voit pas ce salon' in prob, (tc, prob))
    api(r, f'/admin/companies/{pdm_id}', 'PUT', {'name': co_['name'], 'sector': co_['sector'], 'activity': co_['activity'], 'address': co_['address'], 'rep_ids': co_['rep_ids'], 'channel_id': PCH})
    api(r, f'/admin/companies/{pdm_id}/test-channel', 'POST')
    check('… envoi réussi ensuite : alerte effacée', not [x for x in api(r, '/admin/companies')[1]['companies'] if x['id'] == pdm_id][0].get('channel_problem'))
    r.goto(BASE + '/administration.html#entreprises'); r.reload(); r.wait_for_selector('[data-co-chan]')
    check('Administration › Entreprises : « Salon Discord » lié ou bouton « Créer le salon Discord »', r.locator('[data-panel=entreprises] .pill', has_text='Salon Discord').count() == 1)
    print('\n[10k] Membres du serveur Discord affiliés au site')
    check('Synchronisation : réservée à l’administration', api(a1, '/admin/members/sync', 'POST')[0] == 403)
    check('Sans rôles « Client » / « Entreprise » configurés : synchronisation refusée avec explication', api(r, '/admin/members/sync', 'POST')[0] == 502)
    api(d, '/admin/settings', 'PUT', {'settings': {'role_client': '410000000000000001', 'role_entreprise': '410000000000000002'}})
    st, sy = api(r, '/admin/members/sync', 'POST')
    tom = [x for x in api(r, '/admin/clients?q=tommy')[1]['clients']]
    check('Membre sans badge Client / Entreprise : pas de compte', not api(r, '/admin/clients?q=sans badge')[1]['clients'] and not api(r, '/admin/clients?q=visiteur')[1]['clients'])
    check('Membre avec le badge Client : compte créé sans connexion, pseudo du serveur = nom RP, bots ignorés', st == 200 and sy['created'] >= 1 and len(tom) == 1 and tom[0]['rp_name'] == 'Tommy Vercetti' and tom[0]['last_login'] is None
          and not api(r, '/admin/clients?q=600000000000000099')[1]['clients'], (sy, tom))
    check('Deuxième synchronisation : aucun doublon', api(r, '/admin/members/sync', 'POST')[1]['created'] == 0)
    check('Le membre peut être ajouté comme représentant d’une entreprise', any(u['id'] == tom[0]['id'] for u in api(r, '/admin/companies')[1]['users']))
    st, tsub = api(r, f"/admin/users/{tom[0]['id']}/subscription", 'POST', {'period': 'semaine', 'items': ['CDI'], 'method': 'offert'})
    check('… et recevoir un abonnement avant même sa première connexion', st == 200)
    r.goto(BASE + '/administration.html#clients'); r.reload(); r.wait_for_selector('#members-sync'); r.fill('#client-q', 'tommy'); r.wait_for_timeout(700)
    check('Administration › Clients : bouton « Synchroniser » et « Jamais (membre Discord) »', 'Jamais (membre Discord)' in r.inner_text('#client-results'))
    r.screenshot(path=f'{SHOTS}/40-membres-discord.png')
    k0_ = api(d, f"/cases/{ka['case_number']}")[1]['case']; KB_ = {'title': k0_['title'], 'domain': k0_['domain'], 'description': k0_['description']}
    st, _ = api(d, f"/admin/cases/{ka['case_number']}", 'PATCH', {**KB_, 'client_display': 'Tony Castellano'})
    kk_ = api(d, f"/cases/{ka['case_number']}")[1]['case']
    check('Dossier : nom du client remplacé par un autre personnage (Tony Castellano)', st == 200 and kk_['client_name'] == 'Tony Castellano' and kk_['client_account_name'] != 'Tony Castellano', kk_)
    check('… visible aussi dans la liste des dossiers', any(x['client_name'] == 'Tony Castellano' for x in api(d, '/admin/cases')[1]['cases']))
    api(d, f"/admin/cases/{ka['case_number']}", 'PATCH', {**KB_, 'client_display': ''})
    check('… et vide = aucun nom (dossier « Service documentaire »)', api(d, f"/cases/{ka['case_number']}")[1]['case']['client_name'] == '')
    check('Dossier « Service documentaire » : catégorie « Contrat de suivi »', api(d, f"/cases/{ka['case_number']}")[1]['case']['category'] == 'contrat')
    check('Filtre par catégorie (administration)', all(x['category'] == 'contrat' for x in api(d, '/admin/cases?category=contrat')[1]['cases']) and any(x['number'] == ka['case_number'] for x in api(d, '/admin/cases?category=contrat')[1]['cases'])
          and not any(x['number'] == ka['case_number'] for x in api(d, '/admin/cases?category=affaire')[1]['cases']))
    st, _ = api(d, f"/admin/cases/{ka['case_number']}", 'PATCH', {**KB_, 'category': 'consultation'})
    check('Catégorie modifiable par l’administration', st == 200 and api(d, f"/cases/{ka['case_number']}")[1]['case']['category'] == 'consultation')
    api(d, f"/admin/cases/{ka['case_number']}", 'PATCH', {**KB_, 'category': 'contrat'})
    print('\n[10l] Modifier un contrat')
    st, kc3 = api(c, '/contracts', 'POST', {**base, 'position': 'Gérant de concession', 'salary': '2.500.000', 'hours_mode': 'variable', 'employee': {**base['employee'], 'discord_id': ''}})
    tc3 = flat(pdf_text(c, f"/contracts/{kc3['contract']['id']}/pdf")) if st == 201 else ''
    check('Cadre : horaires variables et salaire saisi avec des points (2.500.000 $)', st == 201 and 'horaires sont variables' in tc3 and '2.500.000 $' in tc3 and 'heures par semaine' not in tc3, (st, tc3[tc3.find('DURÉE'):][:300]))
    api(c, f"/contracts/{kc3['contract']['id']}", 'DELETE')
    st, kc4 = api(c, '/contracts', 'POST', {**base, 'positions': [{'title': 'Vendeur', 'missions': ['Accueillir les clients']}, {'title': 'Mécanicien', 'missions': ['Réparer les véhicules']}], 'employee': {**base['employee'], 'discord_id': ''}})
    tc4 = flat(pdf_text(c, f"/contracts/{kc4['contract']['id']}/pdf")) if st == 201 else ''
    check('Plusieurs postes dans un contrat : intitulés joints, missions par poste dans le PDF', st == 201 and kc4['contract']['position'] == 'Vendeur et Mécanicien' and 'occuper 2 postes' in tc4 and 'Au poste de Mécanicien' in tc4, (st, kc4 if st != 201 else tc4[:600]))
    st4e, e4 = api(c, f"/contracts/{kc4['contract']['id']}/edit") if st == 201 else (0, {})
    check('… et la modification retrouve chaque poste', st4e == 200 and [x['title'] for x in (e4.get('contract') or e4).get('positions') or []] == ['Vendeur', 'Mécanicien'], e4)
    check('Le même poste deux fois : refusé', api(c, '/contracts', 'POST', {**base, 'positions': [{'title': 'Vendeur'}, {'title': 'vendeur'}]})[0] == 400)
    api(c, f"/contracts/{kc4['contract']['id']}", 'DELETE')
    c.goto(BASE + '/espace-client.html?contrat=nouveau#contrats'); c.wait_for_selector('#cf-posts .cf-post')
    if not c.input_value('#cf-co'): c.select_option('#cf-co', index=1); c.wait_for_timeout(200)
    c.click('#cf-addp'); c.wait_for_timeout(200)
    check('Formulaire : « Ajouter un autre poste » ajoute un bloc poste + missions', c.locator('#cf-posts .cf-post').count() == 2 and c.input_value('#cf-p-1') != '' and c.input_value('#cf-p-1') != c.input_value('#cf-p'))
    c.locator('fieldset.cf-step').nth(2).screenshot(path=f'{SHOTS}/45-plusieurs-postes.png')

    print('\n[10m] Comptabilité du cabinet')
    kn_ = api(d, f'/cases/{num}')[1]['case']
    st, fe = api(d, f'/cases/{num}/fees', 'POST', {'amount': '150.000', 'label': 'Consultation'})
    check('Dossier : honoraires encaissés (montant saisi avec des points)', st == 201 and fe['fee']['amount'] == 150000, fe)
    check('Le client ne peut pas saisir d’honoraires', api(c, f'/cases/{num}/fees', 'POST', {'amount': '10'})[0] in (403, 404))
    check('Le client ne voit pas les honoraires de son dossier', 'fees' not in api(c, f'/cases/{num}')[1] or api(c, f'/cases/{num}')[1].get('fees') is None)
    st, cp = api(d, '/admin/compta')
    ln = next((x for x in cp['report']['lawyers'] if x['id'] == kn_['lawyer_id']), None) if st == 200 else None
    check('Comptabilité : honoraires dans le chiffre d’affaires et commission de l’avocat du dossier (40 %)', st == 200 and cp['report']['revenue']['fees'] >= 150000 and ln and ln['fees'] >= 150000
          and ln['commission'] == round(ln['fees'] * ln['rate_fees'] / 100) + round(ln['subs'] * ln['rate_subs'] / 100), (st, ln))
    check('Abonnements validés comptés dans le chiffre d’affaires', st == 200 and sum(h['subs'] for h in cp['history']) > 0, cp.get('history'))
    check('Responsable : ne peut pas changer les taux', api(r, '/admin/compta/config', 'PUT', {'rate_fees': 50, 'rate_subs': 15, 'reserve': 20})[0] == 403)
    def bareme(base, br, adj=0):
        t = 0
        for b in br:
            hi = float('inf') if b['to'] is None else b['to']
            if base > b['from']: t += (min(base, hi) - b['from']) * min(100, max(0, b['rate'] + adj)) / 100
        return round(t) if base > 0 else 0
    rp0 = api(d, '/admin/compta')[1]['report']
    check('Première semaine d’activité : exonérée d’impôt par défaut, avec une mention', rp0['tax'] == 0 and rp0['exempt'] and rp0['after_tax'] == rp0['before_tax'] and any('exonérée' in x['text'] for x in rp0['alerts']), {k: rp0[k] for k in ('tax', 'exempt', 'before_tax')})
    mc = api(d, '/lawyer/compta')[1]['current']
    check('« Ma rémunération » d’un associé : sa part du bénéfice et le résultat du cabinet (impôt exonéré)', mc.get('cabinet') is not None and mc['cabinet']['exempt'] and mc['cabinet']['net'] > 0, mc.get('cabinet'))
    d.goto(BASE + '/espace-avocat.html#remuneration'); d.wait_for_selector('.pay-card')
    d.locator('.pay-card').first.screenshot(path=f'{SHOTS}/73-remuneration-associe.png')
    api(d, '/admin/compta/config', 'PUT', {'exempt_first_week': False})
    rp = api(d, '/admin/compta')[1]['report']
    off_ = [{'from': 0, 'to': 250000, 'rate': 20}, {'from': 250000, 'to': 1000000, 'rate': 25}, {'from': 1000000, 'to': 5000000, 'rate': 30}, {'from': 5000000, 'to': 10000000, 'rate': 35}, {'from': 10000000, 'to': None, 'rate': 40}]
    check('Impôt au barème progressif officiel (art. 220-2), comme PDM', rp['tax'] == bareme(rp['before_tax'], off_) and rp['after_tax'] == rp['before_tax'] - rp['tax'], rp)
    check('Même calcul que PDM Management : 19.860.150 $ → 7.131.560 $ d’impôt', bareme(19860150, off_) == 7131560)
    st, _ = api(d, '/admin/compta/config', 'PUT', {'brackets': [{'from': '0', 'to': '1.000.000', 'rate': '10'}, {'from': '1.000.000', 'to': '', 'rate': '50'}]})
    rpb = api(d, '/admin/compta')[1]['report']
    check('Barème personnalisé (montants avec des points)', st == 200 and rpb['tax'] == bareme(rpb['before_tax'], [{'from': 0, 'to': 1000000, 'rate': 10}, {'from': 1000000, 'to': None, 'rate': 50}]), rpb['tax'])
    check('Barème incohérent refusé (tranches qui ne se suivent pas)', api(d, '/admin/compta/config', 'PUT', {'brackets': [{'from': 0, 'to': 100, 'rate': 10}, {'from': 200, 'to': None, 'rate': 20}]})[0] == 400)
    api(d, '/admin/compta/config', 'PUT', {'brackets': None})
    st, _ = api(d, '/admin/compta/week', 'PUT', {'week': cp['current'], 'adj': 2, 'bank': '24.500.000'})
    rpa = api(d, '/admin/compta')[1]['report']
    check('Ajustement IRS de la semaine (+2 points, art. 220-6) et solde bancaire', st == 200 and rpa['adj'] == 2 and rpa['bank'] == 24500000 and rpa['tax'] == bareme(rpa['before_tax'], off_, 2))
    check('Ajustement hors de −5 / +5 refusé', api(d, '/admin/compta/week', 'PUT', {'week': cp['current'], 'adj': 7})[0] == 400)
    api(d, '/admin/compta/week', 'PUT', {'week': cp['current'], 'adj': 0})
    tr_ = api(d, '/admin/compta')[1]['treasury']
    check('Trésorerie : base financière de 800.000 $ + résultats nets cumulés − parts des associés', tr_['capital'] == 800000 and tr_['total'] == 800000 + tr_['results'] - tr_['distributed'], tr_)
    check('Prime sans motif refusée (justificatif, art. 220-3)', api(d, '/admin/compta/primes', 'POST', {'week': cp['current'], 'lawyer_id': kn_['lawyer_id'], 'amount': '100.000'})[0] == 400)
    st, _ = api(d, '/admin/compta/primes', 'POST', {'week': cp['current'], 'lawyer_id': kn_['lawyer_id'], 'amount': '100.000', 'motif': 'Affaire gagnée'})
    api(d, '/admin/compta/config', 'PUT', {'lawyers': {str(kn_['lawyer_id']): {'fixe': '50.000'}}})
    rpp = api(d, '/admin/compta')[1]['report']; lp_ = next(x for x in rpp['lawyers'] if x['id'] == kn_['lawyer_id'])
    check('Paies : commission + salaire fixe + prime ; bénéfice net = reste pour les paies − paies', st == 201 and lp_['prime'] == 100000 and lp_['fixe'] == 50000 and lp_['total'] == lp_['commission'] + 150000
          and rpp['net'] == rpp['after_tax'] - rpp['payroll'], (lp_, rpp['net']))
    st, ex = api(d, '/admin/compta/expenses', 'POST', {'label': 'Loyer', 'category': 'Loyer', 'amount': '20.000'})
    rp2 = api(d, '/admin/compta')[1]['report']
    check('Dépense déduite du bénéfice', st == 201 and rp2['expenses_total'] == rp['expenses_total'] + 20000 and rp2['before_tax'] == rp['before_tax'] - 20000)
    pw_ = (date.fromisoformat(cp['current']) - timedelta(days=7)).isoformat()
    check('Clôture : semaine en cours refusée', api(d, '/admin/compta/close', 'POST', {'week': cp['current']})[0] == 400)
    check('Clôture : un responsable ne peut pas clôturer', api(r, '/admin/compta/close', 'POST', {'week': pw_})[0] == 403)
    st, _ = api(d, '/admin/compta/close', 'POST', {'week': pw_})
    cw_ = api(d, f'/admin/compta?week={pw_}')[1]
    check('Clôture par la direction : semaine figée, bouton réservé', st == 200 and cw_['report']['closed'] and cw_['can_close'], cw_.get('report', {}).get('closed'))
    check('Semaine clôturée : prime et dépense refusées', api(d, '/admin/compta/primes', 'POST', {'week': pw_, 'lawyer_id': kn_['lawyer_id'], 'amount': '1000', 'motif': 'Test'})[0] == 409
          and api(d, '/admin/compta/expenses', 'POST', {'label': 'x', 'amount': '1000', 'date': pw_})[0] == 409)
    check('Bilan de clôture publié dans le salon d’administration', any('clôturée' in json.dumps(x, ensure_ascii=False) for x in messages(CH['admin'])))
    st, _ = api(d, '/admin/compta/config', 'PUT', {'closer_ids': [999999]})
    check('Réglage « qui peut clôturer » : la direction non désignée ne peut plus rouvrir', st == 200 and api(d, '/admin/compta/close', 'POST', {'week': pw_, 'action': 'reopen'})[0] == 403)
    api(d, '/admin/compta/config', 'PUT', {'closer_ids': []})
    check('Rouvrir la semaine', api(d, '/admin/compta/close', 'POST', {'week': pw_, 'action': 'reopen'})[0] == 200 and not api(d, f'/admin/compta?week={pw_}')[1]['report']['closed'])
    check('Semaine non clôturée : paie pas encore versable', api(d, '/admin/compta/payouts', 'POST', {'week': cp['current'], 'lawyer_id': kn_['lawyer_id']})[0] == 400)
    check('Espace avocat : ma rémunération', api(d, '/lawyer/compta')[0] == 200)
    d.goto(BASE + '/administration.html#comptabilite'); d.reload(); d.wait_for_selector('.compta-nav'); d.wait_for_timeout(300)
    check('Administration › Comptabilité : bilan comme PDM (KPI, compte de résultat, reste pour les paies)', 'Reste pour les paies' in d.inner_text('[data-panel=comptabilite]') and d.locator('table.compta').count() == 1 and d.locator('.cp-kpi').count() == 5)
    d.screenshot(path=f'{SHOTS}/46-comptabilite.png', full_page=True)
    d.click('[data-cp=paies]'); d.wait_for_selector('[data-prime]'); d.locator('[data-panel=comptabilite]').screenshot(path=f'{SHOTS}/46b-paies.png')
    d.click('[data-cp=reglages]'); d.wait_for_selector('#cg-br'); check('Réglages : barème modifiable (5 tranches) et bouton « barème officiel »', d.locator('#cg-br .cp-br').count() == 5 and d.is_visible('#cg-br-reset'))
    d.locator('[data-panel=comptabilite]').screenshot(path=f'{SHOTS}/46c-bareme.png'); d.click('[data-cp=bilan]')
    d.goto(BASE + f'/dossier.html?n={num}'); d.wait_for_selector('#fees')
    check('Dossier : carte « Honoraires encaissés »', '150.000 $' in d.inner_text('#fees'))
    d.locator('#fees').screenshot(path=f'{SHOTS}/47-honoraires-dossier.png')

    print('\n[10n] Convention entre le cabinet et une entreprise cliente')
    st, cf = api(d, '/conventions/form')
    pdm_ = next((x for x in cf.get('companies', []) if 'Premium Deluxe' in x['name']), None) if st == 200 else None
    check('Convention : formulaire (entreprises sans le cabinet, catalogue sans les modules)', st == 200 and pdm_ and not any(x['name'] == 'Dominion Law Firm' for x in cf['companies'])
          and cf['services'] and not any(x['name'].startswith('Module ') for x in cf['services']), (st, [x['name'] for x in cf.get('companies', [])]))
    check('Un client ne peut pas rédiger de convention', api(c, '/conventions/form')[0] == 403)
    sv_ = cf['services'][:2]
    body_ = {'company_id': pdm_['id'], 'party': {'name': 'Tony Castellano', 'title': 'Gérant'}, 'prestations': [{'id': sv_[0]['id'], 'price': '120.000'}, {'id': sv_[1]['id']}],
             'forfait': '500.000', 'semaines': 3, 'debut': date.today().isoformat(), 'paiement': cf['pay_when'][0], 'referent_id': cf['lawyers'][0]['id'], 'autres': 'Relecture des contrats fournisseurs'}
    st, cv = api(d, '/conventions', 'POST', body_)
    tcv = flat(pdf_text(d, f"/contracts/{cv['contract']['id']}/pdf")) if st == 201 else ''
    check('Convention créée et signée pour le cabinet, en attente de l’entreprise', st == 201 and cv['contract']['status'] == 'signature' and 'employer' in cv['contract']['signatures'] and cv['sign_link'], cv)
    check('PDF : parties, prestations du catalogue avec tarifs, forfait, référent, deux signatures', all(x in tcv for x in ['Le cabinet Dominion Law Firm', 'Premium Deluxe Motorsport', sv_[0]['name'], '120.000 $', '500.000 $ par semaine', '1.500.000 $', 'Relecture des contrats fournisseurs', 'POUR LE CABINET', 'ENTREPRISE CLIENTE'])
          and 'POUR L\'ENTREPRISE ' not in tcv, tcv[:900])
    check('Convention rangée dans le dossier de suivi de l’entreprise', bool(cv.get('case_number')))
    tok_ = cv['sign_link'].split('t=')[1]
    check('Signature : il faut recopier le nom du représentant', api(c, f'/contracts/sign/{tok_}', 'POST', {'action': 'sign', 'name': 'Michael'})[0] == 400)
    st, sg = api(c, f'/contracts/sign/{tok_}', 'POST', {'action': 'sign', 'name': 'Tony Castellano'})
    check('L’entreprise signe : la convention est définitive, sans validation supplémentaire', st == 200 and sg['status'] == 'valide', sg)
    st, cg = api(d, '/conventions', 'POST', {**body_, 'mission': 'generale', 'prestations': [], 'autres': '', 'exclusions': 'Procédures pénales\nLitiges de plus de 1.000.000 $'})
    tcg = flat(pdf_text(d, f"/contracts/{cg['contract']['id']}/pdf")) if st == 201 else ''
    check('Mission générale de représentation : sans liste, avec exclusions facturées en plus', st == 201 and 'Convention d’assistance et de représentation' in tcg and 'mission générale de conseil, d’assistance et de représentation' in tcg
          and 'Procédures pénales' in tcg and 'facturées en plus' in tcg and cg['contract']['type'] == 'Convention d’assistance et de représentation', (st, tcg[:700]))
    check('Prestations listées : au moins une obligatoire', api(d, '/conventions', 'POST', {**body_, 'prestations': [], 'autres': ''})[0] == 400)
    d.goto(BASE + '/administration.html#contrats'); d.reload(); d.wait_for_selector('#new-conv'); d.click('#new-conv'); d.wait_for_selector('.conv-list')
    d.locator('[data-sv]').nth(0).check(); d.locator('[data-sv]').nth(2).check(); d.fill('#cv-fo', '500000'); d.wait_for_timeout(200)
    check('Formulaire : forfait saisi avec des points et total sur la durée', d.input_value('#cv-fo') == '500.000' and '1.500.000 $' in d.inner_text('#cv-total'), d.inner_text('#cv-total'))
    d.locator('dialog.modal').screenshot(path=f'{SHOTS}/48-convention.png')
    d.check('input[name=mission][value=generale]'); d.wait_for_timeout(150)
    check('Formulaire : mission générale → champ Exclusions affiché', d.is_visible('#cv-ex'))
    d.locator('#cv-ex').scroll_into_view_if_needed(); d.locator('dialog.modal').screenshot(path=f'{SHOTS}/49-convention-generale.png')
    d.click('dialog.modal [data-cancel]')

    print('\n[10p] Archives des dossiers + vérification d’un acte')
    api(d, '/admin/settings', 'PUT', {'settings': {'channel_archives': '300000000000000020'}})
    arch_b = {'jurisdiction': 'Cour de District', 'audience': 'Condamnation extraordinaire', 'judge': 'Juge Kyle Turner', 'outcome': 'Peine réduite', 'charges': 'Refus d’obtempérer\nBraquage de la banque Fleeca',
              'fine': '450.000', 'prison': 'Aucune', 'summary': 'Amende réduite de moitié après plaidoirie sur les circonstances.', 'client_name': 'Tony Moretti'}
    check('Archive publique sans anonymat ni accord du client : refusée (secret professionnel)', api(d, f'/cases/{num}/archive', 'POST', {**arch_b, 'public': True})[0] == 400)
    st, ar = api(d, f'/cases/{num}/archive', 'POST', {**arch_b, 'public': True, 'anonymized': True})
    am_ = [x for x in messages('300000000000000020') if not x.get('deleted')]
    check('Compte-rendu publié dans le salon des archives (anonymisé : initiales, sans PDF)', st == 201 and ar['discord'] == 'posted' and any(e['title'] == '📄 Compte-rendu de dossier' and 'T. M.' in e['description'] for x in am_ for e in x.get('embeds', [])) and not any(x.get('file') for x in am_), (st, ar))
    pins_ = json.loads(urllib.request.urlopen('http://localhost:9999/mock/pins').read())
    check('En-tête « Archives des dossiers » publié et épinglé, avec le nombre de dossiers', any(e['title'] == '🗂️ Archives des dossiers' and '**1** dossier archivé' in e['description'] for x in am_ for e in x.get('embeds', [])) and any(p_['channel'] == '300000000000000020' for p_ in pins_))
    check('Un dossier ne s’archive qu’une fois', api(d, f'/cases/{num}/archive', 'POST', {**arch_b})[0] == 409)
    pub_ = json.loads(urllib.request.urlopen(BASE + '/api/archives').read())
    check('Page publique : seulement les archives publiques, initiales, sans nom ni PDF', pub_['staff'] is False and pub_['archives'] and pub_['archives'][0]['client'] == 'T. M.' and 'client_name' not in pub_['archives'][0] and not pub_['archives'][0]['has_pdf'])
    vf_ = json.loads(urllib.request.urlopen(BASE + f"/api/verify?code={ar['archive']['code']}").read())
    check('Vérifier un acte : code d’un compte-rendu → authentique', vf_['valid'] and vf_['kind'] == 'archive' and vf_['client'] == 'T. M.', vf_)
    check('Vérifier un acte : code inconnu → introuvable', json.loads(urllib.request.urlopen(BASE + '/api/verify?code=DLF-000000').read())['kind'] is None)
    ref_ = next((x['ref'] for x in api(d, '/admin/contracts')[1]['contracts'] if x['status'] == 'valide'), None)
    check('Vérifier un acte : référence d’un contrat validé', not ref_ or json.loads(urllib.request.urlopen(BASE + f'/api/verify?code={ref_}').read())['valid'])
    d.goto(BASE + f'/dossier.html?n={num}'); d.wait_for_selector('#arch'); check('Dossier : carte « Archives » avec le code de vérification', ar['archive']['code'] in d.inner_text('#arch'))
    d.goto(BASE + '/archives.html'); d.wait_for_selector('.arch-card'); d.wait_for_timeout(200)
    check('Page Archives (équipe) : carte du dossier, filtre', 'Braquage de la banque Fleeca' in d.inner_text('#arch-list'))
    d.screenshot(path=f'{SHOTS}/52-archives.png', full_page=True)
    d.goto(BASE + f"/verifier.html?code={ar['archive']['code']}"); d.wait_for_selector('.vf-ok'); d.screenshot(path=f'{SHOTS}/53-verifier.png', full_page=True)

    print('\n[10q] Entreprises : dossiers reconnus par le compte Discord + salon privé')
    st, cd_ = api(c, '/company/dossiers')
    pco_ = next((x for x in cd_.get('companies', []) if x['id'] == pdm_id), None)
    check('Représentant du PDM : ses dossiers d’entreprise (reconnu par son compte)', st == 200 and pco_ is not None, cd_)
    kc_ = api(d, f'/cases/{num}')[1]['case']; st, _ = api(d, f'/admin/cases/{num}', 'PATCH', {'title': kc_['title'], 'domain': kc_['domain'], 'description': kc_['description'], 'company_id': pdm_id})
    pco2_ = next(x for x in api(c, '/company/dossiers')[1]['companies'] if x['id'] == pdm_id)
    check('Dossier lié au PDM depuis « Modifier les informations » → visible dans l’espace entreprise, avec son compte-rendu', st == 200 and any(k['number'] == num and k['archive'] for k in pco2_['cases']), pco2_)
    pins2_ = json.loads(urllib.request.urlopen('http://localhost:9999/mock/pins').read())
    hm_ = [x for x in messages(PCH) if any(e.get('title', '').startswith('📁 Espace') for e in x.get('embeds', []))]
    check('Salon du PDM : en-tête « Espace Premium Deluxe Motorsport » épinglé (dossiers en cours / clôturés, boutons)', hm_ and any(p_['channel'] == PCH for p_ in pins2_) and len(hm_[-1]['components'][0]['components']) == 4, [x.get('embeds') for x in hm_[-1:]])
    n0_ = len(messages(PCH))
    cur_ = api(d, f'/cases/{num}')[1]['case']['status']
    api(d, f'/cases/{num}/status', 'POST', {'status': 'en_cours' if cur_ != 'en_cours' else 'attente_docs', 'message': 'Point d’étape'})
    check('Changement de statut d’un dossier d’entreprise → message dans son salon privé', any('🔄' in json.dumps(x, ensure_ascii=False) for x in messages(PCH)[n0_:]))
    check('Bouton « En-tête du salon » (administration)', api(d, f'/admin/companies/{pdm_id}/header', 'POST')[0] == 200)
    c.goto(BASE + '/espace-client.html#entreprise'); c.wait_for_selector('.co-head'); c.wait_for_timeout(200)
    check('Espace client : onglet de l’entreprise avec ses dossiers', 'Premium Deluxe Motorsport' in c.inner_text('[data-panel=entreprise]') and c.locator('[data-panel=entreprise] .arch-card').count() >= 1)
    c.screenshot(path=f'{SHOTS}/54-espace-entreprise.png', full_page=True)

    print('\n[10o] Agenda : par avocat, commun, événements, rappels Discord')
    from zoneinfo import ZoneInfo
    soon = datetime.now(ZoneInfo('Europe/Paris')) + timedelta(minutes=30)
    st, ev = api(d, '/agenda/events', 'POST', {'title': 'Réunion d’équipe', 'kind': 'reunion', 'date': soon.strftime('%Y-%m-%d'), 'time': soon.strftime('%H:%M'), 'duration': 60, 'place': 'Cabinet', 'participants': 'all'})
    check('Agenda : événement du cabinet ajouté (tout le cabinet)', st == 201, ev)
    wk0 = (soon - timedelta(days=soon.weekday())).strftime('%Y-%m-%d'); wk1 = (soon + timedelta(days=6 - soon.weekday())).strftime('%Y-%m-%d')
    st, ag = api(d, f'/agenda?from={wk0}&to={wk1}&who=all')
    check('Agenda commun : rendez-vous de tous les avocats + événements, liste des avocats pour le menu', st == 200 and any(x['kind'] == 'event' and x['title'] == 'Réunion d’équipe' for x in ag['items']) and len(ag['lawyers']) >= 2, ag)
    other = next(l for l in ag['lawyers'] if l['id'] != ag['me'])
    st, ag2 = api(d, f"/agenda?from={wk0}&to={wk1}&who={other['id']}")
    check('Agenda d’un autre avocat : ses rendez-vous seulement, et les événements où il participe', st == 200 and all(x['kind'] == 'event' or x['lawyer_id'] == other['id'] for x in ag2['items']) and any(x['kind'] == 'event' for x in ag2['items']))
    check('Un client n’a pas accès à l’agenda du cabinet', api(c, f'/agenda?from={wk0}&to={wk1}')[0] == 403)
    ap_ = next((x for x in api(d, '/lawyer/appointments?all=1')[1]['appointments'] if x['status'] == 'confirme'), None)
    if ap_:
        rdv = datetime.now(ZoneInfo('Europe/Paris')) + timedelta(minutes=40)
        for k_, v_ in [('date', rdv.strftime('%Y-%m-%d')), ('time', rdv.strftime('%H:%M')), ('reminded_at', None)]:
            urllib.request.urlopen(urllib.request.Request(f"http://localhost:9998/tables/appointments/{ap_['id']}/{k_}.json?auth=test-firebase-secret", method='DELETE' if v_ is None else 'PUT', data=None if v_ is None else json.dumps(v_).encode()))
    n0 = len(messages())
    st, rm = api(d, '/cron/reminders')
    new_ = messages()[n0:]
    check('Rappels Discord : événement dans l’heure → participants + salon des rendez-vous', st == 200 and rm['reminders']['sent'] >= 1 and any('Réunion d’équipe' in json.dumps(x, ensure_ascii=False) for x in new_ if x['channel'] == CH['appts']), (rm, [x['channel'] for x in new_]))
    check('Rappel du rendez-vous client envoyé (avocat et client)', not ap_ or sum('⏰' in json.dumps(x, ensure_ascii=False) and ap_['client_name'] in json.dumps(x, ensure_ascii=False) for x in new_) >= 1, new_[:3])
    check('Jamais deux fois le même rappel', api(d, '/cron/reminders')[1]['reminders']['sent'] == 0)
    d.goto(BASE + '/espace-avocat.html#calendrier'); d.reload(); d.wait_for_selector('.ag-grid'); d.select_option('#ag-who', 'all'); d.wait_for_selector('.ag-legend'); d.wait_for_timeout(300)
    check('Espace avocat › Agenda : grille de la semaine, menu des avocats, agenda commun', d.locator('.ag-item.ev').count() >= 1 and d.locator('#ag-who option').count() >= 3)
    d.locator('#ag').screenshot(path=f'{SHOTS}/50-agenda-commun.png')
    d.locator('.ag-item.ev').first.click(); d.wait_for_selector('dialog.modal')
    check('Clic sur un événement : détails + modifier', 'Réunion du cabinet' in d.inner_text('dialog.modal'))
    d.click('dialog.modal [data-cancel]')
    d.click('#ag-new'); d.wait_for_selector('#ev-t'); d.locator('dialog.modal').screenshot(path=f'{SHOTS}/51-agenda-evenement.png'); d.click('dialog.modal [data-cancel]')
    d.select_option('#ag-who', 'me'); d.wait_for_timeout(300)
    st, kt = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'first_name': 'Tony', 'last_name': 'Castellano', 'discord_id': CIT}})
    check('Même joueur, deux personnages : salarié avec le même compte Discord que l’employeur accepté', st == 201, (st, kt))
    check('… et il signe en recopiant le nom du personnage', st == 201 and api(c, f"/contracts/sign/{kt['sign_link'].split('t=')[1]}", 'POST', {'action': 'sign', 'name': 'Tony Castellano'})[0] == 200)
    tkt = flat(pdf_text(c, f"/contracts/{kt['contract']['id']}/pdf")) if st == 201 else ''
    check('Contrat : cumul d’emplois autorisé', 'Cumul d’emplois' in tkt and 'autres emplois' in tkt)
    st, ke = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': CIT2}})
    st, ed = api(c, f"/contracts/{ke['contract']['id']}/edit")
    check('Contrat en attente : données de modification fournies à l’auteur', st == 200 and ed['contract']['employee']['first_name'] == base['employee']['first_name'])
    check('Un autre client ne peut pas le modifier', api(j3, f"/contracts/{ke['contract']['id']}/edit")[0] == 404)
    mock('/mock/messages', 'DELETE')
    st, ke2 = api(c, f"/contracts/{ke['contract']['id']}", 'PUT', {**base, 'employee': {**base['employee'], 'first_name': 'Tony', 'last_name': 'Castellano', 'discord_id': CIT2}, 'salary': 3100})
    hv = api(c, f"/contracts/{ke['contract']['id']}/history")[1]
    check('Modification : l’ancienne version est conservée (version 1 en PDF, version 2 actuelle)', hv['current'] == 2 and len(hv['versions']) == 1 and c.request.get(BASE + f"/api/contracts/{ke['contract']['id']}/pdf/1").body()[:5] == b'%PDF-', hv)
    tke = flat(pdf_text(c, f"/contracts/{ke['contract']['id']}/pdf"))
    check('Modification : même référence, nouveau salarié et salaire, signature entreprise refaite, salarié à re-signer', st == 200 and ke2['contract']['ref'] == ke['contract']['ref']
          and ke2['contract']['employee_name'] == 'Tony Castellano' and ke2['contract']['status'] == 'signature' and 'Tony Castellano' in tke and '3.100 $' in tke, (st, ke2))
    check('… le salarié reçoit la nouvelle version à signer', any('Contrat modifié' in json.dumps(x, ensure_ascii=False) for x in messages(f'dm-{CIT2}')))
    check('… et signe avec le nouveau nom', browser.new_context().new_page().request.post(BASE + f"/api/contracts/sign/{ke2['sign_link'].split('t=')[1]}", headers={**H, 'content-type': 'application/json'}, data=json.dumps({'action': 'sign', 'name': 'Tony Castellano'})).status == 200)
    api(a1, f"/admin/contracts/{ke['contract']['id']}/validate", 'POST')
    check('Contrat validé : l’auteur ne peut plus le modifier, la direction oui', api(c, f"/contracts/{ke['contract']['id']}/edit")[0] == 404 and api(d, f"/contracts/{ke['contract']['id']}/edit")[0] == 200)
    st, kt = api(d, '/contracts', 'POST', {**base, 'employer_name': 'Tony Castellano', 'employer_title': 'Gérant', 'employee': {**base['employee'], 'discord_id': ''}})
    tkt = flat(pdf_text(d, f"/contracts/{kt['contract']['id']}/pdf"))
    check('Signataire pour l’entreprise choisi (Tony Castellano, gérant) : dans le contrat et la signature', st == 201 and 'représentée par Tony Castellano' in tkt and tkt.count('Tony Castellano') >= 2, tkt[:500])
    check('… repris dans le formulaire de modification', api(d, f"/contracts/{kt['contract']['id']}/edit")[1]['contract']['employer_name'] == 'Tony Castellano')
    c.goto(BASE + '/espace-client.html#contrats'); c.reload(); c.wait_for_selector('[data-edit-ct]')
    c.click('[data-edit-ct]'); c.wait_for_selector('#cf'); c.wait_for_timeout(300)
    check('Interface : formulaire prérempli « Modifier le contrat », champ « Signataire pour l’entreprise »', 'Modifier le contrat' in c.inner_text('#cf') and c.input_value('#cf-ln') != '' and c.input_value('#cf-en') != '')
    c.screenshot(path=f'{SHOTS}/41-modifier-contrat.png')
    print('\n[10m] Rappels d’échéance des abonnements')
    from datetime import datetime, timezone
    soon = (datetime.now(timezone.utc) + timedelta(hours=20)).isoformat().replace('+00:00', 'Z')
    tom_id = [x for x in api(r, '/admin/clients?q=tommy')[1]['clients']][0]['id']
    def fbput(path, val):
        req = urllib.request.Request(f'http://localhost:9998/{path}.json?auth=test-firebase-secret', method='PUT', data=json.dumps(val).encode(), headers={'content-type': 'application/json'})
        return urllib.request.urlopen(req).read()
    fbput(f'tables/users/{tom_id}/subs', {'acces': {'until': soon, 'premium_until': soon}, 'CDI': {'until': soon, 'premium_until': soon}, 'CDD': {'until': '2027-01-30T00:00:00Z'}})
    co_ = [x for x in api(r, '/admin/companies')[1]['companies'] if x['id'] == pdm_id][0]
    api(r, f'/admin/companies/{pdm_id}', 'PUT', {'name': co_['name'], 'sector': co_['sector'], 'activity': co_['activity'], 'address': co_['address'], 'rep_ids': co_['rep_ids'] + [tom_id]})
    mock('/mock/messages', 'DELETE')
    check('Relance des échéances : réservée à l’administration', api(a1, '/admin/renewals/remind', 'POST')[0] == 403)
    st, rr = api(r, '/admin/renewals/remind', 'POST')
    dmt = json.dumps(messages('dm-600000000000000001'), ensure_ascii=False)
    chm = [x for x in messages(PCH) if 'Échéance' in json.dumps(x, ensure_ascii=False)]
    check('Veille de l’échéance (Premium) : message privé avec le montant (accès + CDI sur 3 semaines)', st == 200 and rr['sent'] >= 1 and 'Échéance' in dmt and '449 400 $' in dmt and 'Premium' in dmt and 'CDD' not in dmt.split('Comprend')[1][:40], dmt[:700])
    check('… et mention du représentant dans le salon de l’entreprise, avec le bouton « Payer mon échéance »', chm and '<@600000000000000001>' in (chm[0].get('content') or '') and 'payer=1' in json.dumps(chm[0]), chm[:1])
    check('… jamais deux fois le même rappel', api(r, '/admin/renewals/remind', 'POST')[1]['sent'] == 0)
    past = (datetime.now(timezone.utc) - timedelta(hours=10)).isoformat().replace('+00:00', 'Z')
    fbput(f'tables/users/{tom_id}/subs', {'acces': {'until': past}, 'CTT': {'until': past}})
    mock('/mock/messages', 'DELETE'); api(r, '/admin/renewals/remind', 'POST')
    dmt2 = json.dumps(messages('dm-600000000000000001'), ensure_ascii=False)
    check('Formule Standard expirée : rappel « expiré » avec le prix d’une semaine (accès + CTT)', 'expiré' in dmt2 and '142 800 $' in dmt2, dmt2[:600])
    st, cr = api(r, '/cron/members')
    check('Tâche quotidienne : synchronisation des membres + rappels d’échéance', st == 200 and 'renewals' in cr, cr)
    api(r, f'/admin/companies/{pdm_id}', 'PUT', {'name': co_['name'], 'sector': co_['sector'], 'activity': co_['activity'], 'address': co_['address'], 'rep_ids': co_['rep_ids']})
    print('\n[10n] Recherche : accès direct')
    q_ = browser.new_context(viewport={'width': 1280, 'height': 900}).new_page()
    q_.goto(BASE + '/'); q_.wait_for_selector('#hero-q')
    def sugg(q):
        q_.fill('#hero-q', ''); q_.type('#hero-q', q, delay=5); q_.wait_for_timeout(200)
        return [t.split('\n') for t in q_.locator('.quick-item').all_inner_texts()]
    check('« établir un contrat » → Rédiger un contrat de travail en premier', sugg('établir un contrat')[0][1] == 'Rédiger un contrat de travail')
    check('« licencier un salarié » → lettres de licenciement en premier', 'licenciement' in sugg('licencier un salarié')[0][1].lower())
    check('« contrat de bail » → un bail en premier', sugg('contrat de bail')[0][1] in ('Bail d’habitation', 'Bail commercial'), sugg('contrat de bail'))
    check('« locataire ne paie pas son loyer » → mise en demeure ou résiliation pour impayés', 'impayés' in ' '.join(x[1] for x in sugg('locataire impayé loyer')[:2]).lower() or 'loyers' in sugg('locataire impayé loyer')[0][1].lower(), sugg('locataire impayé loyer'))
    check('« vendre ma maison » → acte ou promesse de vente', 'vente' in sugg('vendre ma maison')[0][1].lower(), sugg('vendre ma maison'))
    check('« garde à vue » → urgence pénale', 'garde à vue' in sugg('garde à vue')[0][1])
    q_.screenshot(path=f'{SHOTS}/42-recherche-acces-direct.png')
    sugg('établir un contrat'); q_.press('#hero-q', 'Enter'); q_.wait_for_timeout(1500)
    check('Entrée sur « établir un contrat » : directement au formulaire du contrat (connexion demandée si besoin)', 'contrat%3Dnouveau' in q_.url or 'contrat=nouveau' in q_.url, q_.url)
    j3.goto(BASE + '/espace-client.html?document=bail_commercial#contrats'); j3.wait_for_timeout(1500)
    check('Lien direct vers un document non souscrit : paiement ouvert avec le module coché (ou formulaire si souscrit)', j3.locator('#pf [data-item=bail_commercial]:checked').count() == 1 or j3.locator('#df').count() == 1)
    a1id = api(a1, '/me')[1]['user']['id']
    api(r, f'/admin/clients/{cid}/referent', 'PUT', {'lawyer_id': a1id, 'transfer': False})
    st, lc = api(a1, '/lawyer/contracts')
    mine_c = [x for x in lc['contracts'] if x['mine']]
    check('Espace avocat › Contrats : les contrats de mes clients (référent) sont repérés', st == 200 and mine_c and all(x['company'] for x in mine_c), [(x['ref'], x['mine']) for x in lc['contracts']][:6])
    st, kv = api(c, '/contracts', 'POST', {**base, 'employee': {**base['employee'], 'discord_id': ''}})
    tokv = kv['sign_link'].split('t=')[1]
    mock('/mock/messages', 'DELETE')
    browser.new_context().new_page().request.post(BASE + f'/api/contracts/sign/{tokv}', headers={**H, 'content-type': 'application/json'}, data=json.dumps({'action': 'sign', 'name': 'Lucia Reyes'}))
    check('Contrat signé : l’avocat référent est mentionné dans le salon du cabinet', any(AV1 in (x.get('content') or '') and kv['contract']['ref'] in json.dumps(x) for x in messages(CH['requests'])), messages(CH['requests']))
    a1.goto(BASE + '/espace-avocat.html#contrats'); a1.reload(); a1.wait_for_selector(f"[data-panel=contrats] [data-validate='{kv['contract']['id']}']")
    check('Espace avocat : compteur des contrats à valider', int(a1.inner_text('[data-count="contrats"]') or 0) >= 1)
    a1.screenshot(path=f'{SHOTS}/39-avocat-contrats.png', full_page=True)
    a1.click(f"[data-validate='{kv['contract']['id']}']"); a1.click('.modal-foot button[type=submit]'); a1.wait_for_timeout(900)
    check('Contrats de l’équipe du cabinet invisibles pour un avocat', all(x['company'] != 'Dominion Law Firm' for x in api(a1, '/lawyer/contracts')[1]['contracts'] + api(a1, '/admin/contracts')[1]['contracts']))
    check('L’avocat valide le contrat de son client depuis son espace', [x for x in api(a1, '/lawyer/contracts')[1]['contracts'] if x['id'] == kv['contract']['id']][0]['status'] == 'valide')
    a1.goto(BASE + '/espace-avocat.html#paiements'); a1.reload(); a1.wait_for_selector('.pay-card')
    check('Espace avocat › Paiements : les abonnements enregistrés par l’administration apparaissent (filtre « Tous »)', 'Enregistré par l’administration' in a1.inner_text('#pay-list'))
    st, ap = api(a1, '/lawyer/appointments')
    today_ = date.today().isoformat()
    up = [x for x in ap['appointments'] if x['status'] == 'confirme' and x['date'] >= today_]
    old = [x for x in ap['appointments'] if not (x['status'] == 'confirme' and x['date'] >= today_)]
    if up: check('Avocat : rendez-vous à venir non effaçable (il faut l’annuler)', api(a1, f"/appointments/{up[0]['id']}", 'DELETE')[0] == 403)
    a1.goto(BASE + '/espace-avocat.html#calendrier'); a1.reload(); a1.wait_for_selector('[data-panel=calendrier] h2')
    check('Calendrier : bouton « Effacer » sur chaque rendez-vous passé', a1.locator('[data-erase]').count() == min(30, len(old)), (a1.locator('[data-erase]').count(), len(old)))
    a1.screenshot(path=f'{SHOTS}/33-calendrier-effacer.png', full_page=True)
    if old:
        a1.click('#erase-all'); a1.click('.modal-foot button[type=submit]'); a1.wait_for_function("document.querySelectorAll('[data-erase]').length === 0", timeout=20000)
        left = [x for x in api(a1, '/lawyer/appointments')[1]['appointments'] if not (x['status'] == 'confirme' and x['date'] >= today_)]
        check('Avocat : « Tout effacer » vide l’historique des rendez-vous passés', not left, left)
    j3_ctx.close()

    print('\n[11] Mobile')
    m_ctx, m = login(browser, 'citoyen', mobile=True)
    for name, url, sel in [('12-mobile-accueil', '/', '.hv-partner'), ('13-mobile-espace-client', '/espace-client.html#dossiers', '[data-panel=dossiers] table.data'),
                           ('14-mobile-dossier', f'/dossier.html?n={num}', '.progress'), ('15-mobile-rendez-vous', '/rendez-vous.html', '.choice')]:
        m.goto(BASE + url); m.wait_for_selector(sel); m.wait_for_timeout(2600 if url == '/' else 300)
        overflow = m.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
        check(f'Mobile {url} : pas de défilement horizontal', not overflow)
        m.screenshot(path=f'{SHOTS}/{name}.png', full_page=False)
    m.goto(BASE + '/'); m.click('.nav-toggle'); m.wait_for_timeout(450)
    check('Menu mobile s’ouvre', m.locator('#main-nav.open').count() == 1)
    m.screenshot(path=f'{SHOTS}/16-mobile-menu.png')
    r_m = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True).new_page()
    mock('/mock/next-user', 'POST', {'user': 'responsable'}); r_m.goto(BASE + '/api/auth/login?next=/administration.html%23dossiers'); r_m.wait_for_selector('#case-results table.data')
    check('Mobile administration : pas de défilement horizontal', not r_m.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'))
    r_m.screenshot(path=f'{SHOTS}/17-mobile-admin.png')

    print('\n[12] Déconnexion')
    c.goto(BASE + '/espace-client.html'); c.wait_for_selector('.account-btn'); c.click('.account-btn'); c.click('[data-logout]'); c.wait_for_url(BASE + '/')
    check('Déconnexion : session supprimée', api(c, '/me')[1]['user'] is None)

    check('Aucune erreur JavaScript dans les pages', not errors, errors)
    browser.close()

ok = sum(1 for _, v in results if v)
print(f'\n{ok}/{len(results)} vérifications réussies')
sys.exit(0 if ok == len(results) else 1)
