# Évaluation — Tranche 16 « Débat sur mobile », itération 001

## Mode d'évaluation atteint : exécution réelle (API locale + application Windows), pas de lecteur d'écran, pas d'Android/iOS

Vérifié moi-même : copie jetable `laccord_copy_ev1` (migrations appliquées sur la copie), API sur 3201 (MAIL_DRIVER=console, secrets bidons différents), puis arrêt de mon processus par PID et suppression de la copie. `laccord_dev` non touchée. `laccord_copy_s16` supprimée.

- `git diff a057f92 --stat -- api web openapi` : VIDE (non-régression API/web/contrat OK).
- `flutter analyze` : aucun message.
- `flutter test` x3 : 1498 tests verts à chaque fois.
- `test_real_api/debate_real_api_test.dart` contre l'API réelle : 14/14 verts.
- `integration_test/debate_app_real_api_test.dart -d windows` : build Windows debug OK, 2/2 verts (lecture, avis, raison anonyme, réaction, réponse, vote final).
- `scripts/ci.sh` complet non relancé par moi (je m'appuie sur l'affirmation du générateur ; analyze + 3 passes mobile + réel confirmés).

## Score : 88 / 100 (seuil 85) — PASS conditionnel

| Section | Points | Note |
|---|---|---|
| 1. Parcours fonctionnel (35) | 30 | tout est livré (P1 à P4) ; vote final révélé jamais testé contre l'API réelle ; parcours Windows réel limité à un chemin |
| 2. Règles et cas limites (25) | 22 | anonymat et secret sains ; faiblesses mineures sur « Vérifier » |
| 3. Intégrité et architecture (15) | 14 | |
| 4. Qualité technique (10) | 9 | CI complète non rejouée par moi |
| 5. Accessibilité (15) | 13 | repose sur l'arbre sémantique et les tests, aucun lecteur d'écran réel |

## Priorité 1 — Secret du vote final : aucune fuite trouvée

- `git grep` sur `print|debugPrint|log(` dans `lib` : aucun résultat. Seul `session_storage.dart` touche au stockage persistant ; les seuls `File` concernent l'export .ics.
- La valeur du vote vit dans `_VoteFinalScreenState` (`_choice`) et dans `FinalVoteState.ownVote` (valeur de l'utilisateur seul), libérés à la sortie. Requête : `POST /sujets/{id}/vote-final` avec `valeur` et `commentaire` dans le corps, jamais dans l'URL.
- Aucun identifiant de votant dans `FinalVoteState`, `FinalVoteComment`, `FinalVoteCommentGroup`. Les commentaires restent dans l'ordre de l'API ; leur détail est nul quand l'API ne le donne pas. Un résultat sans `revealed` est ignoré. Pendant un 503, `_state` est mis à null : aucun résultat partiel.
- Vote d'intérêt et choix : la répartition n'est affichée que si l'API la renvoie (confirmé par le test réel).

## Priorité 2 — Anonymat : pas de contournement trouvé

`argumentAuthorLabel` reproduit le web : Vous (Membre N) / Membre N / Membre anonyme / Un membre du groupe, sans déduction. `estAnonyme` n'est envoyé que s'il est non nul (Mixte), et le test réel confirme les 3 modes (Anonyme : réponses sans identité). L'événement SSE `contribution` ne porte que `groupId` et `sujetId`. Aucun identifiant d'auteur n'est affiché ; `userId` n'est utilisé que pour des comparaisons « est-ce moi ».

Écart assumé, à décider côté produit : questions, problèmes, solutions et leurs réponses restent nominatifs dans tous les modes (identique au web, comme décidé par le pilote).

## Défauts

### Majeurs
1. **Vote final révélé non vérifié contre l'API réelle.** Le résultat (verdict, répartition, évolution, commentaires regroupés) n'est testé qu'avec des faux et des DTO conformes au contrat. Sur ce chemin l'écran affiche la répartition. Reproduction : lire `test_real_api/debate_real_api_test.dart`, scénario « vote final secret » ; il s'arrête avant la clôture. Correction : forcer l'échéance sur la copie jetable (SQL sur la copie) puis lire `/results`.
2. **Accessibilité non validée avec un vrai lecteur d'écran** (TalkBack, VoiceOver, Narrateur). Contrôles faits : `a11yProblems`, 200 % de police sur 320 dp, sémantique. Aucune preuve d'ordre de lecture réel (balance Pour puis Contre).

### Mineurs
3. **« Vérifier » peut conclure à tort** (raison d'être, question, problème, solution, réponse). Le test d'existence compare le texte de la contribution de l'utilisateur après `trim()` ; un texte identique déjà publié par lui avant l'échec fait croire que l'envoi a réussi (`argument_form_screen.dart` l.111-122, `probleme_screens.dart` l.78 et l.497, `choix_screens.dart` l.178). L'utilisateur n'a alors pas de doublon, mais le brouillon est vidé à tort. Reproduction : publier « X », puis en publier « X » avec le réseau coupé, appuyer sur Vérifier. Correction : comparer le nombre de contributions identiques avant et après, ou un identifiant d'envoi.
4. **Resynchronisation complète** de l'écran à chaque événement (pas d'événement fin) : déjà déclarée dans generator-state.
5. **Pas de pagination** des questions et problèmes ; avantages et inconvénients d'un choix limités à 3 par colonne avec compteur : déclaré.
6. **Un seul chemin de bout en bout sur Windows** (Mixte, anonyme, réponse, vote final) ; les rôles et le projet clos ne sont vérifiés que par le test API réel et les tests de widgets.
7. **Android et iOS jamais exécutés** : déclaré honnêtement.

### Critiques / bloquants
Aucun.

## Points solides
- Fichiers de tests par écran, avec contrôle d'accessibilité à 200 % / 320 dp ; test statique du secret (`secret_static_test.dart`).
- Honnêteté de `generator-state.md` : limites, instances non arrêtées, vote révélé non réel.
- `SubmitFlow` : un seul envoi à la fois, pas de renvoi automatique, message « Envoi incertain », texte conservé.
- Aucune modification de `api/`, `web/` ni `openapi/` ; aucune nouvelle variable d'environnement.

## Suggestions pour l'itération suivante
1. Tester le vote final révélé sur une copie jetable en avançant l'échéance dans la copie.
2. Corriger le faux positif de « Vérifier ».
3. Passer une fois l'écran vote final et la balance au Narrateur Windows pour valider l'ordre de lecture.
