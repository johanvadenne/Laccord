# Système de design proposé (phase 1, à valider avant tout code)

Proposition du 2026-11-04. Elle prolonge `doc/charte-graphique.md` et les jetons de `web/src/app.css` ; elle ne les remplace pas. Les maquettes (`maquettes/`) utilisent exactement ces jetons.

## 1. Principes

1. **Chaleureux** : fonds crème, vert profond, une touche de miel, coins arrondis, un petit mot humain en tête d'écran (« Bonjour Camille ») ; jamais de vocabulaire administratif quand un mot courant existe.
2. **Convivial** : on parle de « votre village », « votre groupe », « vos voisins » ; les états vides invitent, ils ne constatent pas ; aucune célébration forcée (« Bravo ! » reste proscrit, la neutralité du débat prime).
3. **Sobre** : une action principale par écran, peu de couleurs, peu de mots. La chaleur vient de la matière (crème, arrondis, espace), pas de décorations.
4. **Lisible avant tout** : texte courant 17 px, interligne 1,5, lignes de 70 caractères au plus.
5. **Jamais la couleur seule** : toute couleur de sens est doublée d'une icône et d'un mot (règle inchangée).
6. **Texte court par défaut, aide à la demande** (architecture.md, section 4).

## 2. Jetons

### 2.1 Couleurs (mode clair ; noms identiques à `app.css` quand ils existent)

| Jeton | Valeur | Origine | Usage |
|---|---|---|---|
| `--color-ink` | `#1f2a24` | existant | Texte principal |
| `--color-ink-soft` | `#3d4a42` | existant | Texte secondaire (jamais plus clair : 4,5:1 exigé) |
| `--color-paper` | `#faf8f3` | existant | Fond de page (crème) |
| `--color-surface` | `#ffffff` | existant | Cartes, champs |
| `--color-border` | `#d8d2c3` | existant | Séparateurs décoratifs uniquement |
| `--color-accent` | `#2f5d44` | existant | Bouton principal, onglet actif, liens forts |
| `--color-accent-dark` | `#203f2f` | existant | Liens, texte vert |
| `--color-tint` | `#e9f2ec` | existant | Fond de mise en avant verte |
| `--color-warning-bg` | `#fdf3e3` | existant (rebaptisé « miel » dans les maquettes) | Carte « À faire », bandeaux d'attention |
| `--color-sunken` | `#f3ecdc` | adapté (existant : `#ece8dc`) | Fond de bande d'onglets, zones en creux |
| `--color-muted-border` | `#7b8794` | existant | Bordure de champs et composants (3:1) |
| `--color-action` | `#c2410c` | existant | Action attendue (avec « ! ») |
| `--color-news` | `#1d4ed8` | existant | Nouveauté (avec nombre) |
| `--color-pour` | `#0e7490` | charte | Pour (avec pouce levé et mot) |
| `--color-contre` | `#a21caf` | charte | Contre (avec pouce baissé et mot) |
| `--color-ok` | `#15803d` | charte | Validé (avec coche) |
| `--color-ok-ink` | `#14532d` | **nouveau** | Texte vert sur fond vert clair |
| `--color-danger` | `#8a1c1c` | existant | Erreur, action irréversible |
| `--focus-color` | `#1b63c4` | existant | Anneau de focus 3 px, décalage 2 px |

Mode sombre : valeurs existantes de `app.css` (`[data-theme="dark"]`), plus `--color-pour #22d3ee`, `--color-contre #e879f9`, `--color-ok #4ade80`, `--color-ok-ink #4ade80`, `--color-sunken #232c31` ; le texte posé sur une couleur claire de sens est foncé (`#0e1d15`). Les cinq palettes de la page Affichage (Protanopie, Deutéranopie, Tritanopie, Contraste élevé, sombre) continuent de surcharger **les mêmes noms** : aucun nouveau jeton ne doit être ajouté sans valeur dans chaque palette.

**Ce qui change** : (1) la couleur « miel » (`--color-warning-bg`) sort de son rôle d'avertissement et devient la couleur des cartes « À faire » : le chaud est associé à « on vous attend », le vert à « tout va bien / navigation » ; (2) `--color-ok-ink` ajouté ; (3) `--color-pour` et `--color-contre` entrent dans `app.css` (présents dans la charte, pas encore dans les jetons web).

### 2.2 Vérification des contrastes (par calcul)

Calcul avec la formule WCAG 2.x (luminance relative sRGB), script fourni dans la phase 1 (valeurs reproduites ci-dessous, arrondies). Texte normal : 4,5:1 ; composants et icônes : 3:1.

| Paire (clair) | Rapport | Seuil | |
|---|---|---|---|
| Texte `#1f2a24` sur crème `#faf8f3` | 13,98 | 4,5 | ok |
| Texte `#1f2a24` sur blanc | 14,84 | 4,5 | ok |
| Texte secondaire `#3d4a42` sur crème / blanc / vert clair | 8,77 / 9,31 / 8,14 | 4,5 | ok |
| Texte `#1f2a24` sur miel `#fdf3e3` / sable `#f3ecdc` | 13,50 / 12,61 | 4,5 | ok |
| Blanc sur bouton `#2f5d44` | 7,58 | 4,5 | ok |
| Lien `#203f2f` sur crème / blanc | 10,91 / 11,58 | 4,5 | ok |
| Texte `#7c2d12` sur miel | 8,53 | 4,5 | ok |
| Bordure de champ `#7b8794` sur crème / blanc | 3,45 / 3,66 | 3 | ok |
| Focus `#1b63c4` sur crème / blanc | 5,45 / 5,79 | 3 | ok |
| Action `#c2410c` : texte sur blanc / crème / miel ; blanc sur la couleur | 5,18 / 4,88 / 4,71 ; 5,18 | 4,5 | ok |
| Nouveauté `#1d4ed8` : texte sur blanc / crème ; blanc sur la couleur | 6,70 / 6,31 ; 6,70 | 4,5 | ok |
| Pour `#0e7490` : texte sur blanc / crème ; blanc sur la couleur | 5,36 / 5,05 ; 5,36 | 4,5 | ok |
| Contre `#a21caf` : texte sur blanc / crème ; blanc sur la couleur | 6,32 / 5,96 ; 6,32 | 4,5 | ok |
| Validé `#15803d` : texte sur blanc / crème | 5,02 / 4,73 | 4,5 | ok |
| Validé `#15803d` sur fond vert clair `#e6f4ea` | **4,42** | 4,5 | **échec** : remplacé par `--color-ok-ink #14532d` |
| Erreur `#8a1c1c` sur blanc / crème | 9,28 / 8,74 | 4,5 | ok |

| Paire (sombre) | Rapport | Seuil | |
|---|---|---|---|
| Texte `#e8ece9` sur `#12171a` / `#1b2226` | 15,14 / 13,51 | 4,5 | ok |
| Secondaire `#b7c2bb` sur `#12171a` / `#1b2226` | 9,84 / 8,78 | 4,5 | ok |
| Bouton : `#0e1d15` sur `#8fd1a8` | 9,83 | 4,5 | ok |
| Lien `#b4e4c6` sur `#12171a` | 12,77 | 4,5 | ok |
| Bordure de champ `#8896a0` sur `#12171a` / `#1b2226` | 5,95 / 5,31 | 3 | ok |
| Action `#fb923c`, nouveauté `#93b4fd`, pour `#22d3ee`, contre `#e879f9`, validé `#4ade80`, erreur `#f0908f` sur `#1b2226` | 7,12 / 7,82 / 8,92 / 6,55 / 9,25 / 6,97 | 4,5 | ok |
| Texte `#e8ece9` sur miel sombre `#3a2c10` | 11,38 | 4,5 | ok |

Un seul échec trouvé (vert clair sur vert), corrigé par le jeton ajouté. Les couleurs de sens ne sont jamais seules (icône et mot).

### 2.3 Espacements, rayons, ombres

| Jeton | Valeur | Note |
|---|---|---|
| Unité | 4 px | Échelle 4, 8, 12, 16, 24, 32, 48 |
| Gouttière d'écran | 16 px (mobile), 24 px (tablette), 32 px (large) | |
| `--radius-card` | **16 px** (existant : 12) | Plus doux ; les boutons restent à 12 px |
| `--radius-button` | 12 px | Inchangé |
| `--radius-pill` | 999 px | Puces d'état, onglets, boutons « Pour / Contre » |
| Cible tactile | 44 px web, 48 dp mobile | Inchangé, y compris onglets, puces, « ? » |
| Ombre | `0 1px 2px rgb(31 42 36 / .08)` cartes, `0 4px 16px rgb(31 42 36 / .18)` éléments flottants (bouton Ajouter, feuille) | Réservées aux éléments qui se superposent |
| Largeur de lecture | 40 rem (640 px) au plus pour le texte ; mise en page à deux colonnes à partir de 1024 px | |

### 2.4 Typographie

- **Police : la pile système existante** (`"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`), qui ne demande aucun téléchargement. L'alternative recommandée par la charte, **Atkinson Hyperlegible** (libre), serait **embarquée en fichier local** (jamais chargée depuis Internet) ; c'est la question Q8. Le choix peut se faire après les maquettes sans les modifier (les tailles sont identiques).
- Échelle (suit le réglage de taille du système, tout en `rem` sur le web) :

| Usage | Web | Mobile | Graisse |
|---|---|---|---|
| Titre d'écran | 1,5 rem (24 px) | 24 sp | Gras |
| Titre de section | 1,25 rem (20 px) | 20 sp | Gras |
| Texte courant | 1,0625 rem (17 px) | 17 sp | Normal |
| Texte secondaire | 0,9375 rem (15 px) | 15 sp | Normal |
| Bouton, onglet | 1,0625 rem | 17 sp | Demi-gras |
| Puce d'état | 0,875 rem (14 px) | 14 sp | Demi-gras |
| Minimum | 0,8125 rem (13 px) | 13 sp | Jamais pour une information importante |

Interligne 1,5 (texte courant), 1,25 (titres).

### 2.5 Icônes

Jeu proposé (charte) : Lucide, embarqué en fichiers locaux (SVG en ligne sur le web, sous-ensemble en polices ou SVG dans Flutter). Les maquettes utilisent de petits SVG en ligne de même style (trait de 2 px, extrémités arrondies). Une icône de sens est toujours accompagnée d'un mot visible ; une icône seule (cloche, ⋯, ?, +) a un nom accessible.

## 3. Composants

Chaque composant est créé une fois (web et Flutter), avec ses états : normal, survol, focus, désactivé, erreur.

| Composant | Description | Règles |
|---|---|---|
| **En-tête de page** | Bouton retour (44 px), titre (24 px, 2 lignes au plus), menu ⋯ ; sous le titre : ligne de contexte (groupe, projet) et, pour un sujet, ligne d'étape | Hauteur de la barre haute mobile : 56 px ; barre haute web : 64 px. Pas de « Se déconnecter » dans la barre (il va dans le menu avatar) |
| **Onglets** | Bande d'onglets, l'actif souligné (3 px) et en gras, compteur entre parenthèses ou en puce | `role="tablist"`, flèches gauche/droite, 44 px de haut ; sur mobile, bande défilante qui ramène l'actif en vue ; l'onglet actif n'est jamais signalé par la seule couleur (gras + trait) |
| **Carte** | Fond blanc (ou miel pour « À faire », vert clair pour une information positive), rayon 16 px, bordure `--color-border`, ombre légère | Entièrement cliquable quand elle ouvre une page (un seul lien principal, étendu) ; ne contient qu'un bouton |
| **Carte « À faire »** | Carte miel : pastille d'action (« ! »), titre, contexte (groupe, projet), échéance en texte clair, **un** bouton | 3 lignes de texte au plus |
| **Liste** | Lignes de 56 px au moins : titre à gauche, statut en un mot, compteur, chevron | Séparateur fin ; `<ul>` sémantique |
| **Bouton principal** | Fond `--color-accent`, texte blanc, 48 px de haut, rayon 12 px, pleine largeur sur mobile | **Un seul par écran** ; libellé : verbe à l'infinitif ou à l'impératif, 4 mots au plus (« Voter », « Publier », « Je viens ») |
| **Bouton secondaire** | Bordure 2 px accent, texte accent, fond transparent | |
| **Bouton discret** | Texte accent souligné ou avec icône, 44 px de zone | Pour « Annuler », « Voir les autres » |
| **Bouton Ajouter** | Pilule verte avec « + » et le mot « Ajouter » (jamais « + » seul), flottante en bas à droite sur mobile, dans l'en-tête de l'onglet sur écran large | Ouvre la feuille d'ajout ; masqué si la personne ne peut rien ajouter |
| **Feuille d'ajout** | Mobile : feuille montante (ou plein écran avec clavier), poignée, titre, bouton fermer. Web : boîte de dialogue modale, focus piégé, Échap | Un champ obligatoire en tête, « Plus d'options » replié, **un** bouton « Publier », « Annuler » discret ; le focus va sur le premier champ puis revient sur « Ajouter » |
| **Plus d'options** | Bouton qui déplie (`aria-expanded`), la valeur par défaut est écrite à côté (« Visible par tout le groupe ») | Remplace les formulaires de 11 à 15 champs |
| **Puce d'état** | Pilule : icône, un mot (« Débat », « À confirmer », « Validé ») | Jamais la couleur seule ; 14 px |
| **Pastille d'action / de nouveauté** | Goutte avec « ! » et nombre (action), ronde avec nombre (nouveauté) | Règles inchangées (R-230 à R-233) |
| **Frise d'étapes** | Points reliés, étape en cours plus grande ; au-dessus, la ligne de texte « Étape 3 sur 5 · Débat · encore 5 jours » | La ligne de texte est l'information ; la frise l'illustre |
| **Balance Pour / Contre** | Deux blocs (un sous l'autre sur mobile, côte à côte à partir de 720 px) aux en-têtes colorés avec icône et mot | 3 raisons par camp (R-651) |
| **Choix Pour / Contre / Sans avis** | Trois boutons-radio larges (48 px), icône, mot, état annoncé | |
| **État vide chaleureux** | Petite illustration SVG décorative (aria-hidden), une phrase invitante, au plus un bouton | « Rien ici pour l'instant. Lancez la discussion ? » |
| **Message d'état** | Bandeau avec icône et texte (information, succès, attention, erreur) ; région `role="status"` ou `role="alert"` selon l'urgence | 20 mots au plus, aucune couleur seule |
| **Aide « ? »** | Bouton rond 44 px, `aria-expanded`, déplie un paragraphe de 40 mots au plus sous le titre | Jamais ouvert par défaut ; un « ? » par écran en général |
| **Champ** | Étiquette visible au-dessus (4 mots), bordure 2 px `--color-muted-border`, rayon 12 px, 48 px de haut ; erreur sous le champ (icône + texte) | Les facultatifs portent « (facultatif) » ; pas de « (obligatoire) » |
| **Barre d'onglets inférieure (mobile)** | 4 onglets, 64 px de haut, icône + libellé toujours visibles, pastille sur À faire et Alertes | Cible 48 dp ; un onglet = un écran (jamais une feuille) |
| **Colonne de navigation (web large)** | Liste des groupes avec pastilles, groupe courant en gras + trait | À partir de 1024 px |

## 4. Ton rédactionnel

**À trancher (Q2).** Proposition : **vouvoiement** chaleureux et simple, parce que le public est mélangé (seniors, mairie, nouveaux habitants) et que la charte actuelle le fixe. Les maquettes l'utilisent. Variante : **tutoiement** possible pour les groupes de type « amis » ou « association », réglable par le créateur du groupe (les textes seraient alors tous écrits en double : coût à peser).

Exemples dans les deux tons, pour décider :

| Situation | Vouvoiement | Tutoiement |
|---|---|---|
| Accueil | « Bonjour Camille. Voici ce qui vous attend. » | « Salut Camille. Voilà ce qui t'attend. » |
| Vote | « Votre vote reste secret. » | « Ton vote reste secret. » |
| État vide | « Rien ici pour l'instant. Une question, peut-être ? » | « Rien ici pour l'instant. Une question, peut-être ? » |

### Règles de texte

1. Phrases de 15 mots au plus, mots courants, voix active, une idée par phrase.
2. Les boutons disent ce qui va se passer (« Publier », « Je viens »), jamais « OK », « Valider » seul ni « Envoyer » sans objet.
3. Même mot pour la même chose, partout : **raison d'être** (pour / contre), **question**, **problème à résoudre**, **choix à faire**, **point d'accord**, **vote final**, **membres** (pas « participants » dans les menus, sauf dans le contexte d'un événement), **annonce**, **événement**, **sondage**.
4. Pas de jargon de méthode dans les libellés visibles : « Faut-il en discuter ? » plutôt que « vote d'intérêt » ; « Relecture » plutôt que « compte rendu en validation ».
5. Neutralité : aucun jugement sur une position, aucune célébration d'un résultat.
6. Accord et nombres : toujours le bon accord (« 1 personne a voté », « 14 personnes ont voté »). La coquille « 1 personne ont déjà voté » relevée par l'audit est une régression à tester.
7. Erreurs : dire quoi corriger, jamais « Erreur » seul : « Il manque votre raison. Écrivez une phrase. »
8. Dates et délais en clair : « demain à 18 h », « encore 5 jours », jamais seulement une date numérique.
9. Les états vides invitent : un verbe, pas un constat.
10. Texte masqué (lecteurs d'écran) : 20 mots au plus par élément, pour compléter (contexte du bouton), pas pour répéter.

## 5. Contraintes d'accessibilité (inchangées)

| Domaine | Exigence |
|---|---|
| Contraste | Texte 4,5:1 ; grand texte (24 px, ou 18,5 px gras) et composants 3:1 ; vérifié dans tous les thèmes et palettes |
| Cibles | 44 px minimum sur le web, 48 dp sur mobile, espacées ; liens en ligne exemptés (WCAG 2.5.8) |
| Clavier | Tout est utilisable au clavier ; focus visible 3 px ; ordre logique ; onglets aux flèches ; feuille : focus piégé et retour du focus ; lien d'évitement conservé |
| Agrandissement | 200 % sans perte ni défilement horizontal ; mobile : taille du système sans plafond ; les cartes s'agrandissent |
| Couleur | Jamais seule (icône + mot) ; palettes pour daltoniens et contraste élevé conservées |
| Lecteurs d'écran | Titres hiérarchisés, régions nommées, onglets annoncés avec leur état, aide « ? » déployable, régions de statut conservées ; l'aide masquée reste lisible par `aria-describedby` |
| Mouvement | Animations réduites si le système le demande ; aucune animation essentielle |
| Gestes | Toute action au geste a un bouton équivalent |
| Langue | `lang="fr"` ; titre de page explicite ; texte clair (FALC à terme pour les pages clés) |
| Formulaires | Étiquette visible, erreur annoncée, focus sur l'erreur (existant `FormErrorFocus`), « (facultatif) » en texte |

## 6. Mise en œuvre prévue (hors phase 1)

Aucun code n'est produit en phase 1. Si la proposition est validée : (1) jetons ajoutés à `web/src/app.css` et au thème Flutter, (2) composants dans `web/src/lib/components` et `mobile/lib/presentation/widgets`, (3) écrans migrés un par un avec la grille d'évaluation de `architecture.md`, section 6.
