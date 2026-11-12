# Grille d'évaluation — Tranche 12 (Accès des personnes extérieures)

Utilisée par `ecc:gan-evaluator`. Score sur 100, seuil de passage : 85. Voir `gan-harness/spec.md`. Aucun serveur de dev n'est supposé lancé : démarrer ses propres serveurs sur des ports libres (API 3201, web 3200 par exemple) avec `MAIL_DRIVER=console`, `DATABASE_URL=postgresql://laccord@127.0.0.1:5433/laccord_dev?schema=public` (Postgres de dev déjà démarré, ne jamais le réinitialiser) et des secrets de dev bidons ; ne jamais lire, afficher ni copier `api/.env`. Utilisateurs de test `@example.test` uniquement, adresses d'invités `@example.test` uniquement (rien ne doit partir en vrai). Chromium sans interface via playwright ou CDP. Les e-mails d'invitation s'affichent dans les logs de TON API (MAIL_DRIVER=console). Si une limite d'API ou une erreur réseau interrompt l'évaluation, écrire d'abord les résultats partiels dans `gan-harness/feedback/feedback-001.md`. **Cette tranche est exposée sans compte : traiter l'évaluation comme un test d'intrusion.**

## 1. Parcours fonctionnel de bout en bout (35 pts)
- [ ] (4) Lien public : un admin/modérateur crée un lien pour une annonce et pour un événement (expiration optionnelle) ; la page publique sans session affiche titre, texte/date/lieu, niveau/statut, **aucun nom, aucun nombre de participants, aucune interaction** ; désactivation et expiration inscrites dans le journal
- [ ] (4) Bouton « Rejoindre le groupe » : connexion/inscription puis demande d'adhésion « en attente » depuis le lien public (route authentifiée) ; validation par un admin
- [ ] (5) Invitation personnelle événement : e-mail (qui envoie, pourquoi, comment supprimer) avec lien sans compte ; réponse Je viens / Peut-être / Non + personnes ; modification avec le même lien jusqu'au début ; mention « Invité extérieur » côté organisateur, indistincte dans les totaux publics
- [ ] (5) Invitation personnelle sondage (choix et dates, nominatif et anonyme) : une réponse par invitation, modifiable jusqu'à la clôture ; pour l'anonyme, **inspecter la base : aucune jointure ne relie invitation et bulletin** (xmin/ctid/ordre, après modification et après scellement)
- [ ] (4) Une adresse = une invitation par élément ; une nouvelle invitation invalide l'ancienne (l'ancien lien répond comme un jeton inconnu) ; révocation ; plafond de 50 invitations actives par élément
- [ ] (4) Suppression des données : à la demande (« Supprimer mes données ») et automatiquement à J+30 après la fin (tâche pg-boss : rejouer, simuler un crash, horloge avancée) ; adresse, nom et réponse nominative supprimés, **totaux conservés**
- [ ] (4) Opposition « ne plus m'écrire » : lien dans l'e-mail, effet immédiat, invitations futures à cette adresse refusées sans révéler l'adresse à l'organisateur
- [ ] (5) Permissions négatives : membre simple ne crée ni lien ni invitation ; non-membre, en attente, suspendu refusés ; aucune fuite entre groupes ; projet clos refuse de nouvelles invitations ; un invité ne voit jamais autre chose que son élément

## 2. Règles et cas limites / sécurité (25 pts)
- [ ] (6) **Jetons** : ≥ 128 bits aléatoires, **aucun jeton en clair dans la base, les logs, le journal, les listes d'API ni les notifications** (grep réel sur les tables et les logs de l'API) ; hachage avec clé dédiée `PUBLIC_TOKEN_KEY` obligatoire en production (contrôle de longueur, refus des valeurs de dev)
- [ ] (6) **Aucun oracle** : jeton inconnu / expiré / désactivé / remplacé / d'un autre élément → même code, même corps, temps comparable (mesurer) ; pas d'énumération par listing ; pages d'erreur neutres
- [ ] (5) **Limitation de débit** : par IP (IP du socket sauf `X-Forwarded-For` venant du réseau interne — tester l'usurpation du header depuis l'extérieur) et par jeton, 429 + `Retry-After` ; plafonds d'e-mails par admin/heure, groupe/jour et destinataire/jour
- [ ] (4) En-têtes des pages publiques : `no-store` (invitations), `noindex`, `Referrer-Policy: no-referrer`, CSP, pas de script tiers ; XSS échappé (titre/texte/lieu/nom d'invité) ; e-mails sans injection d'en-tête ; origine/CSRF des POST publics ; aucune redirection ouverte
- [ ] (4) Validation : e-mail (format/longueur), NUL/surrogates/contrôles/bidi, JSON mal formé → 400/404 typées, jamais de 500 ; bornes d'horloge `expiresAt == now` ; droits de l'inviteur relus à l'envoi différé ; non-régression des tranches 1 à 11

## 3. Intégrité des données (15 pts)
- [ ] (5) Unicité d'une invitation active par (élément, adresse) sous concurrence réelle ; une réponse par invitation sous 50 requêtes simultanées
- [ ] (5) Migrations rejouables depuis base vierge (vérifier le rejeu réel, base jetable supprimée ensuite) ; FK, CHECK, index (tokenHash unique) ; suppression en cascade sans orphelin
- [ ] (5) Tâches idempotentes (e-mail d'invitation non doublé au rejeu, suppression J+30, expiration) ; reprise après crash ; échec d'envoi n'annule pas l'invitation (état « à renvoyer »)

## 4. Qualité technique (10 pts)
- [ ] (4) `npm run typecheck` (api, avec `typecheck:tests`) et `npm run check --workspace=web` propres ; pas de `any`
- [ ] (3) Suites API/web/composants entièrement vertes (au moins 1421 + 270 + 224 existants, plus les nouveaux) ; composants avec code de sortie 0
- [ ] (3) `openapi/openapi.json` régénéré (version cohérente) ; `PUBLIC_TOKEN_KEY` dans `docker-compose.prod.yml` et `.env.prod.example` ; `mobile/` non modifié

## 5. Accessibilité (15 pts)
- [ ] (5) Pages publiques : `h1` unique, repères, titre, langue, formulaire étiqueté (`fieldset`/`legend`), erreurs `role="alert"` + focus, confirmation `role="status"`, message « qui vous écrit / pourquoi / supprimer vos données » lisible
- [ ] (4) Navigation clavier complète des pages publiques et de la gestion organisateur ; tableau des invitations avec en-têtes ; statuts en texte
- [ ] (3) Page d'erreur neutre accessible
- [ ] (3) Cibles ≥ 44 px, contrastes ≥ 4,5:1 calculés, aucun débordement à 375 px avec long texte, lisible à 200 %

## Critères d'arrêt de la boucle
- **Passage** : score ≥ 85 ET aucune case non cochée dans les sections 1 et 2 (toute fuite de jeton, oracle d'existence, lien invitation↔bulletin ou contournement du plafond/limiteur est BLOQUANT).
- **Plateau** : si le score ne progresse pas de plus de 3 points sur deux itérations consécutives, arrêter et rapporter l'écart restant.
