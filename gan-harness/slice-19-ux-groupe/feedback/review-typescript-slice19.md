# Revue TypeScript / Svelte 5 - tranche 19 (e48e0ea..ab496ff)

Portee : web/ (boite Ajouter/Inviter, formulaires partages, pages groupe et projet) et GET /groups/{groupId}/invitations.
Verifie : svelte-check = 0 erreur, 1 avertissement (.chips-row). api/.env non ouvert.
Verdict : BLOQUANT (2 constats HIGH), plusieurs MEDIUM.

## HIGH

### H1. "Nouveau lien" ne desactive pas l'ancien : des liens actifs deviennent invisibles
- web/src/lib/components/InviteForm.svelte (formulaire ?/generate), api/src/domain/groupService.ts:368 (createInvitation ne revoque rien), web/src/routes/groupes/[id]/inviter/+page.server.ts (active[0]), AddDialog.svelte:221 (reloadInvite).
- Scenario : l'admin a le lien A, clique "Nouveau lien" -> B cree, l'UI n'affiche que B. A reste valide mais invisible. L'admin clique "Desactiver ce lien" (B) et lit "Ce lien est desactive." ; la liste recharge et affiche A comme lien actif. Un double clic sur "Creer un lien" donne aussi deux liens dont un seul visible (voir M1).
- Impact : liens d'invitation actifs que l'administrateur ne voit ni ne peut revoquer depuis l'UI, message de succes trompeur.
- Correctif : soit "Nouveau lien" revoque les liens actifs du groupe dans la meme transaction que la creation, soit l'UI liste TOUS les liens actifs (la route les renvoie deja) avec un "Desactiver" par ligne. Ne pas afficher "Ce lien est desactive." s'il reste un lien actif.

### H2. reloadInvite : reponse tardive qui ecrase une autre vue, erreurs avalees
- web/src/lib/components/AddDialog.svelte:221-231.
- (a) Pas de garde de fraicheur (requestId ne sert qu'a load). Scenario : l'admin clique "Creer un lien", ferme la boite (Echap), ouvre "Ajouter" ; la reponse arrive, view passe a "inviter" DANS la boite Ajouter (titre "Que voulez-vous ajouter ?", contenu "Inviter"). view.kind n'est teste qu'avant le await.
- (b) "if (!response.ok) return;" et aucun try/catch : le lien est cree cote serveur mais l'UI ne change pas, sans message ; l'admin reclique (cf. H1). Une coupure reseau leve une promesse rejetee non geree dans le callback d'enhance.
- Correctif : ++requestId avant le fetch et comparaison apres ; verifier view.kind === "inviter" && view.groupId === groupId apres l'await ; try/catch avec form = { error: "..." } ; mieux, renvoyer la liste dans la reponse de l'action (generate renvoie deja invitation) et supprimer le second aller-retour.

## MEDIUM

### M1. Aucune protection contre la double soumission
- GroupForm.svelte, ProjectForm.svelte, SujetForm.svelte (use:enhance), InviteForm.svelte, RequestsBanner.svelte:60-66, AddDialog.svelte:202-219 (handler).
- Scenario : double clic sur "Creer le groupe" -> deux POST -> deux groupes. Double clic sur "Accepter" : le second POST echoue (deja validee) et affiche une erreur apres un succes.
- Correctif : etat pending dans submit (disabled/aria-disabled sur le bouton, remis a faux dans le callback), helper commun.

### M2. Boite fermee pendant l'envoi : l'action aboutit et navigue quand meme
- AddDialog.svelte:202-219 ; Dialog.svelte (contenu rendu seulement si open).
- Scenario : envoi de "Creer le projet" puis Echap/Fermer avant la reponse. Le formulaire est demonte mais le callback tourne : goto(result.location) s'execute (navigation non voulue apres une fermeture explicite) ; en cas d'echec, form est ecrit pour une boite fermee. Le projet est cree alors que l'utilisateur croit avoir annule.
- Correctif : bloquer Fermer/Echap/fond/Annuler pendant l'envoi, ou annoncer l'etat.

### M3. Une navigation en cours ferme une boite que l'utilisateur remplit
- AddDialog.svelte:164-167 (afterNavigate ferme toujours).
- Scenario : clic sur un lien lent, puis clic sur "Ajouter" et debut de saisie ; la navigation se termine, la boite se ferme, saisie perdue (contredit la regle "aucune perte de saisie silencieuse" de Dialog).
- Correctif : fermer seulement si la navigation vient de la boite (drapeau pose avant goto ou avant le clic sur une ligne "navigation normale"), ou ne pas fermer si la boite a ete touchee.

### M4. Focus apres une ligne "navigation normale" (annonce, evenement, sondage, rejoindre)
- AddDialog.svelte:164 et :196 ; Dialog.svelte hide().
- restoreFocus reste a true pour ces lignes : a la fermeture par afterNavigate le focus est rendu au bouton "Ajouter" de la page precedente (ou a #contenu s'il est demonte), pas au contenu de la nouvelle page. Seul le succes d'un formulaire met restoreFocus = false.
- Correctif : restoreFocus = false dans afterNavigate, true seulement pour Echap/Fermer/Annuler. Non verifie en navigateur : le focus() sur #contenu fait par hide() avant la fin de goto peut etre ecrase par le repositionnement de SvelteKit.

### M5. Chargements sequentiels de donnees independantes
- web/src/routes/groupes/[id]/+page.server.ts:77-84 : requests, participants, todo, steps attendus en serie alors qu'ils sont independants (un Promise.all existe juste au-dessus). Latence additive pour un admin sur l'onglet Projets.
- Correctif : un seul Promise.all.

### M6. Erreurs avalees sur la page du groupe
- +page.server.ts:77 : soft(listMembershipRequests, []) renvoie [] sur toute ApiError (5xx compris) : l'admin voit "aucune demande" quand l'API est en panne. :81 (todo) et :84 (steps) : catch qui renvoie null et attrape aussi les erreurs de programmation.
- Correctif : ne degrader en silence que 403/404 ; sur 5xx afficher un StatusMessage (comme listFailed pour les invitations) ; limiter le catch de todo a ApiError.

### M7. Divergence boite / page de repli
- AddDialog.svelte:178-190 vs web/src/lib/addOptions.ts:55-60 : avec contexte projet ET plusieurs projets ouverts, la page de repli va directement au formulaire du projet de contexte, la boite affiche une liste de projets.
- Projet clos : la page de repli affiche ReadOnlyBanner (condition status CLOS et closedAt), la boite un message generique (condition closed seule) ; un projet CLOS sans closedAt affiche le formulaire dans la page.
- Inviter : un 403 (admin retrograde) donne listFailed = true dans la boite (addData.ts, cas inviter) au lieu d'un refus.
- Correctif : un module de decision partage (projet clos / droit) appele par les deux chemins ; traiter 403 comme refus.

### M8. Types laches / casts aux frontieres
- AddDialog.svelte:132 et :226 : cast "as DialogPayload" sur response.json() sans validation ; un 200 non conforme (page HTML d'un proxy, objet d'erreur) entre dans applyPayload dont le switch n'a pas de default : la vue reste "chargement" indefiniment. Ajouter un default vers la vue "erreur" ou un garde de type.
- AddDialog.svelte:40 et :210 : form en Record<string, unknown> passe a des composants qui attendent { name?: string; error?: string } (svelte-check accepte car type faible). Utiliser une union des formes d'echec.
- ajouter/+page.server.ts et +server.ts : cast de user.memberships en MembershipLike[]. Typer MembershipLike depuis le contrat.
- AddDialog.svelte:234 : action.search.includes("revoke") detecte l'action par sous-chaine ; comparer a "?/revoke".

## LOW

- L1. Code mort : .chips-row (web/src/routes/groupes/[id]/+page.svelte:498-503, seul avertissement svelte-check). Parametre onSuccess de handler() jamais fourni (AddDialog.svelte:202,213) : un resultat "success" ne fait rien et n'informe pas l'utilisateur. Selecteur redondant dans TopBar.svelte:177-178 (".main-nav :global(.item.add)" et ".item.add"). action.pathname modifie dans handler (AddDialog.svelte:203-204) duplique l'attribut action deja reactif.
- L2. $effect qui ecrit de l'etat pour se reinitialiser (InviteForm.svelte:41-45 : confirming/notice sur changement de invitation.id). Preferer un bloc key sur invitation?.id.
- L3. Dialog.svelte:77-83 : si open est vrai avant que dialog soit lie, show() retourne sans ouvrir mais wasOpen passe a true : la boite ne s'ouvrira jamais. Ne poser wasOpen qu'apres une ouverture reussie.
- L4. Dialog.svelte:120 : un glisser-selectionner qui commence dans la boite et finit sur le fond ferme la boite (cible du click = dialog) si rien n'est saisi. Utiliser pointerdown + pointerup sur la meme cible.
- L5. L'interception de clic (AddDialog.svelte, onMount) ignore target=_blank et download : aucun lien actuel n'en porte, contrat implicite.
- L6. Encodage incoherent : action encodee (encodeURIComponent du groupId) mais cancelHref non encode dans AddDialog (vues projet et sujet) ; sans consequence tant que isValidId filtre.
- L7. Deux liens nommes "Ajouter" sur les pages groupe/projet (barre du haut + en-tete) : preciser le nom accessible de l'un.
- L8. StatusMessage focusable : une seconde erreur identique ne redonne pas le focus (l'effet depend de la valeur de message).
- L9. API GET /groups/{groupId}/invitations : 403 pour toute erreur du service, voulu (corps identiques, teste). L'URL complete avec jeton est renvoyee a chaque lecture (admin actif seulement), coherent avec la fonction.

## Tests

- T1. afterNavigate est neutralise (web/tests/component/slice19.test.ts:34) et goto est un mock : M3 et M4 ne sont pas testes. Le test de succes "sans rendre le focus au bouton d'origine" prouve seulement restoreFocus = false et le focus de hide(), pas le comportement avec SvelteKit.
- T2. La doublure d'enhance (slice19.test.ts:17-31) appelle submit puis le callback sans fetch ni double soumission : rien ne couvre M1, M2, H2. Aucun test de reloadInvite, de "Nouveau lien" ni de "Desactiver" dans la boite (seules les URL d'action sont verifiees, :209-212).
- T3. web/tests/component/dialog.test.ts : le test "12 appuis sur Tab" simule lui-meme la tabulation native (focus manuel si non empeche) ; il verifie surtout la doublure. showModal et close sont remplaces par un attribut open : inertie de l'arriere-plan, backdrop et Echap natif (cancel) ne sont pas exerces. Le test "texte agrandi" lit le source Dialog.svelte par regex (break-word, 100dvh) : ne prouve rien sur le rendu (la chaine peut etre dans un commentaire ou une media query).
- T4. enhanceState.result (slice19.test.ts, vi.hoisted) est un etat partage jamais remis a zero : l'ordre des tests compte. Reinitialiser dans beforeEach.
- T5. Nombreux expect(getBy...).toBeTruthy() : redondants (getBy leve deja), sans faux positif.
- T6. API : test Prisma et tests de route solides (tri, expiree/revoquee, isolation inter-groupes, 403 identiques, lecture sans creation). Reserve : l'aide invite() mute inv.createdAt sur l'objet renvoye par le depot memoire (couplage au double).

## Ce qui est correct

- Lecture seule de l'invitation a l'ouverture (jamais de creation sans action explicite) ; route API protegee par requireActiveAdmin, 403 sans fuite d'existence ; tri deterministe (createdAt desc, id desc) en Prisma et en memoire.
- /ajouter : une seule logique serveur (addData.ts) pour la page de repli et la boite ; le contexte groupe/projet de l'adresse ne donne aucun droit (appartenance ACTIVE, projet EN_COURS du bon groupe, sinon ignore sans erreur) ; lignes interdites absentes ; no-store et Vary Cookie sur le JSON ; isValidId avant tout appel.
- Le chemin sans JS est reel : declencheurs = vrais liens, memes composants et memes actions, revalidation serveur (trim vide refuse), InviteForm sans bouton inerte tant que hydrated est faux.
- Dialog : dialog natif + showModal, aria-labelledby, retour du focus au declencheur (isConnected verifie), defilement restaure au nettoyage, Echap toujours actif, fond sans perte de saisie ; l'effet est isole par untrack (pas de boucle).
- load protege par requestId contre les reponses obsoletes ; ecouteur de clic en capture retire au demontage ; modificateurs de clic respectes.
- Runes : $derived pour title, message, hasExtra, stepsOpen ; l'effet de la page groupe a un AbortController et un nettoyage ; pas de any ; le seul point d'exclamation (choice.projects[0]) est garde par length === 1.
- Pas d'eval ni de HTML brut ; contenu utilisateur echappe (data-ugc).
- Anciennes adresses d'onglets (onglet=clos|participants) couvertes par parseGroupTab et ses tests ; hideBreadcrumb pose seulement dans l'etat actif.

## Ordre de correction conseille
1. H1 et H2. 2. M1 + M2 (etat pending commun). 3. M3 + M4 avec un test sans mock d'afterNavigate. 4. M5, M6, M8. 5. Nettoyage L1.
