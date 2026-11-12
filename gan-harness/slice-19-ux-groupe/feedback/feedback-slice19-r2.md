# Évaluation r2 — Tranche 19 (commit 62c9483)

Mode atteint : `playwright`-équivalent (vrai Chrome sans interface piloté par CDP via la classe `Browser` de `scripts/ux-mesure.mjs` : vrais clics souris, vraies touches Tab et Échap, `Input.insertText`). Le MCP chrome-devtools n'était pas disponible (timeout). Aucune permission refusée.

Environnement : copie `laccord_copy_s19g` (migrations rejouées, `ux-seed.mjs --confirm-disposable`, supprimée à la fin), API 3290 et web 3291 (vite dev), arrêtés par PID. `api/.env` non lu, aucune requête vers la production, `laccord_dev` non modifié (seule la copie TEMPLATE l'a lu). Les suites API ont tourné sur la base de test habituelle (`laccord_test`).

## Score : 90 / 100 (seuil 85)
Verdict : seuil numérique atteint ; **un critère d'arrêt reste non satisfait (mot coupé à 200 % / 320 px, défaut 1 ci-dessous)**. À appliquer strictement : FAIL tant que ce correctif d'une ligne de CSS n'est pas fait ; sinon PASS.

| Section | Points | r1 | r2 |
|---|---|---|---|
| 1. Parcours fonctionnel | 30 | 26 | 29 |
| 2. Plafonds et parcours | 20 | 15 | 19 |
| 3. Accessibilité | 20 | 17 | 17 |
| 4. Design, ton | 10 | 8 | 8 |
| 5. API, permissions | 10 | 10 | 9 |
| 6. Technique, non-régression | 10 | 6 | 8 |
| **Total** | 100 | 82 | **90** |

## Vérifications indépendantes (mesures propres, jeu Montclair : 3 lignes « À faire ici » + 3 projets en cours + 1 clos)

1. Plafonds, 375 px (`ux-mesure.mjs`) : tous tenus, 0 cible < 44 px, 1 `h1`, aucun défilement horizontal.
   - Groupe / Projets, administrateur Camille : 39 mots d'interface / 71 totaux / **14 actions** / **934 px** (r1 : 16 / 1055). Membre Paul (3 lignes + « Voir les 3 autres ») : 37 / 72 / **14** / **948 px** (r1 : 16 / 1052).
   - Membres, administrateur (2 demandes) : 30 / 33 / **12** / 800 px (r1 : 15). Membre simple : 17 / 20 / 10.
   - Annonces 33/36/10, Agenda 14/28/11, Clos 34/57/13 (admin) ; projet 29/60/6 (admin), 5 (membre) ; 1280 px : mêmes ordres de grandeur (14 / 863 px et 14 / 907 px).
   - Mes chiffres (934, 948) sont plus bas que ceux du générateur (985, 974) : sa déclaration est prudente, pas gonflée. Les chiffres du générateur ne sont donc plus sous-estimés.
   - Aucune fonction perdue : « Gérer le rôle » pointait vers `/groupes/<id>/membres/<userId>#role` ; le nom du membre mène à la même fiche (`/membres/<userId>`, où se trouvent la liste des rôles et « Continuer vers la confirmation »). Parcours : Membres (1), nom (2), choix du rôle + continuer (3-4), exactement comme avant (le `#role` n'était qu'une ancre). Une phrase « Ouvrez un membre pour gérer son rôle. » l'indique. Le lien « Modifier le rôle » n'est plus visible comme tel : découvrabilité un peu moindre (défaut 6).
2. Menu ⋯ par rôle (rendu serveur, vérifié dans Chrome) : administrateur = Paramètres du groupe, Modération, Transférer l'administration, Quitter ; modérateur (Hugo) = Modération, Mes réglages dans ce groupe, Quitter ; membre (Marie, Paul) = Mes réglages dans ce groupe, Quitter ; suspendue (Sophie) = page « Accès refusé » avec « Voir mes sanctions », aucun menu. « Inviter » : administrateur seulement. `/groupes/<id>/parametres` pour un membre : h1 « Mes réglages dans ce groupe », ni « Confidentialité », ni « Zone sensible », ni « Transférer », ni « Supprimer » dans le HTML ; le modérateur y voit en plus « Journal de modération » (déjà le cas avant la tranche). **Corrigé.**
3. Focus (vrais clics) : « Créer le groupe » réussi -> `H1:Jardiniers R2` ; « Proposer le sujet » réussi -> `H1:Sujet R2 test`. Erreur de validation : focus sur le champ fautif (nom ; titre puis description pour le sujet), `aria-invalid` seulement sur lui, alerte « Il manque le titre du sujet. », même erreur répétée : focus conservé sur le champ. Pièges : **28 appuis réels Tab/Maj+Tab, 0 sortie**, sur Ajouter (375 et 1280), Inviter (375 et 1280) et Un projet (375) ; Échap ferme et le focus revient sur le déclencheur (5/5). **Corrigé.**
4. Invitations : tous les liens actifs sont listés (2 liens : « Lien d'invitation 1 sur 2 », « 2 sur 2 »), chacun avec Copier / Partager / Désactiver ce lien ; confirmation « Désactiver » / « Garder le lien » (Garder : rien désactivé, focus sur « Désactiver ce lien ») ; confirmé : 2 -> 1 lien, `role=status` « Ce lien est désactivé. Un autre lien reste actif. » ; « Nouveau lien » avec **double clic réel : 1 -> 2 liens** (un seul créé) ; « Lien copié. » en `role=status`. **10 ouvertures de la boîte : 1 lien avant, 1 après.** `Cache-Control: no-store` sur `GET /groups/{id}/invitations` (200 et 403), sur `GET /groupes/<id>/inviter` et sur son `__data.json` (`private, no-store`) ; membre : API 403, page 403. Sans JavaScript : `/groupes/<id>/inviter` (Nouveau lien : 1 -> 2, Désactiver : 2 -> 1), `/ajouter?groupe=` (liste complète pour l'administrateur), `/groupes/<id>/membres` fonctionnent.
5. Double soumission : triple clic réel sur « Créer le groupe » avec 2,5 s de latence : « Envoi en cours… » annoncé, bouton `aria-disabled`, **1 seul groupe**. Pendant l'envoi : Échap, croix et Annuler sont ignorés (boîte restée ouverte, 3/3). Navigation arrière pendant l'envoi : le groupe est créé (la requête est partie), aucune navigation surprise. Réponse tardive : la boîte occupée ne peut pas être fermée, donc le scénario « réouverture » n'est pas atteignable en vrai (couvert par les tests unitaires, non rejoué).
6. Demandes : Membres -> ouvrir le bandeau -> Accepter = **2 interactions** ; la ligne « Demandes » de « À faire ici » mène à `/groupes/<id>/membres`. Après Accepter : bandeau 2 -> 1, onglet « Membres, 1 demande », `role=status`, focus sur « Accepter la demande de Luc Petit » ; refus de la dernière : bandeau retiré, focus sur `H2#liste-membres` (« 5 membres »). Panne de l'API : **non vérifiable en réel** avec un seul serveur d'API (la même API sert la page) ; seul le test unitaire la couvre.
7. Texte 200 % (`--fontsize 200`) à 320 et 375 px, administrateur et membre : groupe (4 onglets), projet, `/groupes/<id>/membres`, `/inviter`, `/ajouter`, `/groupes/nouveau`, boîtes Ajouter, Inviter, Un groupe, Un projet, Un sujet : 0 cible < 44 px, aucun défilement horizontal, **un mot coupé : « répondre » (voir défaut 1)**. Clair/sombre et 2 palettes : **non rejoués** (non vérifié).
8. Suites : API **173 fichiers / 2063 tests verts** ; web **54 fichiers / 504 verts** ; composants **25 fichiers / 434 verts** ; `svelte-check` : 941 fichiers, **0 erreur, 0 avertissement** (r1 : 1 avertissement `.chips-row`, supprimé). Routes : `git ls-tree` entre ab496ff et HEAD : identiques ; base 6cdb1c7 -> HEAD : seules `/ajouter` ajoutées ; API ab496ff -> HEAD : 2 lignes dans `groups.ts` (en-tête `no-store`) + 11 lignes de test ; `mobile/` : diff vide depuis 6cdb1c7. Tests modifiés depuis ab496ff : seuls 5 fichiers, retraits d'assertions dictés par le spec (menu par rôle, filtre Clos en texte, bouton « Ajouter » de la page retiré, test « 12 appuis » renommé) ; aucun test supprimé.
9. Régressions : voir défauts 1 à 6 (aucune route, aucun droit, aucune fuite régressés).

## Défauts restants, par gravité

### Majeur (critère d'arrêt de la grille)
1. **Mot coupé à 200 % / 320 px sur l'onglet Agenda du groupe** (administrateur et membre) : la puce d'état « À répondre » d'un sondage se rend « À / répondr / e » (détecteur : `mots coupés : répondre`, rectangle du mot sur 2 lignes, tops 1353 et 1395 ; capture `scratchpad/r2/agenda-320-200.png`). La passe de corrections annonce « aucun mot coupé » sur groupe/projet/boîtes ; elle n'a pas mesuré l'onglet Agenda à 320 px. → Autoriser la puce à passer à la ligne par mots et à s'élargir (`white-space: normal`, `max-width: 100%`, `overflow-wrap: normal`, `padding-inline` réduit sous 22 rem), ou la passer sous le titre en pleine largeur ; rejouer `ux-mesure --fontsize 200 --widths 320` sur les 4 onglets.

### Mineurs
2. **Boutons « Désactiver ce lien » au nom accessible identique** quand il y a 2 liens ou plus (Copier et Partager, eux, portent « Lien d'invitation 1 sur 2 »). Un lecteur d'écran ne distingue pas lequel on désactive. → `aria-label="Désactiver le lien d'invitation 1 sur 2 (créé le …)"`, ou `aria-describedby` vers le libellé du lien.
3. **Feedback pendant une navigation lente après succès** : `AddDialog` met `open = false` avant `await goto(...)` ; avec 1 s de latence, la boîte se ferme et l'utilisateur reste ~2 s (≈ 10 s en vite dev à cause des modules en cascade) sur l'ancienne page sans indication, alors que le groupe est créé (mesuré : `/a-faire` encore affiché 8 s après, puis arrivée sur la page du groupe). En production le délai sera plus court, mais la boîte devrait rester « Envoi en cours… » jusqu'à la fin de `goto`.
4. **Jeton d'invitation dans le journal d'accès de l'API** (`POST /invitations/<jeton>/join`, 18 lignes dans le journal du seed ; 0 dans le journal web et dans le journal de la session d'évaluation). Antérieur à la tranche, déclaré, non corrigé ; la grille (section 5) demande « aucun journal ». → Remplacer le journal Hono par défaut par un journal qui masque `/invitations/*/join`.
5. Barre haute à 320 px / 200 % (capture agenda) : le badge « 6 » de « À faire » chevauche le libellé, hauteur de barre 186 px. Hors tranche (coquille de la tranche 18) mais visible sur les pages de la tranche.
6. Découvrabilité du changement de rôle : plus de lien « Gérer le rôle » par ligne ; seule la phrase « Ouvrez un membre pour gérer son rôle. » et le nom du membre l'indiquent. La page fiche garde les mots « Participants » (fil d'Ariane, « Retour aux participants ») alors que l'onglet s'appelle « Membres ».
7. Message du bandeau après décision : « La demande d'adhésion est acceptée. » ne nomme toujours pas la personne (r1, point 10). « Tous les champs sont obligatoires » dans la boîte du sujet va à l'encontre de la règle « aucun (obligatoire) » du barème de texte (choix déclaré du générateur).

## Comparaison avec la première évaluation
- Plafonds dépassés et sous-déclarés : **corrigés et reproduits** (14 / 934 px et 14 / 948 px ; Membres 12). Aucune fonction perdue.
- Menu ⋯ ouvert à tous : **corrigé** (4 rôles vérifiés, page paramètres réduite pour un membre).
- Focus sur `BODY` après succès : **corrigé** (H1 de la page d'arrivée). Focus après erreur : **corrigé** (champ fautif).
- Invitations (un seul lien montré) : **corrigé** (tous les liens, confirmation, double clic sans doublon). `no-store` ajouté.
- Double soumission, boîte occupée : **corrigés** et vérifiés en vrai.
- Avertissement `svelte-check` : supprimé. Suites : API 2062 -> 2063, web 486 -> 504, composants 399 -> 434.
- Régression nouvelle : aucune fonctionnelle. Le mot coupé de l'Agenda n'était pas testé en r1 (non vérifié) ; il n'est pas démontré qu'il soit introduit par la passe.

## Ce qui n'a pas pu être vérifié
- `scripts/ci.sh` complet, tests mobile et `flutter analyze` (non rejoués) ; 3 exécutions de la suite API (une seule) ; test de mutation (consigne de ne pas modifier le code) ; `openapi.json` vs `openapi:print` (non rejoué, mais aucune route ni schéma modifié par le diff).
- Panne simulée de l'API sur le bandeau des demandes (impossible avec une seule API) ; réponse tardive après réouverture de la boîte (inatteignable dans l'interface, tests unitaires seulement) ; ré-annonce par lecteur d'écran de la même erreur (focus constaté, annonce non écoutée).
- Texte 200 % en sombre et dans les 2 palettes ; contrastes de la passe (états `aria-disabled`, anneau du titre) non recalculés ; lecteur d'écran réel ; zoom navigateur réel (simulation `html{font-size}`) ; 640 px ; validation du projet via la boîte « Un projet » jusqu'au succès.
- Mesures faites en `vite dev` (pas le build de production) : les latences de navigation du défaut 3 sont donc majorées.
