# Paramètres de l'utilisateur

*Version 0.2 — 4 octobre 2026 — document de travail*

Les paramètres de l'utilisateur s'ouvrent en appuyant sur la photo de profil, dans l'en-tête de l'écran d'accueil. Ils sont communs au web (SvelteKit) et au mobile (Flutter), sauf mention contraire.

---

## 1. Organisation

```
┌─────────────────────────────────┐
│ (←)        Paramètres            │
├─────────────────────────────────┤
│      (photo)  Marie Dupont       │
│            [Modifier]            │
├─────────────────────────────────┤
│ 🔑 Connexion                   › │
│ 🔔 Notifications               › │
│ 🎨 Affichage                   › │
│ 🔒 Sécurité                    › │
│ 📦 Mes données                 › │
│ ❓ Aide                        › │
│ ℹ️ À propos                    › │
├─────────────────────────────────┤
│ [ Se déconnecter ]               │
└─────────────────────────────────┘
```

---

## 2. Profil

| Champ | Description |
| --- | --- |
| Nom affiché | Nom visible par les membres des groupes (R-120) |
| Photo | Facultative ; initiales par défaut (R-200) |

- R-1300 : le nom du profil est le **nom principal** du compte, utilisé par défaut dans tous les groupes.
- R-1301 : **nom par groupe** : l'utilisateur peut choisir un nom différent dans chaque groupe, surnom compris (exemple : « Marie » dans un groupe d'amis, « Marie Dupont » dans le groupe de la mairie), depuis ses paramètres ou les paramètres du groupe.
- R-1302 : si le groupe exige un nom et un prénom (R-1242), le surnom n'est pas autorisé dans ce groupe.
- R-1303 : les administrateurs d'un groupe voient le nom principal du compte à côté du nom choisi dans le groupe (dans la liste des participants et les demandes d'adhésion), pour garantir la transparence et la modération.
- R-1304 : un nom choisi reste soumis à la charte du groupe (pas de nom injurieux ni d'usurpation d'identité).

---

## 3. Connexion

- Liste des méthodes de connexion liées : Google, Apple, Microsoft, Infomaniak, e-mail.
- Ajout d'une méthode.
- Retrait d'une méthode, à condition d'en garder au moins une (R-141).
- Adresse e-mail du compte, modifiable avec vérification de la nouvelle adresse.

---

## 4. Notifications

### 4.1 Réglages généraux

| Réglage | Options | Défaut |
| --- | --- | --- |
| Notifications push | Toutes / Importantes seulement / Aucune | Toutes |
| Notifications par e-mail | Toutes / Importantes seulement / Aucune | Importantes seulement |
| Résumé | Aucun / Quotidien / Hebdomadaire | Hebdomadaire |
| Heures calmes | Activées ou non, avec plage horaire | Activées, 22 h – 8 h |

**Est considéré comme important** : une action attendue (vote, réponse à un sondage, confirmation de lecture, inscription), une annonce importante ou urgente, une réponse à sa propre contribution, une décision de modération qui le concerne.

### 4.2 Heures calmes

- R-1310 : pendant les heures calmes, aucune notification push n'est envoyée ; elles sont regroupées et délivrées à la fin de la plage.
- R-1311 : les **annonces urgentes** sont toujours délivrées, même pendant les heures calmes (R-1020).

### 4.3 Réglages par groupe

- R-1315 : pour chaque groupe, l'utilisateur peut choisir : comme mes réglages généraux, importantes seulement, ou aucune (sauf annonces urgentes).
- R-1316 : ces réglages sont aussi accessibles depuis le menu du groupe sur l'écran d'accueil et depuis les paramètres du groupe.

---

## 5. Affichage

| Réglage | Options |
| --- | --- |
| Thème | Clair, Sombre, Automatique (selon le système) |
| Bulles de nouveautés | Activées / Désactivées |
| Bulles d'actions attendues | Activées / Désactivées, avec avertissement (R-262) |
| Palette de couleurs | Par défaut, Protanopie, Deutéranopie, Tritanopie, Contraste élevé, Personnalisée |

- R-1320 : la taille du texte suit le réglage du téléphone ou du navigateur ; un lien explique comment l'agrandir.
- R-1321 : les règles de la fiche « Écran d'accueil » (section 9) s'appliquent.

---

## 6. Sécurité

| Réglage | Description | Plateforme |
| --- | --- | --- |
| Verrouillage biométrique | Face ID ou empreinte à l'ouverture de l'application (R-130 à R-134) | Mobile |
| Appareils connectés | Liste des appareils (type, dernière activité, lieu approximatif) avec déconnexion à distance | Tous |
| Se déconnecter de tous les appareils | Ferme toutes les sessions sauf celle en cours | Tous |

- R-1325 : une nouvelle connexion depuis un appareil inconnu déclenche un e-mail d'information.

---

## 7. Mes données

### 7.1 Télécharger mes données

- R-1330 : l'utilisateur peut demander une copie de ses données (droit à la portabilité du RGPD) : profil, méthodes de connexion, groupes, contributions, réponses aux sondages nominatifs, inscriptions aux événements.
- R-1331 : les votes secrets n'y figurent pas, car ils ne sont jamais reliés à l'identité.
- R-1332 : le fichier est préparé en arrière-plan ; un lien de téléchargement est envoyé par e-mail, valable 7 jours.

### 7.2 Supprimer mon compte

**Parcours**

1. L'utilisateur appuie sur « Supprimer mon compte ».
2. Un écran explique les conséquences (7.3) et propose de télécharger ses données d'abord.
3. S'il est le **seul administrateur** d'un groupe, il doit d'abord désigner un successeur ou archiver le groupe.
4. Il confirme (par sa méthode de connexion).
5. Le compte est désactivé immédiatement et supprimé définitivement après **30 jours**.

- R-1335 : pendant les 30 jours, une reconnexion propose d'annuler la suppression.
- R-1336 : un e-mail confirme la demande, puis la suppression définitive.

### 7.3 Ce que devient le compte supprimé

| Élément | Après suppression |
| --- | --- |
| Profil, adresse e-mail, méthodes de connexion | Supprimés |
| Contributions (arguments, réponses, solutions…) | Conservées, affichées sous « Ancien membre » (R-04) |
| Votes | Conservés dans les totaux (ils sont secrets et déjà anonymes) |
| Réponses aux sondages nominatifs | Anonymisées |
| Inscriptions aux événements à venir | Supprimées |
| Responsabilités de tâches | Retirées ; les organisateurs sont notifiés |

---

## 8. Aide

- Revoir la découverte guidée.
- Questions fréquentes.
- Contacter le support.
- **Signaler un problème d'accessibilité** (exigé par la déclaration d'accessibilité, fiche « Accessibilité (RGAA) »).
- Signaler un abus à l'équipe de la plateforme (R-1265).

---

## 9. À propos

- Conditions d'utilisation.
- Politique de confidentialité, et la page simplifiée « Les différents types de connexion ».
- Déclaration d'accessibilité.
- Mentions légales.
- Version de l'application.

---

## 10. Accessibilité

- Chaque réglage est un contrôle accessible (interrupteur, liste), annoncé avec son état.
- Les conséquences de la suppression du compte sont présentées en texte clair, sans jargon.
- Les règles générales s'appliquent (voir la fiche « Accessibilité (RGAA) »).

---

## 11. Décisions

- **Q-95 (décidé)** : un nom différent, surnom compris, peut être choisi dans chaque groupe, sauf si le groupe exige un nom et un prénom (R-1300 à R-1304).

---

## 12. Mise en œuvre (tranche 15)

- **Écrans web** : `/parametres` (Profil + nom par groupe), `/parametres/connexion` (adresse, changement d'adresse), `/parametres/notifications`,
  `/parametres/affichage` (thème, palette, bulles), `/parametres/appareils` (Sécurité), `/parametres/donnees` (export) et
  `/parametres/donnees/suppression`, `/parametres/aide` (revoir la découverte guidée), `/parametres/a-propos`. Le lien de l'e-mail d'export mène à
  `/donnees/telechargement/<jeton>` (page publique par jeton). Pendant les 30 jours de la suppression, `/compte-en-suppression` est la seule page.
- **Nom par groupe (R-1301 à R-1304)** : colonne `memberships.displayName` ; le nom du groupe prime partout où le nom d'un membre est affiché
  (participants, contributions, annonces, événements, sondages nominatifs, notifications). Interdit si `groups.nomPrenomExiges` (R-1242) ; l'activer
  efface les noms choisis. Les administrateurs voient le nom principal à côté (participants, demandes d'adhésion, fiche). Les libellés réservés
  (« Membre anonyme », « Un membre », « Ancien membre », « Administrateur »…, « Membre N ») sont refusés : l'anonymat n'est jamais contourné.
- **Affichage** : préférences par personne (`user_preferences`), lues avec le profil et posées sur `<html>` au rendu serveur (`data-theme`,
  `data-palette`) : aucun flash. « Automatique » suit `prefers-color-scheme` et `prefers-contrast`. Palettes : défaut, protanopie, deutéranopie,
  tritanopie, contraste élevé ; les contrastes (texte ≥ 4,5:1, composants ≥ 3:1) sont vérifiés par `web/tests/themeContrast.test.ts` pour chaque jeu.
  Désactiver les bulles ne les masque qu'à l'affichage web : l'API et l'information de la ligne du groupe sont inchangées (R-262 : rappel affiché).
- **Hors périmètre, annoncé honnêtement à l'écran** : push, résumé périodique, heures calmes, palette personnalisée, photo de profil, OAuth, biométrie.
- Export et suppression : voir `doc/donnees-personnelles.md`.
