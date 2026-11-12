# Revue de securite - tranche 19 (e48e0ea..ab496ff)

Lecture seule du code. Aucun secret lu (api/.env non ouvert). Constats verifies dans le code.

## Synthese
- CRITIQUE : 0
- ELEVE : 0
- MOYEN : 0
- FAIBLE / INFO : 3

## Constats

### F-1 (FAIBLE) Reponse API GET /groups/{groupId}/invitations sans `Cache-Control: no-store`
- api/src/routes/groups.ts:168-179. La reponse contient des jetons (`url` = `/rejoindre/<jeton>`), sans en-tete de cache (aucun `no-store` dans api/src hors routes specifiques : externalAccess, dataExport...).
- Scenario : un proxy/cache intermediaire mal configure entre le BFF et l'API pourrait conserver la reponse. Le client habituel est le BFF serveur-a-serveur (pas de cache navigateur), donc impact faible.
- Correctif : `c.header("Cache-Control", "no-store")` (et `Vary: Authorization`/cookie selon l'auth) avant `c.json`.

### F-2 (FAIBLE) Page HTML /groupes/[id]/inviter (et donnees `__data.json`) portant le jeton sans `no-store`
- web/src/routes/groupes/[id]/inviter/+page.server.ts:19-37 renvoie `invitation.url` dans les donnees de page. hooks.server.ts:27-31 n'applique `no-store` qu'aux chemins publics ; la page d'invitation (admin) n'en beneficie pas. SvelteKit ne pose pas de Cache-Control sur le SSR. Sans validateur (Last-Modified/ETag), le cache heuristique est improbable, mais le bouton Retour / bfcache peut re-afficher le lien (poste partage). Le jeton etait deja expose par l'action `generate` avant la tranche ; la nouveaute est qu'il est present a chaque ouverture.
- Correctif : dans `load` de inviter, `event.setHeaders({ "cache-control": "no-store" })`.

### F-3 (INFO) Pas de limitation de debit propre a la route de liste
- Route authentifiee, reservee a l'admin, 403 uniforme : pas d'enumeration exploitable. Rien a corriger, a surveiller si un limiteur global existe deja.

## Points verifies OK

1. Controle d'acces API (groupService.ts:381-386) : `requireActiveAdmin` -> `findMembership(user, group, now)` + `isActiveAdministrator`. Moderateur, membre, SUSPENDU, EN_ATTENTE, PARTI, non-membre : 403. Test routesSlice19Invitations.test.ts:92-114 couvre ces cas dont groupe inconnu. `requireAuth` en middleware (groups.ts:158) : 401 sans session.
2. Enumeration : groupe inexistant, ID invalide et non-membre renvoient le meme 403 et le meme corps (groups.ts:169-170) ; aucun 404 distinguable. Parametre `groupId` simple `z.string()` mais utilise uniquement en parametre Prisma (pas d'injection).
3. Liens actifs seulement (prismaGroupRepo.ts:306-311) : `revokedAt: null` et `expiresAt` null ou > now, filtre `groupId` strict. Aucun renseignement sur les utilisateurs ayant utilise le lien (schema contract.ts:285-293).
4. Jeton jamais journalise : le logger Hono (app.ts:149) n'enregistre que methode+chemin (le chemin de cette route ne contient pas le jeton) ; aucun console.* dans la route ou le service. (Hors perimetre : GET /invitations/{token} met le jeton dans le chemin, donc dans le journal d'acces ; comportement anterieur.)
5. Copie/partage (InviteForm.svelte:46-62) : `clipboard.writeText` et `navigator.share({url})` n'ajoutent le jeton ni a l'URL de la page, ni a une query, ni a l'historique. Le champ est `readonly`, rendu par attribut Svelte (echappe). Referrer-Policy `same-origin` sur tout le site (hooks.server.ts:26) : le jeton ne fuit pas vers l'exterieur par Referer.
6. Boite « Ajouter » : `/ajouter/+server.ts` : api.me (401 sans session via ApiError), `Cache-Control: no-store` + `Vary: Cookie`, erreurs sans stack (ApiError -> code/message, autre -> 502 generique). Le payload `inviter` n'est construit que pour un membre ACTIF ADMINISTRATEUR (addData.ts:164-181) puis l'API reverifie ; ligne de liste sans jeton.
7. IDOR groupId/projectId du contexte (addData.ts:80-105) : `isValidId` puis appartenance ACTIVE exigee ; projet verifie via l'API (getProjectOnce) puis appartenance au groupe du projet ; contexte inconnu/suspendu (403/404 de listProjects) ignore sans erreur ni fuite d'existence. Lignes de droits calculees cote serveur (buildAddRows) et reverifiees par chaque page/action cible (l'API reste l'autorite).
8. Vues `projet`/`sujet`/`inviter` : memes controles que les pages de repli ; refus uniforme « introuvable ou pas d'acces » sans distinguer 403/404.
9. Formulaires en boite : memes actions serveur que les pages (`?/generate`, `?/revoke`, creation) ; garde d'origine globale (hooks.server.ts:14-20 via isSameOriginRequest) protege toutes les requetes non sures. `action.pathname` pour le sujet est construit avec `encodeURIComponent(sujetProjectId)` (AddDialog.svelte:~190) et l'id vient d'une liste serveur.
10. Redirections ouvertes : `goto(result.location)` (AddDialog.svelte:~209) n'utilise que des redirections renvoyees par les actions serveur (chemins internes construits cote serveur) ; aucun `redirect` base sur un parametre de requete. `parseDialogHref` rejette toute origine differente (addOptions.ts:84-92). `?onglet=` : liste blanche (groupTab.ts:20-34), valeur inconnue -> Projets ; `groupTabHref` encode l'id.
11. Decision des demandes : droits cote serveur. Le load ne lit les demandes que si `isAdmin` ; les actions `valider`/`refuser` (groupes/[id]/+page.server.ts:119-153) valident l'id (`isValidId`) et appellent l'API qui impose l'administrateur actif ; le masquage UI (RequestsBanner) n'est pas la seule barriere.
12. XSS : aucun `{@html}` hors Icon.svelte (constantes internes `PATHS[name]`). Noms de groupe/projet/sujet affiches par interpolation Svelte (echappement automatique), y compris titre de boite, onglets et /ajouter/+page.svelte. Hrefs construits avec `encodeURIComponent` (addOptions.ts:46-69) ; /ajouter/+page.svelte:16 interpole `project.id` issu de l'API (cuid), non controle par l'utilisateur.
13. BFF : `api.listActiveInvitations` utilise le tag `u\`...\`` (api.ts:404-405) qui applique `encodeURIComponent` a `groupId` ; l'identifiant est de plus valide par `isValidId` avant l'appel dans addData.ts. Pas de traversee de chemin possible.
14. `groupes/nouveau`, `sujets/nouveau` : ajout de controles « champ vide » avant le schema zod, sans regression de validation.

## Recommandations
Appliquer F-1 et F-2 (deux lignes, defense en profondeur). Aucun blocage pour la mise en production.
