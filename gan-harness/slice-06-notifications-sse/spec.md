# Tranche 6 — Notifications et temps réel (SSE)

Source : doc/notifications-et-emails.md, doc/parametres-utilisateur.md (§4), doc/choix-techniques.md (architecture SSE + PostgreSQL LISTEN/NOTIFY, choisie dès la v0.1 mais jamais implémentée). En cas de contradiction, specification-fonctionnelle-v1.md fait foi.

Cette tranche réutilise les tranches 1 à 5 déjà en production. Le catalogue de `notifications-et-emails.md` §4 compte une cinquantaine de déclencheurs répartis sur 6 catégories ; plusieurs catégories dépendent de fonctionnalités non construites (annonces/événements/sondages §4.3, abonnement/facturation §4.6, sous-groupes). **Cette tranche construit l'infrastructure générique** (modèle de données, mécanisme d'émission, centre de notifications, canal e-mail, préférences, SSE) **et la câble sur un sous-ensemble représentatif de déclencheurs déjà réalisables**, pas sur le catalogue complet — ajouter un déclencheur supplémentaire plus tard doit être un appel à une fonction existante, pas une nouvelle fonctionnalité.

**Push (mobile) est hors périmètre** : aucune application Flutter n'existe (étape 7 de la feuille de route, non atteinte). Toute colonne « Push » du catalogue est donc sans objet ; seuls les canaux e-mail et centre de notifications sont construits.

## Objectif : un chemin de bout en bout

1. Un membre B répond à un Argument du membre A sur un sujet en Débat → A reçoit une notification dans son centre de notifications (non lue, groupée par jour) ; A ne reçoit **jamais** de notification pour sa propre réponse.
2. Un administrateur approuve le compte rendu d'un sujet → tous les membres ayant accès reçoivent une notification **importante**, envoyée aussi par e-mail (réutilise le driver SMTP de la tranche 1).
3. Pendant que A est sur l'écran d'accueil, le compteur de la cloche **augmente en direct sans recharger la page** (SSE) quand une nouvelle notification lui est destinée.
4. Pendant que A est sur la page d'un sujet en Débat et qu'un autre membre publie un nouvel Argument, un bandeau « 1 nouvelle contribution · Afficher » apparaît en direct (SSE), sans insérer la contribution sous les yeux de A (R-683, déjà posée comme règle en tranche 2a mais jamais implémentée faute de SSE).
5. A ouvre son centre de notifications, voit les notifications groupées par jour, en lit une (ouverture directe de l'écran concerné + marquage lu), puis utilise « Tout lire ».
6. A règle ses préférences : e-mail « Importantes seulement » en général, mais « Aucune » pour un groupe précis où il est moins actif.
7. Trois réponses arrivent coup sur coup sur le même argument de A dans la même heure → une seule notification groupée (« 3 nouvelles réponses… »), pas trois notifications séparées.
8. Un membre est sanctionné (Restriction) → il reçoit une notification importante + e-mail, avec le motif.

## Hors périmètre de cette tranche (explicitement, ne pas implémenter)

- **Notifications push** (mobile) — aucune app Flutter.
- **Catégories entières du catalogue** : Annonces/événements/sondages (§4.3, fonctionnalités non construites), Compte et abonnement (§4.6, facturation/paliers non construits), ajout/retrait de sous-groupe (§4.4, sous-groupes non construits).
- **Résumé quotidien/hebdomadaire** (§5.2) — nécessite une tâche planifiée d'agrégation, complexité et valeur différées.
- **Heures calmes** (R-1310/1311/R-1612) — règle pensée pour le push (interrompre un téléphone la nuit) ; sans objet pour l'e-mail et le centre de notifications dans cette tranche, non implémentée.
- **Masquer le contenu sur l'écran verrouillé** (R-1625) — spécifique au mobile.
- **Connexion depuis un nouvel appareil, appareils connectés** (paramètres-utilisateur §6) — nécessite une empreinte d'appareil, fonctionnalité de sécurité séparée, pas le thème de cette tranche.
- **Export/suppression de compte** (paramètres-utilisateur §7) — thème distinct des notifications, non construit ici.
- **Catalogue complet des déclencheurs** même dans les catégories concernées (§4.1, §4.2, §4.4, §4.5) : seul le sous-ensemble listé dans "Déclencheurs câblés" ci-dessous est implémenté. Les autres lignes du catalogue restent à câbler plus tard via le même mécanisme générique.
- **SSE sur tous les écrans** : seuls le compteur de la cloche et le bandeau "nouvelles contributions" sur la page sujet (Argument uniquement, pas Question/Problème/Choix) sont construits comme preuve de l'architecture temps réel choisie dès `choix-techniques.md` v0.1. Étendre à d'autres écrans est un travail futur mécanique une fois le canal SSE en place.

## Permissions

| Action | Qui |
| --- | --- |
| Consulter/marquer lu ses propres notifications | Le destinataire uniquement |
| Modifier ses préférences générales et par groupe | L'utilisateur lui-même uniquement |
| Émission d'une notification (interne, pas une action utilisateur) | Déclenchée par les services de domaine existants, jamais une route exposée directement |

- R-01/R-02 toujours applicables ; aucune notification n'expose le contenu d'un vote ni la position d'un votant (R-1623, R-80 déjà garanti par les tranches précédentes — vérifier qu'aucune notification ne le contredit).

## Modèle de données à ajouter (Prisma)

- `Notification` (id, userId, groupId, sujetId nullable, type enum[REPONSE_CONTRIBUTION, VOTE_FINAL_OUVERT, RESULTATS_DISPONIBLES, COMPTE_RENDU_A_RELIRE, DESIGNATION_RESPONSABLE, AIDE_PROPOSEE, NOUVELLE_DEMANDE_ADHESION, ADHESION_DECISION, SANCTION_APPLIQUEE, CONTENU_MASQUE], titre, lienUrl, important Boolean, groupedCount Int default 1, createdAt, updatedAt, luAt nullable, emailEnvoyeAt nullable).
- `NotificationPreference` (userId unique, canalEmail enum[TOUTES, IMPORTANTES, AUCUNE] default IMPORTANTES, createdAt, updatedAt).
- `GroupNotificationPreference` (userId, groupId, mode enum[DEFAUT, IMPORTANTES, AUCUNE] default DEFAUT) — unique(userId, groupId).

## Règles précises à respecter

**Émission et règles d'envoi**
- R-1614 : un utilisateur ne reçoit jamais de notification pour sa propre action (le service d'émission doit exclure l'acteur des destinataires, pas seulement s'appuyer sur l'appelant pour y penser — centraliser ce contrôle dans la fonction d'émission elle-même).
- R-1610/1611 (regroupement/anti-saturation) : si une notification non lue du même `type` + `sujetId` existe déjà pour ce destinataire et a été créée il y a moins d'une heure, incrémente `groupedCount` et mets à jour `titre`/`createdAt` au lieu de créer une nouvelle ligne, plutôt qu'empiler des notifications séparées. Fonction pure testable avec horloge injectée (même pattern que les tranches précédentes).
- R-1613 : les préférences (générales + par groupe) gouvernent l'envoi par **e-mail** dans cette tranche (le canal push n'existe pas, le centre de notifications enregistre systématiquement l'événement pour que l'utilisateur garde un historique complet consultable à tout moment, indépendamment des préférences — c'est une décision d'implémentation assumée, documentée, car la spec ne tranche pas explicitement ce point pour le centre lui-même).
- Préférence par groupe `DEFAUT` retombe sur la préférence générale ; `IMPORTANTES`/`AUCUNE` priment sur la préférence générale pour ce groupe précis.
- E-mail envoyé si (préférence effective = TOUTES) OU (préférence effective = IMPORTANTES ET `important = true`) ; jamais si AUCUNE. Réutilise la file pg-boss et le driver SMTP déjà construits en tranche 1 — un nouveau type de job, pas un nouveau mécanisme d'envoi.
- R-1620 : rédaction "qui, quoi, où" en deux lignes maximum — contrainte de présentation, documenter le gabarit choisi par type.
- R-1622 : en mode anonyme (tranche 5), le nom de l'auteur déclencheur est remplacé par "Un membre" dans le texte de la notification.
- R-1623 : jamais le contenu d'un vote ni la position d'un votant dans une notification — vérifier explicitement pour "Résultats disponibles"/"Vote final ouvert".

**Déclencheurs câblés dans cette tranche** (reprend §4 du catalogue, sous-ensemble)
- §4.1 : Réponse à mon argument/ma question/ma solution (auteur, important) ; Vote final ouvert (membres ayant accès, important, e-mail) ; Résultats disponibles (membres ayant accès, important) ; Compte rendu à relire (membres ayant accès, important, e-mail).
- §4.2 : Désignation comme responsable (membre désigné, important, e-mail) ; « Je peux aider » sur ma tâche (responsables).
- §4.4 : Nouvelle demande d'adhésion (administrateurs, important) ; Adhésion acceptée ou refusée (demandeur, important, e-mail).
- §4.5 : Avertissement/Restriction/Suspension/Exclusion (membre concerné, important, e-mail, avec motif) ; Contenu masqué (auteur, important, e-mail).

**Centre de notifications** (§2)
- R-1600/1601 : cloche dans l'en-tête avec compteur de non lues ; groupement par jour, mise en évidence des non lues.
- R-1602 : un appui ouvre l'écran concerné (`lienUrl`) et marque la notification comme lue.
- R-1603 : « Tout lire ».
- R-1604 : conservées 90 jours (purge différée à une tâche de maintenance future, pas construite dans cette tranche — documenter la limite : les notifications restent indéfiniment en base pour l'instant, seule la valeur est documentée pour une future purge).
- R-1605 : filtre par groupe.

**Temps réel (SSE)**
- Architecture déjà choisie dans `choix-techniques.md` v0.1 : chaque événement enregistré déclenche un `NOTIFY` PostgreSQL, que l'API écoute et transmet en SSE ; un canal par utilisateur (pas par sujet dans cette tranche, pour rester simple — un seul flux SSE par utilisateur connecté porte à la fois les mises à jour de compteur de notifications et les événements de contribution des sujets qu'il consulte activement).
- Sécurité : l'abonnement SSE vérifie la session de l'utilisateur ; aucun événement d'un autre utilisateur/groupe auquel il n'a pas accès ne doit être transmis.
- Cas d'usage 1 : compteur de non lues de la cloche mis à jour en direct.
- Cas d'usage 2 : bandeau « N nouvelles contributions · Afficher » sur la page sujet en Débat, déclenché par un nouvel Argument d'un autre utilisateur — reprend le comportement déjà spécifié (R-683, tranche 2a) mais jamais implémenté. N'insère jamais la nouvelle contribution directement dans la liste sous les yeux de l'utilisateur.

## Contraintes générales

- TDD, réutilisation maximale (`Result<T,E>`, `updateXStatusIfCurrent`, horloge injectée partout dès le premier passage, garde `isActiveMember`/suspension déjà généralisée en tranche 5 — toute nouvelle route doit en bénéficier dès le départ, pas de régression).
- Le script `npm run typecheck`/`typecheck:tests` (tranche 5) doit rester propre ; l'exécuter avant de considérer le travail terminé.
- Ne pas casser les 489 tests existants.
- Accessibilité dès le départ : le centre de notifications doit être navigable au clavier, les notifications non lues annoncées (pas seulement un point visuel), le bandeau "nouvelles contributions" annoncé discrètement sans déplacer le focus (R-683/accessibilite-rgaa.md déjà cité en tranche 2a).
- Commits séparés et logiques.

## Chemin de test pour l'évaluateur (navigateur réel)

1. Deux comptes (A, B) dans un groupe, sujet en Débat (réutiliser les tranches précédentes).
2. B répond à un Argument de A → vérifier que A reçoit une notification (centre de notifications), que B n'en reçoit aucune pour sa propre action.
3. Faire répondre B (ou un 3e compte) deux fois de plus dans l'heure → vérifier le regroupement (une seule notification, compteur "3").
4. Ouvrir une session SSE réelle (navigateur) sur l'écran d'accueil de A ; déclencher une notification depuis un autre contexte (B agit) ; vérifier que le compteur de la cloche de A augmente sans rechargement de page.
5. A sur la page du sujet en Débat ; B publie un nouvel Argument depuis un autre navigateur/contexte ; vérifier qu'un bandeau "nouvelle contribution" apparaît en direct chez A sans insérer l'argument directement dans la liste.
6. Administrateur approuve le compte rendu → vérifier la notification importante + e-mail reçu par les membres (MAIL_DRIVER=console en test).
7. A règle ses préférences (e-mail "Aucune" pour ce groupe) ; déclencher un nouvel événement important → vérifier qu'aucun e-mail n'est envoyé pour ce groupe mais que la notification apparaît bien dans le centre.
8. Appliquer une sanction sur un membre → vérifier la notification + e-mail avec motif, sans fuite du contenu d'un vote ailleurs.
9. Vérifier les permissions négatives : un utilisateur ne peut pas lire/marquer comme lues les notifications d'un autre ; le flux SSE d'un utilisateur ne doit jamais transmettre les événements d'un autre utilisateur ou d'un groupe auquel il n'a pas accès.
10. Vérifier qu'aucune notification ne révèle le contenu d'un vote ou la position d'un votant (R-1623).
