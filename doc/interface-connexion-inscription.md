# Interface — Connexion et inscription

*Version 0.3 — 30 septembre 2026 — document de travail*

Ce document décrit le parcours de connexion et d'inscription, commun au web (SvelteKit) et au mobile (Flutter). Il complète la spécification fonctionnelle V1 (section 4, Adhésion).

---

## 1. Principes

- **Un seul parcours** pour la connexion et l'inscription : si le compte n'existe pas, il est créé automatiquement.
- **Aucun mot de passe** : connexion par un fournisseur (Google, Apple, Microsoft, Infomaniak) ou par e-mail, avec un code à 6 chiffres et un lien de connexion instantanée.
- **Le minimum de données** : seul le nom est demandé après la première connexion.
- **La transparence** : une page explique simplement chaque méthode de connexion et les données collectées.

---

## 2. Écrans du parcours

```mermaid
flowchart TD
    A[Page de connexion] -->|Google / Apple| D{Compte existant ?}
    A -->|Autres options| B[Sous-menu : e-mail, Microsoft, Infomaniak]
    B -->|Microsoft / Infomaniak| D
    B -->|E-mail| C[Code à 6 chiffres ou lien instantané]
    C --> D
    D -->|Oui| G[Accueil de l'application]
    D -->|Non| E[Saisie du nom]
    E --> F{Arrivé par une invitation ?}
    F -->|Oui| H[Demande d'adhésion au groupe]
    F -->|Non| G
    A -.->|Lien sous les boutons| T[Page : les types de connexion]
```

---

## 3. Page de connexion

**Contenu, de haut en bas**

1. **Contexte de l'invitation** (uniquement si l'utilisateur arrive par un lien ou un QR code d'invitation) : « Vous êtes invité à rejoindre : *nom du groupe* ».
2. Logo et nom de l'application.
3. Bouton **Continuer avec Google**.
4. Bouton **Continuer avec Apple**.
5. Lien **Autres options de connexion**, qui ouvre un sous-menu :
   - Continuer avec un e-mail (code ou lien instantané)
   - Continuer avec Microsoft
   - Continuer avec Infomaniak
6. Lien **Quels sont les différents types de connexion ?**, placé juste sous les boutons, vers la page d'explication (section 6).
7. Mention légale : « En continuant, vous acceptez les conditions d'utilisation et la politique de confidentialité », avec les deux liens.

**Ordre des boutons selon l'appareil**

| Appareil | Ordre |
| --- | --- |
| iPhone / iPad | Apple, puis Google |
| Android | Google, puis Apple |
| Web | Google, puis Apple |

**Règles**

- R-100 : le contexte d'invitation n'est affiché que si l'utilisateur est arrivé par un lien ou un QR code d'invitation valide.
- R-101 : si le lien d'invitation est expiré ou désactivé, un message l'indique clairement, et l'utilisateur peut quand même se connecter.
- R-102 : l'invitation est conservée pendant tout le parcours (y compris après la connexion par e-mail ou par un fournisseur), pour déclencher la demande d'adhésion à la fin.

---

## 4. Connexion par e-mail : code à 6 chiffres + lien instantané

Un seul e-mail propose deux façons de se connecter. L'écran de l'application attend par défaut le **code à 6 chiffres**, et le **lien instantané** sert de raccourci.

**Parcours**

1. L'utilisateur saisit son adresse e-mail et valide.
2. L'application affiche l'écran de saisie du code.
3. Il reçoit un e-mail contenant :
   - un bouton « Me connecter » (lien instantané) ;
   - le code à 6 chiffres, bien visible : « Ou saisissez ce code : 482 915 ».
4. Au choix :
   - il saisit le code dans l'écran déjà ouvert ;
   - ou il appuie sur le bouton, qui ouvre directement l'application et le connecte instantanément.

**Pourquoi les deux ?**

| Situation | Solution qui fonctionne |
| --- | --- |
| E-mail lu sur le même téléphone, application installée | Le lien instantané (le plus rapide) ou le code |
| E-mail lu sur un autre appareil (ordinateur, tablette) | Le code, recopié sur l'appareil où la connexion a été demandée |
| La messagerie ouvre le lien dans son propre navigateur | Le code, ou la connexion sur la version web |
| Un anti-virus de messagerie a consommé le lien | Le code, qui reste utilisable |

**Écran de saisie du code (affiché par défaut)**

- Message : « Un e-mail vous a été envoyé à *adresse*. Saisissez le code reçu ou appuyez sur le lien dans l'e-mail. »
- Six cases pour le code, avec collage automatique et remplissage automatique sur mobile lorsque le système le permet.
- Lien « Modifier l'adresse ».
- Lien « Renvoyer l'e-mail », actif après un délai.
- Bouton « Ouvrir ma messagerie » sur mobile, lorsque le système le permet.
- Conseil : « Vous ne trouvez pas l'e-mail ? Vérifiez vos courriers indésirables. »
- Si l'utilisateur se connecte via le lien pendant que l'écran est ouvert, l'écran se ferme automatiquement.

**Ouverture directe de l'application (liens profonds)**

Le lien est une adresse web classique (par exemple `https://tonsite.fr/connexion/…`) que le téléphone reconnaît comme appartenant à l'application, grâce aux **Universal Links** (iOS) et aux **App Links** (Android).

| Situation | Comportement du lien |
| --- | --- |
| Application installée sur le téléphone | Ouvre l'application, qui connecte l'utilisateur |
| Application non installée | Ouvre la version web, qui connecte l'utilisateur |
| Lien ouvert sur un ordinateur | Connecte l'utilisateur sur la version web de cet ordinateur |

**Règles de sécurité**

| Règle | Valeur (proposition) |
| --- | --- |
| Longueur du code | 6 chiffres |
| Durée de validité du code et du lien | 15 minutes |
| Utilisation | Une seule fois, par le code **ou** par le lien |
| Tentatives de code maximales | 5, puis le code et le lien sont invalidés |
| Délai avant de pouvoir renvoyer un e-mail | 60 secondes |
| Nombre d'e-mails par adresse et par heure | 5 |

- R-110 : le message affiché après la saisie de l'adresse est le même, que le compte existe ou non (pour ne pas révéler quelles adresses sont inscrites).
- R-111 : le code et le lien d'un même e-mail forment une seule demande de connexion : utiliser l'un invalide l'autre.
- R-112 : un nouvel e-mail invalide le code et le lien précédents.
- R-113 : le code et le jeton du lien sont stockés chiffrés (hachés) en base, jamais en clair.
- R-114 : **protection contre les anti-virus de messagerie.** Certains services (Outlook, anti-virus d'entreprise) visitent automatiquement les liens des e-mails pour les analyser. Le jeton n'est donc validé que par l'application ou par une action de la page web, et non par la simple ouverture de l'adresse.
- R-115 : l'invitation éventuelle est rattachée à la demande de connexion côté serveur, pour être retrouvée quelle que soit la méthode (code ou lien) et quel que soit l'appareil.

**Point de vigilance** : les liens profonds demandent une configuration précise (fichiers de vérification sur le domaine, réglages dans l'application Flutter) et doivent être testés sur plusieurs messageries (Gmail, Outlook, Apple Mail, Orange…). Le code garantit que la connexion reste toujours possible si le lien échoue.

---

## 5. Première connexion : saisie du nom

- Un seul champ : **Nom affiché** (par exemple « Marie Dupont »).
- Si le fournisseur transmet un nom (Google, Microsoft, Infomaniak, Apple lors de la première connexion), le champ est pré-rempli et modifiable.
- Texte d'aide : « C'est le nom que verront les autres membres de vos groupes. »
- R-120 : le nom est obligatoire pour accéder à l'application.
- R-121 : les informations propres à un groupe (adresse, quartier…) sont demandées uniquement au moment de rejoindre ce groupe, pas à l'inscription.

---

## 6. Page « Les différents types de connexion »

**Objectif** : expliquer de manière extrêmement simple chaque méthode, ce qui est récupéré, pourquoi, et surtout ce qui ne l'est pas. C'est une version simplifiée qui renvoie vers la politique de confidentialité complète (obligatoire au titre du RGPD).

**Proposition de texte**

> **Pourquoi plusieurs façons de se connecter ?**
> Pour que vous puissiez utiliser le compte que vous avez déjà, sans créer de mot de passe.
>
> **Avec Google, Apple, Microsoft ou Infomaniak**
> Nous recevons uniquement votre nom et votre adresse e-mail.
> Nous n'avons **jamais** accès à vos e-mails, vos contacts, vos photos ou vos documents.
> Ces informations servent seulement à vous reconnaître quand vous revenez.
>
> **Avec Apple : l'option « Masquer mon adresse e-mail »**
> Apple peut nous transmettre une adresse relais à la place de la vôtre. Nos messages vous parviennent quand même, sans que nous connaissions votre vraie adresse.
>
> **Avec votre adresse e-mail**
> Nous vous envoyons un e-mail avec un code à 6 chiffres et un bouton de connexion. Saisissez le code ou appuyez sur le bouton : les deux fonctionnent, pendant 15 minutes et une seule fois.
> Pas de mot de passe : rien à retenir, rien à se faire voler.
>
> **Ce que nous ne faisons jamais**
> Nous ne vendons pas vos données. Nous n'affichons pas de publicité.
> Vos données sont hébergées en Suisse, chez Infomaniak.
>
> [Lire la politique de confidentialité complète]

*Les engagements « pas de revente » et « pas de publicité » sont à confirmer selon le modèle économique retenu.*

---

## 7. Connexion biométrique (paramètre facultatif)

Disponible uniquement sur l'application mobile.

**Fonctionnement** : la biométrie (Face ID, empreinte digitale) ne remplace pas la connexion. Elle **verrouille l'application** sur le téléphone : à l'ouverture, l'utilisateur doit s'authentifier avec son visage ou son empreinte pour accéder à sa session déjà ouverte.

**Parcours d'activation**

1. Paramètres → Sécurité → « Déverrouiller l'application avec Face ID / empreinte ».
2. Le système demande une première authentification biométrique pour confirmer.
3. L'option est activée.

**Règles**

- R-130 : désactivée par défaut, activable uniquement par l'utilisateur.
- R-131 : l'option n'apparaît que si le téléphone dispose de la biométrie et qu'elle est configurée.
- R-132 : en cas d'échec répété, l'utilisateur peut utiliser le code de verrouillage de son téléphone.
- R-133 : les données biométriques restent sur le téléphone (gérées par iOS ou Android) ; l'application n'y a jamais accès.
- R-134 : une déconnexion désactive le verrouillage ; il faudra le réactiver après la prochaine connexion.

---

## 8. Gestion des comptes et des méthodes de connexion

- R-140 : si une méthode de connexion fournit une adresse e-mail **vérifiée** déjà associée à un compte, la connexion est rattachée à ce compte (pas de doublon, une personne = un vote).
- R-141 : dans son profil, l'utilisateur voit ses méthodes de connexion liées et peut en ajouter ou en retirer, à condition d'en garder au moins une.
- R-142 : une adresse relais Apple ne correspond à aucun compte existant ; la validation par l'administrateur lors de l'adhésion reste le filet de sécurité contre les doublons.

---

## 9. Cas d'erreur à prévoir

| Situation | Message ou comportement |
| --- | --- |
| Connexion annulée chez le fournisseur | Retour à la page de connexion, sans message d'erreur alarmant |
| Code erroné | « Code incorrect, il vous reste X essais. » |
| Code ou lien expiré | « Ce code a expiré. » + bouton « Recevoir un nouvel e-mail » |
| Code ou lien déjà utilisé | « Ce code a déjà servi. » + bouton « Recevoir un nouvel e-mail » |
| Trop de tentatives ou de demandes | « Trop de tentatives. Réessayez dans quelques minutes. » |
| E-mail non reçu | Conseil sur les indésirables + lien « Renvoyer l'e-mail » |
| Lien ouvert dans le navigateur d'une messagerie | Connexion sur la version web, avec un bouton « Ouvrir dans l'application » |
| Invitation expirée | « Cette invitation n'est plus valide. Demandez-en une nouvelle à l'administrateur du groupe. » |
| Pas de connexion Internet | « Vous semblez hors ligne. Vérifiez votre connexion. » |

---

## 10. Impacts sur les autres documents

- **Choix techniques** : remplacer « lien magique » par « e-mail avec code à 6 chiffres et lien instantané » (liens profonds : Universal Links sur iOS, App Links sur Android) et ajouter Microsoft et Infomaniak aux méthodes de connexion.
- **Spécification fonctionnelle, section 4** : l'inscription ne demande plus que le nom ; les informations propres au groupe sont demandées lors de la demande d'adhésion.
