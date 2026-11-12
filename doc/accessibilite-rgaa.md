# Accessibilité (RGAA) — Guide pour l'application

*Version 0.1 — 30 septembre 2026 — document de travail*

Ce document décrit les règles d'accessibilité à respecter dans l'application (web SvelteKit et mobile Flutter), organisées selon les thématiques du RGAA, avec leur traduction concrète pour le projet. Il ne constitue pas un avis juridique : les obligations précises sont à vérifier auprès d'un spécialiste.

---

## 1. Le cadre

### 1.1 Les référentiels

| Référentiel | Ce que c'est | Pour le projet |
| --- | --- | --- |
| **RGAA 4.1** | Référentiel général d'amélioration de l'accessibilité, publié par l'État français. 106 critères répartis en 13 thématiques. | Référence principale pour la version web |
| **WCAG 2.1 (niveau AA)** | Règles internationales d'accessibilité du web, sur lesquelles le RGAA est construit | Base commune au web et au mobile |
| **EN 301 549** | Norme européenne d'accessibilité des produits et services numériques, y compris les applications mobiles | Référence pour les applications Flutter |
| **Directives Apple et Google** | Règles d'accessibilité propres à iOS et Android | Complément pratique pour le mobile |

Le RGAA est conçu pour le web. Pour les applications mobiles, on applique les mêmes principes, adaptés au mobile, en s'appuyant sur la norme EN 301 549.

### 1.2 Qui est concerné ?

- **Les organismes publics** (dont les communes) sont soumis à l'obligation d'accessibilité de leurs services numériques, y compris les applications mobiles.
- **Certaines entreprises privées** le sont aussi selon leur taille et leur activité, notamment depuis l'entrée en vigueur en 2025 de la réglementation européenne sur l'accessibilité de certains produits et services (European Accessibility Act). Les micro-entreprises en sont en partie exemptées.

**Pour le projet** : même si l'application n'est pas directement soumise à l'obligation au démarrage, une commune qui l'adopte pour ses habitants pourra exiger qu'elle soit conforme. L'accessibilité est donc aussi un argument commercial.

### 1.3 Les documents attendus des organismes soumis

- Une **déclaration d'accessibilité** indiquant le niveau de conformité : totalement conforme (100 % des critères), partiellement conforme (au moins 50 %) ou non conforme (moins de 50 %).
- Une mention du niveau de conformité visible dès l'accueil (« Accessibilité : partiellement conforme »).
- Un **moyen de contact** pour signaler un problème d'accessibilité.
- Un schéma pluriannuel et des plans d'action annuels (pour les organismes concernés).

**Objectif du projet** : viser la conformité aux critères RGAA et WCAG 2.1 niveau AA dès la conception, et publier une déclaration d'accessibilité.

---

## 2. Les 13 thématiques du RGAA appliquées au projet

### 2.1 Images

Toute image porteuse d'information a une alternative textuelle ; toute image décorative est ignorée par les lecteurs d'écran.

- Logos de groupes : alternative « Logo de *nom du groupe* », ou ignorés si le nom est déjà affiché à côté.
- Photo de profil : alternative « Paramètres, profil de *nom* ».
- Icônes seules (QR code, « ⋯ », « + ») : libellé explicite (« Scanner un QR code », « Menu du groupe *nom* », « Créer un groupe »).
- Illustrations des états vides : décoratives, donc ignorées.
- Images ajoutées aux sujets par les membres : possibilité de saisir une description.

### 2.2 Cadres

Chaque cadre (iframe) a un titre explicite. Concerne surtout le web, par exemple une carte ou une vidéo intégrée dans un sujet.

### 2.3 Couleurs

L'information n'est jamais donnée uniquement par la couleur, et les contrastes sont suffisants.

| Élément | Contraste minimal |
| --- | --- |
| Texte courant | 4,5:1 |
| Grand texte (24 px et plus, ou 18,5 px et plus en gras) | 3:1 |
| Composants d'interface et icônes utiles (bordures de champs, bulles, boutons) | 3:1 |

- Bulles de notification : forme différente (point d'exclamation pour les actions) en plus de la couleur.
- Résultats de votes : pourcentages et libellés écrits, pas seulement des barres colorées.
- Orientations des sous-débats (Favorable, Défavorable, Neutre) : icône et texte en plus de la couleur.
- Palettes de couleurs pour daltoniens et mode contraste élevé dans les paramètres.
- Le mode sombre respecte les mêmes contrastes.

### 2.4 Multimédia

Les vidéos ont des sous-titres, les contenus audio une transcription. Si les membres peuvent publier des vidéos, prévoir un champ de transcription ou de description. Aucun son ni aucune vidéo ne se lance automatiquement.

### 2.5 Tableaux

Les tableaux de données ont des en-têtes correctement déclarés. Concerne les résultats détaillés de votes, les comptes rendus et l'administration (liste des membres).

### 2.6 Liens

Chaque lien est compréhensible hors de son contexte. Pas de « cliquez ici » ; préférer « Lire la politique de confidentialité ». Un lien qui ouvre une nouvelle fenêtre l'indique.

### 2.7 Scripts (composants interactifs)

Tous les composants interactifs sont utilisables au clavier et avec un lecteur d'écran, et annoncent leur état.

- Menus, fenêtres (popup de création de groupe), onglets, cases à cocher : rôle, nom et état annoncés.
- Les mises à jour en temps réel (SSE) sont annoncées discrètement quand elles sont importantes (« Nouvelle réponse publiée »), sans interrompre l'utilisateur à chaque événement.
- Les gestes (appui long, glissement) ont toujours une alternative par bouton (par exemple le bouton « ⋯ »).

### 2.8 Éléments obligatoires

La langue de la page est déclarée (français), chaque page a un titre pertinent, et le code est valide. Sur le web, le titre de l'onglet reflète l'écran (« Mes groupes — *nom de l'application* »).

### 2.9 Structuration de l'information

L'information est structurée par des titres hiérarchisés, des listes et des zones (en-tête, navigation, contenu principal).

- La liste des groupes est déclarée comme une liste.
- La page sujet utilise des titres pour chaque partie (règles, sous-débats, compte rendu).
- Les sous-débats sont regroupés par orientation sous des titres, pour que la carte du débat reste compréhensible sans la voir.

### 2.10 Présentation de l'information

Le contenu reste lisible et utilisable quand on agrandit le texte ou qu'on change la présentation.

- Texte agrandi jusqu'à 200 % sans perte de contenu (web), respect de la taille de texte du téléphone (mobile).
- Pas de texte coupé : les blocs s'agrandissent.
- Affichage correct en mode portrait et paysage.
- L'élément qui a le focus clavier est toujours visible.
- Pas d'information transmise uniquement par la position ou la forme (« le bouton à droite »).

### 2.11 Formulaires

Chaque champ a une étiquette visible, les erreurs sont clairement signalées et l'utilisateur est aidé à les corriger.

- Connexion : étiquette « Adresse e-mail », erreur explicite (« L'adresse doit contenir un @ »).
- Saisie du code à 6 chiffres : les six cases sont annoncées comme un seul champ (« Code de connexion, 6 chiffres »), le collage et le remplissage automatique fonctionnent.
- Création de sujet ou de sous-débat : champs obligatoires signalés par du texte, pas seulement par un astérisque.
- Votes : les choix sont de vrais boutons radio ou boutons annoncés, avec le choix actuel indiqué.
- Commentaire de vote : indication du nombre de caractères restants si une limite existe.

### 2.12 Navigation

L'utilisateur peut se repérer et naviguer de plusieurs façons.

- Web : lien d'évitement « Aller au contenu », ordre de tabulation logique, fil d'Ariane (Groupe > Projet > Sujet > Sous-débat).
- Mobile : bouton retour toujours disponible, titre d'écran annoncé à chaque changement.
- Le focus est placé au bon endroit à l'ouverture et à la fermeture d'une fenêtre (il revient sur le bouton « + » après la fermeture de la popup).

### 2.13 Consultation

L'utilisateur garde le contrôle du temps et des contenus en mouvement.

- Les limites de temps sont signalées et contournables : le code de connexion expire après 15 minutes, mais un nouveau code peut être demandé à tout moment.
- Les échéances des votes sont affichées en texte clair (« se termine demain à 18 h »).
- Aucune animation ne clignote plus de 3 fois par seconde.
- Les animations sont réduites si l'utilisateur a activé cette option dans son système.
- Les documents joints (PDF des comptes rendus) sont accessibles ou disponibles dans un format accessible.

---

## 3. Règles propres au mobile (Flutter)

| Sujet | Règle |
| --- | --- |
| Lecteurs d'écran | Tout est utilisable avec VoiceOver (iOS) et TalkBack (Android). Dans Flutter, utiliser les widgets `Semantics` pour décrire les éléments personnalisés. |
| Taille du texte | Respecter la taille de texte du système (Dynamic Type sur iOS, taille de police sur Android), sans bloquer l'agrandissement. |
| Zones tactiles | Au moins 44 × 44 points (iOS) ou 48 × 48 dp (Android), avec un espacement suffisant entre deux éléments. |
| Gestes | Chaque geste (appui long, glissement, pincement) a une alternative accessible. Les actions du menu d'un bloc sont proposées comme actions personnalisées au lecteur d'écran. |
| Orientation | L'application fonctionne en portrait et en paysage. |
| Animations | Respecter l'option « Réduire les animations » du système. |
| Retours haptiques et sonores | Toujours en complément d'une information visuelle, jamais seuls. |
| Biométrie | Toujours une alternative (code de verrouillage du téléphone). |
| Mode sombre | Respecte les mêmes contrastes que le mode clair. |

---

## 4. Points d'attention propres au projet

- **Les sous-débats** : la carte des sous-débats doit rester compréhensible en lecture linéaire (lecteur d'écran) : regroupement par orientation, titres, et pour chaque sous-débat son type, son statut et son nombre de contributions annoncés.
- **Les votes** : un vote doit pouvoir se faire entièrement au clavier et au lecteur d'écran, avec une confirmation claire (« Votre vote "Pour" a été enregistré »).
- **Le compte rendu** : structuré avec des titres, lisible par un lecteur d'écran, et exportable dans un format accessible.
- **Les indicateurs de notification** : forme + couleur + nombre, et annonce vocale explicite.
- **Le langage** : phrases courtes et vocabulaire simple, utiles aux personnes ayant des troubles cognitifs, aux personnes âgées et aux personnes qui maîtrisent peu le français. Envisager à terme une version en FALC (facile à lire et à comprendre) des pages clés.
- **Le public des villages** : de nombreux seniors, souvent concernés par une baisse de la vue ou de la dextérité ; l'accessibilité profite directement à une grande partie des utilisateurs.

---

## 5. Tester l'accessibilité

### 5.1 Tests automatiques

| Outil | Plateforme | Usage |
| --- | --- | --- |
| axe DevTools | Web | Détection automatique des erreurs dans le navigateur |
| WAVE | Web | Visualisation des problèmes directement sur la page |
| Lighthouse | Web | Audit intégré à Chrome, dont un score d'accessibilité |
| Tests d'accessibilité de Flutter | Mobile | Vérifications automatiques dans les tests (contraste, taille des zones tactiles, libellés) |
| Accessibility Inspector (Xcode) | iOS | Inspection des éléments annoncés |
| Accessibility Scanner | Android | Suggestions d'amélioration sur un écran |
| Analyseurs de contraste | Tous | Vérification des couleurs dès la maquette (extensions Figma ou Penpot) |

Les outils automatiques détectent seulement une partie des problèmes. Les tests manuels restent indispensables.

### 5.2 Tests manuels

- Parcourir chaque écran avec **VoiceOver**, **TalkBack** et, sur le web, **NVDA** (lecteur d'écran gratuit pour Windows).
- Utiliser le web **uniquement au clavier**.
- Agrandir le texte au maximum dans le téléphone et vérifier que rien n'est coupé.
- Utiliser un simulateur de daltonisme sur les maquettes et les écrans.

### 5.3 Tests avec des utilisateurs

Faire tester l'application par des personnes en situation de handicap (associations locales, par exemple) donne les retours les plus utiles. Pour une déclaration de conformité officielle, un audit par un expert RGAA est recommandé.

---

## 6. Démarche dans le projet

1. **Dès les maquettes** : vérifier les contrastes, la taille des zones tactiles et les repères de forme en plus des couleurs.
2. **Système de design** : créer des composants accessibles une fois (boutons, champs, bulles, fenêtres) et les réutiliser partout.
3. **Pendant le développement** : ajouter les libellés et descriptions au fur et à mesure, et intégrer les tests automatiques.
4. **Avant chaque version** : passer la liste de vérification ci-dessous sur les écrans modifiés.
5. **Au lancement** : publier une déclaration d'accessibilité et un moyen de contact pour signaler un problème.

---

## 7. Liste de vérification par écran

- [ ] Toutes les images et icônes ont un libellé ou sont marquées décoratives.
- [ ] Aucune information n'est donnée uniquement par la couleur.
- [ ] Les contrastes respectent 4,5:1 (texte) et 3:1 (grand texte et composants).
- [ ] L'écran est entièrement utilisable au lecteur d'écran.
- [ ] L'écran est entièrement utilisable au clavier (web).
- [ ] Le texte agrandi n'est ni coupé ni superposé.
- [ ] Les zones tactiles font au moins 44 × 44 points ou 48 × 48 dp.
- [ ] Chaque geste a une alternative par bouton.
- [ ] Les champs ont une étiquette visible et des messages d'erreur clairs.
- [ ] Le titre de l'écran est pertinent et annoncé.
- [ ] Les mises à jour importantes sont annoncées sans interrompre.
- [ ] Les animations respectent l'option « Réduire les animations ».
