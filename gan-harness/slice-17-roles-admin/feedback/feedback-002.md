# Évaluation — Tranche 17 — Itération 002 (réévaluation après corrections, dernier commit db9755a)

Mode atteint : `playwright` (playwright-core + Chrome sans interface, profil temporaire). API 3221 et web 3220 lancés par moi sur la base jetable `laccord_copy_ev17b`, MAIL_DRIVER=console, secrets bidons distincts. Jamais `api/.env` ni production ; `laccord_dev` intacte.

## Verdict : PASS — 92/100 (seuil 85, aucune case non cochée aux sections 1 et 2)

| Section | Points | Note |
|---|---|---|
| 1. Parcours fonctionnel (35) | 34 | R-03 corrigée ; transfert, issues du dernier administrateur, journal vérifiés dans le navigateur |
| 2. Règles et cas limites (25) | 23 | permissions, validation, concurrence, non-régression ; défaut mineur sur le choix du transfert |
| 3. Intégrité des données (15) | 14 | migration, invariant SQL, journal sans PII ; rollback non rejoué (testé par le générateur) |
| 4. Qualité technique (10) | 8 | suites vertes ; `ci.sh`, `flutter test` et `analyze` non rejoués (demandé) |
| 5. Accessibilité (15) | 13 | structure, clavier, cibles, contraste vérifiés ; 200 % simulé par 640 px, pas de lecteur d'écran |
| **Total** | **92** | |

## Corrections de l'itération 001 : vérifiées

**C1, R-03 avec un administrateur suspendu par sanction : corrigé.** Reproduction rejouée sur API et Postgres réels, groupe adm1 + adm2 :
- adm1 suspend adm2 (201), puis adm1 auto-rétrograde en MEMBRE ou MODÉRATEUR → **409 `LAST_ADMIN`** (c'était 200).
- adm1 `quitter` → 409 `LAST_ADMIN`. adm1 se suspend lui-même (dernier administrateur effectif) → 409 `LAST_ADMIN`.
- adm1 transfère à un membre (200) : le groupe garde un administrateur effectif.
- Expiration : après passage de `expireAt` dans le passé, adm2 agit de nouveau (200) et adm1 peut se rétrograder (200). Le premier essai m'avait donné 403 à cause de mon propre UPDATE : la colonne est sans fuseau et mon `now()` était en heure locale. Ce n'est pas un défaut.
- Exclusion de l'administrateur suspendu par adm1 : 201, adm1 reste administrateur.
- Suspensions croisées adm1 / adm2 en parallèle, 15 essais : toujours `201 / 409:LAST_ADMIN` (ou l'inverse), jamais deux suspensions.
- Suspension contre deux auto-rétrogradations en parallèle, 15 essais : au moins un administrateur effectif à chaque fois.
- Non vérifié : l'exclusion de l'administrateur effectif par un administrateur suspendu (impossible, un suspendu ne peut pas agir), l'anonymisation avec héritier suspendu en direct (couverte par les tests d'intégration du générateur), et le départ d'un administrateur déjà suspendu (limite déclarée).

**M1, message du perdant de course : corrigé.** « Vos droits d'administrateur ont changé pendant l'opération : rechargez la page. » (403 `FORBIDDEN`), constant sur 10 essais croisés.

**Message de promotion refusée : corrigé.** « Cette personne ne peut pas devenir administrateur pour le moment. » ne révèle plus la suppression de compte (rôle et transfert, `TARGET_DELETION_PENDING` conservé comme code).

**503 `BUSY`.** Non reproduit : aucune charge n'a fait expirer le verrou. Je n'ai vu aucun 500 sur toutes les requêtes de cette passe. Le test unitaire du générateur est la seule preuve.

**Mineurs d'itération 001 : corrigés.** Les liens « (ouvrir la fiche) » de Participants et les liens du centre de modération ne figurent plus dans les cibles < 44 px mesurées à 375 px. Les radios de rôle mesurent 24 px et leur libellé couvre la ligne de 44 px. Sur la fiche, la section Rôle est remplacée par « X est suspendu pour le moment : son rôle ne peut pas être changé tant que la suspension dure. » pour un membre suspendu (statut stocké ou sanction en cours).

## Parcours web (avec et sans JavaScript, 375 px)

- **Fiche → confirmation → succès** : un seul `h1` par page, `role="status"` « Le rôle a été modifié. Rôle actuel : Modérateur. ». Le message du succès est à usage unique : après rechargement il a disparu, et `?role=modifie` forcé n'affiche rien.
- **Transfert** : zone sensible des paramètres → page de choix (liste de radios, un membre suspendu par sanction désactivé avec le texte « suspendu : ne peut pas devenir administrateur », les autres administrateurs non proposés) → page de confirmation explicite (conséquences dites en toutes lettres, « Annuler, choisir une autre personne ») → `?transfert=ok` avec `role="status"` « L'administration a été transférée. Vous êtes maintenant modérateur de ce groupe. ». En base : ancien administrateur MODÉRATEUR, nouveau ADMINISTRATEUR. Identique avec et sans JavaScript.
- **Journal** : « Evadm1 a transféré l'administration à Evmem1 et a pris le rôle Modérateur. », une seule entrée par transfert, `resumeJson` sans adresse ni nom (identifiants et rôles).
- **Ancien administrateur** : `GET parametres/transfert` et `membres` → 403 ; `invitations` et `parametres/anonymat` → 404 ; `PATCH` de rôle → 403. La page `moderation` répond 200 (rôle de modérateur, cohérent).
- **Liens issus de « quitter » et de la suppression de compte** : le seul administrateur est refusé, `role="alert"` avec « Désigner un autre administrateur » (focus sur l'alerte avec JavaScript), lien vers `parametres/transfert`. Après transfert, quitter et suppression de compte sont acceptés (`/compte-en-suppression`, 30 jours, annulable).
- **Accessibilité** : aucun débordement horizontal à 320, 375 et 640 px (équivalent de 200 % sur 1280 px) sur la fiche, les paramètres et le transfert. Parcours clavier sur la fiche : focus visible partout (contour de 3 px), les radios se cochent à la barre d'espace, Entrée soumet. Contrastes mesurés : texte principal 13,98:1, texte secondaire et option désactivée 8,77:1 (plus d'opacité réduite).
- Aucune erreur 500 pendant toute la passe.

## Défauts restants

### Mineur
1. **Le choix de transfert propose une personne que l'API refusera.** Reproduction : une personne dont la suppression de compte est demandée (ici Evdelreq) apparaît comme option active sur `/groupes/{id}/parametres/transfert`. Après la confirmation, l'API répond 409 `TARGET_DELETION_PENDING` avec « Cette personne ne peut pas devenir administrateur pour le moment. ». Correction : exposer ce statut au web et désactiver l'option comme pour les suspendus, ou l'omettre.
2. **Un administrateur déjà suspendu qui quitte ou est exclu reste traité comme actif** par `leaveMembershipUnlessLastAdmin` (limite déclarée par le générateur : au pire un refus). À rendre cohérent avec le comptage des autres administrateurs effectifs.
3. **Un compte en suppression demandée reste modifiable en MODÉRATEUR ou MEMBRE** (choix déclaré). Le message général « Seul un administrateur actif… » vaut aussi pour les rôles inconnus ; sans incidence.
4. Texte du choix de transfert : le rôle puis « — suspendu : ne peut pas… » sont deux spans collés, sans espace pour un lecteur d'écran (« Membre— suspendu »). Ajouter une virgule ou un espace.

## Régressions

Aucune. Pas de variable d'environnement nouvelle, `mobile/` non modifié (l'openapi ajoute des champs additifs `suspended` et un 503).

## Vérifications techniques

- **Migration** : copie fraîche de l'état de `laccord_dev` : `migrate deploy` OK, `migrate diff` vide (aucune migration ajoutée depuis l'itération 001). Rejeu depuis base vierge (itération 001) toujours valable.
- **API** : 1 exécution complète, 168 fichiers et 2026 tests verts (baseline 1951).
- **Web** : 373 tests unitaires verts. **Composants** : 320 verts (baselines 347 et 290).
- **Concurrence rejouée sur la nouvelle version** : rétrogradations croisées à deux et trois, rétrogradation contre départ, deux départs contre rétrogradation, transferts croisés et en double, transfert contre rétrogradations, 8 appels identiques. 0 anomalie, journal sans doublon (une entrée pour 8 appels identiques).
- **Permissions négatives et IDOR** : résultats identiques à l'itération 001 (403 uniforme, 404 uniforme pour les cibles hors groupe, 400 pour NUL, aucun 500).
- **Invariant SQL** : aucun groupe « EV17 » avec des membres actifs mais sans administrateur actif après toutes les passes.
- **Non vérifié** : `scripts/ci.sh` complet, `flutter analyze` et `flutter test` (demandé de ne pas rejouer), trois exécutions API, zoom navigateur réel à 200 %, lecteur d'écran, rollback de la transaction rôle + journal, 503 `BUSY` en charge réelle.
