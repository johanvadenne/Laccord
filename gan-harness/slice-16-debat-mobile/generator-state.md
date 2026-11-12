# Generator State — Tranche 16 (débat sur mobile), itération 1

## Corrections après évaluation 001 (88/100, PASS conditionnel)

| # | Point | Correction | Preuve |
|---|---|---|---|
| 1 | Mode d'anonymat illisible supposé nominatif | `effectiveAnonymat(..., groupKnown:)` : groupe illisible ou introuvable et sujet sans mode propre = `AnonymatMode.inconnu` (jamais nominatif par défaut) ; `SujetAccess.anonymatKnown` ; le formulaire de raison d'être affiche « Mode d'anonymat à vérifier » + « Réessayer », l'envoi est désactivé (y compris « Renvoyer »), le brouillon reste ; le mode propre au sujet suffit même si le groupe est illisible | `argument_form_test.dart` (3 cas), `debate_rules_test.dart` |
| 2 | « Vérifier » pouvait conclure à tort | `SubmitFlow` relève AVANT l'envoi un `Snapshot` (éléments au texte identique dont l'auteur est sûr / ambigu) ; « Vérifier » ne conclut au succès que si le nombre d'éléments d'auteur SÛR a augmenté ; un nouvel élément ambigu (réponse anonyme au même texte), ou une base de comparaison illisible, donnent « Impossible de confirmer » (brouillon conservé, « Renvoyer » avec avertissement de doublon) ; un texte identique déjà publié avant n'est plus pris pour un succès. Appliqué à toutes les créations (raison d'être, précision, réponses, question, problème, solution, choix, option, avantage, sujet, projet) | `argument_actions_test.dart` (4 cas dont anonyme d'un autre et texte déjà publié) |
| 3 | Échec de `loadReplies` ignoré | erreur « Réponses indisponibles » (région vivante) + « Réessayer » | test dédié |
| 4 | Course rechargement / vote d'un choix | `_generation` incrémentée à l'envoi et à la réponse (comme le vote final) | test de course (vérifié : il échoue sans le correctif) |
| 5 | Vie privée du commentaire du vote final | `enableSuggestions`, `autocorrect`, `enableIMEPersonalizedLearning` désactivés (`DebateTextField(private: true)`). **FLAG_SECURE non posé** : il bloquerait aussi les captures d'écran de tout le reste de l'application (décision produit) ; l'aperçu du sélecteur d'applications peut donc montrer l'écran du vote | test `vote_final_test.dart` |
| 6 | Puces inactives annoncées comme actives | `SelectableChip.onSelected` nul = `Semantics(enabled: false)` + atténuation visuelle (sa propre contribution, projet clos, non-membre actif, envoi en cours) | tests de sémantique |
| 7 | Limites de saisie | lues dans l'API : zod `.trim().max(n)` puis revérification par `String.length` JavaScript = unités UTF-16 ; le client compte désormais en unités UTF-16 (un emoji vaut 2), limiteur de saisie `Utf16LengthLimiter` sans scinder une paire de substitution, compteur calculé sur la même mesure ; jamais plus que le serveur | `utf16_limit_test.dart`, `debate_rules_test.dart` |
| 8 | Vote final RÉVÉLÉ non testé en réel | `test_real_api/vote_final_revealed_real_api_test.dart` sur base jetable : 6 membres, échéance avancée par `scripts/dev-expire-vote-final.mjs` (refuse toute base hors `laccord_copy_*` et tout hôte non local : vérifié pour `laccord_dev`), lecture de `/results` : verdict, répartition 5/1/0, commentaires du groupe Pour (≥ 5 votants) détaillés, groupe Contre non détaillé, même ordre pour tous les lecteurs, aucun identifiant / adresse / nom de votant dans la réponse brute, masquage par l'administrateur (refus 403 pour un membre) ; DTO mobile décode le tout | **vert** |
| 9 | Double rechargement à l'ouverture (`ready`) | **non fait, volontairement** : ignorer le `ready` d'un écran qui charge pourrait manquer un événement émis entre la lecture et la connexion du flux ; un appel REST de plus est préféré à un risque de contenu périmé | — |

Nouvelle variable d'environnement : **aucune**. Nouveau fichier hors `mobile/` : `scripts/dev-expire-vote-final.mjs` (outil de test, garde-fous ci-dessus). `api/`, `web/`, `openapi/` inchangés.

## Réalisé, par priorité

**Périmètre : `mobile/` uniquement.** `git diff --stat a057f92 -- api web openapi` est vide : aucune modification de l'API, du web ni du contrat, aucune migration, aucune variable d'environnement, aucun paquet ajouté.

| Priorité | Contenu | Où |
|---|---|---|
| **P1 A** socle | `ApiClient.patch` ; DTO écrits à la main et vérifiés contre `openapi.json` (champs, types, nullables, énumérations, 80+ routes enregistrées dans `api_contract.dart`, `MapSpec` pour les objets à clés libres) ; identité `GET /me` ; noms `members/names` ; fonction pure `argumentAuthorLabel` (miroir du web) et `memberAuthorLabel` ; mode d'anonymat effectif ; droits (`SujetAccess`) ; refus typés (403 par code : `PROJECT_CLOSED`, `ACCOUNT_DELETION_PENDING`, `RESTRICTED` ; 400 par champ ; 404/409/429/503) | `lib/domain/{debate_models,debate_rules,access_models,review_models,choix_models,vote_final_models}.dart`, `lib/data/dto_*.dart`, `lib/data/http_debate_repositories.dart` |
| **P1 B** page sujet par étape | 13 étapes, statut en texte, échéance Europe/Paris (horloge injectée), bouton Participer (feuille « Que voulez-vous faire ? »), liens profonds `#argument-…`, `/compte-rendu`, `/vote-final`, `/realisation` | `lib/presentation/debate/sujet_screen.dart`, `stage_sections.dart`, `notification_link.dart` |
| **P1 C** | vote d'intérêt (répartition seulement si l'API la renvoie) ; avis général | `interest_sections.dart` |
| **P1 D** | balance (3 par camp, « voir les autres »), retiré / masqué / précisé / verrouillé, création en Nominatif / Anonyme / Mixte (`estAnonyme` jamais envoyé hors Mixte), réactions, réponses, modifier, préciser, retirer, signaler | `balance_section.dart`, `argument_card.dart`, `argument_sheets.dart`, `argument_form_screen.dart` |
| **P1 I** vote final secret | participation en texte, avertissement < 10 membres, récapitulatif avant envoi, modification, résultat à la clôture seulement, 503 « dépouillement en cours » | `vote_final_screen.dart`, `vote_final_results.dart` |
| **P1 K** | événement SSE `contribution` + bandeau sans insertion ; resynchronisation au `ready` et au retour au premier plan ; états hors ligne ; envoi sans doublon (« Vérifier » / « Renvoyer ») | `debate_providers.dart`, `submit_flow.dart`, `sujet_page_controller.dart` |
| **P2** | questions (poser, répondre, soutenir, retenir) ; problèmes et solutions (avis rapide, Me convient, amélioration, réponses) ; proposer un sujet ; créer un projet | `question_screens.dart`, `probleme_screens.dart`, `proposal_screens.dart` |
| **P3** | choix à faire (proposer 2 à 4 options, avantages / inconvénients, avis rapide, vote simple et par approbation, résultats à la révélation, ajouter une option) ; points d'accord ; compte rendu en lecture | `choix_screens.dart`, `review_screens.dart` |
| **P4** | valider / refuser (motif obligatoire), ouvrir le vote d'intérêt ou le débat, clore le débat (confirmation forte), valider un point d'accord, clôture manuelle d'une question / d'un problème, masquer un commentaire de vote final, signaler une erreur de section du compte rendu — chacune cachée selon le rôle, confirmée, refus relayés | `admin_actions.dart` |

## Décisions

- **Anonymat** : questions, problèmes, solutions et leurs réponses restent nominatifs pour tous les modes (comme le web et l'API actuelle). Les réponses à une raison d'être suivent `authorUserId` nul → « Membre anonyme ». Aucune identité déduite.
- **Identité** : `GET /me` (id, adhésions avec rôle et statut, suppression en cours) relu à chaque ouverture d'un écran qui en dépend ; l'identifiant n'est jamais affiché ni journalisé.
- **Vote final** : une seule lecture, `GET /vote-final/results` (comme le web) ; la route `/participation` n'est pas utilisée. Un résultat reçu sans `revealed` est ignoré par le DTO.
- **Secret** : la valeur d'un vote n'existe que dans l'état de l'écran (libéré à la sortie) ; test statique (`secret_static_test.dart`) : pas de `print`/journal, stockage persistant limité à `session_storage.dart`, aucune valeur de vote dans une URL, dépôts sans état.
- **Doublons** : toute création non idempotente passe par `SubmitFlow` (un envoi à la fois, aucun renvoi automatique ; après erreur réseau / 5xx / réponse illisible : « Nous ne savons pas si votre contribution a été enregistrée », « Vérifier » relit la liste, « Renvoyer » sinon). Les votes, avis, réactions et soutiens sont idempotents et suivent la réponse du serveur.
- **Fin d'étape en cours de saisie** : le brouillon reste affiché avec le message de l'API, l'envoi est désactivé, la page se relit.
- Le nom `Orientation` du domaine est devenu `Camp` (conflit avec Flutter).
- Écran compte rendu : sections dans l'ordre des clés du JSON de l'API (`contenuActuel`).

## Vérifié

- `flutter analyze` : aucun message.
- `scripts/ci.sh` complet vert (exit 0) : API 162 fichiers, web 43 + composants 19 fichiers, mobile **1498 tests** (baseline 863), rejeu des migrations, audit, `flutter analyze`. Nouveaux fichiers : règles, limites vs `openapi.json`, dépôts HTTP (PATCH, refus typés, énumérations inconnues, champs manquants, JSON invalide), puis un fichier de tests de widgets par écran (page sujet à chaque étape, vote d'intérêt et avis, création dans les 3 modes, réactions / réponses / modifier / préciser / retirer / signaler, questions, problèmes, choix, points d'accord, compte rendu, vote final, propositions, administration, temps réel, hors ligne), chacun aussi à 200 % de police sur 320 dp avec `a11yProblems` vide (parcours par défilement).
- **API locale réelle** (base jetable `laccord_copy_s16`, copie de `laccord_dev` + migrations appliquées sur la copie seulement) : `test_real_api/debate_real_api_test.dart`, 14 scénarios verts, tous les dépôts du débat avec de vraies réponses dans les trois modes d'anonymat (libellés d'auteur Membre N / Vous (Membre N) / noms, réponses sans identité en mode Anonyme, vote d'intérêt et vote final sans répartition ni vote d'un autre, projet clos `PROJECT_CLOSED`, refus 403 / 409, SSE `contribution`).
- **Application Windows réelle exécutée** (`flutter test integration_test/debate_app_real_api_test.dart -d windows`, fenêtre réelle, vraie API locale) : connexion, rejoindre un groupe Mixte, lecture d'un sujet en débat, avis, réaction, raison d'être anonyme (côté serveur l'auteur n'est pas identifiable), réponse, vote final avec récapitulatif ; vert. Le build Windows debug de cette exécution a réussi.

## Limites honnêtes / non vérifié

- **Émulateur Android et iOS : non exécutés** (Windows seulement). Aucun lecteur d'écran réel (TalkBack, VoiceOver, Narrateur) : l'accessibilité repose sur l'arbre sémantique, `a11yProblems` (libellés, cibles ≥ 48 dp), les tests à 200 % / 320 dp et les couleurs du thème existant (aucune couleur ajoutée, donc pas de nouveau calcul de contraste).
- Vote final **révélé** : testé avec des faux et des DTO conformes au contrat, pas contre l'API réelle (il faudrait attendre l'échéance du vote).
- Clôture manuelle d'une question / d'un problème : l'API la refuse avant 7 jours d'inactivité (vérifié, message relayé) ; le succès n'est testé qu'avec les faux.
- Le sujet n'affiche pas de bouton pour démarrer plus tôt le vote d'un choix, changer le mode d'anonymat d'un sujet, retirer des lignes du compte rendu ou l'approuver : indiqué comme restant sur le web (README, `doc/interface-page-sujet.md` §14).
- Pas de pagination des questions / problèmes (liste complète de l'API) ; avantages et inconvénients d'un choix : seuls les trois premiers de chaque colonne sont listés, le nombre des autres est dit.
- La resynchronisation relit tout l'écran ouvert (pas d'événement fin par type).
- Un sujet en cours d'affichage où l'utilisateur devient suspendu renvoie ce que l'API renvoie (le mobile ne masque pas de lui-même la description si l'API la fournit).
- Pour les essais j'ai lancé 3 instances de l'API locale (ports 3201 à 3203, base jetable `laccord_copy_s16`, car la limite de 10 demandes de code par IP et par heure est en mémoire) ; je n'ai pas pu les arrêter moi-même (arrêt refusé par les permissions) mais elles ne tournaient plus à la reprise (redémarrage de la machine). La base `laccord_copy_s16` existe encore : `node scripts/copy-dev-db.mjs drop laccord_copy_s16`. `laccord_dev` n'a pas été modifiée.

## Nouvelle variable d'environnement

**Aucune.**

## Dev Server

Aucun serveur n'est nécessaire à la livraison (voir la limite ci-dessus sur les instances locales de test).
