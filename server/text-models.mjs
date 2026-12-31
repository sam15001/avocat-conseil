// Modèles du générateur de textes (Administration › Textes). Servis par l'API aux responsables et à la direction seulement :
// les fichiers de src/assets/js sont publics, ces notes internes ne doivent donc pas y être copiées.
// Les prix ne sont pas ici : ils viennent du catalogue (Prestations), retrouvés par l'intitulé exact de la prestation.
export const TEXT_SECTORS={
 resto:['Pizzeria, restaurant','Chez vous, ça tourne vite : la cuisine, les commandes, les livraisons.'],
 bar:['Bar, club','Chez vous, il y a du monde, du personnel, des artistes et des soirées à organiser.'],
 auto:['Garage, concession','Chez vous, il y a des véhicules de valeur, des ventes, des réparations et des clients exigeants.'],
 shop:['Commerce, LTD','Chez vous, il y a du passage toute la journée, du stock et une équipe à gérer.'],
 livr:['Livraison, transport','Chez vous, il y a des chauffeurs, des délais à tenir et de la marchandise sous votre responsabilité.'],
 secu:['Sécurité','Chez vous, chaque mission engage votre responsabilité et celle de vos agents.'],
 autre:['Autre activité','Diriger une entreprise, c’est gérer une équipe, des partenaires et des imprévus.']};

// n : nom · l : domaine dans la phrase · e / p : accroche entreprise / particulier · s, q, d (sp, qp, dp : variante particulier) :
// services, questions, pièces · r : réponses [question, réponse, public ?] · w : notes internes
// t : [clé, prestation du catalogue, libellé, public (e, p, b), cochée d'office (e, p, b)]
export const TEXT_DOMAINS={
penal:{n:'Pénal',l:'droit pénal',
 e:'Une plainte, une enquête ou un salarié mis en cause peut bloquer votre activité du jour au lendemain. Plus on intervient tôt, mieux on peut vous défendre.',
 p:'Une arrestation, une convocation ou une plainte, ça va très vite. Plus on intervient tôt, mieux on peut vous défendre.',
 s:['vous assister pendant une garde à vue ou un interrogatoire','étudier le dossier et vérifier la procédure','préparer votre défense et vous représenter au tribunal','déposer plainte si c’est vous la victime'],
 q:['Qu’est-ce qu’on vous reproche exactement ?','Quand et où ça s’est passé ?','Quel service est intervenu ?','Avez-vous déjà signé ou déclaré quelque chose ?','Une audience est-elle prévue ?','Quel âge avez-vous ?'],
 d:['la convocation ou le rapport','les preuves : vidéos, photos, messages','les noms des témoins'],
 r:[['« Je vais gagner ? »','Je ne promets jamais une victoire. J’étudie votre dossier et je vous dis franchement où on en est.'],['« Je suis coupable, vous me défendez ? »','Oui. Tout le monde a droit à une défense. Ce que vous me dites reste couvert par le secret professionnel.']],
 w:['Garde à vue ou audience immédiate : assiste d’abord, puis régularise la convention dans les 24 h.','Ne cite un article qu’après l’avoir relu sur LégiFrat.','Deux prestations se ressemblent : « Représentation devant le tribunal » (Pénal) et « Audience pénale » (Conseil). Compare leurs prix avant d’annoncer.'],
 t:[['p1',"Consultation juridique pénale",'Consultation pénale','b','b'],['p2',"Analyse et étude de dossier pénal",'Analyse du dossier','b','b'],['p3',"Assistance en garde à vue",'Assistance en garde à vue','b'],['p4',"Constitution d'un dossier de défense",'Dossier de défense','b'],['p5',"Défense pour délit mineur",'Défense, délit mineur','b'],['p6',"Défense pour délit majeur",'Défense, délit majeur','b'],['p7',"Défense pour crime grave",'Défense, crime grave','b'],['p8',"Représentation devant le tribunal",'Représentation au tribunal','b','b'],['p9',"Demande d'annulation de procédure",'Demande d’annulation de procédure','b'],['p10',"Dépôt de plainte",'Dépôt de plainte','b'],['p11',"Constitution de partie civile",'Constitution de partie civile','b']]},
civil:{n:'Civil',l:'droit civil',
 e:'Un client qui ne paie pas, un dommage, un engagement non tenu : sans écrit et sans suivi, vous perdez du temps et de l’argent.',
 p:'Une dette jamais remboursée, une promesse non tenue, un conflit avec un voisin : ça s’envenime vite quand personne ne pose les choses par écrit.',
 s:['envoyer une mise en demeure','négocier un accord écrit et signé','évaluer votre préjudice et demander réparation','vous représenter à l’audience si rien n’aboutit'],
 q:['Avec qui avez-vous un problème ?','Qu’est-ce qui était convenu, et était-ce écrit ?','Quelle somme ou quel dommage est en jeu ?','Avez-vous déjà essayé de vous arranger ?','Qu’est-ce que vous voulez obtenir ?'],
 d:['le contrat ou les messages échangés','les preuves de paiement','les photos des dégâts'],
 r:[['« Je n’ai rien d’écrit. »','Ce n’est pas perdu. On regarde vos messages, vos paiements et vos témoins, puis je vous dis ce que ça vaut.'],['« Je veux aller direct au tribunal. »','On peut l’étudier. Mais un accord coûte souvent moins cher et va plus vite.']],
 w:['À ma connaissance, FratWorld n’a pas de Code civil : appuie-toi sur ce qui a été convenu et sur les preuves.'],
 t:[['c1',"Litiges entre citoyens",'Litige entre citoyens','p','p'],['c2',"Conflits de voisinage",'Conflit de voisinage','p'],['c3',"Réclamations financières",'Réclamation financière','b','e'],['c4',"Dommages et intérêts",'Dommages et intérêts','b','b'],['c5',"Résolution des conflits",'Médiation et protocole d’accord','b','b'],['c6',"Mise en demeure (courrier)",'Mise en demeure (courrier)','b'],['c7',"Reconnaissance de dette",'Reconnaissance de dette','b'],['c8',"Contrat de prêt d'argent",'Contrat de prêt d’argent','p'],['c9',"Acte de vente de véhicule",'Acte de vente de véhicule','p'],['c10',"Audience civile",'Audience civile','b']]},
affaires:{n:'Affaires et contrats',l:'droit des affaires',
 e:'Les ennuis partent souvent d’un détail : un employé qui s’en va du jour au lendemain, un fournisseur qui ne livre pas, une grosse commande jamais payée. Avec un contrat clair, chacun sait à quoi il s’engage.',
 p:'Créer ou reprendre une entreprise, ça se joue au départ. Un dossier mal préparé ou un accord passé à l’oral peut vous coûter cher ensuite.',
 s:['rédiger vos contrats de travail et vos documents du personnel','rédiger vos contrats avec les fournisseurs et partenaires','vous défendre en cas d’impayé ou de rupture de contrat','vous conseiller avant les décisions importantes'],
 sp:['préparer votre dossier de création d’entreprise','sécuriser une reprise ou une cession','relire ce qu’on vous demande de signer'],
 q:['Combien d’employés, et à quels postes ?','Ont-ils déjà signé quelque chose ?','Quels salaires, et payés quel jour ?','Avec quels fournisseurs ou partenaires travaillez-vous ?','Y a-t-il un litige en cours ?'],
 qp:['Quelle entreprise voulez-vous créer ou reprendre ?','Êtes-vous seul ou avec un associé ?','Où en sont vos démarches ?','Quel budget avez-vous prévu ?'],
 d:['la liste des employés et des salaires','les contrats existants','les coordonnées des fournisseurs'],
 dp:['votre projet par écrit','les échanges avec le vendeur ou la mairie'],
 r:[['« C’est cher. »','On peut prendre une seule semaine et faire tous vos contrats d’un coup. Vous renouvelez seulement si besoin.','e'],['« Pourquoi l’Intégral ? »','Seulement si vous avez des employés et des fournisseurs. Sinon, un pack moins cher suffit.','e'],['« Un procès, c’est compris ? »','Non, les packs couvrent les documents. Une audience se paie à part, et je vous annonce le prix avant.','e']],
 w:['Un seul CDI : à l’unité. Plusieurs employés : Employeur. Seulement des fournisseurs : Commerce. Les deux, ou un licenciement : Intégral.','Ne dis pas que « la loi impose » une clause sans l’avoir vérifié : à ma connaissance, il n’y a pas de Code du travail.'],
 t:[['a1',"Pack Employeur",'Pack Employeur','e','e'],['a2',"Pack Commerce",'Pack Commerce','e','e'],['a3',"Pack Intégral",'Pack Intégral','e','e'],['a4',"Contrat à Durée Indéterminée (CDI)",'Un CDI, sans abonnement','e','e'],['a5',"Litiges entre entreprises",'Litige entre entreprises','e'],['a6',"Accompagnement des entrepreneurs",'Accompagnement du dirigeant','e'],['a7',"Création d'entreprise",'Création d’entreprise','b','p'],['a8',"Cession et reprise d'entreprise",'Cession ou reprise d’entreprise','b','p'],['a9',"Audience civile",'Audience civile','e']]},
immobilier:{n:'Immobilier',l:'droit immobilier',
 e:'Votre local, c’est votre activité. Un bail flou, un loyer contesté ou un vendeur douteux peut tout bloquer.',
 p:'Acheter, louer ou vendre un bien, c’est beaucoup d’argent. Un bail flou ou un vendeur qu’on n’a pas vérifié peut vous coûter très cher.',
 s:['rédiger votre bail ou votre acte de vente','vérifier le bien et le vendeur avant l’achat','récupérer des loyers impayés','vous défendre en cas de litige'],
 q:['Êtes-vous propriétaire, locataire ou acheteur ?','Quel bien, et à quelle adresse ?','Un document est-il déjà signé ?','Quel montant : loyer, prix, dépôt ?','Y a-t-il quelqu’un dans les lieux ?'],
 d:['le bail ou la promesse de vente','la preuve de propriété','les paiements déjà faits'],
 r:[['« Je veux le mettre dehors tout de suite. »','Pas sans décision de justice. On commence par une mise en demeure, puis on saisit le juge s’il le faut.'],['« On s’est mis d’accord à l’oral. »','Alors mettons-le par écrit maintenant, tant que tout le monde est d’accord.']],
 w:['Règle du cabinet : jamais d’expulsion sans décision de justice.','Aucun article immobilier n’est confirmé à ce jour : vérifie sur LégiFrat avant d’en citer un.'],
 t:[['i1',"Consultation en droit immobilier",'Consultation immobilière','b','b'],['i2',"Rédaction d’un bail par l’avocat",'Bail rédigé par l’avocat','b','b'],['i3',"Rédaction d’un acte de vente par l’avocat",'Acte de vente rédigé par l’avocat','b','p'],['i4',"Vérification d’un bien avant achat",'Vérification d’un bien avant achat','b'],['i5',"État des lieux en présence de l’avocat",'État des lieux avec l’avocat','b'],['i6',"Recouvrement de loyers impayés",'Recouvrement de loyers impayés','b'],['i7',"Litige locatif ou immobilier",'Litige locatif ou immobilier','b'],['i8',"Procédure de libération des lieux devant le juge",'Libération des lieux devant le juge','b']]},
'administratif-routier':{n:'Administratif et routier',l:'droit administratif et routier',
 e:'Une licence refusée, une sanction ou un courrier resté sans réponse peut empêcher votre entreprise de tourner.',
 p:'Une amende contestable, un permis suspendu, une décision injuste : beaucoup de gens laissent passer, alors qu’un recours est parfois possible.',
 s:['préparer vos demandes et vos dossiers','contester une décision ou une sanction','écrire aux administrations et suivre la réponse','vous défendre si le recours va plus loin'],
 q:['Quelle décision voulez-vous contester ou obtenir ?','Quelle administration l’a prise ?','À quelle date l’avez-vous reçue ?','Avez-vous déjà répondu ?'],
 d:['la décision ou l’amende','les courriers échangés','tout ce qui prouve votre version'],
 r:[['« Ça sert à quelque chose, un recours ? »','Ça dépend de la décision et du délai. Je lis le document, puis je vous dis s’il y a une vraie chance.'],['« Ils ne répondent pas. »','On relance par écrit, avec une date. Au moins, vous gardez une trace.']],
 w:['Vérifie tout de suite s’il existe un délai de recours sur LégiFrat. Si tu ne le trouves pas, dis-le.','Avocat inscrit au Barreau : vérifie que tu n’as aucun lien avec l’administration visée.'],
 t:[['d1',"Litiges avec les administrations",'Litige avec une administration','b','b'],['d2',"Contestation de sanctions",'Contestation de sanction','b','b'],['d3',"Contestation de contraventions",'Contestation de contravention','b','p'],['d4',"Permis de conduire",'Permis de conduire','p','p']]},
conseil:{n:'Conseil et suivi',l:'conseil et accompagnement',
 e:'Une bonne question posée avant de signer vous évite souvent un litige après. Beaucoup d’entreprises appellent un avocat trop tard.',
 p:'Une bonne question posée avant de signer vous évite souvent un litige après. Beaucoup de gens appellent un avocat trop tard.',
 s:['répondre à vos questions juridiques','relire un contrat avant que vous le signiez','négocier en votre nom','vous suivre toute l’année avec une représentation continue'],
 q:['Quelle décision devez-vous prendre ?','Pour quelle date ?','Quelqu’un vous demande-t-il de signer quelque chose ?','Est-ce un besoin ponctuel ou régulier ?'],
 d:['le document à relire','les échanges sur le sujet'],
 r:[['« J’ai juste une question. »','Très bien, une consultation suffit. Pas besoin d’un abonnement pour ça.'],['« C’est quoi, la représentation continue ? »','Vous avez un avocat disponible pendant toute la période. Seules les très grosses affaires peuvent demander un supplément.']],
 w:['Propose la représentation continue seulement si le besoin est régulier.'],
 t:[['k1',"Consultations juridiques",'Consultation juridique','b','b'],['k2',"Conseils personnalisés",'Conseils personnalisés','b'],['k3',"Analyse de contrat",'Analyse de contrat','b','b'],['k4',"Négociation entre parties",'Négociation entre parties','b'],['k5',"Médiation",'Médiation','b'],['k6',"Rédaction d’acte sur mesure",'Acte rédigé sur mesure','b'],['k7',"Représentation continue particulier — hebdomadaire",'Représentation continue, particulier','p','p'],['k8',"Représentation continue particulier — mensuelle",'Représentation continue, particulier','p'],['k9',"Représentation continue entreprise — hebdomadaire",'Représentation continue, entreprise','e','e'],['k10',"Représentation continue entreprise — mensuelle",'Représentation continue, entreprise','e']]}
};

export const TEXT_FIRM = {
  directors: ['Michael Castellano', 'Ritchi Palestri'],
  group: 'Night Event',
  address: 'Eclipse Boulevard, à l’angle de Spanish Avenue',
  discord: 'https://discord.gg/RM8RxG7Ru',
  notes: ['Vérifie le conflit d’intérêts avant toute convention. Si tu as un intérêt dans Night Event et que ça touche ce client, coche la case.', 'Ne révèle jamais le nom d’un autre client.']
};
