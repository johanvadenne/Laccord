# Données personnelles : export, suppression du compte, sauvegardes

*Tranche 15 — implémentation de doc/parametres-utilisateur.md §7 (R-1330 à R-1336).*

## 1. Télécharger mes données (R-1330 à R-1332)

**Parcours.** Paramètres, « Mes données », « Demander une copie de mes données ». La demande est enregistrée et traitée en arrière-plan
(tâche pg-boss `prepare-data-export`, qui ne porte que l'identifiant de la demande, plus un balayage toutes les 5 minutes qui reprend
une préparation interrompue par un arrêt de l'API). Quand le fichier est prêt, un e-mail contient un lien de téléchargement.

| Règle | Valeur |
| --- | --- |
| Validité du lien | 7 jours à partir de la demande (horloge injectée, borne exclusive) |
| Jeton | 256 bits aléatoires ; seule son empreinte HMAC est stockée ; le lien n'est jamais réaffiché |
| Téléchargements | 10 au plus par lien pour le fichier de données (compteur incrémenté par un `UPDATE` conditionnel) ; le lisez-moi n'en consomme aucun : données + lisez-moi = 1 |
| Demandes | une seule active à la fois (index unique partiel) ; 3 par 24 h au plus ; révocable par la personne |
| Lien inconnu, expiré, révoqué ou épuisé | même réponse neutre (404 `LINK_UNAVAILABLE`), mêmes limites de débit que les liens publics |
| En-têtes | `Cache-Control: no-store`, `Content-Disposition: attachment` avec un nom de fichier fixe (date), `X-Content-Type-Options: nosniff` |
| Envoi de l'e-mail | direct depuis la tâche (jamais empilé avec l'adresse ou le lien dans pg-boss) ; une erreur SMTP est remplacée par une erreur neutre |
| Fichier | `donnees.json` (lisible) et `lisez-moi.txt`, stockés dans `data_exports.payload`, effacés à l'expiration, à la révocation et à la suppression du compte |

**Contenu** : profil et adresse, méthode de connexion et appareils, journal de ses propres connexions (appareil, dates), groupes et
rôles, groupes épinglés, préférences, ses contributions (sujets proposés, arguments, réponses, questions, problèmes, solutions, choix, notes de compte
rendu, nouvelles de tâches), les annonces, événements et sondages qu'elle a créés, ses inscriptions aux événements, ses réponses aux
sondages **nominatifs**, les **sanctions reçues** (niveau, dates, **motif** — la personne le connaît déjà, il figure dans « Mes sanctions » —, jamais l'identité de qui l'a prononcée), les **signalements émis**, ses responsabilités et aides de tâches et ses réactions publiques (type et date seulement). Chaque rubrique est limitée à 20 000 lignes ; une rubrique tronquée est **nommée** dans `rubriquesTronquees`.

**Ne figurent jamais** : les votes (vote d'intérêt, votes sur les choix, vote final), les avis, les réponses aux sondages
anonymes (pas même la participation), les bulletins et enveloppes, les noms, adresses ou identifiants d'autres personnes, les jetons et
empreintes de session. Cette liste est fixée par `prismaExportCollector.ts` et vérifiée sur Postgres réel
(`prismaSlice15Export.integration.test.ts`).

## 2. Supprimer mon compte (R-1335, R-1336, §7.2 et §7.3)

1. **Demande** : page dédiée (jamais une boîte modale), confirmation forte — retaper son adresse ou le mot `SUPPRIMER`. Refusée (409
   `LAST_ADMIN`, avec le nom du groupe) tant que la personne est le seul administrateur actif d'un groupe qui a d'autres membres actifs. *Tranche 17 : la réponse liste les groupes bloquants (identifiant et nom) ; la page propose « Désigner un autre administrateur » pour chacun (transfert de l'administration), après quoi la demande est acceptée.*
   L'e-mail de confirmation est envoyé ; les **autres** sessions sont fermées ; la session courante (et toute reconnexion) ne permet plus
   que de consulter son état et d'**annuler** (403 `ACCOUNT_DELETION_PENDING` partout ailleurs).
2. **30 jours** : une reconnexion mène à l'écran « La suppression de votre compte est en cours » avec le bouton d'annulation. Annuler est
   atomique et sérialisé (verrou consultatif propre au compte) avec l'exécution.
3. **Échéance** (tâche de balayage idempotente, reprise après arrêt) : notification des organisateurs des responsabilités retirées ;
   places aux événements à venir libérées (la liste d'attente avance) ; e-mail définitif (envoi direct, avant l'effacement de
   l'adresse) ; **anonymisation en place** en une transaction.

### Anonymisation en place

La ligne `users` n'est **jamais supprimée** : les clés étrangères `RESTRICT` de la tranche 14 restent valables et aucune contribution
n'est orpheline. L'adresse devient `supprime-<32 hex aléatoires>@compte-supprime.invalid` (jamais dérivée de l'ancienne : la libère et
n'est pas réversible), le nom devient « Ancien membre » (R-04), `deletedAt` est posé.

| Effacé | Conservé |
| --- | --- |
| adresse, nom ; nom choisi dans chaque groupe | contributions, sous « Ancien membre » |
| sessions, appareils connus, préférences d'affichage et de notification, épingles | votes : enveloppes, bulletins et participations **intacts** (aucune corrélation votant-valeur créée) |
| demandes de changement d'adresse (aussi celles qui visent son ancienne adresse), demandes de connexion pour son adresse | réponses aux sondages nominatifs et inscriptions passées, rattachées à un compte désormais anonyme |
| exports (fichier et empreinte), notifications de la personne | historique de modération (le nom éventuel y est remplacé par « Ancien membre ») |
| responsabilités et aides de tâches, inscriptions aux événements à venir | totaux, résultats, historique des sanctions |
| invitations extérieures non envoyées créées par la personne (adresses chiffrées) ; lien d'expéditeur des autres | |
| copies de son nom ou de son adresse dans les notifications des **autres** et le journal de moderation | |
| tâches pg-boss (`job` et `archive`) ADRESSÉES à l'une de ses adresses — l'actuelle et toutes celles saisies lors d'un changement d'adresse, même remplacé — (supprimées, égalité exacte sur `data->>'to'`) ; son nom est remplacé, mot entier, dans les e-mails en attente des seuls autres membres de ses groupes ; aucune autre tâche n'est touchée | |
| motif d'une sanction et sa contestation, commentaire d'un signalement qui citent son nom (mot entier), limités aux groupes de ce compte | |

Les e-mails du compte (code de changement d'adresse, information, alerte d'appareil, export prêt, suppression) sont envoyés **en direct, sans attendre** : ni adresse ni code n'entrent dans pg-boss. Seuls les e-mails de notification du centre de notifications y passent encore (avec l'adresse de leur destinataire), d'où la purge ci-dessus.

**Non réécrits, honnêtement** (l'écran de suppression le dit : « si vous avez écrit votre nom dans un texte, il y reste ») : le texte LIBRE que la personne a écrit elle-même (arguments, réponses, nouvelles de tâche) reste tel quel, y compris si elle y cite son propre nom — ses contributions sont conservées. Le texte libre d'autres personnes citant son nom dans un champ non structuré (hors notifications, journal, motifs de sanction et commentaires de signalement) n'est pas réécrit non plus.

Les adhésions passent à « parti ». Si, par course avec un départ, la personne était encore le dernier administrateur, le membre actif le
plus ancien devient administrateur (entrée `ADMINISTRATEUR_DESIGNE_AUTO` du journal). La vérification qu'aucune trace de l'adresse ni du
nom ne subsiste est faite sur Postgres réel en parcourant **toutes** les colonnes textuelles, JSON et tableaux des schémas `public` et
`pgboss` (`prismaSlice15Deletion.integration.test.ts`).

### Sauvegardes et irréversibilité

- La suppression est **irréversible** une fois les 30 jours écoulés.
- Les sauvegardes quotidiennes chiffrées (`scripts/backup.sh`, `KEEP_DAYS=7`) réalisées **avant** la suppression conservent les données
  jusqu'à leur rotation (7 jours) ; l'écran, l'e-mail et cette page le disent. Restaurer une sauvegarde ancienne ressusciterait un compte
  supprimé : après une restauration, **rejouer les suppressions** (le balayage le fait pour tout compte dont la demande date de plus de
  30 jours et qui n'est pas anonymisé ; un compte déjà anonymisé avant la sauvegarde doit être ré-anonymisé à la main).
- Les journaux applicatifs ne contiennent jamais l'adresse ni le nom : les erreurs d'envoi sont remplacées par un code neutre.

## 3. Autres données de la tranche

- **Changement d'adresse** : code à 6 chiffres haché envoyé à la **nouvelle** adresse (valable 15 minutes, 5 essais réservés atomiquement
  avant comparaison, 60 s entre deux demandes, 5 par heure et par personne ; **aucun plafond par adresse cible**, qui permettrait à un malveillant de bloquer le propriétaire légitime d'une adresse). À la confirmation, **tous les autres appareils sont déconnectés** (une session volée ne survit pas au changement). Une adresse déjà utilisée (ou la
  sienne) reçoit la même réponse et la même charge (une demande est enregistrée dans les deux cas) sans aucun envoi. L'ancienne adresse reçoit une information (nouvelle adresse masquée). Sessions conservées.
- **Appareil inconnu (R-1325)** : empreinte HMAC du libellé grossier « navigateur sur système » ; jamais d'IP, une alerte par nouvel appareil,
  jamais à la toute première connexion d'un compte, 3 alertes par jour au plus.
- Purge quotidienne des demandes de changement d'adresse expirées, des exports terminés depuis 30 jours.
