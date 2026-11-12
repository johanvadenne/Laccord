# Charte graphique et nom du projet

*Version 0.1 — 7 octobre 2026 — document de travail*

Ce document propose une direction pour le nom et l'identité visuelle de l'application. Le nom n'est pas encore choisi : dans les documents, il est remplacé par **[Nom]**. Toutes les couleurs ont été vérifiées pour respecter les contrastes exigés par l'accessibilité (fiche « Accessibilité (RGAA) »).

---

# Partie A — Le nom

## A.1 Ce que le nom doit évoquer

- Le fait de **décider ensemble**, l'accord, la parole partagée.
- La **proximité** : le village, la place, le voisinage.
- La **simplicité** : un mot court, facile à prononcer et à retenir pour tous les âges.
- La **neutralité** : ni politique, ni technique, ni anglais.

## A.2 Propositions

| Nom | Ce qu'il évoque | Points forts | Points de vigilance |
| --- | --- | --- | --- |
| **Palabre** | L'arbre à palabres, où l'on discute ensemble jusqu'à trouver un accord | Très évocateur de la recherche de consensus | Le mot « palabres » a parfois un sens péjoratif (discussions interminables) |
| **Placette** | La petite place du village, lieu de rencontre et d'échange | Chaleureux, ancré dans la vie locale | Moins parlant pour les associations et les groupes en ligne |
| **Kiosque** | Le kiosque de la place, où l'on se retrouve et où l'on affiche les nouvelles | Évoque à la fois l'annonce et le rassemblement | Mot courant, probablement déjà utilisé par d'autres services |
| **Accordons** | « Accordons-nous » : décider ensemble | Dit exactement la promesse de l'application, verbe d'action | Moins distinctif visuellement |
| **Veillée** | Les veillées où le village se réunissait pour parler | Poétique, chaleureux | Peut évoquer le soir ou le deuil |
| **Halle** | La halle du marché, lieu commun de la commune | Court, ancré dans le patrimoine local | Peu évocateur de la décision |

Ma préférence va à **Palabre** ou **Accordons**, qui disent le mieux la recherche d'accord, cœur du projet.

## A.3 Vérifications avant de choisir

- [ ] Base des marques de l'INPI (et base européenne) : le nom n'est pas déjà déposé dans les classes concernées (logiciels, services en ligne).
- [ ] Noms de domaine disponibles (`.fr`, `.com`, éventuellement `.app`).
- [ ] Disponibilité sur l'App Store et Google Play.
- [ ] Disponibilité sur les principaux réseaux sociaux.
- [ ] Absence de sens gênant dans d'autres langues ou régions.
- [ ] Test auprès de quelques personnes du public visé (seniors compris) : le nom est-il facile à dire, à écrire, à retenir ?

Une fois choisi, le nom est à déposer à l'INPI (fiche « Modèle économique », section 8.2).

---

# Partie B — L'identité visuelle

## B.1 Principes

1. **Lisible avant tout** : grands textes, contrastes forts, espaces généreux. L'application doit être confortable pour une personne de 80 ans.
2. **Calme et neutre** : des couleurs posées, pas de rouge agressif ni de couleurs criardes. On parle de décisions collectives, parfois sensibles.
3. **Chaleureux** : des formes arrondies, des illustrations simples, un ton humain.
4. **Jamais la couleur seule** : chaque couleur porteuse de sens est doublée d'une icône et d'un libellé.

## B.2 Couleurs

### Couleurs principales (mode clair, fond blanc)

| Rôle | Couleur | Code | Contraste sur blanc | Usage |
| --- | --- | --- | --- | --- |
| Primaire | Bleu-vert profond | `#0F5E63` | 7,5:1 | Boutons principaux, liens, en-têtes, identité |
| Texte principal | Gris anthracite | `#1F2933` | 14,8:1 | Textes |
| Texte secondaire | Gris moyen | `#52606D` | 6,5:1 | Informations secondaires, dates |
| Bordure de composant | Gris | `#7B8794` | 3,7:1 | Bordures de champs et de boutons secondaires |
| Fond secondaire | Bleu-vert très clair | `#E6F2F2` | — | Cartes mises en avant (« À faire pour vous ») |
| Séparateur décoratif | Gris très clair | `#E4E7EB` | — | Lignes de séparation non essentielles |

### Couleurs de sens (mode clair)

| Sens | Couleur | Code | Contraste sur blanc | Toujours accompagnée de |
| --- | --- | --- | --- | --- |
| Action attendue | Orange brûlé | `#C2410C` | 5,2:1 | Point d'exclamation |
| Nouveauté | Bleu | `#1D4ED8` | 6,7:1 | Chiffre dans une bulle ronde |
| Pour | Bleu canard | `#0E7490` | 5,4:1 | Icône pouce levé, libellé « Pour » |
| Contre | Prune | `#A21CAF` | 6,3:1 | Icône pouce baissé, libellé « Contre » |
| Point d'accord, validé | Vert | `#15803D` | 5,0:1 | Icône poignée de main ou coche |
| Refusé, erreur | Rouge brique | `#B91C1C` | 6,5:1 | Icône croix ou alerte |

**Pourquoi « Pour » en bleu canard et « Contre » en prune, et pas vert et rouge ?** Le couple vert-rouge est le plus difficile à distinguer pour les personnes daltoniennes (environ 8 % des hommes). Le bleu canard et la prune restent distincts pour la plupart des formes de daltonisme. Ils évitent aussi la connotation « bien / mal » du vert et du rouge : être contre une proposition n'est pas une faute.

Toutes ces couleurs permettent aussi d'écrire du **texte blanc par-dessus** avec un contraste suffisant (au moins 4,5:1), par exemple dans les bulles et les boutons.

### Mode sombre (fond `#14181C`)

| Rôle | Code | Contraste sur le fond sombre |
| --- | --- | --- |
| Primaire | `#5EC4C9` | 8,7:1 |
| Texte principal | `#F5F7FA` | 16,6:1 |
| Texte secondaire | `#B6C2CE` | 9,9:1 |
| Bordure de composant | `#616E7C` | 3,4:1 |
| Action attendue | `#FB923C` | 7,9:1 |
| Nouveauté | `#93B4FD` | 8,7:1 |
| Pour | `#22D3EE` | 9,9:1 |
| Contre | `#E879F9` | 7,3:1 |
| Point d'accord, validé | `#4ADE80` | 10,2:1 |
| Refusé, erreur | `#F87171` | 6,5:1 |

*En mode sombre, le texte posé sur ces couleurs est écrit en foncé (`#14181C`), et non en blanc.*

### Palettes d'accessibilité

Les palettes proposées dans les paramètres (Protanopie, Deutéranopie, Tritanopie, Contraste élevé) seront dérivées de ces couleurs et vérifiées une à une. Le mode Contraste élevé utilise du noir et du blanc purs, avec des bordures épaisses.

## B.3 Typographie

**Police proposée : Atkinson Hyperlegible Next**

Conçue par le Braille Institute pour les personnes malvoyantes, elle différencie clairement les caractères qui se ressemblent (l, I et 1 ; O et 0). Elle est gratuite, sous licence libre, et disponible sur Google Fonts. C'est un choix cohérent avec ton public et ton engagement d'accessibilité.

Police de secours : la police système du téléphone ou de l'ordinateur.

| Usage | Taille (mobile) | Graisse |
| --- | --- | --- |
| Titre d'écran | 24 px | Gras |
| Titre de section | 20 px | Gras |
| Texte courant | 17 px | Normal |
| Texte secondaire | 15 px | Normal |
| Bouton | 17 px | Demi-gras |
| Mention minimale | 13 px | Normal (à éviter pour une information importante) |

- Interligne de 1,5 pour le texte courant.
- Lignes de 70 caractères maximum sur grand écran.
- Toutes les tailles suivent le réglage de taille de texte du système (fiche « Accessibilité », section 2.10).

## B.4 Formes et espacements

| Élément | Valeur |
| --- | --- |
| Unité d'espacement | 4 px (espacements de 8, 12, 16, 24, 32 px) |
| Arrondi des cartes | 16 px (jeton `--radius-card`, tranche 18) ; les boutons restent à 12 px (`--radius-button`), les pilules à 999 px (`--radius-pill`) |
| Arrondi des boutons | 12 px |
| Bulles de notification | Rondes (nouveauté) ou en forme de goutte avec point d'exclamation (action attendue) |
| Zone tactile minimale | 48 × 48 px |
| Hauteur minimale d'un bouton | 48 px |
| Ombres | Très légères, réservées aux éléments flottants (bouton « + », fenêtres) |

## B.5 Icônes

- **Jeu d'icônes proposé : Lucide**, libre et cohérent, disponible pour le web et pour Flutter.
- Les émojis utilisés dans les fiches (🗳, 📢, 🙋…) servent d'illustration ; dans l'application, ils sont remplacés par des icônes du jeu choisi, dont l'affichage ne dépend pas du téléphone.
- Toute icône seule a un libellé pour les lecteurs d'écran ; les icônes de sens sont toujours accompagnées d'un texte visible.

## B.6 Composants principaux

| Composant | Description |
| --- | --- |
| Bouton principal | Fond primaire, texte blanc, pleine largeur sur mobile pour l'action principale de l'écran |
| Bouton secondaire | Bordure primaire, texte primaire, fond transparent |
| Bouton discret | Texte primaire souligné ou avec icône |
| Carte | Fond blanc (ou fond secondaire pour une carte mise en avant), arrondi 12 px, bordure légère |
| Bulle de notification | Voir B.4 et fiche « Écran d'accueil », section 5 |
| Frise d'étapes | Points reliés, étape en cours plus grande et en couleur primaire, étapes sautées en gris clair |
| Balance Pour / Contre | Deux colonnes (grand écran) ou deux blocs (mobile), en-têtes aux couleurs Pour et Contre avec icône |
| Jauge | Barre horizontale avec texte explicatif au-dessus (« Encore 3 soutiens pour la retenir ») |
| Barre de résultat | Barre horizontale, pourcentage et nombre écrits, repère de majorité |
| Fenêtre du bas | Pour les menus, la fiche membre et les choix d'intention |
| Bandeau | Information (bleu), action (orange), succès (vert), alerte (rouge), toujours avec icône |
| Champ de saisie | Étiquette visible au-dessus, bordure `#7B8794`, message d'erreur sous le champ avec icône |

Ces composants forment le **système de design** de l'application. Ils seront créés une seule fois, accessibles dès le départ, et réutilisés partout, sur le web comme sur Flutter.

## B.7 Ton et vocabulaire

- **Vouvoiement**, ton chaleureux mais respectueux.
- **Phrases courtes**, mots courants, aucun jargon (tableaux de vocabulaire des fiches d'interface).
- **Neutralité** : jamais de jugement sur une position, jamais de célébration d'un résultat (fiche « Résultats »).
- **Encourageant** sans infantiliser : « Une phrase suffit », plutôt que « Bravo ! ».

## B.8 Pistes pour le logo

- Deux bulles de dialogue qui se rejoignent pour former un signe d'accord (une coche, un cercle).
- Un arbre stylisé dont le feuillage est fait de bulles de dialogue (arbre à palabres).
- Un cercle de points de couleurs différentes qui forment un ensemble (diversité des avis, unité de la décision).

Le logo devra rester lisible en très petit (icône de l'application, favicon), en une seule couleur, et sur fond clair comme sombre.

---

## Impacts sur les autres documents

- **Fiche écran d'accueil, section 9** : les palettes d'accessibilité dérivent de cette charte.
- **Choix techniques** : intégrer la police Atkinson Hyperlegible Next et le jeu d'icônes Lucide sur le web et dans Flutter ; créer les composants du système de design.
- **Toutes les fiches** : remplacer le nom provisoire par le nom retenu.

## Questions ouvertes

- **Q-110** : quel nom retenir, après vérification de sa disponibilité ?
- **Q-111** : faire appel à un graphiste pour le logo, ou le créer soi-même à partir des pistes ?


## Jetons ajoutés en tranche 18 (`web/src/app.css`)

Couleurs de sens, chacune avec une valeur dans le thème clair, le thème sombre, les trois palettes de daltonisme et le contraste élevé (clair et sombre), vérifiées par `web/tests/themeContrast.test.ts` : `--color-ok`, `--color-ok-ink` (texte vert sur `--color-ok-bg`, car le vert seul ne donne que 4,42:1 sur ce fond), `--color-ok-bg`, `--color-pour`, `--color-contre`, `--color-sunken` (#f3ecdc). Autres jetons : rayons (`--radius-card`, `--radius-button`, `--radius-pill`), ombres (`--shadow-card`, `--shadow-float`), espacements de 4 px (`--space-1` à `--space-12`), échelle typographique en rem (`--text-title` 1,5 / `--text-section` 1,25 / `--text-body` 1,0625 / `--text-small` / `--text-chip` / `--text-min` 0,8125), interlignes, `--reading-width` (40 rem) et `--shell-width`. La couleur « miel » (`--color-warning-bg`) sert aux cartes « À faire ». Police : pile système (aucun téléchargement).
