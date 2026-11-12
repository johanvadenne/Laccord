# Generator State — Tranche 22 (fusion des tranches 22 et 23 du plan UX : annonces, agenda, boîtes de création, paramètres, modération, compte, accès extérieur, bilan)

**Boucle ALLÉGÉE** : aucun changement dans `api/`, `mobile/` ni `openapi/` (déclaré ; vérifié en fin de tâche par `git diff --stat`). Un evaluator plus une revue d'accessibilité.

Environnement de travail : copie jetable `laccord_copy_s22` (créée par `node scripts/copy-dev-db.mjs create laccord_copy_s22`, migrations rejouées avec `prisma migrate deploy` : « All migrations have been successfully applied »), API 3340 (`MAIL_DRIVER=console`), web 3341 (`vite dev`). PID lancés par moi : API 17240, web 22476 (fichier `.devdata/s22/pids.txt`, ignoré par git). `laccord_dev` jamais touchée, `api/.env` jamais lu. Jeu : `node scripts/ux-seed.mjs --api http://localhost:3340 --api-log .devdata/s22/api.log --confirm-disposable laccord_copy_s22 --suffix s22 --out .devdata/s22/seed.json`.

## État de la tranche (honnête)

LIVRÉ : jeu pire cas (`--pire22`), onglets Annonces et Agenda réels (liste blanche liste, vue, tout ; 5 lignes ; Voir les N autres ; message de création focalisé puis URL nettoyée ; keepfocus), reliquat G-1 (Valider un point visible, noms distincts des boutons par option, Responsable accordé, MemberLink list 44 px), tests.
NON FAIT (arrêt faute de capacité, à reprendre) : boîtes de création annonce, événement, sondage et leur parseDialogHref ; cure des fiches et pages invites, modifier, partage ; paramètres à sections ; modération à onglets ; compte, connexion, accès extérieur, pages d erreur ; bilan-web.md ; suppression de code ; mesures G-3, tâches 7, 10, 12 ; Chrome réel (piège de focus, double soumission) ; tests de soumission HTML ; a11y contraste ; `ci.sh` complet non rejoué. Aucune mesure « tenue » hors celles ci-dessous.

MESURES (commande : `node scripts/ux-mesure.mjs --web http://localhost:3341 --api http://localhost:3340 --api-log .devdata/s22/api.log --as camille.roux.s22e@example.test --sessions … --routes "/groupes/<id>?onglet=annonces,…agenda" --widths 375,1280`, groupe pire cas de `seed2.json`) : Annonces 44/80/15/1092 px (plafond 45/110/18/1300 : tenu) ; Annonces tout=1 52/99/16/1231 ; Agenda événements 52 mots UI (plafond 45 : DÉPASSÉ de 7, dates et puces en texte), 94 mots, 15 actions, 1139 px ; Agenda sondages 48 mots UI (plafond 45 : dépassé de 3), 14 actions, 1066 px. 0 mot coupé à 200 % sur 320 px pour les deux onglets. Pages de détail du sujet : correctifs faits, NON mesurés.

ÉCARTS : Agenda au-dessus du plafond de mots ; pas d événement à 60 inscrits dans le jeu (60 comptes requis) ; svelte-check 0/0 ; suite unitaire web : 56 fichiers, un test aligné (slice19Group) puis vert, suite complète non rejouée après les derniers ajouts.

## Vérifications préalables (consignées avant tout code)

- **(a) Routes avant** : `gan-harness/slice-22-captures/routes-web-avant.txt` (154 fichiers `+page*` / `+server*`) et `routes-api-avant.txt` (180 chemins de `openapi/openapi.json`, empreinte SHA-256 `1b8643b3fc78ce5c…`). Comparaison en fin de tâche (section « Routes avant / après »).
- **(b) Inventaire des actions serveur du web** (pages touchées), état de départ :
  - groupes/[id]/annonces : `nouvelle?/publier`, `nouvelle?/revenir`, `[id]?/confirmerLecture`, `?/epingler`, `?/desepingler`, `?/retirer`, `modifier?/enregistrer`, `modifier?/revenir`, `[id]/vue` (POST).
  - sondages : `nouveau?/enregistrer`, `[pollId]?/repondre`, `?/cloturer`, `?/creerDebat`, `?/creerEvenement`.
  - événements : `nouveau?/enregistrer`, `[eventId]?/repondre`, `?/annuler`, `?/retirer`, `?/retirerReponse`, `?/valider`, `?/refuser`, `calendrier.ics` (GET), `modifier?/enregistrer`.
  - paramètres du groupe : `?/updateAnonymatMode`, `?/updateNomsExiges`, `?/updateAnnonces`, `?/updateSondages`, `?/updateSeuilMasquageAuto`, `transfert/confirmer` (default).
  - modération : `?/traiterSignalement`, `?/revelerIdentite`, `?/appliquerSanction`, `?/examinerContestation` ; membres : `?/validate`, `?/refuse`, `[userId]/role` (default) ; `quitter` (default) ; `mes-sanctions?/contester`.
  - compte : `/parametres?/name`, `?/groupName`, `affichage?/save`, `aide?/resetDiscovery`, `appareils?/revoke`, `?/revokeAll`, `connexion?/request`, `?/confirm`, `donnees?/requestExport`, `?/revokeExport`, `donnees/suppression?/delete`, `notifications?/setGeneral`, `?/setGroup`.
  - connexion : `connexion` (default), `connexion/code?/verify`, `?/resend`, `connexion/confirmer`, `bienvenue`, `compte-en-suppression?/cancel`, `rejoindre`, `rejoindre/[token]`.
  - accès extérieur : `i/[token]?/repondre`, `i/[token]/supprimer?/confirmer`, `p/[token]/rejoindre?/connexion`, `?/rejoindre`, `ne-plus-ecrire/[token]?/confirmer`, `donnees/telechargement/[token]/[fichier]` (GET).
  - La table « action -> emplacement final -> test » est complétée plus bas (section « Table des actions »).
- **(c) Récurrence d'événement** : `grep -rli "recurr|rrule"` dans `web/src` et `openapi/` : aucune occurrence. Non créée.
- **(e) Longueurs maximales** (constantes de l'API relues dans `api/src/contract/index.ts`) : titre d'annonce 120, texte 5 000 ; titre d'événement 120 ; question de sondage 200, réponse 100, 10 réponses au plus. Le compteur « n / max » n'est affiché que s'il reprend ces constantes.
- **(k)/(h) Paramètres de requête existants** : `/groupes/[id]` : `onglet`, `filtre`, `q` ; `/annonces` : `onglet` (en-cours, archives, retirees), `q`, `projet`, `niveau`, `debut`, `retiree` ; `/agenda` : `vue` (liste, calendrier), `passes`, `mois`, `categorie`, `projet`, `debut`, `retiree` ; `/sondages` : `onglet` (en-cours, termines), `format`, `projet`, `debut`. Les adresses des onglets du groupe utilisent `onglet`, `liste`, `vue`, `tout` : aucune collision DANS la page du groupe ; `vue` a un autre sens sur `/agenda` (calendrier), sans conflit puisque ce sont deux routes.

(Les vérifications (d), (f), (g), (i), (j), (l), (m) sont consignées plus bas avec leurs résultats.)

