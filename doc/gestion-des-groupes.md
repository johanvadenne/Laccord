# Gestion des groupes

*Version 0.3 — 5 octobre 2026 — document de travail*

Cette fiche décrit la création d'un groupe, l'adhésion et les invitations, les paramètres du groupe et la modération. Elle est commune au web (SvelteKit) et au mobile (Flutter).

---

## 1. Création d'un groupe

Après le choix du type dans le bouton « + » de l'écran d'accueil, la création se fait en **trois étapes courtes**. Objectif : un groupe prêt en moins de deux minutes.

### 1.1 Étape 1 — Identité

| Champ | Obligatoire | Remarque |
| --- | --- | --- |
| Nom du groupe | Oui | Noms réservés interdits (voir R-1205) |
| Logo | Non | Initiale du nom sur fond de couleur par défaut |
| Description courte | Non | Affichée aux personnes invitées |
| Commune | Oui (type Village) | Suggestions issues du référentiel officiel des communes |
| Périmètre | Oui (type Village) | Commune entière, Quartier, Hameau, Rue ou impasse |
| Lieu précis | Si périmètre autre que Commune entière | Saisie avec le type « Lieu » (quartier, rue, impasse) |

**Plusieurs groupes par commune**

Une commune peut compter plusieurs groupes : celui de la mairie, et des groupes d'habitants qui gèrent leur rue, leur impasse, leur hameau ou leur quartier.

- R-1200 : plusieurs groupes peuvent exister pour une même commune, quel que soit leur périmètre.
- R-1201 : à la saisie de la commune, l'application affiche les groupes existants qui sont recherchables (groupes certifiés, R-1232) : « Des groupes existent déjà pour Saint-X. Voulez-vous en rejoindre un, ou créer le vôtre ? »
- R-1202 : le périmètre et le lieu précis s'affichent sous le nom du groupe (« Impasse des Lilas · Saint-X »), pour distinguer les groupes d'une même commune.
- R-1203 : un seul groupe peut être **certifié** par commune (groupe officiel de la mairie, V2) ; les groupes d'habitants ne sont pas certifiables en tant que groupe officiel.
- R-1205 : les noms laissant croire à un groupe officiel (« Mairie de… », « Commune de… », « Conseil municipal de… ») sont refusés pour les groupes non certifiés.

### 1.2 Étape 2 — Fonctionnement

Un choix unique :

- **Réglages recommandés** (sélectionné par défaut) : seuils, durées, anonymat, visibilité des membres selon les valeurs par défaut de la spécification.
- **Personnaliser** : accès aux options, modifiables aussi plus tard dans les paramètres du groupe.

### 1.3 Étape 3 — Charte

- Une **charte type** est proposée : respect des personnes, pas d'attaques personnelles, pas de propos discriminatoires, pas de diffusion d'informations personnelles, rester dans le sujet.
- Le créateur peut la modifier.
- R-1210 : chaque nouveau membre accepte la charte lors de son adhésion (R-75).

### 1.4 Après la création

Un écran « Votre groupe est prêt » propose :

- **Inviter les premiers membres** (QR code, lien, affiche, e-mail).
- **Créer un premier projet**.
- Pour un groupe de mairie : **demander la certification** (V2).

- R-1215 : le créateur devient administrateur du groupe (R-251).

### 1.5 Limites de création

Les limites de création suivent le modèle économique (fiche « Modèle économique », section 3.1) :

| Règle | Valeur |
| --- | --- |
| Adresse e-mail vérifiée | Obligatoire pour créer un groupe |
| Groupes créés gratuitement | 3 maximum (palier gratuit, jusqu'à 50 membres) |
| À partir du quatrième groupe | Palier 1 minimum, quel que soit le nombre de membres |
| Rythme de création | 3 groupes maximum par 24 heures (anti-abus) |
| Groupes rejoints | Illimité |

- R-1216 : un groupe archivé ou supprimé libère sa place dans les 3 groupes gratuits.
- R-1217 : un nom de groupe identique à un groupe existant de la même commune et du même périmètre déclenche un avertissement (« Un groupe porte déjà ce nom »).

---

## 2. Adhésion et invitations

### 2.1 Méthodes d'invitation

| Méthode | Usage | Caractéristiques | Validation |
| --- | --- | --- | --- |
| QR code ou lien du groupe | Affiche, bulletin, message | Réutilisable ; date d'expiration et nombre d'utilisations facultatifs ; désactivable | Oui, par un administrateur |
| Invitation par e-mail | Inviter une personne précise | Nominative, usage unique | **Non : l'invitation vaut approbation** |
| Invitation par SMS | Personnes sans e-mail | Nominative, usage unique | Non (V2) |

- R-1220 : une invitation nominative (e-mail, SMS) vaut approbation : la personne devient membre dès son inscription, sans demande à valider.
- R-1221 : une invitation nominative expire après 30 jours (proposition) et peut être annulée par l'administrateur.
- R-1222 : plusieurs QR codes ou liens peuvent coexister (par exemple un par lieu d'affichage), chacun avec son nom et son compteur d'utilisations.

### 2.2 Affiche à imprimer

- R-1225 : depuis l'écran d'invitation, l'administrateur génère une **affiche A4** au format PDF : nom et logo du groupe, titre (« Rejoignez *nom du groupe* »), QR code, trois lignes d'explication sur l'installation de l'application.
- R-1226 : l'affiche respecte les règles de contraste et de lisibilité (grande taille de texte).

### 2.3 Demande d'adhésion

**Parcours**

1. La personne scanne le QR code ou ouvre le lien, puis se connecte ou crée son compte (fiche « Connexion et inscription »).
2. Elle répond aux **questions d'entrée** du groupe, s'il y en a.
3. Elle accepte la charte.
4. Sa demande passe en statut « En attente de validation » (bloc grisé sur l'écran d'accueil, R-200 et section 8 de la fiche « Écran d'accueil »).

**Questions d'entrée**

- R-1228 : l'administrateur peut définir jusqu'à 3 questions d'entrée (proposition), obligatoires ou facultatives, à réponse libre ou à choix (exemple : « Dans quel quartier habitez-vous ? »).
- R-1229 : les réponses ne sont visibles que par les administrateurs et modérateurs.

### 2.4 Examen des demandes

- R-1230 : les administrateurs voient chaque demande avec le nom, la date et les réponses aux questions d'entrée, dans l'onglet « Participants » (R-5.4 de la fiche « Page d'un groupe »).
- R-1231 : actions possibles : accepter, refuser (motif facultatif, envoyé à la personne), **accepter plusieurs demandes d'un coup**.
- R-1231b : au moment d'accepter, l'administrateur peut **affecter directement le membre à des sous-groupes**.

### 2.5 Recherche de groupes

- R-1232 : seuls les **groupes certifiés** sont recherchables, par nom de commune. Les autres groupes ne sont accessibles que par invitation.
- R-1233 : la certification étant prévue en V2, **la V1 ne propose pas de recherche de groupes** : on rejoint un groupe uniquement par invitation (QR code, lien ou e-mail).

---

## 3. Paramètres du groupe

Accessibles par l'engrenage de l'en-tête de la page du groupe.

| Section | Contenu | Visible par |
| --- | --- | --- |
| Mes notifications pour ce groupe | Réglages personnels | Tous |
| Charte | Lecture | Tous |
| Quitter le groupe | Avec confirmation (R-300, R-301) | Tous |
| Général | Nom, logo, description, commune, périmètre | Administrateurs |
| Noms des membres | Nom libre (surnom autorisé) ou nom et prénom exigés (voir R-1242) | Administrateurs |
| Adhésion | Questions d'entrée, QR codes et liens, invitations, affiche | Administrateurs |
| Règles par défaut | Seuils, durées, quorum, majorité, points d'accord | Administrateurs |
| Confidentialité | Mode d'anonymat, visibilité de la liste des membres, masquage de la répartition des avis | Administrateurs |
| Annonces et notifications | Annonces urgentes par les modérateurs, confirmations de lecture par défaut, durées par défaut des annonces et sondages | Administrateurs |
| Comptes rendus | Modification par les modérateurs | Administrateurs |
| Modèles de projet | Modèles enregistrés par le groupe | Administrateurs |
| Modération | Charte (modification), seuil de masquage automatique, accès au centre de modération | Administrateurs (modérateurs : centre de modération) |
| Certification | Demande et statut (V2) | Administrateurs |
| Abonnement | Palier, membres actifs, facturation, réduction associative (fiche « Modèle économique ») | Administrateurs |
| Zone sensible | Transférer l'administration, exporter les données, archiver, supprimer | Administrateurs |

- R-1240 : toute modification d'un paramètre est inscrite dans le journal de modération (auteur, date, avant, après).
- R-1241 : les modifications de règles ne s'appliquent qu'aux nouveaux sujets ; les sujets en cours gardent leurs règles verrouillées (R-81).
- R-1242 : **noms des membres** : par défaut, chaque membre choisit librement son nom dans le groupe, surnom compris (R-1301). L'administrateur peut exiger un nom et un prénom (par exemple pour le groupe officiel d'une mairie) ; les membres concernés sont alors invités à mettre à jour leur nom dans le groupe.

### 3.1 Zone sensible

| Action | Règles |
| --- | --- |
| Transférer l'administration | Désigner un autre administrateur avant de quitter ses fonctions. **Implémenté (tranche 17)** : voir la note en bas de page |
| Exporter les données du groupe | Fichier contenant les projets, sujets, comptes rendus, résultats et annonces (sans données personnelles au-delà des noms affichés) |
| Archiver le groupe | Le groupe passe en lecture seule : plus aucune activité, tout reste consultable ; réversible |
| Supprimer le groupe | Confirmation forte (saisie du nom du groupe), délai de 30 jours avant suppression définitive, pendant lequel la suppression peut être annulée ; tous les membres sont prévenus |

- R-1245 : un export des données est proposé avant toute suppression.

---

## 4. Modération

### 4.1 Centre de modération

Écran unique, accessible aux administrateurs et modérateurs, avec trois onglets :

| Onglet | Contenu |
| --- | --- |
| Signalements | Contenus signalés à traiter : contenu, motif, nombre de signalements, auteur, date |
| Sanctions en cours | Avertissements récents, restrictions, suspensions, avec leur échéance |
| Journal | Historique de toutes les actions de modération et modifications de paramètres |

**Actions sur un signalement** : masquer le contenu, rétablir un contenu masqué automatiquement, ignorer le signalement, sanctionner l'auteur (4.2).

- R-1250 : chaque action demande un motif, inscrit au journal.
- R-1251 : l'auteur d'un contenu masqué est notifié, avec le motif.
- R-1252 : la personne qui a signalé est informée que son signalement a été traité, sans détail sur la décision.

### 4.2 Modération graduée

| Niveau | Effet | Qui peut l'appliquer |
| --- | --- | --- |
| 1. Avertissement | Message privé au membre, avec le motif | Administrateurs, modérateurs |
| 2. Restriction | Plus de publication (sur un sujet ou un projet) pendant une durée ; le vote reste possible (R-696 à R-699) | Administrateurs, modérateurs |
| 3. Suspension | Plus d'accès au groupe pendant une durée (1, 7 ou 30 jours) | Administrateurs |
| 4. Exclusion | Retrait définitif du groupe | Administrateurs |

- R-1255 : les niveaux sont proposés dans l'ordre, mais un administrateur peut appliquer directement un niveau supérieur pour un abus grave (menaces, harcèlement, contenu illégal).
- R-1256 : chaque sanction est notifiée au membre avec son motif et sa durée.
- R-1257 : un membre exclu ne peut pas redemander l'adhésion par le QR code ou le lien du groupe ; seule une nouvelle invitation nominative d'un administrateur peut le réintégrer.
- R-1258 : un membre exclu conserve ses contributions passées, affichées sous son nom ou sous « Ancien membre » selon le choix de l'administrateur.

### 4.3 Contestation

- R-1260 : un membre sanctionné peut **contester** la décision en un appui, avec une explication (une seule contestation par sanction).
- R-1261 : la contestation est examinée par **un autre administrateur** que celui qui a sanctionné. S'il n'y a qu'un administrateur, elle est examinée par lui, et le membre en est informé.
- R-1262 : l'administrateur qui examine la contestation peut maintenir, réduire ou annuler la sanction ; sa décision est motivée et inscrite au journal.
- R-1263 : pendant l'examen, la sanction reste appliquée.

### 4.4 Escalade vers la plateforme

- R-1265 : pour un abus grave (contenu illégal, menaces, harcèlement) ou un litige impliquant les administrateurs eux-mêmes, un membre peut signaler directement à l'équipe de la plateforme, qui traite le signalement depuis la console d'administration de la plateforme (à concevoir).

---

## 5. Rattachement d'un groupe d'habitants au groupe officiel (V2)

Un groupe d'habitants (rue, impasse, hameau, quartier) peut être rattaché au groupe officiel de sa commune.

**Parcours**

1. Un administrateur du groupe d'habitants demande le rattachement depuis les paramètres du groupe.
2. Un administrateur du groupe officiel accepte ou refuse.
3. Une fois rattaché, le groupe d'habitants affiche « Rattaché à : *groupe officiel* ».

**Effets**

- R-1270 : **faire remonter un sujet** : un administrateur du groupe d'habitants peut transmettre un sujet (et son compte rendu) au groupe officiel, où il arrive comme sujet proposé, soumis à validation, avec la mention « Proposé par le groupe *nom* ».
- R-1271 : le groupe d'habitants est informé des suites données (validation, débat, résultat).
- R-1272 : le groupe officiel voit la liste des groupes rattachés et peut leur transmettre des annonces.
- R-1273 : le rattachement ne partage **aucune donnée sur les membres** : chaque groupe garde ses propres membres, et les débats internes restent privés, sauf ce qui est explicitement transmis.
- R-1274 : le rattachement peut être rompu à tout moment par l'un ou l'autre groupe.

---

## 6. Accessibilité

- Les étapes de création sont indiquées en texte (« Étape 1 sur 3 : identité »).
- Les QR codes sont toujours accompagnés du lien en texte, pour ceux qui ne peuvent pas les scanner.
- L'affiche PDF est structurée et accessible.
- Le centre de modération est utilisable entièrement au clavier et au lecteur d'écran.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 7. Impacts sur les autres documents

- **Spécification fonctionnelle, section 4 (adhésion)** : ajouter l'invitation nominative qui vaut approbation, les questions d'entrée et l'affectation aux sous-groupes à l'acceptation.
- **Spécification fonctionnelle, section 8 (modération)** : remplacer par la modération graduée, la contestation et l'escalade vers la plateforme.
- **Fiche écran d'accueil, section 7** : le choix d'un type mène au parcours de création en trois étapes de cette fiche.
- **Fiche page d'un groupe** : afficher le périmètre sous le nom du groupe ; la section 2 (paramètres) renvoie vers cette fiche.
- **Fiche page sous-débat** : le badge « Réponse de la mairie » dépend de la certification, prévue en V2.
- **À concevoir** : console d'administration de la plateforme.

---

## 8. Décisions

- **Q-90 (décidé)** : 3 groupes créés gratuitement, puis palier payant à partir du quatrième ; adhésion illimitée (section 1.5 et fiche « Modèle économique »).
- **Q-91 (décidé, V2)** : un groupe d'habitants peut être rattaché au groupe officiel de sa commune et lui faire remonter des sujets (section 5).

---

*Tranche 15 : R-1242 est implémenté — réglage « Exiger le nom et le prénom des membres » dans les paramètres du groupe (administrateurs, journalisé R-1240, défaut non). Activé, il efface les noms choisis dans le groupe ; les membres dont le nom principal ne tient qu'en un mot sont invités à le compléter.*

*Tranche 17 : rôles et administration d'un groupe.*

- *Changer le rôle d'un membre actif* (administrateur, modérateur ou membre) : `PATCH /groups/{groupId}/members/{userId}/role`, réservé aux administrateurs actifs. Une seule transaction sous le verrou du groupe relit les adhésions, applique les règles et écrit le rôle **et** l'entrée de journal. Cible non active (suspendue, en attente, partie, exclue) : refusée (`NOT_ACTIVE`). Cible dont la suppression de compte est demandée : promotion en administrateur refusée, autres changements permis. Même rôle redemandé : succès sans écriture ni journal.
- *R-03 / R-301* : rétrograder un administrateur (soi-même compris) est refusé (`LAST_ADMIN`) s'il n'existe pas un **autre administrateur actif**. Plusieurs administrateurs sont autorisés, sans plafond.
- *Journal (R-1240)* : type `ROLE_MODIFIE`, avec auteur, date, personne concernée, rôle avant et après ; jamais d'adresse ni de nom principal. Un transfert écrit **une seule** entrée (`transfert: true`, rôle pris par l'auteur).
- *Transférer l'administration* (§3.1) : `POST /groups/{groupId}/transfer-administration`. En une transaction, la cible (membre actif) devient administrateur et l'appelant **modérateur** (valeur par défaut, à confirmer ; le nouvel administrateur peut le changer). Cible déjà administrateur : le transfert reste valide. Page de confirmation explicite, sans saisie du nom du groupe (réservée à la suppression du groupe). Aucune notification ni e-mail : l'information se lit dans le groupe et sur l'accueil.
- *Issue du dernier administrateur* : les pages « Quitter » et « Supprimer mon compte » proposent « Désigner un autre administrateur » (un lien par groupe bloquant). Après un transfert, l'ancien administrateur peut quitter le groupe et demander la suppression de son compte. Un administrateur **seul** dans son groupe ne peut pas le quitter (`LAST_ADMIN`), mais peut demander la suppression de son compte puisque personne d'autre n'y est actif.
- *Reste à faire* : archiver, exporter et supprimer le groupe (aucun bouton tant qu'ils n'existent pas), sous-groupes.
