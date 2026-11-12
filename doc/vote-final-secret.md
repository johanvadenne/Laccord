# Vote final secret (tranche 14)

## Problème corrigé

Jusqu'à la tranche 13, `votes_finaux` stockait `userId`, `valeur`, `commentaire`, `createdAt` et `updatedAt` dans la **même ligne** : le
secret du vote (R-80) n'était tenu qu'au niveau de l'API. Quiconque lisait la base voyait qui avait voté quoi, et quand.

## Conception (la même que les sondages anonymes, tranches 11-12)

| Élément | Rôle |
|---|---|
| `vote_final_participations` | **Qui** a voté (jamais quoi), sans horodatage. Pendant le vote, `envelope` porte le choix chiffré ; `NULL` après le scellement. |
| `vote_final_ballots` | Bulletins : valeur + commentaire, **aucune clé vers la personne, aucun horodatage de saisie**, identifiants aléatoires. N'existent qu'après le scellement. |
| `vote_final_seals` | Sceau posé une fois à la clôture : agrégats (Pour/Contre/Abstention, participants, agrégats de l'évolution des avis). |

- **Chiffrement** : AES-256-GCM, IV aléatoire, sous-clé dédiée (`vote-final-envelope`) dérivée de `POLL_BALLOT_KEY` — **aucune nouvelle
  variable d'environnement**. L'identifiant de clé figure dans l'enveloppe ; `POLL_BALLOT_KEY_PREVIOUS` permet la rotation.
  AAD = identifiant du sujet + identifiant de la **participation** : une enveloppe recopiée sur une autre participation ne s'ouvre pas.
  Le clair est complété à une taille **fixe de 8192 octets UTF-8** : toutes les enveloppes ont exactement la même longueur (vérifié en base par `length(envelope)` pour des commentaires ASCII, accentués, emoji, CJK, vides et au maximum). Correction de l'évaluation 001 : le remplissage comptait des caractères pour une taille en octets, et l'excédent d'octets d'un commentaire non ASCII se lisait dans la longueur. Un commentaire contenant U+0000 ou un substitut isolé est refusé (400) à l'entrée, comme tout texte libre de l'API (garde globale) ; si un tel texte était déjà stocké (ancienne version), le scellement le **nettoie** au lieu d'échouer (journal sans identifiant de personne). Un commentaire dont la forme JSON dépasse la taille fixe est refusé (400) avant tout chiffrement. Les enveloppes écrites avec l'ancien remplissage restent lisibles ; en production aucune n'existe encore.
- **Scellement** (`sealIfDecided`) : sous verrou exclusif du sujet, ouvre les enveloppes **en mémoire**, calcule le décompte, demande au
  domaine s'il faut clore (une égalité avec quorum = prolongation : rien n'est écrit). Si oui, UNE transaction : bulletins insérés d'un
  coup dans un ordre aléatoire (Fisher-Yates cryptographique, identifiants aléatoires → un seul `xmin`), enveloppes vidées, sceau posé.
  Une enveloppe illisible (clé perdue, enveloppe falsifiée ou copiée) annule tout (`VoteSealingBlockedError`), la reprise est automatique.
  Idempotent : un vote déjà scellé renvoie son sceau. Les votes concurrents sont soit comptés soit refusés (`SEALED` → 409 `NOT_OPEN`).
- **Gardes en base** (triggers + CHECK, migration `20261025100000_slice14_vote_final_secret`) : aucun bulletin avant la clôture, pas de
  participation sans enveloppe, enveloppe interdite après le sceau, bulletin immuable (hors masquage du commentaire), sceau immuable,
  ancienne table gelée.
- Les résultats ne sont publiés qu'après le scellement (la clôture reste « paresseuse » : première lecture ou action après l'échéance).

## Ce qui change pour l'utilisateur (et pourquoi)

- Après la clôture, **« votre vote actuel » et le message « votre position représente N % » disparaissent** : le lien personne → valeur
  n'existe plus nulle part, pas même pour la personne. C'est la conséquence directe du secret réel ; les règles de quorum, majorité,
  prolongation, commentaires (seuil de 5 personnes, ordre non chronologique, masquage), notifications et l'action « vote final non voté »
  de l'accueil sont inchangées.
- Les identifiants des commentaires changent à la conversion des votes terminés (ils sont opaques).

## Plan de migration et retour arrière

1. `scripts/deploy.sh` sauvegarde la base **avant** tout (déjà automatique). Vérifier la présence de la sauvegarde.
2. `prisma migrate deploy` (au démarrage du conteneur API) : crée les 3 tables, gardes et gèle `votes_finaux`. **Additif, aucune donnée touchée.**
   Pendant les quelques secondes entre la migration et le redémarrage de l'API, un vote émis par l'ancienne version échoue (table gelée).
3. Au démarrage de la nouvelle API, `convertLegacyVotes` (idempotent, un sujet par transaction, reprend après un arrêt) :
   - votes **en cours** (sujet `VOTE_FINAL`) → une enveloppe chiffrée par personne (exige `POLL_BALLOT_KEY`, déjà obligatoire) ; un commentaire
     déjà masqué par un administrateur n'est pas reporté dans l'enveloppe ;
   - votes **terminés** → bulletins anonymes + sceau (agrégats) dans une transaction, participations (sans valeur) dans une **autre**
     (aucun `xmin` commun) ; les anciennes lignes sont supprimées (aucun `VACUUM` dans le chemin d'une requête).
   - un ancien vote d'un utilisateur inexistant (jeux d'essai) est compté dans le sceau mais n'a pas de participation.
4. Une migration **ultérieure** supprimera `votes_finaux` quand elle sera vide partout (vérifier `SELECT count(*) FROM votes_finaux` = 0).

**Irréversible** : la suppression du lien utilisateur → valeur pour les votes terminés (et, après leur clôture, pour les votes en cours).
Les sauvegardes antérieures au déploiement **contiennent encore les anciens liens en clair** jusqu'à leur rotation ; les restaurer annule le
secret pour ces données. Retour arrière applicatif : redéployer l'ancienne version ne fonctionne plus (elle écrit dans une table gelée) ;
le retour passe par la restauration de la sauvegarde d'avant déploiement.

Essai réalisé sur une copie de `laccord_dev` (209 sujets en cours, 289 terminés, 498 votes) : 209 convertis, 289 scellés, 0 ligne restante,
seconde exécution sans effet.

## Enveloppes de l'ancien format

Les enveloppes écrites par la toute première version (remplissage à un multiple de 4096 caractères, avant la correction de longueur) restent **lisibles**, mais gardent leur longueur distincte (5514 à 5524 octets) **jusqu'à leur modification ou au scellement**. Elles n'ont existé que sur des bases de développement : aucune enveloppe de ce format n'existe en production. Si une base déployée en contenait, il faudrait les ré-écrire à taille fixe au démarrage avant d'ouvrir le vote au public.

## Ce que le scellement n'efface PAS

Un `VACUUM` ne réécrit pas les pages : les anciennes versions des lignes (enveloppes chiffrées, anciennes lignes de `votes_finaux` avec le lien en clair) subsistent dans les pages de la table jusqu'à leur réutilisation par l'autovacuum, dans le WAL et dans les **sauvegardes**. Les sauvegardes antérieures au déploiement (rotation `KEEP_DAYS=7` de `scripts/backup.sh`) contiennent donc encore l'ancien lien utilisateur → valeur **en clair** jusqu'à leur suppression. Le secret est garanti pour ce qui est écrit APRÈS le déploiement (enveloppes chiffrées) et pour la lecture de la base vivante.

## Limites

- Qui détient la base **et** `POLL_BALLOT_KEY` ouvre les enveloppes d'un vote en cours (et celles des sauvegardes d'avant le scellement).
- Le fait **d'avoir voté** (participation) reste visible, comme pour les sondages ; seule la valeur est secrète.
- La clôture est paresseuse : tant que personne ne consulte le sujet après l'échéance, les enveloppes (chiffrées) restent en base.
