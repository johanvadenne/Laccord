# Revue accessibilité WCAG 2.2 AA - tranche 20 (lecture du code)

Méthode : lecture des fichiers courants (aucun shell disponible, donc pas de `git diff b6c7edd..HEAD`) : `routes/sujets/[sujetId]/**`, `SujetTabs`, `SujetActionBlock`, `PageHead`, `ReasonBalance`, `AvisChoice`, `ContribDialog`, `ContribForm`, `ContribList`, `Dialog`, `StatusMessage`, `FormErrorFocus`, `dialogFocus.ts`, `sujetActions.ts`, `sujetTabs.ts`, `app.css`, `tests/themeContrast.test.ts` (lu, non lancé). Aucun fichier de code modifié.

Les chemins ci-dessous sont relatifs à `C:\Users\johan\Desktop\DEV\Laccord\web\src\`. `[s]` = `routes\sujets\[sujetId]`.

## Synthèse

- Aucun blocage de type piège clavier ni fonction devenue inaccessible. Les 24 formulaires retirés de la page restent atteignables au clavier et sans JavaScript : les actions passent par `?/action&onglet=` et les formulaires par la page `/ajouter`. Les actions sur une raison passent par `/raisons/[id]`, atteinte en deux liens (« Tout voir et répondre », puis « Répondre ou signaler »).
- 2 constats graves, 6 modérés, 8 mineurs.

---

## Constats graves

### G1. Vote final : l'erreur de masquage d'un commentaire n'est affichée nulle part
- Fichier : `[s]\vote-final\+page.svelte:119-163` (branche `results.revealed`). Les seuls `StatusMessage` d'erreur sont aux lignes 192 et 196, dans la branche « vote ouvert ».
- Critère : 3.3.1 Identification des erreurs (A), 4.1.3 Messages d'état (AA).
- Impact : si `?/masquerCommentaire` échoue (motif vide, droit refusé), `FormErrorFocus` met le focus sur le champ `aria-invalid` du motif, mais aucun texte d'erreur n'existe ni n'est relié (pas de `aria-describedby`). La personne ne sait pas pourquoi rien ne s'est passé. Sans JavaScript, la page se recharge sans aucune explication.
- Correctif : dans la branche `revealed`, rendre `<StatusMessage tone="error" message={error} focusable nonce={form} />` (ou un `<p id="mask-err-{id}" role="alert">` dans le formulaire fautif) et relier le champ par `aria-describedby`. Afficher aussi un message de succès, car masquer un commentaire ne confirme rien.

### G2. Raison : l'erreur de signalement est dans un `<details>` fermé (sans JavaScript) et le `select` est marqué invalide à tort
- Fichier : `[s]\raisons\[argumentId]\+page.svelte:99-116`. Le `<details class="more">` du signalement n'a pas de `open={context.startsWith("report")}`, contrairement à edit et precise (lignes 120 et 133). L'erreur est à la ligne 113. Le `select` reçoit `aria-invalid={fault("report")}` (ligne 105).
- Critère : 3.3.1 (A), 4.1.3 (AA), 4.1.2 (A) pour le `aria-invalid` abusif.
- Impact :
  - Sans JavaScript, après un échec la page revient avec le panneau refermé, donc l'erreur est masquée et rien n'est annoncé.
  - Avec JavaScript, `FormErrorFocus` appelle `focus()` sur un `select` caché (l'appel échoue en silence), puis renvoie `true` et cesse de chercher. Le focus peut rester sur le bouton.
  - Une erreur de signalement (limite de débit, signalement déjà fait) ne concerne pas le `select`. Marquer ce champ invalide contredit la règle « `aria-invalid` sur le seul champ fautif ».
- Correctif : `<details class="more" open={context.startsWith("report")}>` ; retirer `aria-invalid` du `select` (ou ne le poser que si le serveur désigne ce champ) ; lier l'alerte au formulaire (`aria-describedby` sur le bouton d'envoi ou focus sur l'alerte). Dans `focusFirstError` (`lib\dialogFocus.ts:46-57`), ne retenir que les éléments réellement focalisables et vérifier `document.activeElement === field` avant de renvoyer `true`.

---

## Constats modérés

### M1. Changement d'onglet : focus remis sur BODY, titre de page identique pour tous les onglets
- Fichiers : `lib\components\SujetTabs.svelte:53-59` (liens sans `data-sveltekit-keepfocus`) ; `[s]\+page.svelte:119-121` (`<title>` sans le nom de l'onglet) ; aucun `afterNavigate` ne gère le cas hors `publie`.
- Critère : 2.4.3 Ordre du focus (A), 4.1.3 (AA), 2.4.2 Titre de page (A, atténué).
- Impact : SvelteKit blurre l'élément actif après chaque navigation. Une personne au clavier qui active « Questions » repart du haut de la page (en-tête, retour, menu, bloc d'action) pour revenir aux onglets, à chaque changement. Le lecteur d'écran annonce le `<title>`, identique d'un onglet à l'autre, donc la nouvelle vue n'est pas signalée.
- Correctif : ajouter `data-sveltekit-keepfocus` aux liens d'onglet (le composant persiste d'une vue à l'autre, `aria-current` bouge). Ajouter le nom de l'onglet au titre (`Questions · {sujet.title} · Laccord`). Variante : après navigation d'onglet, mettre le focus sur le `h2` du panneau (`tabindex="-1"`), qui n'est aujourd'hui que `sr-only`.
- À valider avec un lecteur d'écran : ce que l'annonceur de route dit réellement.

### M2. La confirmation à focus déplace le focus hors des bascules (D'accord, avis, vote d'intérêt)
- Fichiers : `[s]\+page.svelte:147` (`StatusMessage ... focusable id="sujet-notice"`), `lib\components\StatusMessage.svelte:39,50` (`box?.focus()`), `lib\sujetActions.ts:17-19` (`reacted`, `avisGiven`, `voted`).
- Critère : 2.4.3 (A), 3.2.2 Saisie (A, partiel).
- Impact : après « D'accord » sur la 3e raison, le focus saute en haut de la page (la confirmation précède le bloc d'action). La personne perd sa place dans la balance, et le défilement suit le focus. Le `role="status"` annonce déjà la phrase : le focus est redondant pour ces actions réversibles. Il est utile pour les actions qui font disparaître le bouton (valider, ouvrir le débat) ou après une redirection.
- Correctif : `focusable` seulement pour les actions qui retirent le bouton cliqué ; pour `reacted`, `avisGiven`, `voted` (intérêt), garder le focus sur le bouton (ne pas appeler `focus()`, `role="status"` suffit).

### M3. Boutons-choix sans nom de groupe (avis Pour/Contre/Sans avis, vote d'intérêt Oui/Non)
- Fichiers : `lib\components\AvisChoice.svelte:21-35` ; `lib\components\SujetActionBlock.svelte:96-103`.
- Critère : 1.3.1 (A), 4.1.2 (A).
- Impact : trois boutons `aria-pressed` dans un `<form>` nu. Le lecteur d'écran dit « Pour, bouton à bascule, enfoncé » sans la question (« Votre avis pour l'instant », « Faut-il en discuter ? »). Les titres `h2` ne sont pas reliés au groupe.
- Correctif : `<form role="group" aria-labelledby="h-block">` (le `h2` existe déjà, `id="h-block"`). À valider au lecteur d'écran : lecture de l'état « enfoncé » sur un bouton `submit`.

### M4. Boîte « Que voulez-vous ajouter ? » : le focus tombe sur BODY au retour à la liste
- Fichiers : `lib\components\ContribDialog.svelte:46-51` (`focusFirst`) et `:132-135` (`backToList`) ; `lib\components\Dialog.svelte:127-147`.
- Critère : 2.4.3 (A).
- Impact : « Retour à la liste » (lien dans le formulaire) est retiré du DOM par `{#if}`. La vue liste n'a aucun champ, donc `focusFirst` ne fait rien : le focus passe à BODY dans une boîte modale. Les touches ne passent plus par le `onkeydown` de la boîte (Tab et Échap ne sont plus interceptés ; le natif `showModal` garde heureusement l'inertie). Même chose depuis `openFor` quand la liste s'affiche après le chargement (le focus est alors sur le titre, ce qui est correct).
- Correctif : dans `focusFirst`, si aucun champ n'existe, appeler `heading.focus()` du `Dialog` (exposer une méthode `focusTitle`) ou mettre le focus sur la première ligne de la liste.

### M5. Nom accessible qui ne contient pas le texte visible (2.5.3 Étiquette dans le nom)
- `lib\components\ReasonBalance.svelte:104` : texte visible « Tout voir et répondre », nom « Voir toutes les raisons pour et répondre ». Le nom ne contient pas le texte visible.
- `lib\components\ReasonBalance.svelte:81` et `[s]\raisons\[argumentId]\+page.svelte:59` : visible « D'accord 24 », nom « D'accord avec : …, 24 personnes ». Il commence par le bon mot, mais la chaîne « D'accord 24 » n'y figure pas. Risque pour la commande vocale.
- `[s]\points-accord\+page.svelte:37` : le lien affiche le texte complet de la raison, mais son nom est « Voir le point d'accord : {40 premiers caractères} ». Le nom est plus court que le texte visible pour une raison de plus de 40 caractères.
- `[s]\vote-final\+page.svelte:139` : visible « Masquer ce commentaire », nom « Masquer le commentaire 1 du camp Pour ».
- Critère : 2.5.3 (A).
- Correctif : commencer le nom par le texte visible exact (« Tout voir et répondre, raisons pour », « D'accord 24, avec : {début} », « Masquer ce commentaire, numéro 1, camp Pour »), ou supprimer l'`aria-label` du lien des points d'accord (le texte du lien suffit).
- Les `aria-label` de `SujetTabs.svelte:56` (« Débat, 9 contributions », visible « Débat 9 ») et de « Répondre ou signaler : … » respectent la règle du mot de tête. Pour « Débat 9 », la commande vocale « cliquer Débat 9 » pourrait échouer ; le mot « Débat » seul fonctionne.

### M6. Clôture du débat : aucune confirmation ni focus maîtrisé après la redirection
- Fichiers : `[s]\cloturer-debat\+page.server.ts:34` (`redirect(303, .../compte-rendu)`), `[s]\compte-rendu\+page.svelte` (aucune notice, aucun focus).
- Critère : 4.1.3 (AA), 2.4.3 (A).
- Impact : le clic sur « Clore le débat » amène sur la page du compte rendu sans phrase de confirmation (le message `debatCloture` de `sujetActions.ts:27` n'est affiché nulle part ici) et le focus est remis sur BODY. Seul le titre de page changé est annoncé par l'annonceur de route. La page de confirmation elle-même est conforme (avertissement avant le bouton, bouton d'annulation).
- Correctif : rediriger vers `.../compte-rendu?publie=cloture` (ou réutiliser le mécanisme `publishedMessage`) et faire afficher la notice focalisée. Sinon, appeler `focusPageContent()` dans `afterNavigate` des pages de destination.

### M7. Réalisation : le champ de tâche invalide n'est pas relié à son message
- Fichier : `[s]\realisation\+page.svelte:119` (`aria-invalid` sans `aria-describedby`) ; le message est le `StatusMessage` global de la ligne 37.
- Critère : 3.3.1 (A), 1.3.1 (A).
- Impact : `FormErrorFocus` déplace le focus sur le champ (le premier `aria-invalid`), pas sur le message. Le lecteur d'écran lit le champ sans la raison de l'erreur ; l'alerte peut avoir été coupée par le changement de focus. Le motif d'erreur global étant générique, il faut le relier.
- Correctif : donner un `id` au `StatusMessage` d'erreur local et `aria-describedby` au champ, comme dans `ContribForm.svelte:42-46`. Même schéma à vérifier pour le sélecteur « Désigner un responsable » (aucun `aria-invalid` sur ce `select`, le focus ira alors à l'alerte, ce qui est acceptable).

---

## Constats mineurs

- m1. `StatusMessage` avec erreur répétée sans champ, dans la boîte : `blink` vide le texte pendant un tick, `focusFirstError` (`dialogFocus.ts:52`) ne trouve alors aucune alerte non vide et ne déplace pas le focus. Le focus reste sur le bouton d'envoi, jamais sur BODY, et l'alerte est ré-annoncée. Acceptable ; pour être complet, attendre deux ticks dans `showFailure` (`ContribDialog.svelte:137-141`).
- m2. `PageHead.svelte:75-79` : sous 22 rem, le `h1` passe à 1 rem, donc plus petit que le corps (1,0625 rem). La hiérarchie visuelle s'inverse à 320 px / 400 %. Le critère rem est aussi atteint par un réglage de taille de texte élevé sur un écran étroit. Préférer `overflow-wrap: anywhere` et `hyphens: auto` plutôt que de réduire la taille. `cloturer-debat\+page.svelte:39-43` réduit de même l'avertissement grave à 0,8125 rem.
- m3. `[s]\vote-final\+page.svelte:93` : `role="img" aria-label` répète le texte déjà lu dans `bar-label`, d'où une double lecture. Mettre `aria-hidden="true"` sur `.bar-track`.
- m4. `ReasonBalance.svelte:62` : `role="status"` sur chaque raison masquée, soit des régions vives statiques en grand nombre. Retirer le rôle (texte statique).
- m5. Titres : l'onglet Débat a un `h2` caché « Débat » suivi de `h2` « Pour » / « Contre » (`ReasonBalance.svelte:47`). Ils devraient être des `h3`. Le « Pour 3 » du titre se lit sans unité : ajouter un texte masqué (« raisons »). Dans la page du vote révélé, les `h3` de camps suivent un `h2` sans lien de parenté (`vote-final\+page.svelte:127`).
- m6. `[s]\vote-final\+page.svelte:197` : `role="radiogroup"` sur un `fieldset` redondant (le groupe et la légende sont déjà natifs) et `aria-invalid` sur un `fieldset` n'est pas pris en charge partout. Le focus est reporté sur le premier bouton radio (lignes 33-40), ce qui est conforme. `FormErrorFocus` revendique à tort le focus (`fieldset` non focalisable) mais le second effet le corrige 80 ms plus tard.
- m7. Vue d'un camp (`?voir=`) : le lien retour de `PageHead` mène au projet et non à la balance (`[s]\+page.svelte:128`) ; seul « Retour à la balance » (`ReasonBalance.svelte:101`) ramène à la vue précédente. Incohérent pour qui s'attend à un retour d'un cran.
- m8. Échap ferme la boîte (`Dialog.svelte:128-133`) sans avertir même après saisie (le fond, lui, respecte `touched`). Perte de saisie silencieuse possible ; non bloquant (pas de critère strict).
- m9. Thèmes : le test `themeContrast.test.ts` couvre chaque jeu isolément, mais la combinaison thème sombre + palette daltonisme n'est pas testée. Dans `app.css`, le bloc `data-theme="dark"` (ligne 243) vient après les palettes (177-205) et écrase `--color-pour` / `--color-contre` / `--color-ok` : en sombre, les palettes daltoniennes n'ont aucun effet sur Pour/Contre (jamais illisible, car les contrastes du sombre sont testés, et le sens est doublé d'icône et de mot). `--color-action` et `--color-news` gardent la valeur de palette claire : blanc dessus reste ≥ 4,5:1 (test ligne 147-164). Pas de défaut de contraste détecté.
- m10. `HelpButton.svelte:19-31` : remplacement du `<details>` serveur par un bouton à l'hydratation ; un focus posé avant l'hydratation est perdu. Rare.
- m11. Cibles : toutes les actions mesurées ont ≥ 44 px (`.btn` 48, `.small` 44, `.agree` 44, `.choice` 64, liens d'onglet 48 de haut et 44 de large, `.more-link` 44, `summary` 44). Aucune cible sous 24 px.

---

## Conforme (par lecture du code)

- Onglets : liens dans un `nav` (« Sections du sujet »), pas de faux `tablist`, `aria-current="page"` sur l'actif, repère non coloré (gras 800 + trait de 3 px), ordre de tabulation = ordre visuel, compteurs lus dans le nom, flèches / Début / Fin en plus de Tab, défilement horizontal sans rogner le contour de focus. Fonctionne sans JavaScript (adresses `?onglet=` validées côté serveur).
- Boîte (`Dialog.svelte`) : `<dialog>` natif en `showModal()`, `aria-labelledby` sur le titre `h2`, piège de focus doublé par programme, Échap (désactivé pendant l'envoi), retour du focus sur le déclencheur (`restoreFocus`), repli sur `#contenu` (jamais BODY), région `role="status"` « Chargement… » / « Envoi en cours… » posée après coup, défilement bloqué derrière, fond sans fermeture sur glisser, `prefers-reduced-motion` respecté (local et global, `app.css:123-132`). Le déclencheur est un vrai lien : la page de repli `/ajouter` existe.
- Formulaires de contribution (`ContribForm.svelte`) : étiquette visible reliée par `for`, `aria-invalid` posé sur le seul champ désigné par `form.field`, `aria-describedby` vers l'alerte, saisie conservée, `novalidate` avec erreurs serveur, compteur 200 caractères masqué visuellement et annoncé par `aria-live="polite"` à seuils, `role="alert"` ré-annoncé grâce à `nonce` (`StatusMessage.svelte:27-53`), focus sur le champ fautif dans la boîte (`showFailure`) et sur la page (`FormErrorFocus`, 0,5 s de nouvelles tentatives).
- Après succès de la boîte : navigation puis `focusNotice` (confirmation focalisée) ou `focusPageContent` (`h1`), jamais BODY, dans l'ordre correct (le `setTimeout(0)` passe après le `hide()` de la boîte).
- Noms distincts pour les boutons répétés : « D'accord avec : {40 premiers caractères}… », « Répondre ou signaler : … », « Valider le point d'accord : … », « Retirer / Signaler la ligne N de la section X », « Répondre au signalement N », « Marquer le signalement N corrigé » (sous réserve de M5).
- Vote final : `fieldset` + `legend` « Votre choix », trois vrais boutons radio de 24 px dans des libellés de 64 px, présélection du choix actuel (une seule fois, `untrack`), pas de remise à zéro après envoi, erreur reliée au groupe, annonce « Votre vote est enregistré. Vous pouvez le modifier jusqu'à … » sans la valeur, focus sur la confirmation, vote secret dit en texte (puce avec icône et mot), résultat annoncé en premier (`h2` verdict) puis chiffres en texte (« Pour : 3 personnes (60 %) »), jamais la couleur seule, un seul `h1` (titre du sujet, précédé du repère « Vote final », et `<title>` explicite).
- Clôture du débat : page dédiée avec avertissement avant l'action, bouton d'action et lien d'annulation, `h1` unique, erreur focalisable.
- Titres : un seul `h1` par page (`PageHead`), `h2` pour le bloc d'action et les sections, pages d'erreur avec `h1`.
- Contrastes : les tests couvrent texte (4,5:1) et composants (3:1) pour 7 jeux (clair, sombre, 3 palettes, 2 contrastes élevés), bordures de champ, couleur de focus (`#1b63c4`, `#7db3f5`, `#0030c0`, `#8fb8ff`), les jetons ok/pour/contre, et la symétrie des blocs « Automatique ». Pas de défaut trouvé par lecture ; les chiffres exacts restent à confirmer en lançant le test.
- Les 24 formulaires retirés : avis, vote d'intérêt, validation / refus, ouverture du débat, réaction, anonymat, validation de point d'accord, réponses de responsable, création de tâche et désignation existent toujours (bloc d'action, `/raisons`, `/realisation`, `/ajouter`) avec leurs actions serveur. Aucun contrôle n'a été rendu inaccessible au clavier ; sans JavaScript, tout fonctionne par rechargement (les `<details>` s'ouvrent nativement, réserve G2).
- Réduction de mouvement, reflow (listes en flex avec `min-width: 0`, `overflow-wrap`), texte en rem.

## À valider avec un lecteur d'écran réel (NVDA/JAWS + Firefox/Chrome, VoiceOver iOS, TalkBack)

1. Annonce à l'ouverture / fermeture de la boîte, texte lu pour « Chargement… » et titre qui change de « Ajouter » à « Que voulez-vous ajouter ? ».
2. Annonce d'une erreur répétée (blink), et ordre alerte puis champ (focus qui coupe l'annonce ?).
3. Lecture des boutons `aria-pressed` de type `submit` (Pour / Contre / Sans avis ; D'accord) : « enfoncé » bien lu, et effet du changement de nom accessible quand le compteur change.
4. Lecture du `fieldset role="radiogroup"` avec `aria-invalid` et description (vote final), et de la légende.
5. Annonce de l'annonceur de route après un changement d'onglet (M1) et après une redirection (M6).
6. Menu `<details>` « Plus d'actions pour le sujet » : état déplié lu sur le `summary`.
7. Navigation par touches fléchées dans la bande d'onglets en mode navigation de NVDA (les touches peuvent être interceptées par le lecteur).
8. Zoom 200 % / 400 % et grande taille de texte sur appareils réels (tests de reflow à 320 px et rognage du texte du `h1`).
9. Commande vocale (Voice Control, Dragon) sur les noms de M5.

## Priorités de correction proposées

1. G1, G2 (messages d'erreur invisibles ou non annoncés).
2. M1, M2, M4 (gestion du focus).
3. M3, M5, M7 (noms et liens champ-message).
4. M6, puis les mineurs.
