# Fiche projet — Outil de décision collective

*Mise à jour : 29 septembre 2026*

## Concept et problème

Une application qui aide n'importe quel groupe (village, association, communauté, collectif, groupe d'amis) à poser des questions, partager des opinions et prendre des décisions rapidement, avec le plus large accord possible, pour passer concrètement à l'action.

**Le problème.** Les groupes échangent sur des messageries qui ne sont pas conçues pour décider. Les discussions s'éparpillent et les mêmes personnes monopolisent la parole. À la fin, personne ne sait ce qui a été décidé ni qui doit faire quoi.

**La conséquence.** Les projets traînent ou n'aboutissent pas, et les adhérents se sentent peu impliqués.

**L'ambition.** Devenir l'outil de référence pour organiser les débats et les décisions au sein des groupes : aussi simple qu'une messagerie, aussi efficace qu'un outil de décision.

## Solution et utilisateurs

Chaque groupe gère plusieurs projets. Dans chaque projet, les membres suivent le même parcours, de la question jusqu'à l'action.

1. **Question d'ouverture** : un membre pose un sujet (« Devrait-on créer une zone d'apiculture ? »).
2. **Vote d'intérêt** : sans discussion, les membres indiquent si le sujet mérite d'être débattu. Cette étape peut être sautée.
3. **Débat** : les membres ouvrent des sous-débats de type Question, Problème ou Dilemme.
4. **Compte rendu** : l'outil rédige une synthèse des sous-débats, relue par un humain.
5. **Vote final** : chaque membre vote et peut expliquer son choix par un commentaire.
6. **Mise en œuvre** : les responsables désignés pendant le débat (ou par défaut) suivent les tâches.

| Rôle | Ce qu'il fait |
| --- | --- |
| Administrateur | Crée le groupe, valide les membres, fixe les règles (seuils, délais, anonymat) |
| Modérateur | Modère les propos, clôture les sous-débats inactifs |
| Membre | Propose, pose des questions, débat, vote, aide à la mise en œuvre |

**Exemple.** Un passionné de Linux rejoint une communauté Ubuntu. Il propose une amélioration, vote sur les priorités et suit ce qui a été retenu. Il passe de spectateur à contributeur.

## Le moteur de débat

La signature de l'outil : chaque sous-débat a un type, et chaque type a sa propre mécanique de contribution et de clôture.

| Type | Objectif | Exemple | Contribution | Clôture |
| --- | --- | --- | --- | --- |
| Question | Obtenir une réponse ou une explication | « Que veut dire API ? » | Les membres proposent des réponses et votent pour la meilleure | L'auteur valide la réponse qui le satisfait |
| Problème | Trouver une solution | « Comment réduire nos déchets ? » | Les membres proposent des solutions, votées par les intéressés | Seuil de votes atteint, vote final entre solutions, ou clôture par un modérateur après inactivité |
| Dilemme | Trancher entre options peu conciliables | « Êtes-vous prêts à changer vos habitudes pour moins polluer ? » | Les membres argumentent pour chaque option | Vote final |

**Vote rapide à l'ouverture.** Chaque sous-débat demande d'emblée aux visiteurs leur avis : Oui, Non ou Pas d'avis (pour une question : « Ça m'intéresse aussi »). On mesure ainsi l'intérêt et l'opinion de départ.

**Évolution des opinions.** Le même vote est reposé à la clôture, pour montrer comment le débat a fait bouger les avis (par exemple 40 % puis 65 % de favorables).

**Transformations.** Un problème peut devenir un dilemme, et inversement. Le sous-débat d'origine est alors clôturé avec un lien visible vers le nouveau.

**Issues possibles d'un sous-débat** : favorable, non favorable, non déterminé, ou transformé en un autre sous-débat.

## Règles, modération et adhésion

L'administrateur fixe les règles du groupe, avec deux garde-fous pour préserver la confiance.

- **Paramètres configurables** : nombre de « oui » pour ouvrir un débat, date limite, seuil de votes pour clôturer, délai d'inactivité.
- **Valeurs par défaut** : raisonnables, car la plupart des administrateurs ne les modifieront pas.
- **Transparence** : les règles d'un débat sont affichées aux membres et verrouillées une fois le débat lancé.
- **Modération** : assurée par les administrateurs et les modérateurs.
- **Anonymat** : discussions anonymes, nominatives ou mixtes. Le vote secret est distinct de la discussion anonyme.
- **Adhésion** : invitation par QR code ou e-mail, puis validation par l'administrateur (une personne = un vote).

Question ouverte : en mode anonyme, les modérateurs peuvent-ils identifier l'auteur en cas d'abus ? Le choix doit être clair pour les membres et conforme au RGPD.

## Architecture : un socle, des modules

Une seule application et un seul compte, avec des types de groupe qui activent uniquement les modules utiles. Le moteur de débat reste le cœur commun.

| Module | Village | Association | Vacances |
| --- | --- | --- | --- |
| Débat (Question / Problème / Dilemme) | Oui | Oui | Oui (destination, dates, activités) |
| Vote | Oui | Oui | Oui |
| Projets et tâches | Oui | Oui | Non |
| Assemblées générales | Non | Oui | Non |
| Participants et disponibilités | Non | Non | Oui |
| Transports aller/retour | Non | Non | Oui |
| Récapitulatif | Oui | Oui | Oui |
| Cagnotte (futur) | Non | Oui | Oui |

Un type de groupe n'est qu'une sélection de modules préconfigurés. Si un type devient très important, il pourra plus tard devenir une application dédiée sur le même socle technique.

## Feuille de route

On commence par une cible précise, le village, puis on étend le socle aux groupes les plus proches.

1. **V1 — Groupe de village** : le moteur de débat complet, les votes et le suivi de mise en œuvre.
2. **V2 — Association** : réutilise la V1 et ajoute adhérents, bureau et assemblées générales.
3. **V3 — Groupe personnalisable** : l'administrateur choisit lui-même ses modules.
4. **V4 — Groupe de vacances** : décisions (destination, dates, activités) et modules logistiques (participants, transports, récapitulatif).
5. **VX — Évolutions** : cagnotte via un prestataire de paiement agréé (Stripe, Lemonway, Mangopay…), types de groupe sur mesure selon les retours utilisateurs.

**MVP à tester avec un vrai village** : groupe avec membres validés, projets, question avec vote d'intérêt, sous-débats Question / Problème / Dilemme sur un seul niveau, vote final avec commentaire, désignation des responsables.

## Existant et différenciation

Le besoin est réel et déjà adressé en partie, mais aucun outil n'est devenu un réflexe grand public.

| Outil | Ce qu'il fait bien | Sa limite |
| --- | --- | --- |
| Loomio | Discussions et votes variés pour groupes et coopératives | Perçu comme exigeant pour le simple adhérent |
| Decidim, Consul, Cap Collectif | Démocratie participative à grande échelle | Lourds et institutionnels |
| Polis | Fait ressortir les points d'accord | Pas de suivi jusqu'à l'action |
| Kialo | Cartographie des arguments | Pas de décision finale |
| Framadate, Mieux Voter, Belenios | Votes simples ou sécurisés | Pas de débat structuré |
| WhatsApp, Discord, Discourse | Simples et déjà adoptés | Ne permettent pas de décider |

**Ce qui distingue le projet** : la typologie Question / Problème / Dilemme avec sa mécanique de clôture, le vote d'intérêt avant débat, la mesure de l'évolution des opinions, et le parcours complet jusqu'à la mise en œuvre, dans une interface pensée pour le mobile.

## Vigilance et prochaines étapes

Le principal défi est l'adoption, pas la technique : l'outil doit être plus simple qu'une messagerie tout en structurant davantage.

- **Simplicité des sous-débats** : limiter la profondeur au départ et soigner la visualisation.
- **Légitimité** : dans une commune, le vote des habitants est consultatif ; la mairie doit s'engager à en tenir compte.
- **Neutralité du compte rendu** : la synthèse générée doit être relue par un humain.
- **Positionnement** : garder le débat au centre pour ne pas devenir un outil fourre-tout.
- **Données personnelles** : les opinions sont des données sensibles, le RGPD est à intégrer dès la conception.

- [ ] Rédiger la spécification fonctionnelle de la V1 (rôles, cycle de vie d'un débat, règles par type)
- [ ] Concevoir les maquettes UX du parcours de débat sur mobile
- [ ] Trouver un village ou une association pour tester le MVP
- [ ] Choisir la stack technique et développer le MVP
