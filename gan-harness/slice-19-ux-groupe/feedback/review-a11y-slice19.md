# Revue d'accessibilité WCAG 2.2 AA — tranche 19 (web)

Méthode : lecture du code seule (aucun serveur lancé, aucun fichier de code modifié). Je n'ai pas pu exécuter `git diff e48e0ea..ab496ff` (pas de shell dans cette session) : j'ai relu l'état actuel des fichiers du périmètre. Tous les chemins sont sous `web/src/`. Les contrastes ont été recalculés à la main sur quelques jetons ; la couverture exhaustive thèmes x palettes repose sur `tests/themeContrast.test.ts`, que je n'ai pas exécuté.

Fichiers relus : `lib/components/{Dialog,AddDialog,AddList,GroupTabs,Tabs,MenuDetails,RequestsBanner,InviteForm,GroupForm,SujetForm,StatusMessage,FormErrorFocus,MoreOptions,HelpButton,TodoCard,TopBar,StatusChip,IndicatorBubble}.svelte`, `lib/{dialogFocus,groupTab,projectSections,keepFocus}.ts`, `routes/+layout.svelte`, `routes/ajouter/+page.svelte`, `routes/groupes/[id]/{+page,inviter/+page,membres/+page}.svelte`, `routes/projets/[projectId]/{+page,sujets/nouveau/+page}.svelte`, `app.css`.

## Synthèse

Base solide : `<dialog>` natif avec `showModal()`, piège de focus doublé, nom accessible, Échap, focus sur le premier champ, onglets du groupe en navigation par liens avec `aria-current`, régions de statut toujours présentes, cibles de 44 px et plus partout, `prefers-reduced-motion` global. Aucun blocant (A) trouvé. Quatre constats moyens, tous sur la gestion du focus ou des annonces de statut, plus quelques constats mineurs.

| Gravité | Nb |
|---|---|
| Majeur | 0 |
| Moyen | 5 |
| Mineur | 7 |
| Info | 4 |

---

## Constats moyens

### M1. Focus perdu quand un bouton disparaît dans l'invitation (Désactiver / Garder / Créer)
- Fichier : `lib/components/InviteForm.svelte:98-108` (confirmation), `:114-119` (Créer un lien), et rechargement `AddDialog.svelte:221-231`.
- Critère : 2.4.3 Ordre du focus (A) ; lié à 3.2.2.
- Constat : « Désactiver ce lien » (`:99`) est remplacé par le groupe de confirmation (`:101-105`). Le bouton qui avait le focus est retiré du DOM, donc le focus retombe sur `<body>` (ou sur la boîte). Même chose pour « Garder le lien » (`:104`), et pour « Créer un lien » / « Désactiver » une fois le bloc remplacé après `reloadInvite`.
- Impact : un utilisateur clavier ou lecteur d'écran qui active « Désactiver ce lien » ne sait plus où il est et doit retabuler depuis le haut de la boîte. Dans une boîte modale, c'est le cas le plus pénible.
- Correctif :
  - À l'ouverture de la confirmation, déplacer le focus sur le bouton « Désactiver » (ou sur le groupe, `tabindex="-1"`) via `tick()` + `bind:this`.
  - À « Garder le lien » ou après annulation, le rendre au bouton « Désactiver ce lien ».
  - Après `revoke` ou `generate` réussi, le rendre au champ du lien (nouveau) ou au bouton « Créer un lien », ou à la région de statut (`data-focus-fallback`, comme `keepFocus`).

### M2. Après un clic sur une ligne de la liste « Ajouter » menant à une page existante, le focus revient sur le bouton d'en-tête
- Fichiers : `AddDialog.svelte:164-167` (`afterNavigate` ferme la boîte) + `Dialog.svelte:65-75` (`restoreFocus` vrai par défaut, `:73`).
- Critère : 2.4.3 (A).
- Constat : choisir « Annonce », « Événement », « Sondage » ou « Rejoindre » est une navigation normale. `restoreFocus` n'est mis à faux que sur la redirection de succès d'un formulaire (`:207`). Au `afterNavigate`, `hide()` appelle `back.focus()` sur le déclencheur. Quand ce déclencheur est le lien « Ajouter » de `TopBar` (persistant entre pages), il est encore connecté : le focus se retrouve sur « Ajouter » dans la barre, hors du contenu de la nouvelle page. Pour un déclencheur de page (qui disparaît), `isConnected` est faux et `#contenu` prend le relais : comportement correct.
- Impact : l'utilisateur de lecteur d'écran n'est pas placé sur la nouvelle page (le titre est annoncé par l'annonceur de SvelteKit, mais le focus est ailleurs) ; l'utilisateur clavier doit retraverser la barre.
- Correctif : dans `afterNavigate`, mettre `restoreFocus = false` avant `open = false` quand la navigation ne vient pas d'un Échap/Annuler (toujours le cas ici), ou ne restaurer le focus que si l'URL n'a pas changé (`navigation.from?.url.href === navigation.to?.url.href`).

### M3. `aria-invalid` mal placé dans le formulaire « Proposer un sujet »
- Fichier : `lib/components/SujetForm.svelte:57` (titre) et `:64` (description) ; erreurs serveur `projets/[projectId]/sujets/nouveau/+page.server.ts:34-42`.
- Critères : 3.3.1 Identification des erreurs (A), 4.1.2 (A).
- Constat : `aria-invalid` est posé sur le titre dès qu'il y a une erreur, quelle qu'elle soit, et jamais sur la description. Pour « Il manque la description du sujet. », c'est donc le champ titre qui est annoncé « non valide », alors que la description n'est pas marquée. Le message est bien relié aux deux champs par `aria-describedby`, mais la désignation du champ fautif est fausse.
- Impact : confusion en lecteur d'écran (champ valide signalé invalide, champ réellement fautif non signalé).
- Correctif : faire renvoyer par l'action un champ fautif (`field: "title" | "description"`) et poser `aria-invalid` seulement dessus ; ne relier `aria-describedby` à l'erreur que sur ce champ (le message « Il manque… » nomme déjà le champ, ce qui reste utile en secours). Appliquer la même règle aux autres formulaires courts s'ils gagnent un second champ.

### M4. Erreur identique répétée : ni focus ni annonce
- Fichier : `lib/components/StatusMessage.svelte:20-22` (`$effect` qui lit `message`), utilisé avec `focusable` par `GroupForm.svelte:41`, `SujetForm.svelte:37`, `ProjectForm`, `InviteForm.svelte:72`.
- Critères : 3.3.1 (A), 4.1.3 Messages d'état (AA), 2.4.3.
- Constat : l'effet ne se relance que si la chaîne `message` change. Dans la boîte, `AddDialog.handler` (`:211`) pose un nouvel objet `form` à chaque échec, mais `form?.error` reste la même chaîne : l'effet ne se redéclenche pas, le nœud texte ne change pas, donc le `role="alert"` n'est pas ré-annoncé et le focus ne revient pas sur le message. `FormErrorFocus.svelte` documente justement ce piège (« un nouvel objet à chaque soumission ») mais ne s'applique pas ici : `FormErrorFocus` cherche `main [role="alert"]` et la boîte est hors de `<main>` (`+layout.svelte:165`). Même situation sur les pages de repli avec `use:enhance`, car `page.form` change mais pas le texte.
- Impact : deuxième clic sur « Créer le groupe » avec le champ toujours vide : silence total pour un lecteur d'écran, focus sur le bouton.
- Correctif : donner à `StatusMessage` un jeton de relance (ex. prop `nonce`, ou `{#key form}` autour du composant dans les formulaires), et faire dépendre l'effet de ce jeton ; ou vider puis réafficher le message (`message = ""; await tick(); message = …`).

### M5. « Nouveau lien » et « Créer un lien » : aucun retour annoncé
- Fichier : `AddDialog.svelte:233-240` + `InviteForm.svelte:47` (`message` ne couvre que `revoked` et `notice`).
- Critère : 4.1.3 (AA).
- Constat : la création d'un lien (ou son remplacement) change silencieusement la valeur du champ en lecture seule ; aucune phrase « Nouveau lien créé » n'est injectée dans la région de statut (`:74`). L'action `generate` (`inviter/+page.server.ts:41-51`) renvoie bien `{ invitation }` mais le composant n'en tire aucun message.
- Impact : l'utilisateur de lecteur d'écran ne sait pas que le lien a changé, ni que l'ancien est (le cas échéant) invalidé. Voir aussi le point « Copier » (m2).
- Correctif : après `generate` réussi, `notice = "Nouveau lien créé. Le précédent ne fonctionne plus."` (adapter à la règle réelle côté API), puis M1 pour le focus. Prévoir une confirmation avant « Nouveau lien » si l'ancien lien est invalidé (action destructrice sans confirmation, alors que « Désactiver » en a une).

---

## Constats mineurs

### m1. Onglets du groupe : focus après navigation (à confirmer au clavier)
- Fichier : `GroupTabs.svelte:13-30`, `+layout.svelte` (aucun `afterNavigate` qui place le focus).
- Critère : 2.4.3.
- Constat : conforme sur la sémantique (navigation par liens, `aria-current="page"`, ordre de tabulation naturel de 4 liens, pas de `role="tab"` trompeur). Mais l'activation d'un onglet est une navigation : SvelteKit remet le focus sur `<body>` après chaque navigation (`data-sveltekit-noscroll` ne conserve que le défilement). Le clavier repart donc du haut de la page à chaque changement d'onglet.
- Correctif : `afterNavigate` dans `GroupTabs` : si la navigation reste dans le même groupe, focaliser `a[aria-current="page"]`.

### m2. Bouton « Copier » : le retour n'est pas ré-annoncé au second clic
- Fichier : `InviteForm.svelte:49-59`.
- Critère : 4.1.3.
- Constat : `notice = "Lien copié."` reste affecté ; un second clic remet la même chaîne, aucun changement de DOM, donc aucune annonce. Le message n'est jamais effacé non plus.
- Correctif : vider `notice` puis la remettre après `tick()`, ou l'effacer après quelques secondes.
- Conforme : le nom `aria-label="Copier le lien d'invitation"` contient le texte visible « Copier » (2.5.3) ; la région de statut existe avant l'injection du texte (`:73-74`) ; l'échec de copie sélectionne le champ et le dit.

### m3. `<p>` imbriqué dans `<p>` (aide « ? » dans une ligne d'indice)
- Fichiers : `InviteForm.svelte:80-87` et `GroupForm.svelte:55-58` : `HelpButton` rend un `<p id="…-text">` (`HelpButton.svelte:25`, ou un `<details>` côté serveur, `:27`) à l'intérieur de `<p class="hint">`.
- Critère : 4.1.1 (obsolète en 2.2) / robustesse ; risque de désaccord entre le HTML rendu côté serveur et le DOM hydraté (l'analyseur ferme le `<p>` extérieur).
- Correctif : remplacer `<p class="hint">` par un `<div class="hint">` autour du texte et de l'aide.

### m4. Champs obligatoires non signalés visuellement
- Fichiers : `GroupForm.svelte:43`, `SujetForm.svelte:49` et `:63`. Les champs ont `required` (annoncé « obligatoire » par les lecteurs d'écran) mais aucune mention visible, alors que `AnnouncementForm`/`EventForm`/`PollForm` écrivent « (obligatoire) » dans l'étiquette.
- Critère : 3.3.2 Étiquettes ou instructions (A).
- Correctif : « Titre du sujet (obligatoire) » ou une phrase unique « Tous les champs sont obligatoires » avant le formulaire.

### m5. « Chargement… » créé avec son texte, donc non annoncé
- Fichier : `AddDialog.svelte:246` (`<p role="status">` rendu dans `{#if open}` de `Dialog.svelte:145`).
- Critère : 4.1.3.
- Constat : atténué par le focus placé sur le titre au `showModal()` (`Dialog.svelte:58-63`) et par le nom de la boîte, mais le texte « Chargement… » n'est pas lu. Le changement de vue ne l'est pas non plus (le focus saute sur le premier champ, `AddDialog.svelte:114-119`, sans relire le nouveau titre de la boîte quand `liste` devient `groupe`, `projet` ou `sujet`).
- Correctif : région `role="status"` permanente dans le corps de la boîte ; pour un changement de vue interne, annoncer le nouveau titre (le titre est déjà un `h2` : focaliser le `h2` plutôt que le premier champ, ou ajouter une phrase `sr-only` dans la région de statut).

### m6. Bandeau des demandes : cas d'échec et collision d'annonces
- Fichier : `RequestsBanner.svelte:35-47`.
- Critères : 3.3.1, 4.1.3 ; à tester.
- Constat :
  - Le focus est déplacé vers la demande voisine même quand l'action a échoué. Il entre en concurrence avec `FormErrorFocus` (qui focalise le premier `main [role="alert"]`), le dernier gagne.
  - Le message de succès (« La demande d'adhésion est acceptée. ») est dans la région du haut de page (`groupes/[id]/+page.svelte:102`), donc potentiellement hors écran à 400 % pendant que le focus descend sur la demande suivante. Un focus déplacé interrompt aussi parfois une annonce polie en cours.
- Conforme : noms complets « Accepter la demande de X » contenant le mot visible (2.5.3) ; focus jamais perdu en cas de succès (voisin, puis résumé, puis `#liste-membres` focalisable en `tabindex=-1`, `:264`) ; bandeau absent quand il n'y a aucune demande ; fonctionne sans JavaScript.
- Correctif : ne déplacer le focus que si `result.type === "success"` ; garder aussi une courte région `role="status"` dans le bandeau.

### m7. Focus invisible sur le titre de la boîte (vue « liste », vue « chargement »)
- Fichier : `Dialog.svelte:62` (focus sur `heading`) et `:215-217` (`h2:focus { outline: none }`).
- Critère : 2.4.7 Focus visible (AA) à la limite (le titre n'est pas un contrôle, donc non bloquant).
- Constat : pour la liste « Que voulez-vous ajouter ? », aucun champ : le focus est sur un titre sans anneau, et le premier Tab va à la première ligne. Acceptable pour un lecteur d'écran (annonce du titre) ; peu clair pour un utilisateur de clavier voyant.
- Correctif : au choix, focaliser la première ligne de la liste (nom de la boîte lu via `aria-labelledby`), ou conserver le titre mais en gardant un contour discret.

---

## Informations (non bloquantes)

- I1. `Tabs.svelte` (rôle `tablist`/`tab`/`tabpanel`, flèches, tabulation itinérante) n'est importé nulle part dans `web/src` d'après la recherche : composant mort. Sa sémantique est correcte si on le réutilise ; chaque panneau a `tabindex="0"` (ok), `aria-controls` pointe vers des panneaux existants masqués par `hidden`.
- I2. Les déclencheurs de la boîte (`TopBar.svelte:81`, `groupes/[id]/+page.svelte:86` et `:159`) sont de vrais liens `data-dialog` : bon choix (repli sans JavaScript). On peut ajouter `aria-haspopup="dialog"` pour annoncer qu'une fenêtre s'ouvre ; non requis.
- I3. Lien « Retour » (`ajouter/+page.svelte:19`) : passable dans son contexte (2.4.4), « Retour à la liste » serait plus explicite hors contexte.
- I4. Sections « Terminés » repliées (`projets/[projectId]/+page.svelte:123-124`) : un `<summary>` et non un titre `h2`, alors que les autres groupes ont un `h2`. La navigation par titres saute ce groupe. Option : mettre un `h2` dans le `summary` ou doubler en `sr-only`.

---

## Conforme (vérifié dans le code)

**Dialog / AddDialog / page /ajouter**
- `<dialog>` natif + `showModal()` (`Dialog.svelte:48-49`) : arrière-plan inerte ; `aria-labelledby` vers le `h2` (`:127`, `:139`) ; `aria-modal` redondant mais inoffensif. Fermé = `display: none`, donc absent de l'arbre d'accessibilité.
- Piège de focus doublé (`:96-116`, `dialogFocus.ts`) : Tab et Maj+Tab bouclent, éléments masqués et contenu de `<details>` fermé exclus.
- Échap (`keydown` + `cancel`), fermeture au fond bloquée si saisie (`touched`), aucune perte silencieuse.
- Retour du focus : déclencheur ou élément actif à l'ouverture (`:46`, `:73`) ; repli sur `#contenu` (`tabindex="-1"`). Voir M2 pour le cas de navigation.
- Défilement de la page bloqué et rétabli, y compris si le composant disparaît ouvert (`:86-89`).
- Bouton Fermer : 44 x 44 px, nom « Fermer la fenêtre « titre » » (contient « Fermer », donc 2.5.3 ok).
- Reflow : `width: 100%`, `max-height: 100dvh`, corps en `overflow-y: auto` ; 320 px et 400 % utilisables sans défilement horizontal.
- `/ajouter` (`ajouter/+page.svelte`) : `h1` présent, `<title>`, liste de vrais liens de 56 px, utilisable sans JavaScript.

**Formulaires courts** (`GroupForm`, `SujetForm`, `InviteForm`)
- Étiquettes `<label for>` visibles, `fieldset`/`legend` pour le type de groupe, options désactivées annoncées « Bientôt disponible » en texte.
- Erreur : `StatusMessage` en `role="alert"`, icône + texte, focalisable (`tabindex="-1"`), reliée au champ par `aria-describedby` (`GroupForm.svelte:52`, `SujetForm.svelte:33`). Saisie conservée.
- Hauteur de champ 48 px, bordure `--color-field-border` à 3:1 (imposée avec `!important` dans `app.css:153-157`).
- `autocomplete="off"` sans objet pour 1.3.5 (données non personnelles).

**Onglets, carte « À faire ici », menu ⋯, page du projet**
- `GroupTabs` : `<nav aria-label>` + liste de liens, `aria-current="page"`, actif signalé par gras + trait de 3 px (pas la couleur seule), 48 px de haut, `flex-wrap` pour le texte agrandi. Nom « Membres, 2 demandes » contient le texte visible « Membres ».
- « À faire ici » : `section aria-labelledby` + `h2` + liste de liens, puce avec icône + mot, chevron `aria-hidden`, lignes de 44 px minimum.
- `MenuDetails` : disclosure native `<details>/<summary>` (motif adapté à un menu de liens, pas de faux `role="menu"`), Échap ferme et rend le focus au bouton, fermeture à la sortie du focus ou au clic extérieur, entrées de 44 px, nom du bouton explicite (contient le nom du groupe/projet).
- Page du projet : `h1` > `h2` sans saut (`À faire pour vous`, groupes de sujets), groupes vides absents, un seul repli (« Terminés (N) »), liens de 56 px, puces état = icône + mot, bouton principal avec nom étendu « : titre » en `sr-only`.
- Ordre des titres : groupe `h1` (nom) > `h2` (« À faire ici », « N membres ») ; `/a-faire` : `h1` > `h2` sr-only > `h3` des cartes.

**Contrastes (calcul manuel + commentaires de `app.css`)**
- Jetons clair : encre sur papier très élevé ; `--color-warning-border` #8f5409 5,5:1 et plus (texte comme bordure) ; `--color-muted-border` #7b8794 3,45:1 sur papier, 3,66:1 sur blanc (bordures de champs, chips) ; blanc sur `--color-action` #c2410c environ 5,2:1 (compteur de l'onglet Membres, puces) ; focus #1b63c4 environ 5,4:1 sur papier.
- Sombre et contraste élevé : jetons redéfinis pour chaque palette, anneau de focus clair, bords blancs des pastilles (`--color-bubble-edge`) qui compensent la pastille bleue sur fond sombre.
- Messages : erreur, succès, avertissement ont chacun un jeton texte/fond propre, doublés d'une icône et d'un mot.

**Cibles et texte agrandi**
- Toutes les cibles relues sont de 44 px au moins (onglets 48, chips 44, `.btn.small` 44, boutons du bandeau 44, `.round` aide 44, fermer 44, entrées de menu 44, liens autonomes 44). Cases et radios 1,5 rem au minimum, étiquette englobante de 44 px.
- Dimensions en `rem` et `min-height` partout, `overflow-wrap: break-word`, `word-break: keep-all` pour les boutons (`+layout.svelte:263-277`), liste d'ajout qui masque icône et chevron sous 14 rem. Je n'ai pas relevé de hauteur fixe qui rogne le texte (le `42 px` éventuel est toujours un `min-height`).

**Mouvement**
- `@media (prefers-reduced-motion: reduce)` global (`app.css:123-132`) + règle locale sur `.dialog[open]` ; rotations de chevrons et squelettes couverts.

---

## À tester avec un vrai lecteur d'écran (NVDA + Firefox/Chrome, VoiceOver iOS/macOS, TalkBack)

1. Ouverture et fermeture de la boîte (Ajouter, Inviter) : annonce « Ajouter, boîte de dialogue » / titre du `h2`, lecture de l'état de chargement, retour du focus (M2).
2. Changement de vue dans la boîte (liste vers « Créer un groupe ») : le nouveau titre est-il perçu quand le focus saute sur le champ (m5) ?
3. Erreur répétée (M4) : deux soumissions vides successives, annonce et position du focus.
4. Invitation : annonce de « Lien copié. » (une puis deux fois, m2), confirmation de désactivation et focus (M1), annonce après « Nouveau lien » (M5), lecture du champ en lecture seule avec sélection automatique du texte.
5. Bandeau des demandes : conflit entre l'annonce « La demande d'adhésion est acceptée. » (région en haut de page) et l'annonce du bouton voisin qui reçoit le focus (m6).
6. Onglets du groupe : position du focus après activation d'un lien d'onglet (m1), lecture de « Membres, 2 demandes » et de `aria-current`.
7. Menu ⋯ (`details`) : annonce de l'état déplié/replié du `summary` selon le lecteur (certaines combinaisons NVDA/Chrome ne l'annoncent pas toujours), Échap, sortie par Tab.
8. Aide « ? » dans la boîte : `aria-expanded` + `aria-describedby` vers un `p` masqué, et l'effet du `<p>` imbriqué (m3) après hydratation.
9. Lecture de `TodoCard`/« À faire ici » : une phrase par ligne, échéance en texte complet (`VisuallyHidden`).
10. Navigation par titres sur la page du projet avec groupe « Terminés » replié (I4).

Aussi à vérifier à l'œil, hors lecteur d'écran : couleur du `placeholder` dans le thème sombre (le navigateur applique sa couleur par défaut, non définie dans `app.css` ; viser 4,5:1 si le placeholder porte un exemple utile), zoom 400 % à 320 px sur la boîte (focus visible non rogné dans `.dialog { overflow: hidden }`), et texte à 200 % sur la barre haute.
