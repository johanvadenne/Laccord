# EXPLAIN des requetes les plus frequentes (tranche 14)

Genere par `api/tools/explainHotQueries.ts` sur une base jetable seme avec 300 personnes, 25 groupes (5 groupes par personne), ~2000 annonces, 3000 evenements, 1500 sondages, 1500 sujets et ~25000 notifications. Postgres : `ANALYZE` execute avant les mesures. Les ecritures sont expliquees SANS `ANALYZE` (rien n'est modifie).

| Requete | Instructions | Temps total (ms) | Seq Scan |
|---|---|---|---|
| 1. Accueil (loadHomeFacts) | 14 | 0.85 | groups, sanctions, group_pins, sujets, vote_final_participations, responsables, projects |
| 2. Accueil d'un groupe (loadGroupActionFacts) | 7 | 0.59 | projects, groups, vote_final_participations, responsables, sanctions |
| 3. Notifications : liste de la personne | 1 | 0.15 | aucun |
| 4. Notifications : liste d'un groupe | 1 | 0.06 | aucun |
| 5. Notifications : compteur de non lues | 1 | 0.05 | aucun |
| 6. Notifications : tout marquer lu (ecriture) | 1 | 0.00 | sanctions |
| 7. Agenda : evenements a venir | 2 | 0.17 | aucun |
| 8. Agenda : evenements passes | 2 | 0.16 | aucun |
| 9. Agenda : prochain evenement du groupe | 1 | 0.04 | aucun |
| 10. Sondages : liste en cours | 3 | 0.12 | aucun |
| 11. Sondages : en cours d'un groupe | 2 | 0.08 | aucun |
| 12. Annonces : liste | 2 | 0.08 | aucun |
| 13. Annonces : en cours d'un groupe | 1 | 0.06 | aucun |
| 14. Projets d'un groupe | 1 | 0.02 | projects |
| 15. Sujets d'un projet | 2 | 0.06 | projects |

## 1. Accueil (loadHomeFacts)

### Instruction 1
```sql
SELECT "public"."memberships"."id", "public"."memberships"."userId", "public"."memberships"."groupId", "public"."memberships"."role"::text, "public"."memberships"."status"::text, "public"."memberships"."exclu", "public"."memberships"."refuseAt", "public"."memberships"."refusVuAt", "public"."memberships"."createdAt" FROM "public"."memberships" WHERE "public"."memberships"."userId" = $1 ORDER BY "public"."memberships"."createdAt" ASC OFFSET $2
```
```
Sort  (cost=15.83..15.84 rows=5 width=102) (actual time=0.086..0.087 rows=5.00 loops=1)
  Sort Key: "createdAt"
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=30
  ->  Bitmap Heap Scan on memberships  (cost=4.32..15.77 rows=5 width=102) (actual time=0.074..0.079 rows=5.00 loops=1)
        Recheck Cond: ("userId" = 'u7'::text)
        Heap Blocks: exact=5
        Buffers: shared hit=30
        ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.017..0.017 rows=5.00 loops=1)
              Index Cond: ("userId" = 'u7'::text)
              Index Searches: 1
              Buffers: shared hit=2
Planning:
  Buffers: shared hit=81
Planning Time: 2.066 ms
Execution Time: 0.102 ms
```

### Instruction 2
```sql
SELECT "public"."groups"."id", "public"."groups"."name", "public"."groups"."type", "public"."groups"."anonymatMode"::text, "public"."groups"."seuilMasquageAuto", "public"."groups"."moderateursPeuventPublierUrgent", "public"."groups"."annonceLectureInformation", "public"."groups"."annonceLectureImportant", "public"."groups"."annonceLectureUrgent", "public"."groups"."annonceDureeJours", "public"."groups"."sondageDureeJours", "public"."groups"."sondageSeuilDebatPct", "public"."groups"."sondageSeuilAnonyme", "public"."groups"."createdAt" FROM "public"."groups" WHERE "public"."groups"."id" IN ($1,$2,$3,$4,$5) OFFSET $6
```
```
Seq Scan on groups  (cost=0.00..1.43 rows=5 width=78) (actual time=0.020..0.024 rows=5.00 loops=1)
  Filter: (id = ANY ('{g8,g11,g14,g17,g20}'::text[]))
  Rows Removed by Filter: 20
  Buffers: shared hit=3
Planning:
  Buffers: shared hit=53
Planning Time: 0.919 ms
Execution Time: 0.032 ms
```

### Instruction 3
```sql
SELECT "public"."sanctions"."id", "public"."sanctions"."groupId" FROM "public"."sanctions" WHERE ("public"."sanctions"."userId" = $1 AND "public"."sanctions"."niveau" = CAST($2::text AS "public"."SanctionNiveau") AND "public"."sanctions"."expireAt" > $3) OFFSET $4
```
```
Seq Scan on sanctions  (cost=0.00..0.00 rows=1 width=64) (actual time=0.006..0.006 rows=0.00 loops=1)
  Filter: (("expireAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) AND ("userId" = 'u7'::text) AND (niveau = ('SUSPENSION'::cstring)::"SanctionNiveau"))
Planning:
  Buffers: shared hit=53
Planning Time: 0.244 ms
Execution Time: 0.011 ms
```

### Instruction 4
```sql
SELECT "public"."group_pins"."id", "public"."group_pins"."groupId", "public"."group_pins"."position" FROM "public"."group_pins" WHERE "public"."group_pins"."userId" = $1 OFFSET $2
```
```
Seq Scan on group_pins  (cost=0.00..0.00 rows=1 width=68) (actual time=0.005..0.005 rows=0.00 loops=1)
  Filter: ("userId" = 'u7'::text)
Planning:
  Buffers: shared hit=16
Planning Time: 0.131 ms
Execution Time: 0.009 ms
```

### Instruction 5
```sql

            SELECT "groupId", COUNT(*)::int AS "count" FROM "notifications"
            WHERE "userId" = $1 AND "luAt" IS NULL GROUP BY "groupId"
```
```
GroupAggregate  (cost=69.31..69.63 rows=14 width=7) (actual time=0.056..0.058 rows=5.00 loops=1)
  Group Key: "groupId"
  Buffers: shared hit=22
  ->  Sort  (cost=69.31..69.36 rows=20 width=3) (actual time=0.049..0.049 rows=20.00 loops=1)
        Sort Key: "groupId"
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=22
        ->  Bitmap Heap Scan on notifications  (cost=4.49..68.88 rows=20 width=3) (actual time=0.021..0.037 rows=20.00 loops=1)
              Recheck Cond: (("userId" = 'u7'::text) AND ("luAt" IS NULL))
              Heap Blocks: exact=20
              Buffers: shared hit=22
              ->  Bitmap Index Scan on "notifications_userId_luAt_createdAt_idx"  (cost=0.00..4.49 rows=20 width=0) (actual time=0.012..0.012 rows=20.00 loops=1)
                    Index Cond: (("userId" = 'u7'::text) AND ("luAt" IS NULL))
                    Index Searches: 1
                    Buffers: shared hit=2
Planning:
  Buffers: shared hit=108
Planning Time: 4.240 ms
Execution Time: 0.077 ms
```

### Instruction 6
```sql

            SELECT m."groupId" AS "groupId", n."titre" AS "titre", n."createdAt" AS "createdAt"
            FROM "memberships" m
            LEFT JOIN LATERAL (
              SELECT "titre", "createdAt"
              FROM "notifications"
              WHERE "userId" = m."userId" AND "groupId" = m."groupId"
              ORDER BY "createdAt" DESC
              LIMIT 1
            ) n ON TRUE
            WHERE m."userId" = $1 AND n."createdAt" IS NOT NULL
```
```
Nested Loop  (cost=4.60..44.02 rows=5 width=13) (actual time=0.028..0.053 rows=5.00 loops=1)
  Buffers: shared hit=22
  ->  Bitmap Heap Scan on memberships m  (cost=4.32..15.72 rows=5 width=7) (actual time=0.015..0.019 rows=5.00 loops=1)
        Recheck Cond: ("userId" = 'u7'::text)
        Heap Blocks: exact=5
        Buffers: shared hit=7
        ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.008..0.008 rows=5.00 loops=1)
              Index Cond: ("userId" = 'u7'::text)
              Index Searches: 1
              Buffers: shared hit=2
  ->  Subquery Scan on n  (cost=0.29..5.65 rows=1 width=10) (actual time=0.006..0.006 rows=1.00 loops=5)
        Filter: (n."createdAt" IS NOT NULL)
        Buffers: shared hit=15
        ->  Limit  (cost=0.29..5.64 rows=1 width=10) (actual time=0.006..0.006 rows=1.00 loops=5)
              Buffers: shared hit=15
              ->  Index Scan using "notifications_userId_groupId_createdAt_idx" on notifications  (cost=0.29..16.35 rows=3 width=10) (actual time=0.005..0.005 rows=1.00 loops=5)
                    Index Cond: (("userId" = m."userId") AND ("groupId" = m."groupId"))
                    Index Searches: 5
                    Buffers: shared hit=15
Planning:
  Buffers: shared hit=18
Planning Time: 0.143 ms
Execution Time: 0.071 ms
```

### Instruction 7
```sql
SELECT "public"."sujets"."id", "public"."sujets"."groupId", "public"."sujets"."projectId", "public"."sujets"."title", "public"."sujets"."voteInteretDeadlineAt" FROM "public"."sujets" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."sujets"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("j1"."groupId") WHERE (("j1"."status" = CAST($1::text AS "public"."ProjectStatus") AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "public"."memberships" AS "t3" WHERE ("t3"."userId" = $2 AND "t3"."status" = CAST($3::text AS "public"."MembershipStatus") AND "t3"."groupId" IS NOT NULL)) AND ("j2"."id" IS NOT NULL)) AND ("j1"."id" IS NOT NULL)) AND "public"."sujets"."status" = CAST($4::text AS "public"."SujetStatus") AND ("public"."sujets"."voteInteretDeadlineAt" IS NULL OR "public"."sujets"."voteInteretDeadlineAt" > $5) AND ("public"."sujets"."id") NOT IN (SELECT "t4"."s ...
```
```
Hash Join  (cost=452.52..501.89 rows=6 width=26) (actual time=0.050..0.054 rows=0.00 loops=1)
  Hash Cond: (sujets."projectId" = j1.id)
  Buffers: shared hit=8
  ->  Seq Scan on sujets  (cost=434.63..483.38 rows=150 width=26) (never executed)
        Filter: ((("voteInteretDeadlineAt" IS NULL) OR ("voteInteretDeadlineAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (NOT (ANY (id = (hashed SubPlan 1).col1))) AND (status = ('VOTE_INTERET'::cstring)::"SujetStatus"))
        SubPlan 1
          ->  Bitmap Heap Scan on votes_interet t4  (cost=5.93..434.10 rows=212 width=8) (never executed)
                Recheck Cond: ("userId" = 'u7'::text)
                ->  Bitmap Index Scan on "votes_interet_userId_idx"  (cost=0.00..5.88 rows=212 width=0) (never executed)
                      Index Cond: ("userId" = 'u7'::text)
                      Index Searches: 0
  ->  Hash  (cost=17.84..17.84 rows=4 width=5) (actual time=0.044..0.047 rows=0.00 loops=1)
        Buckets: 1024  Batches: 1  Memory Usage: 8kB
        Buffers: shared hit=8
        ->  Nested Loop  (cost=15.91..17.84 rows=4 width=5) (actual time=0.043..0.047 rows=0.00 loops=1)
              Buffers: shared hit=8
              ->  Hash Join  (cost=15.77..17.09 rows=1 width=6) (actual time=0.043..0.046 rows=0.00 loops=1)
                    Hash Cond: (j2.id = t3."groupId")
                    Buffers: shared hit=8
                    ->  Seq Scan on groups j2  (cost=0.00..1.25 rows=25 width=3) (actual time=0.012..0.012 rows=1.00 loops=1)
                          Buffers: shared hit=1
                    ->  Hash  (cost=15.75..15.75 rows=1 width=3) (actual time=0.021..0.022 rows=0.00 loops=1)
                          Buckets: 1024  Batches: 1  Memory Usage: 8kB
                          Buffers: shared hit=7
                          ->  Bitmap Heap Scan on memberships t3  (cost=4.32..15.75 rows=1 width=3) (actual time=0.021..0.021 rows=0.00 loops=1)
                                Recheck Cond: ("userId" = 'u7'::text)
                                Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                                Rows Removed by Filter: 5
                                Heap Blocks: exact=5
                                Buffers: shared hit=7
                                ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.008..0.008 rows=5.00 loops=1)
                                      Index Cond: ("userId" = 'u7'::text)
                                      Index Searches: 1
                                      Buffers: shared hit=2
              ->  Index Scan using "projects_groupId_status_idx" on projects j1  (cost=0.15..0.71 rows=4 width=8) (never executed)
                    Index Cond: (("groupId" = j2.id) AND (status = ('EN_COURS'::cstring)::"ProjectStatus"))
                    Index Searches: 0
Planning:
  Buffers: shared hit=193
Planning Time: 6.915 ms
```

### Instruction 8
```sql
SELECT "public"."sujets"."id", "public"."sujets"."groupId", "public"."sujets"."projectId", "public"."sujets"."title", "public"."sujets"."voteFinalDeadline" FROM "public"."sujets" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."sujets"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("j1"."groupId") WHERE (("j1"."status" = CAST($1::text AS "public"."ProjectStatus") AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "public"."memberships" AS "t3" WHERE ("t3"."userId" = $2 AND "t3"."status" = CAST($3::text AS "public"."MembershipStatus") AND "t3"."groupId" IS NOT NULL)) AND ("j2"."id" IS NOT NULL)) AND ("j1"."id" IS NOT NULL)) AND "public"."sujets"."status" = CAST($4::text AS "public"."SujetStatus") AND ("public"."sujets"."voteFinalDeadline" IS NULL OR "public"."sujets"."voteFinalDeadline" > $5) AND ("public"."sujets"."id") NOT IN (SELECT "t4"."sujetId" FROM ...
```
```
Nested Loop  (cost=16.19..24.04 rows=8 width=26) (actual time=0.039..0.041 rows=0.00 loops=1)
  Buffers: shared hit=8
  ->  Nested Loop  (cost=15.91..17.84 rows=4 width=5) (actual time=0.039..0.040 rows=0.00 loops=1)
        Buffers: shared hit=8
        ->  Hash Join  (cost=15.77..17.09 rows=1 width=6) (actual time=0.038..0.040 rows=0.00 loops=1)
              Hash Cond: (j2.id = t3."groupId")
              Buffers: shared hit=8
              ->  Seq Scan on groups j2  (cost=0.00..1.25 rows=25 width=3) (actual time=0.011..0.011 rows=1.00 loops=1)
                    Buffers: shared hit=1
              ->  Hash  (cost=15.75..15.75 rows=1 width=3) (actual time=0.020..0.021 rows=0.00 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 8kB
                    Buffers: shared hit=7
                    ->  Bitmap Heap Scan on memberships t3  (cost=4.32..15.75 rows=1 width=3) (actual time=0.020..0.020 rows=0.00 loops=1)
                          Recheck Cond: ("userId" = 'u7'::text)
                          Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                          Rows Removed by Filter: 5
                          Heap Blocks: exact=5
                          Buffers: shared hit=7
                          ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.009..0.009 rows=5.00 loops=1)
                                Index Cond: ("userId" = 'u7'::text)
                                Index Searches: 1
                                Buffers: shared hit=2
        ->  Index Scan using "projects_groupId_status_idx" on projects j1  (cost=0.15..0.71 rows=4 width=8) (never executed)
              Index Cond: (("groupId" = j2.id) AND (status = ('EN_COURS'::cstring)::"ProjectStatus"))
              Index Searches: 0
  ->  Index Scan using "sujets_projectId_idx" on sujets  (cost=0.28..1.53 rows=2 width=26) (never executed)
        Index Cond: ("projectId" = j1.id)
        Filter: ((("voteFinalDeadline" IS NULL) OR ("voteFinalDeadline" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (NOT (ANY (id = (hashed SubPlan 1).col1))) AND (status = ('VOTE_FINAL'::cstring)::"SujetStatus"))
        Index Searches: 0
        SubPlan 1
          ->  Seq Scan on vote_final_participations t4  (cost=0.00..0.00 rows=1 width=32) (never executed)
                Filter: ("userId" = 'u7'::text)
Planning:
  Buffers: shared hit=27
Planning Time: 0.519 ms
Execution Time: 0.076 ms
```

### Instruction 9
```sql
SELECT "public"."responsables"."id", "public"."responsables"."sujetId" FROM "public"."responsables" LEFT JOIN "public"."sujets" AS "j1" ON ("j1"."id") = ("public"."responsables"."sujetId") LEFT JOIN "public"."projects" AS "j2" ON ("j2"."id") = ("j1"."projectId") LEFT JOIN "public"."groups" AS "j3" ON ("j3"."id") = ("j2"."groupId") WHERE ("public"."responsables"."userId" = $1 AND "public"."responsables"."statut" = CAST($2::text AS "public"."ResponsableStatut") AND (("j2"."status" = CAST($3::text AS "public"."ProjectStatus") AND (("j3"."id") IN (SELECT "t4"."groupId" FROM "public"."memberships" AS "t4" WHERE ("t4"."userId" = $4 AND "t4"."status" = CAST($5::text AS "public"."MembershipStatus") AND "t4"."groupId" IS NOT NULL)) AND ("j3"."id" IS NOT NULL)) AND ("j2"."id" IS NOT NULL)) AND "j1"."status" IN (CAST($6::text AS "public"."SujetStatus"),CAST($7::text AS "public"."SujetStatus")) AND  ...
```
```
Nested Loop  (cost=0.84..9.95 rows=1 width=64) (actual time=0.008..0.009 rows=0.00 loops=1)
  Join Filter: (j3.id = t4."groupId")
  ->  Nested Loop  (cost=0.56..8.83 rows=1 width=70) (actual time=0.008..0.009 rows=0.00 loops=1)
        ->  Nested Loop  (cost=0.42..8.55 rows=1 width=67) (actual time=0.008..0.008 rows=0.00 loops=1)
              ->  Nested Loop  (cost=0.28..8.35 rows=1 width=69) (actual time=0.008..0.008 rows=0.00 loops=1)
                    ->  Seq Scan on responsables  (cost=0.00..0.00 rows=1 width=64) (actual time=0.008..0.008 rows=0.00 loops=1)
                          Filter: (("userId" = 'u7'::text) AND (statut = ('PROPOSE'::cstring)::"ResponsableStatut"))
                    ->  Index Scan using sujets_pkey on sujets j1  (cost=0.28..8.31 rows=1 width=13) (never executed)
                          Index Cond: (id = responsables."sujetId")
                          Filter: (status = ANY (ARRAY[('VALIDE'::cstring)::"SujetStatus", ('REALISATION'::cstring)::"SujetStatus"]))
                          Index Searches: 0
              ->  Index Scan using projects_pkey on projects j2  (cost=0.14..0.20 rows=1 width=8) (never executed)
                    Index Cond: (id = j1."projectId")
                    Filter: (status = ('EN_COURS'::cstring)::"ProjectStatus")
                    Index Searches: 0
        ->  Index Only Scan using groups_pkey on groups j3  (cost=0.14..0.28 rows=1 width=3) (never executed)
              Index Cond: (id = j2."groupId")
              Heap Fetches: 0
              Index Searches: 0
  ->  Index Scan using "memberships_groupId_status_idx" on memberships t4  (cost=0.28..1.10 rows=1 width=3) (never executed)
        Index Cond: (("groupId" = j2."groupId") AND (status = ('ACTIF'::cstring)::"MembershipStatus"))
        Filter: ("userId" = 'u7'::text)
        Index Searches: 0
Planning:
  Buffers: shared hit=44
Planning Time: 0.755 ms
Execution Time: 0.038 ms
```

### Instruction 10
```sql
SELECT "public"."announcements"."id", "public"."announcements"."groupId", "public"."announcements"."projectId", "public"."announcements"."titre", "public"."announcements"."niveau"::text FROM "public"."announcements" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."announcements"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("public"."announcements"."groupId") WHERE ("public"."announcements"."readConfirmationRequired" = $1 AND "public"."announcements"."retireeAt" IS NULL AND "public"."announcements"."publishAt" <= $2 AND "public"."announcements"."createdByUserId" <> $3 AND ("public"."announcements"."endsAt" IS NULL OR "public"."announcements"."endsAt" > $4) AND ("public"."announcements"."projectId" IS NULL OR ("j1"."status" = CAST($5::text AS "public"."ProjectStatus") AND ("j1"."id" IS NOT NULL))) AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "publi ...
```
```
Limit  (cost=173.33..173.34 rows=1 width=87) (actual time=0.033..0.033 rows=0.00 loops=1)
  Buffers: shared hit=7
  ->  Sort  (cost=173.33..173.34 rows=1 width=87) (actual time=0.032..0.033 rows=0.00 loops=1)
        Sort Key: announcements.niveau DESC, announcements."publishAt" DESC, announcements.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=7
        ->  Nested Loop Left Join  (cost=148.19..173.32 rows=1 width=87) (actual time=0.023..0.024 rows=0.00 loops=1)
              Join Filter: (j1.id = announcements."projectId")
              Filter: ((announcements."projectId" IS NULL) OR ((j1.status = ('EN_COURS'::cstring)::"ProjectStatus") AND (j1.id IS NOT NULL)))
              Buffers: shared hit=7
              ->  Nested Loop  (cost=148.19..169.32 rows=1 width=55) (actual time=0.023..0.024 rows=0.00 loops=1)
                    Buffers: shared hit=7
                    ->  Nested Loop  (cost=4.32..17.32 rows=1 width=6) (actual time=0.023..0.023 rows=0.00 loops=1)
                          Join Filter: (j2.id = t3."groupId")
                          Buffers: shared hit=7
                          ->  Bitmap Heap Scan on memberships t3  (cost=4.32..15.75 rows=1 width=3) (actual time=0.023..0.023 rows=0.00 loops=1)
                                Recheck Cond: ("userId" = 'u7'::text)
                                Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                                Rows Removed by Filter: 5
                                Heap Blocks: exact=5
                                Buffers: shared hit=7
                                ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.007..0.007 rows=5.00 loops=1)
                                      Index Cond: ("userId" = 'u7'::text)
                                      Index Searches: 1
                                      Buffers: shared hit=2
                          ->  Seq Scan on groups j2  (cost=0.00..1.25 rows=25 width=3) (never executed)
                    ->  Index Scan using "announcements_groupId_publishAt_idx" on announcements  (cost=143.88..151.99 rows=1 width=55) (never executed)
                          Index Cond: (("groupId" = j2.id) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
                          Filter: ("readConfirmationRequired" AND ("retireeAt" IS NULL) AND ("createdByUserId" <> 'u7'::text) AND (("endsAt" IS NULL) OR ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (NOT (ANY (id = (hashed SubPlan 1).col1))))
                          Index Searches: 0
                          SubPlan 1
                            ->  Bitmap Heap Scan on announcement_read_confirmations t4  (cost=4.87..143.41 rows=75 width=6) (never executed)
                                  Recheck Cond: ("userId" = 'u7'::text)
                                  ->  Bitmap Index Scan on "announcement_read_confirmations_userId_idx"  (cost=0.00..4.85 rows=75 width=0) (never executed)
                                        Index Cond: ("userId" = 'u7'::text)
                                        Index Searches: 0
              ->  Seq Scan on projects j1  (cost=0.00..2.00 rows=100 width=9) (never executed)
Planning:
  Buffers: shared hit=131
Planning Time: 4.726 ms
```

### Instruction 11
```sql
SELECT "public"."events"."id", "public"."events"."groupId", "public"."events"."projectId", "public"."events"."titre", "public"."events"."repondreAvant" FROM "public"."events" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."events"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("public"."events"."groupId") WHERE ("public"."events"."status" = CAST($1::text AS "public"."EventStatus") AND "public"."events"."inscriptionActive" = $2 AND "public"."events"."repondreAvant" > $3 AND "public"."events"."startsAt" > $4 AND "public"."events"."organizerUserId" <> $5 AND ("public"."events"."projectId" IS NULL OR ("j1"."status" = CAST($6::text AS "public"."ProjectStatus") AND ("j1"."id" IS NOT NULL))) AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "public"."memberships" AS "t3" WHERE ("t3"."userId" = $7 AND "t3"."status" = CAST($8::text AS "public"."MembershipStatus ...
```
```
Limit  (cost=351.20..351.21 rows=1 width=51) (actual time=0.039..0.040 rows=0.00 loops=1)
  Buffers: shared hit=7
  ->  Sort  (cost=351.20..351.21 rows=1 width=51) (actual time=0.039..0.039 rows=0.00 loops=1)
        Sort Key: events."repondreAvant", events.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=7
        ->  Nested Loop Left Join  (cost=321.95..351.19 rows=1 width=51) (actual time=0.033..0.034 rows=0.00 loops=1)
              Join Filter: (j1.id = events."projectId")
              Filter: ((events."projectId" IS NULL) OR ((j1.status = ('EN_COURS'::cstring)::"ProjectStatus") AND (j1.id IS NOT NULL)))
              Buffers: shared hit=7
              ->  Nested Loop  (cost=321.95..347.19 rows=1 width=51) (actual time=0.033..0.033 rows=0.00 loops=1)
                    Buffers: shared hit=7
                    ->  Nested Loop  (cost=4.32..17.32 rows=1 width=6) (actual time=0.033..0.033 rows=0.00 loops=1)
                          Join Filter: (j2.id = t3."groupId")
                          Buffers: shared hit=7
                          ->  Bitmap Heap Scan on memberships t3  (cost=4.32..15.75 rows=1 width=3) (actual time=0.033..0.033 rows=0.00 loops=1)
                                Recheck Cond: ("userId" = 'u7'::text)
                                Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                                Rows Removed by Filter: 5
                                Heap Blocks: exact=5
                                Buffers: shared hit=7
                                ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.013..0.013 rows=5.00 loops=1)
                                      Index Cond: ("userId" = 'u7'::text)
                                      Index Searches: 1
                                      Buffers: shared hit=2
                          ->  Seq Scan on groups j2  (cost=0.00..1.25 rows=25 width=3) (never executed)
                    ->  Index Scan using "events_groupId_status_idx" on events  (cost=317.63..329.86 rows=1 width=51) (never executed)
                          Index Cond: (("groupId" = j2.id) AND (status = ('PUBLIE'::cstring)::"EventStatus"))
                          Filter: ("inscriptionActive" AND ("repondreAvant" > '2026-10-25 15:30:35.606'::timestamp without time zone) AND ("startsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) AND ("organizerUserId" <> 'u7'::text) AND (NOT (ANY (id = (hashed SubPlan 1).col1))))
                          Index Searches: 0
                          SubPlan 1
                            ->  Bitmap Heap Scan on event_responses t4  (cost=5.42..316.98 rows=146 width=6) (never executed)
                                  Recheck Cond: ("userId" = 'u7'::text)
                                  ->  Bitmap Index Scan on "event_responses_userId_idx"  (cost=0.00..5.38 rows=146 width=0) (never executed)
                                        Index Cond: ("userId" = 'u7'::text)
                                        Index Searches: 0
              ->  Seq Scan on projects j1  (cost=0.00..2.00 rows=100 width=9) (never executed)
Planning:
  Buffers: shared hit=155
Planning Time: 6.352 ms
```

### Instruction 12
```sql

        SELECT e."groupId" AS "groupId", COUNT(*)::int AS "count" FROM "events" e
        WHERE e."status" = 'PROPOSE'
          AND EXISTS (
            SELECT 1 FROM "memberships" m
            WHERE m."groupId" = e."groupId" AND m."userId" = $1
              AND m."status" = 'ACTIF' AND m."role" IN ('ADMINISTRATEUR', 'MODERATEUR')
          )
          
        GROUP BY e."groupId"
```
```
GroupAggregate  (cost=4.44..23.90 rows=1 width=7) (actual time=0.007..0.007 rows=0.00 loops=1)
  Group Key: e."groupId"
  Buffers: shared hit=1
  ->  Nested Loop  (cost=4.44..23.88 rows=1 width=3) (actual time=0.006..0.007 rows=0.00 loops=1)
        Join Filter: (e."groupId" = m."groupId")
        Buffers: shared hit=1
        ->  Index Only Scan using events_proposals_idx on events e  (cost=0.12..8.12 rows=1 width=3) (actual time=0.006..0.006 rows=0.00 loops=1)
              Heap Fetches: 0
              Index Searches: 1
              Buffers: shared hit=1
        ->  Bitmap Heap Scan on memberships m  (cost=4.32..15.74 rows=1 width=3) (never executed)
              Recheck Cond: ("userId" = 'u7'::text)
              Filter: ((role = ANY ('{ADMINISTRATEUR,MODERATEUR}'::"MembershipRole"[])) AND (status = 'ACTIF'::"MembershipStatus"))
              ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (never executed)
                    Index Cond: ("userId" = 'u7'::text)
                    Index Searches: 0
Planning:
  Buffers: shared hit=2
Planning Time: 0.173 ms
Execution Time: 0.020 ms
```

### Instruction 13
```sql

        SELECT r."id", r."groupId", r."projectId", r."question", r."endsAt", r."closedAt" FROM (
          SELECT p."id", p."groupId", p."projectId", p."question", p."endsAt", p."closedAt",
                 ROW_NUMBER() OVER (PARTITION BY p."groupId" ORDER BY p."endsAt" ASC, p."id" ASC) AS "rank"
          FROM "polls" p
          WHERE p."createdByUserId" <> $1
            AND p."endsAt" > ($2::timestamptz AT TIME ZONE 'UTC')
            AND (p."closedAt" IS NULL OR p."closedAt" > ($3::timestamptz AT TIME ZONE 'UTC'))
            AND (p."projectId" IS NULL OR EXISTS (SELECT 1 FROM "projects" pr WHERE pr."id" = p."projectId" AND pr."status" = 'EN_COURS'))
            AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."groupId" = p."groupId" AND m."userId" = $4 AND m."status" = 'ACTIF')
            AND NOT EXISTS (
              SELECT 1 FROM "sanctions" sa
              WHERE sa."groupId ...
```
```
Sort  (cost=158.64..158.72 rows=30 width=59) (actual time=0.035..0.036 rows=0.00 loops=1)
  Sort Key: r."endsAt", r.id
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=7
  ->  Subquery Scan on r  (cost=156.93..157.91 rows=30 width=59) (actual time=0.032..0.033 rows=0.00 loops=1)
        Buffers: shared hit=7
        ->  WindowAgg  (cost=156.93..157.61 rows=30 width=67) (actual time=0.032..0.032 rows=0.00 loops=1)
              Window: w1 AS (PARTITION BY p."groupId" ORDER BY p."endsAt", p.id ROWS UNBOUNDED PRECEDING)
              Run Condition: (row_number() OVER w1 <= '20'::bigint)
              Buffers: shared hit=7
              ->  Sort  (cost=156.93..157.01 rows=30 width=59) (actual time=0.028..0.029 rows=0.00 loops=1)
                    Sort Key: p."groupId", p."endsAt", p.id
                    Sort Method: quicksort  Memory: 25kB
                    Buffers: shared hit=7
                    ->  Nested Loop Anti Join  (cost=9.20..156.20 rows=30 width=59) (actual time=0.024..0.024 rows=0.00 loops=1)
                          Join Filter: (sa."groupId" = p."groupId")
                          Buffers: shared hit=7
                          ->  Nested Loop Anti Join  (cost=9.20..155.82 rows=30 width=59) (actual time=0.023..0.024 rows=0.00 loops=1)
                                Buffers: shared hit=7
                                ->  Nested Loop  (cost=8.91..118.20 rows=31 width=59) (actual time=0.023..0.024 rows=0.00 loops=1)
                                      Buffers: shared hit=7
                                      ->  Bitmap Heap Scan on memberships m  (cost=4.32..15.73 rows=1 width=3) (actual time=0.023..0.023 rows=0.00 loops=1)
                                            Recheck Cond: ("userId" = 'u7'::text)
                                            Filter: (status = 'ACTIF'::"MembershipStatus")
                                            Rows Removed by Filter: 5
                                            Heap Blocks: exact=5
                                            Buffers: shared hit=7
                                            ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.010..0.010 rows=5.00 loops=1)
                                                  Index Cond: ("userId" = 'u7'::text)
                                                  Index Searches: 1
                                                  Buffers: shared hit=2
                                      ->  Bitmap Heap Scan on polls p  (cost=4.60..102.16 rows=31 width=59) (never executed)
                                            Recheck Cond: (("groupId" = m."groupId") AND ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone))
                                            Filter: (("createdByUserId" <> 'u7'::text) AND (("closedAt" IS NULL) OR ("closedAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (("projectId" IS NULL) OR (ANY ("projectId" = (hashed SubPlan 2).col1))))
                                            ->  Bitmap Index Scan on "polls_groupId_endsAt_idx"  (cost=0.00..4.59 rows=31 width=0) (never executed)
                                                  Index Cond: (("groupId" = m."groupId") AND ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone))
                                                  Index Searches: 0
                                            SubPlan 2
                                              ->  Seq Scan on projects pr  (cost=0.00..2.25 rows=100 width=5) (never executed)
                                                    Filter: (status = 'EN_COURS'::"ProjectStatus")
```

### Instruction 14
```sql

            SELECT m."groupId" AS "groupId", COUNT(*)::int AS "count" FROM "memberships" m
            WHERE m."status" = 'EN_ATTENTE'
              AND EXISTS (
                SELECT 1 FROM "memberships" a
                WHERE a."groupId" = m."groupId" AND a."userId" = $1
                  AND a."role" = 'ADMINISTRATEUR' AND a."status" = 'ACTIF'
              )
            GROUP BY m."groupId"
```
```
HashAggregate  (cost=37.43..37.75 rows=25 width=7) (actual time=0.024..0.024 rows=0.00 loops=1)
  Group Key: m."groupId"
  Batches: 1  Memory Usage: 32kB
  Buffers: shared hit=7
  ->  Nested Loop  (cost=9.21..37.13 rows=60 width=3) (actual time=0.022..0.022 rows=0.00 loops=1)
        Buffers: shared hit=7
        ->  Bitmap Heap Scan on memberships a  (cost=4.32..15.74 rows=1 width=3) (actual time=0.021..0.021 rows=0.00 loops=1)
              Recheck Cond: ("userId" = 'u7'::text)
              Filter: ((role = 'ADMINISTRATEUR'::"MembershipRole") AND (status = 'ACTIF'::"MembershipStatus"))
              Rows Removed by Filter: 5
              Heap Blocks: exact=5
              Buffers: shared hit=7
              ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.010..0.010 rows=5.00 loops=1)
                    Index Cond: ("userId" = 'u7'::text)
                    Index Searches: 1
                    Buffers: shared hit=2
        ->  Bitmap Heap Scan on memberships m  (cost=4.89..20.79 rows=60 width=3) (never executed)
              Recheck Cond: (("groupId" = a."groupId") AND (status = 'EN_ATTENTE'::"MembershipStatus"))
              ->  Bitmap Index Scan on "memberships_groupId_status_idx"  (cost=0.00..4.88 rows=60 width=0) (never executed)
                    Index Cond: (("groupId" = a."groupId") AND (status = 'EN_ATTENTE'::"MembershipStatus"))
                    Index Searches: 0
Planning Time: 0.128 ms
Execution Time: 0.051 ms
```

## 2. Accueil d'un groupe (loadGroupActionFacts)

### Instruction 1
```sql
SELECT "public"."sujets"."id", "public"."sujets"."groupId", "public"."sujets"."projectId", "public"."sujets"."title", "public"."sujets"."voteInteretDeadlineAt" FROM "public"."sujets" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."sujets"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("j1"."groupId") WHERE (("j1"."status" = CAST($1::text AS "public"."ProjectStatus") AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "public"."memberships" AS "t3" WHERE ("t3"."userId" = $2 AND "t3"."status" = CAST($3::text AS "public"."MembershipStatus") AND "t3"."groupId" IS NOT NULL)) AND ("j2"."id" IS NOT NULL)) AND ("j1"."id" IS NOT NULL)) AND "public"."sujets"."groupId" = $4 AND "public"."sujets"."status" = CAST($5::text AS "public"."SujetStatus") AND ("public"."sujets"."voteInteretDeadlineAt" IS NULL OR "public"."sujets"."voteInteretDeadlineAt" > $6) AND ("public". ...
```
```
Nested Loop  (cost=443.46..465.49 rows=1 width=26) (actual time=0.147..0.148 rows=0.00 loops=1)
  Buffers: shared hit=12
  ->  Nested Loop  (cost=443.32..465.20 rows=1 width=32) (actual time=0.147..0.147 rows=0.00 loops=1)
        Buffers: shared hit=12
        ->  Hash Join  (cost=443.03..458.43 rows=6 width=29) (actual time=0.121..0.129 rows=11.00 loops=1)
              Hash Cond: (sujets."projectId" = j1.id)
              Buffers: shared hit=10
              ->  Bitmap Heap Scan on sujets  (cost=439.03..454.42 rows=6 width=26) (actual time=0.080..0.086 rows=11.00 loops=1)
                    Recheck Cond: (("groupId" = 'g8'::text) AND (status = ('VOTE_INTERET'::cstring)::"SujetStatus"))
                    Filter: ((("voteInteretDeadlineAt" IS NULL) OR ("voteInteretDeadlineAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (NOT (ANY (id = (hashed SubPlan 1).col1))))
                    Rows Removed by Filter: 1
                    Heap Blocks: exact=2
                    Buffers: shared hit=9
                    ->  Bitmap Index Scan on "sujets_groupId_status_idx"  (cost=0.00..4.40 rows=12 width=0) (actual time=0.009..0.009 rows=12.00 loops=1)
                          Index Cond: (("groupId" = 'g8'::text) AND (status = ('VOTE_INTERET'::cstring)::"SujetStatus"))
                          Index Searches: 1
                          Buffers: shared hit=2
                    SubPlan 1
                      ->  Bitmap Heap Scan on votes_interet t4  (cost=5.93..434.10 rows=212 width=8) (actual time=0.023..0.036 rows=218.00 loops=1)
                            Recheck Cond: ("userId" = 'u7'::text)
                            Heap Blocks: exact=3
                            Buffers: shared hit=5
                            ->  Bitmap Index Scan on "votes_interet_userId_idx"  (cost=0.00..5.88 rows=212 width=0) (actual time=0.013..0.013 rows=218.00 loops=1)
                                  Index Cond: ("userId" = 'u7'::text)
                                  Index Searches: 1
                                  Buffers: shared hit=2
              ->  Hash  (cost=2.75..2.75 rows=100 width=8) (actual time=0.034..0.035 rows=100.00 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 13kB
                    Buffers: shared hit=1
                    ->  Seq Scan on projects j1  (cost=0.00..2.75 rows=100 width=8) (actual time=0.009..0.023 rows=100.00 loops=1)
                          Filter: (status = ('EN_COURS'::cstring)::"ProjectStatus")
                          Buffers: shared hit=1
        ->  Memoize  (cost=0.29..1.11 rows=1 width=3) (actual time=0.001..0.001 rows=0.00 loops=11)
              Cache Key: j1."groupId"
              Cache Mode: logical
              Hits: 10  Misses: 1  Evictions: 0  Overflows: 0  Memory Usage: 1kB
              Buffers: shared hit=2
              ->  Index Scan using "memberships_groupId_status_idx" on memberships t3  (cost=0.28..1.10 rows=1 width=3) (actual time=0.009..0.009 rows=0.00 loops=1)
                    Index Cond: (("groupId" = j1."groupId") AND (status = ('ACTIF'::cstring)::"MembershipStatus"))
                    Filter: ("userId" = 'u7'::text)
```

### Instruction 2
```sql
SELECT "public"."sujets"."id", "public"."sujets"."groupId", "public"."sujets"."projectId", "public"."sujets"."title", "public"."sujets"."voteFinalDeadline" FROM "public"."sujets" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."sujets"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("j1"."groupId") WHERE (("j1"."status" = CAST($1::text AS "public"."ProjectStatus") AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "public"."memberships" AS "t3" WHERE ("t3"."userId" = $2 AND "t3"."status" = CAST($3::text AS "public"."MembershipStatus") AND "t3"."groupId" IS NOT NULL)) AND ("j2"."id" IS NOT NULL)) AND ("j1"."id" IS NOT NULL)) AND "public"."sujets"."groupId" = $4 AND "public"."sujets"."status" = CAST($5::text AS "public"."SujetStatus") AND ("public"."sujets"."voteFinalDeadline" IS NULL OR "public"."sujets"."voteFinalDeadline" > $6) AND ("public"."sujets"."id ...
```
```
Nested Loop  (cost=16.19..24.15 rows=1 width=26) (actual time=0.023..0.024 rows=0.00 loops=1)
  Buffers: shared hit=8
  ->  Nested Loop  (cost=15.91..17.84 rows=4 width=5) (actual time=0.023..0.023 rows=0.00 loops=1)
        Buffers: shared hit=8
        ->  Hash Join  (cost=15.77..17.09 rows=1 width=6) (actual time=0.023..0.023 rows=0.00 loops=1)
              Hash Cond: (j2.id = t3."groupId")
              Buffers: shared hit=8
              ->  Seq Scan on groups j2  (cost=0.00..1.25 rows=25 width=3) (actual time=0.007..0.007 rows=1.00 loops=1)
                    Buffers: shared hit=1
              ->  Hash  (cost=15.75..15.75 rows=1 width=3) (actual time=0.014..0.014 rows=0.00 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 8kB
                    Buffers: shared hit=7
                    ->  Bitmap Heap Scan on memberships t3  (cost=4.32..15.75 rows=1 width=3) (actual time=0.013..0.014 rows=0.00 loops=1)
                          Recheck Cond: ("userId" = 'u7'::text)
                          Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                          Rows Removed by Filter: 5
                          Heap Blocks: exact=5
                          Buffers: shared hit=7
                          ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0) (actual time=0.006..0.006 rows=5.00 loops=1)
                                Index Cond: ("userId" = 'u7'::text)
                                Index Searches: 1
                                Buffers: shared hit=2
        ->  Index Scan using "projects_groupId_status_idx" on projects j1  (cost=0.15..0.71 rows=4 width=8) (never executed)
              Index Cond: (("groupId" = j2.id) AND (status = ('EN_COURS'::cstring)::"ProjectStatus"))
              Index Searches: 0
  ->  Index Scan using "sujets_projectId_idx" on sujets  (cost=0.28..1.57 rows=1 width=26) (never executed)
        Index Cond: ("projectId" = j1.id)
        Filter: ((("voteFinalDeadline" IS NULL) OR ("voteFinalDeadline" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (NOT (ANY (id = (hashed SubPlan 1).col1))) AND ("groupId" = 'g8'::text) AND (status = ('VOTE_FINAL'::cstring)::"SujetStatus"))
        Index Searches: 0
        SubPlan 1
          ->  Seq Scan on vote_final_participations t4  (cost=0.00..0.00 rows=1 width=32) (never executed)
                Filter: ("userId" = 'u7'::text)
Planning:
  Buffers: shared hit=15
Planning Time: 0.424 ms
Execution Time: 0.051 ms
```

### Instruction 3
```sql
SELECT "public"."responsables"."id", "public"."responsables"."sujetId" FROM "public"."responsables" LEFT JOIN "public"."sujets" AS "j1" ON ("j1"."id") = ("public"."responsables"."sujetId") LEFT JOIN "public"."projects" AS "j2" ON ("j2"."id") = ("j1"."projectId") LEFT JOIN "public"."groups" AS "j3" ON ("j3"."id") = ("j2"."groupId") WHERE ("public"."responsables"."userId" = $1 AND "public"."responsables"."statut" = CAST($2::text AS "public"."ResponsableStatut") AND (("j2"."status" = CAST($3::text AS "public"."ProjectStatus") AND (("j3"."id") IN (SELECT "t4"."groupId" FROM "public"."memberships" AS "t4" WHERE ("t4"."userId" = $4 AND "t4"."status" = CAST($5::text AS "public"."MembershipStatus") AND "t4"."groupId" IS NOT NULL)) AND ("j3"."id" IS NOT NULL)) AND ("j2"."id" IS NOT NULL)) AND "j1"."groupId" = $6 AND "j1"."status" IN (CAST($7::text AS "public"."SujetStatus"),CAST($8::text AS "publ ...
```
```
Nested Loop  (cost=0.84..11.59 rows=1 width=64) (actual time=0.008..0.008 rows=0.00 loops=1)
  Join Filter: (j3.id = t4."groupId")
  ->  Nested Loop  (cost=0.56..10.47 rows=1 width=70) (actual time=0.008..0.008 rows=0.00 loops=1)
        ->  Nested Loop  (cost=0.42..10.19 rows=1 width=67) (actual time=0.008..0.008 rows=0.00 loops=1)
              ->  Nested Loop  (cost=0.28..9.26 rows=1 width=69) (actual time=0.008..0.008 rows=0.00 loops=1)
                    ->  Seq Scan on responsables  (cost=0.00..0.00 rows=1 width=64) (actual time=0.008..0.008 rows=0.00 loops=1)
                          Filter: (("userId" = 'u7'::text) AND (statut = ('PROPOSE'::cstring)::"ResponsableStatut"))
                    ->  Index Scan using sujets_pkey on sujets j1  (cost=0.28..8.31 rows=1 width=13) (never executed)
                          Index Cond: (id = responsables."sujetId")
                          Filter: (("groupId" = 'g8'::text) AND (status = ANY (ARRAY[('VALIDE'::cstring)::"SujetStatus", ('REALISATION'::cstring)::"SujetStatus"])))
                          Index Searches: 0
              ->  Index Scan using projects_pkey on projects j2  (cost=0.14..0.92 rows=1 width=8) (never executed)
                    Index Cond: (id = j1."projectId")
                    Filter: (status = ('EN_COURS'::cstring)::"ProjectStatus")
                    Index Searches: 0
        ->  Index Only Scan using groups_pkey on groups j3  (cost=0.14..0.28 rows=1 width=3) (never executed)
              Index Cond: (id = j2."groupId")
              Heap Fetches: 0
              Index Searches: 0
  ->  Index Scan using "memberships_groupId_status_idx" on memberships t4  (cost=0.28..1.10 rows=1 width=3) (never executed)
        Index Cond: (("groupId" = j2."groupId") AND (status = ('ACTIF'::cstring)::"MembershipStatus"))
        Filter: ("userId" = 'u7'::text)
        Index Searches: 0
Planning:
  Buffers: shared hit=16
Planning Time: 0.532 ms
Execution Time: 0.025 ms
```

### Instruction 4
```sql
SELECT "public"."announcements"."id", "public"."announcements"."groupId", "public"."announcements"."projectId", "public"."announcements"."titre", "public"."announcements"."niveau"::text FROM "public"."announcements" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."announcements"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("public"."announcements"."groupId") WHERE ("public"."announcements"."readConfirmationRequired" = $1 AND "public"."announcements"."retireeAt" IS NULL AND "public"."announcements"."publishAt" <= $2 AND "public"."announcements"."createdByUserId" <> $3 AND ("public"."announcements"."endsAt" IS NULL OR "public"."announcements"."endsAt" > $4) AND ("public"."announcements"."projectId" IS NULL OR ("j1"."status" = CAST($5::text AS "public"."ProjectStatus") AND ("j1"."id" IS NOT NULL))) AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "publi ...
```
```
Limit  (cost=187.13..187.13 rows=1 width=87) (actual time=0.030..0.031 rows=0.00 loops=1)
  Buffers: shared hit=4
  ->  Sort  (cost=187.13..187.13 rows=1 width=87) (actual time=0.030..0.031 rows=0.00 loops=1)
        Sort Key: announcements.niveau DESC, announcements."publishAt" DESC, announcements.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=4
        ->  Nested Loop Semi Join  (cost=148.95..187.12 rows=1 width=87) (actual time=0.026..0.027 rows=0.00 loops=1)
              Buffers: shared hit=4
              ->  Nested Loop  (cost=148.68..178.80 rows=1 width=58) (actual time=0.026..0.027 rows=0.00 loops=1)
                    Buffers: shared hit=4
                    ->  Nested Loop Left Join  (cost=148.68..177.48 rows=1 width=55) (actual time=0.026..0.027 rows=0.00 loops=1)
                          Join Filter: (j1.id = announcements."projectId")
                          Filter: ((announcements."projectId" IS NULL) OR ((j1.status = ('EN_COURS'::cstring)::"ProjectStatus") AND (j1.id IS NOT NULL)))
                          Buffers: shared hit=4
                          ->  Bitmap Heap Scan on announcements  (cost=148.68..173.48 rows=1 width=55) (actual time=0.026..0.026 rows=0.00 loops=1)
                                Recheck Cond: (("groupId" = 'g8'::text) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
                                Filter: ("readConfirmationRequired" AND ("retireeAt" IS NULL) AND ("createdByUserId" <> 'u7'::text) AND (("endsAt" IS NULL) OR ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (NOT (ANY (id = (hashed SubPlan 1).col1))))
                                Rows Removed by Filter: 80
                                Heap Blocks: exact=2
                                Buffers: shared hit=4
                                ->  Bitmap Index Scan on "announcements_groupId_publishAt_idx"  (cost=0.00..5.08 rows=80 width=0) (actual time=0.012..0.012 rows=80.00 loops=1)
                                      Index Cond: (("groupId" = 'g8'::text) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
                                      Index Searches: 1
                                      Buffers: shared hit=2
                                SubPlan 1
                                  ->  Bitmap Heap Scan on announcement_read_confirmations t4  (cost=4.87..143.41 rows=75 width=6) (never executed)
                                        Recheck Cond: ("userId" = 'u7'::text)
                                        ->  Bitmap Index Scan on "announcement_read_confirmations_userId_idx"  (cost=0.00..4.85 rows=75 width=0) (never executed)
                                              Index Cond: ("userId" = 'u7'::text)
                                              Index Searches: 0
                          ->  Seq Scan on projects j1  (cost=0.00..2.00 rows=100 width=9) (never executed)
                    ->  Seq Scan on groups j2  (cost=0.00..1.31 rows=1 width=3) (never executed)
                          Filter: (id = 'g8'::text)
              ->  Index Scan using "memberships_userId_groupId_key" on memberships t3  (cost=0.28..8.30 rows=1 width=3) (never executed)
                    Index Cond: (("userId" = 'u7'::text) AND ("groupId" = 'g8'::text))
                    Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                    Index Searches: 0
Planning Time: 0.249 ms
Execution Time: 0.063 ms
```

### Instruction 5
```sql
SELECT "public"."events"."id", "public"."events"."groupId", "public"."events"."projectId", "public"."events"."titre", "public"."events"."repondreAvant" FROM "public"."events" LEFT JOIN "public"."projects" AS "j1" ON ("j1"."id") = ("public"."events"."projectId") LEFT JOIN "public"."groups" AS "j2" ON ("j2"."id") = ("public"."events"."groupId") WHERE ("public"."events"."status" = CAST($1::text AS "public"."EventStatus") AND "public"."events"."inscriptionActive" = $2 AND "public"."events"."repondreAvant" > $3 AND "public"."events"."startsAt" > $4 AND "public"."events"."organizerUserId" <> $5 AND ("public"."events"."projectId" IS NULL OR ("j1"."status" = CAST($6::text AS "public"."ProjectStatus") AND ("j1"."id" IS NOT NULL))) AND (("j2"."id") IN (SELECT "t3"."groupId" FROM "public"."memberships" AS "t3" WHERE ("t3"."userId" = $7 AND "t3"."status" = CAST($8::text AS "public"."MembershipStatus ...
```
```
Limit  (cost=386.80..386.80 rows=1 width=51) (actual time=0.039..0.040 rows=0.00 loops=1)
  Buffers: shared hit=4
  ->  Sort  (cost=386.80..386.80 rows=1 width=51) (actual time=0.039..0.039 rows=0.00 loops=1)
        Sort Key: events."repondreAvant", events.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=4
        ->  Nested Loop Semi Join  (cost=322.72..386.79 rows=1 width=51) (actual time=0.037..0.037 rows=0.00 loops=1)
              Buffers: shared hit=4
              ->  Nested Loop  (cost=322.44..378.47 rows=1 width=54) (actual time=0.037..0.037 rows=0.00 loops=1)
                    Buffers: shared hit=4
                    ->  Nested Loop Left Join  (cost=322.44..377.15 rows=1 width=51) (actual time=0.036..0.037 rows=0.00 loops=1)
                          Join Filter: (j1.id = events."projectId")
                          Filter: ((events."projectId" IS NULL) OR ((j1.status = ('EN_COURS'::cstring)::"ProjectStatus") AND (j1.id IS NOT NULL)))
                          Buffers: shared hit=4
                          ->  Bitmap Heap Scan on events  (cost=322.44..373.15 rows=1 width=51) (actual time=0.036..0.037 rows=0.00 loops=1)
                                Recheck Cond: (("groupId" = 'g8'::text) AND ("startsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone))
                                Filter: ("inscriptionActive" AND ("repondreAvant" > '2026-10-25 15:30:35.606'::timestamp without time zone) AND ("organizerUserId" <> 'u7'::text) AND (NOT (ANY (id = (hashed SubPlan 1).col1))) AND (status = ('PUBLIE'::cstring)::"EventStatus"))
                                Rows Removed by Filter: 81
                                Heap Blocks: exact=2
                                Buffers: shared hit=4
                                ->  Bitmap Index Scan on "events_groupId_startsAt_idx"  (cost=0.00..5.09 rows=81 width=0) (actual time=0.015..0.015 rows=81.00 loops=1)
                                      Index Cond: (("groupId" = 'g8'::text) AND ("startsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone))
                                      Index Searches: 1
                                      Buffers: shared hit=2
                                SubPlan 1
                                  ->  Bitmap Heap Scan on event_responses t4  (cost=5.42..316.98 rows=146 width=6) (never executed)
                                        Recheck Cond: ("userId" = 'u7'::text)
                                        ->  Bitmap Index Scan on "event_responses_userId_idx"  (cost=0.00..5.38 rows=146 width=0) (never executed)
                                              Index Cond: ("userId" = 'u7'::text)
                                              Index Searches: 0
                          ->  Seq Scan on projects j1  (cost=0.00..2.00 rows=100 width=9) (never executed)
                    ->  Seq Scan on groups j2  (cost=0.00..1.31 rows=1 width=3) (never executed)
                          Filter: (id = 'g8'::text)
              ->  Index Scan using "memberships_userId_groupId_key" on memberships t3  (cost=0.28..8.30 rows=1 width=3) (never executed)
                    Index Cond: (("userId" = 'u7'::text) AND ("groupId" = 'g8'::text))
                    Filter: (status = ('ACTIF'::cstring)::"MembershipStatus")
                    Index Searches: 0
Planning:
  Buffers: shared hit=3
Planning Time: 0.338 ms
```

### Instruction 6
```sql

        SELECT e."groupId" AS "groupId", COUNT(*)::int AS "count" FROM "events" e
        WHERE e."status" = 'PROPOSE'
          AND EXISTS (
            SELECT 1 FROM "memberships" m
            WHERE m."groupId" = e."groupId" AND m."userId" = $1
              AND m."status" = 'ACTIF' AND m."role" IN ('ADMINISTRATEUR', 'MODERATEUR')
          )
          AND e."groupId" = $2
        GROUP BY e."groupId"
```
```
GroupAggregate  (cost=0.40..16.45 rows=1 width=7) (actual time=0.003..0.003 rows=0.00 loops=1)
  Buffers: shared hit=2
  ->  Nested Loop Semi Join  (cost=0.40..16.43 rows=1 width=3) (actual time=0.003..0.003 rows=0.00 loops=1)
        Buffers: shared hit=2
        ->  Index Only Scan using events_proposals_idx on events e  (cost=0.12..8.13 rows=1 width=3) (actual time=0.002..0.002 rows=0.00 loops=1)
              Index Cond: ("groupId" = 'g8'::text)
              Heap Fetches: 0
              Index Searches: 1
              Buffers: shared hit=2
        ->  Index Scan using "memberships_groupId_status_idx" on memberships m  (cost=0.28..8.30 rows=1 width=3) (never executed)
              Index Cond: (("groupId" = 'g8'::text) AND (status = 'ACTIF'::"MembershipStatus"))
              Filter: ((role = ANY ('{ADMINISTRATEUR,MODERATEUR}'::"MembershipRole"[])) AND ("userId" = 'u7'::text))
              Index Searches: 0
Planning:
  Buffers: shared hit=2
Planning Time: 0.114 ms
Execution Time: 0.015 ms
```

### Instruction 7
```sql

        SELECT r."id", r."groupId", r."projectId", r."question", r."endsAt", r."closedAt" FROM (
          SELECT p."id", p."groupId", p."projectId", p."question", p."endsAt", p."closedAt",
                 ROW_NUMBER() OVER (PARTITION BY p."groupId" ORDER BY p."endsAt" ASC, p."id" ASC) AS "rank"
          FROM "polls" p
          WHERE p."createdByUserId" <> $1
            AND p."endsAt" > ($2::timestamptz AT TIME ZONE 'UTC')
            AND (p."closedAt" IS NULL OR p."closedAt" > ($3::timestamptz AT TIME ZONE 'UTC'))
            AND (p."projectId" IS NULL OR EXISTS (SELECT 1 FROM "projects" pr WHERE pr."id" = p."projectId" AND pr."status" = 'EN_COURS'))
            AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."groupId" = p."groupId" AND m."userId" = $4 AND m."status" = 'ACTIF')
            AND NOT EXISTS (
              SELECT 1 FROM "sanctions" sa
              WHERE sa."groupId ...
```
```
Subquery Scan on r  (cost=124.78..124.82 rows=1 width=59) (actual time=0.138..0.138 rows=0.00 loops=1)
  Buffers: shared hit=65
  ->  WindowAgg  (cost=124.78..124.81 rows=1 width=67) (actual time=0.137..0.138 rows=0.00 loops=1)
        Window: w1 AS (ORDER BY p."endsAt", p.id ROWS UNBOUNDED PRECEDING)
        Run Condition: (row_number() OVER w1 <= '20'::bigint)
        Buffers: shared hit=65
        ->  Sort  (cost=124.78..124.79 rows=1 width=59) (actual time=0.136..0.137 rows=0.00 loops=1)
              Sort Key: p."endsAt", p.id
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=65
              ->  Nested Loop Anti Join  (cost=5.16..124.77 rows=1 width=59) (actual time=0.134..0.134 rows=0.00 loops=1)
                    Buffers: shared hit=65
                    ->  Nested Loop Semi Join  (cost=4.87..110.77 rows=1 width=59) (actual time=0.134..0.134 rows=0.00 loops=1)
                          Buffers: shared hit=65
                          ->  Nested Loop Anti Join  (cost=4.60..102.47 rows=1 width=59) (actual time=0.020..0.083 rows=31.00 loops=1)
                                Buffers: shared hit=3
                                ->  Bitmap Heap Scan on polls p  (cost=4.60..102.16 rows=31 width=59) (actual time=0.017..0.024 rows=31.00 loops=1)
                                      Recheck Cond: (("groupId" = 'g8'::text) AND ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone))
                                      Filter: (("createdByUserId" <> 'u7'::text) AND (("closedAt" IS NULL) OR ("closedAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)) AND (("projectId" IS NULL) OR (ANY ("projectId" = (hashed SubPlan 2).col1))))
                                      Heap Blocks: exact=1
                                      Buffers: shared hit=3
                                      ->  Bitmap Index Scan on "polls_groupId_endsAt_idx"  (cost=0.00..4.59 rows=31 width=0) (actual time=0.008..0.008 rows=31.00 loops=1)
                                            Index Cond: (("groupId" = 'g8'::text) AND ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone))
                                            Index Searches: 1
                                            Buffers: shared hit=2
                                      SubPlan 2
                                        ->  Seq Scan on projects pr  (cost=0.00..2.25 rows=100 width=5) (never executed)
                                              Filter: (status = 'EN_COURS'::"ProjectStatus")
                                ->  Seq Scan on sanctions sa  (cost=0.00..0.00 rows=1 width=32) (actual time=0.000..0.000 rows=0.00 loops=31)
                                      Filter: (("expireAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) AND ("groupId" = 'g8'::text) AND ("userId" = 'u7'::text) AND (niveau = 'SUSPENSION'::"SanctionNiveau"))
                          ->  Index Scan using "memberships_groupId_status_idx" on memberships m  (cost=0.28..8.30 rows=1 width=3) (actual time=0.002..0.002 rows=0.00 loops=31)
                                Index Cond: (("groupId" = 'g8'::text) AND (status = 'ACTIF'::"MembershipStatus"))
                                Filter: ("userId" = 'u7'::text)
                                Index Searches: 31
                                Buffers: shared hit=62
                    ->  Index Only Scan using "poll_participations_pollId_userId_key" on poll_participations pp  (cost=0.29..7.14 rows=1 width=6) (never executed)
                          Index Cond: (("pollId" = p.id) AND ("userId" = 'u7'::text))
                          Heap Fetches: 0
                          Index Searches: 0
Planning:
```

## 3. Notifications : liste de la personne

### Instruction 1
```sql
SELECT "public"."notifications"."id", "public"."notifications"."userId", "public"."notifications"."groupId", "public"."notifications"."sujetId", "public"."notifications"."type"::text, "public"."notifications"."titre", "public"."notifications"."lienUrl", "public"."notifications"."important", "public"."notifications"."groupedCount", "public"."notifications"."createdAt", "public"."notifications"."updatedAt", "public"."notifications"."luAt", "public"."notifications"."emailEnvoyeAt", "public"."notifications"."announcementId", "public"."notifications"."dedupKey" FROM "public"."notifications" WHERE "public"."notifications"."userId" = $1 ORDER BY "public"."notifications"."createdAt" DESC, "public"."notifications"."id" DESC LIMIT $2 OFFSET $3
```
```
Limit  (cost=190.39..190.59 rows=83 width=184) (actual time=0.129..0.134 rows=83.00 loops=1)
  Buffers: shared hit=87
  ->  Sort  (cost=190.39..190.59 rows=83 width=184) (actual time=0.128..0.131 rows=83.00 loops=1)
        Sort Key: "createdAt" DESC, id DESC
        Sort Method: quicksort  Memory: 36kB
        Buffers: shared hit=87
        ->  Bitmap Heap Scan on notifications  (cost=4.93..187.74 rows=83 width=184) (actual time=0.030..0.110 rows=83.00 loops=1)
              Recheck Cond: ("userId" = 'u7'::text)
              Heap Blocks: exact=83
              Buffers: shared hit=87
              ->  Bitmap Index Scan on "notifications_userId_createdAt_id_idx"  (cost=0.00..4.91 rows=83 width=0) (actual time=0.012..0.012 rows=83.00 loops=1)
                    Index Cond: ("userId" = 'u7'::text)
                    Index Searches: 1
                    Buffers: shared hit=2
Planning:
  Buffers: shared hit=29
Planning Time: 0.129 ms
Execution Time: 0.146 ms
```

## 4. Notifications : liste d'un groupe

### Instruction 1
```sql
SELECT "public"."notifications"."id", "public"."notifications"."userId", "public"."notifications"."groupId", "public"."notifications"."sujetId", "public"."notifications"."type"::text, "public"."notifications"."titre", "public"."notifications"."lienUrl", "public"."notifications"."important", "public"."notifications"."groupedCount", "public"."notifications"."createdAt", "public"."notifications"."updatedAt", "public"."notifications"."luAt", "public"."notifications"."emailEnvoyeAt", "public"."notifications"."announcementId", "public"."notifications"."dedupKey" FROM "public"."notifications" WHERE ("public"."notifications"."userId" = $1 AND "public"."notifications"."groupId" = $2) ORDER BY "public"."notifications"."createdAt" DESC, "public"."notifications"."id" DESC LIMIT $3 OFFSET $4
```
```
Limit  (cost=15.48..15.49 rows=3 width=184) (actual time=0.039..0.041 rows=16.00 loops=1)
  Buffers: shared hit=18
  ->  Sort  (cost=15.48..15.49 rows=3 width=184) (actual time=0.039..0.040 rows=16.00 loops=1)
        Sort Key: "createdAt" DESC, id DESC
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=18
        ->  Bitmap Heap Scan on notifications  (cost=4.32..15.46 rows=3 width=184) (actual time=0.022..0.032 rows=16.00 loops=1)
              Recheck Cond: (("userId" = 'u7'::text) AND ("groupId" = 'g8'::text))
              Heap Blocks: exact=16
              Buffers: shared hit=18
              ->  Bitmap Index Scan on "notifications_userId_groupId_createdAt_idx"  (cost=0.00..4.32 rows=3 width=0) (actual time=0.013..0.013 rows=16.00 loops=1)
                    Index Cond: (("userId" = 'u7'::text) AND ("groupId" = 'g8'::text))
                    Index Searches: 1
                    Buffers: shared hit=2
Planning Time: 0.092 ms
Execution Time: 0.055 ms
```

## 5. Notifications : compteur de non lues

### Instruction 1
```sql
SELECT COUNT(*) FROM (SELECT "public"."notifications"."id" FROM "public"."notifications" WHERE ("public"."notifications"."userId" = $1 AND "public"."notifications"."luAt" IS NULL) OFFSET $2) AS "sub"
```
```
Aggregate  (cost=69.13..69.14 rows=1 width=8) (actual time=0.038..0.039 rows=1.00 loops=1)
  Buffers: shared hit=22
  ->  Bitmap Heap Scan on notifications  (cost=4.49..68.88 rows=20 width=32) (actual time=0.024..0.035 rows=20.00 loops=1)
        Recheck Cond: (("userId" = 'u7'::text) AND ("luAt" IS NULL))
        Heap Blocks: exact=20
        Buffers: shared hit=22
        ->  Bitmap Index Scan on "notifications_userId_luAt_createdAt_idx"  (cost=0.00..4.49 rows=20 width=0) (actual time=0.015..0.015 rows=20.00 loops=1)
              Index Cond: (("userId" = 'u7'::text) AND ("luAt" IS NULL))
              Index Searches: 1
              Buffers: shared hit=2
Planning Time: 0.079 ms
Execution Time: 0.051 ms
```

## 6. Notifications : tout marquer lu (ecriture)

### Instruction 1
```sql

        UPDATE "notifications" n SET "luAt" = ($1::timestamptz AT TIME ZONE 'UTC')
        WHERE n."userId" = $2 AND n."luAt" IS NULL
          AND EXISTS (SELECT 1 FROM "memberships" m WHERE m."userId" = n."userId" AND m."groupId" = n."groupId" AND m."status" = 'ACTIF')
          AND NOT EXISTS (
            SELECT 1 FROM "sanctions" sa
            WHERE sa."groupId" = n."groupId" AND sa."userId" = n."userId" AND sa."niveau" = 'SUSPENSION'
              AND sa."expireAt" > ($3::timestamptz AT TIME ZONE 'UTC'))
```
```
Update on notifications n  (cost=4.60..28.39 rows=0 width=0)
  ->  Nested Loop Anti Join  (cost=4.60..28.39 rows=1 width=26)
        Join Filter: (sa."groupId" = n."groupId")
        ->  Nested Loop  (cost=4.60..28.37 rows=1 width=19)
              ->  Bitmap Heap Scan on memberships m  (cost=4.32..15.73 rows=1 width=13)
                    Recheck Cond: ("userId" = 'u7'::text)
                    Filter: (status = 'ACTIF'::"MembershipStatus")
                    ->  Bitmap Index Scan on "memberships_userId_groupId_key"  (cost=0.00..4.31 rows=5 width=0)
                          Index Cond: ("userId" = 'u7'::text)
              ->  Index Scan using "notifications_userId_type_groupId_sujetId_luAt_idx" on notifications n  (cost=0.29..12.63 rows=1 width=13)
                    Index Cond: (("userId" = 'u7'::text) AND ("groupId" = m."groupId") AND ("luAt" IS NULL))
        ->  Seq Scan on sanctions sa  (cost=0.00..0.00 rows=1 width=70)
              Filter: (("expireAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) AND ("userId" = 'u7'::text) AND (niveau = 'SUSPENSION'::"SanctionNiveau"))
```

## 7. Agenda : evenements a venir

### Instruction 1
```sql
SELECT COUNT(*) FROM (SELECT "public"."events"."id" FROM "public"."events" WHERE ("public"."events"."groupId" = $1 AND "public"."events"."status" IN (CAST($2::text AS "public"."EventStatus"),CAST($3::text AS "public"."EventStatus")) AND ("public"."events"."endsAt" > $4 OR ("public"."events"."endsAt" IS NULL AND "public"."events"."startsAt" > $5))) OFFSET $6) AS "sub"
```
```
Aggregate  (cost=56.81..56.82 rows=1 width=8) (actual time=0.049..0.049 rows=1.00 loops=1)
  Buffers: shared hit=5
  ->  Bitmap Heap Scan on events  (cost=5.20..55.80 rows=81 width=32) (actual time=0.024..0.046 rows=81.00 loops=1)
        Recheck Cond: ("groupId" = 'g8'::text)
        Filter: ((("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) OR (("endsAt" IS NULL) AND ("startsAt" > '2026-10-25 13:30:35.606'::timestamp without time zone))) AND (status = ANY (ARRAY[('PUBLIE'::cstring)::"EventStatus", ('ANNULE'::cstring)::"EventStatus"])))
        Rows Removed by Filter: 39
        Heap Blocks: exact=3
        Buffers: shared hit=5
        ->  Bitmap Index Scan on "events_groupId_startsAt_idx"  (cost=0.00..5.18 rows=120 width=0) (actual time=0.010..0.010 rows=120.00 loops=1)
              Index Cond: ("groupId" = 'g8'::text)
              Index Searches: 1
              Buffers: shared hit=2
Planning:
  Buffers: shared hit=7
Planning Time: 0.101 ms
Execution Time: 0.059 ms
```

### Instruction 2
```sql
SELECT "public"."events"."id", "public"."events"."groupId", "public"."events"."projectId", "public"."events"."organizerUserId", "public"."events"."createdByUserId", "public"."events"."titre", "public"."events"."description", "public"."events"."categorie"::text, "public"."events"."startsAt", "public"."events"."endsAt", "public"."events"."lieu", "public"."events"."inscriptionActive", "public"."events"."placesMax", "public"."events"."repondreAvant", "public"."events"."listeAttenteActive", "public"."events"."visibiliteParticipants"::text, "public"."events"."status"::text, "public"."events"."motifRefus", "public"."events"."motifAnnulation", "public"."events"."annuleAt", "public"."events"."noticeRevision", "public"."events"."noticedRevision", "public"."events"."noticeKind"::text, "public"."events"."noticeDetail", "public"."events"."noticeClaimedAt", "public"."events"."contentRevision", "public ...
```
```
Limit  (cost=3.63..52.17 rows=20 width=495) (actual time=0.082..0.084 rows=20.00 loops=1)
  Buffers: shared hit=12
  ->  Incremental Sort  (cost=3.63..200.23 rows=81 width=495) (actual time=0.082..0.083 rows=20.00 loops=1)
        Sort Key: "startsAt", id
        Presorted Key: "startsAt"
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
        Buffers: shared hit=12
        ->  Index Scan using "events_groupId_startsAt_idx" on events  (cost=0.28..197.35 rows=81 width=495) (actual time=0.041..0.067 rows=21.00 loops=1)
              Index Cond: ("groupId" = 'g8'::text)
              Filter: ((("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) OR (("endsAt" IS NULL) AND ("startsAt" > '2026-10-25 13:30:35.606'::timestamp without time zone))) AND (status = ANY (ARRAY[('PUBLIE'::cstring)::"EventStatus", ('ANNULE'::cstring)::"EventStatus"])))
              Rows Removed by Filter: 39
              Index Searches: 1
              Buffers: shared hit=12
Planning:
  Buffers: shared hit=83
Planning Time: 0.176 ms
Execution Time: 0.111 ms
```

## 8. Agenda : evenements passes

### Instruction 1
```sql
SELECT COUNT(*) FROM (SELECT "public"."events"."id" FROM "public"."events" WHERE ("public"."events"."groupId" = $1 AND "public"."events"."status" IN (CAST($2::text AS "public"."EventStatus"),CAST($3::text AS "public"."EventStatus")) AND ("public"."events"."endsAt" <= $4 OR ("public"."events"."endsAt" IS NULL AND "public"."events"."startsAt" <= $5))) OFFSET $6) AS "sub"
```
```
Aggregate  (cost=56.28..56.29 rows=1 width=8) (actual time=0.046..0.047 rows=1.00 loops=1)
  Buffers: shared hit=5
  ->  Bitmap Heap Scan on events  (cost=5.19..55.79 rows=39 width=32) (actual time=0.021..0.044 rows=39.00 loops=1)
        Recheck Cond: ("groupId" = 'g8'::text)
        Filter: ((("endsAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone) OR (("endsAt" IS NULL) AND ("startsAt" <= '2026-10-25 13:30:35.606'::timestamp without time zone))) AND (status = ANY (ARRAY[('PUBLIE'::cstring)::"EventStatus", ('ANNULE'::cstring)::"EventStatus"])))
        Rows Removed by Filter: 81
        Heap Blocks: exact=3
        Buffers: shared hit=5
        ->  Bitmap Index Scan on "events_groupId_startsAt_idx"  (cost=0.00..5.18 rows=120 width=0) (actual time=0.012..0.012 rows=120.00 loops=1)
              Index Cond: ("groupId" = 'g8'::text)
              Index Searches: 1
              Buffers: shared hit=2
Planning:
  Buffers: shared hit=2
Planning Time: 0.101 ms
Execution Time: 0.060 ms
```

### Instruction 2
```sql
SELECT "public"."events"."id", "public"."events"."groupId", "public"."events"."projectId", "public"."events"."organizerUserId", "public"."events"."createdByUserId", "public"."events"."titre", "public"."events"."description", "public"."events"."categorie"::text, "public"."events"."startsAt", "public"."events"."endsAt", "public"."events"."lieu", "public"."events"."inscriptionActive", "public"."events"."placesMax", "public"."events"."repondreAvant", "public"."events"."listeAttenteActive", "public"."events"."visibiliteParticipants"::text, "public"."events"."status"::text, "public"."events"."motifRefus", "public"."events"."motifAnnulation", "public"."events"."annuleAt", "public"."events"."noticeRevision", "public"."events"."noticedRevision", "public"."events"."noticeKind"::text, "public"."events"."noticeDetail", "public"."events"."noticeClaimedAt", "public"."events"."contentRevision", "public ...
```
```
Limit  (cost=57.60..57.65 rows=20 width=495) (actual time=0.076..0.077 rows=20.00 loops=1)
  Buffers: shared hit=5
  ->  Sort  (cost=57.60..57.70 rows=39 width=495) (actual time=0.075..0.076 rows=20.00 loops=1)
        Sort Key: "startsAt" DESC, id DESC
        Sort Method: quicksort  Memory: 30kB
        Buffers: shared hit=5
        ->  Bitmap Heap Scan on events  (cost=5.19..56.57 rows=39 width=495) (actual time=0.022..0.060 rows=39.00 loops=1)
              Recheck Cond: ("groupId" = 'g8'::text)
              Filter: ((("endsAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone) OR (("endsAt" IS NULL) AND ("startsAt" <= '2026-10-25 13:30:35.606'::timestamp without time zone))) AND (status = ANY (ARRAY[('PUBLIE'::cstring)::"EventStatus", ('ANNULE'::cstring)::"EventStatus"])))
              Rows Removed by Filter: 81
              Heap Blocks: exact=3
              Buffers: shared hit=5
              ->  Bitmap Index Scan on "events_groupId_startsAt_idx"  (cost=0.00..5.18 rows=120 width=0) (actual time=0.011..0.011 rows=120.00 loops=1)
                    Index Cond: ("groupId" = 'g8'::text)
                    Index Searches: 1
                    Buffers: shared hit=2
Planning:
  Buffers: shared hit=2
Planning Time: 0.116 ms
Execution Time: 0.098 ms
```

## 9. Agenda : prochain evenement du groupe

### Instruction 1
```sql
SELECT "public"."events"."id", "public"."events"."groupId", "public"."events"."projectId", "public"."events"."organizerUserId", "public"."events"."createdByUserId", "public"."events"."titre", "public"."events"."description", "public"."events"."categorie"::text, "public"."events"."startsAt", "public"."events"."endsAt", "public"."events"."lieu", "public"."events"."inscriptionActive", "public"."events"."placesMax", "public"."events"."repondreAvant", "public"."events"."listeAttenteActive", "public"."events"."visibiliteParticipants"::text, "public"."events"."status"::text, "public"."events"."motifRefus", "public"."events"."motifAnnulation", "public"."events"."annuleAt", "public"."events"."noticeRevision", "public"."events"."noticedRevision", "public"."events"."noticeKind"::text, "public"."events"."noticeDetail", "public"."events"."noticeClaimedAt", "public"."events"."contentRevision", "public ...
```
```
Limit  (cost=3.62..6.04 rows=1 width=495) (actual time=0.021..0.021 rows=1.00 loops=1)
  Buffers: shared hit=4
  ->  Incremental Sort  (cost=3.62..199.63 rows=81 width=495) (actual time=0.020..0.021 rows=1.00 loops=1)
        Sort Key: "startsAt", id
        Presorted Key: "startsAt"
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 25kB  Peak Memory: 25kB
        Buffers: shared hit=4
        ->  Index Scan using "events_groupId_startsAt_idx" on events  (cost=0.28..196.75 rows=81 width=495) (actual time=0.016..0.017 rows=2.00 loops=1)
              Index Cond: ("groupId" = 'g8'::text)
              Filter: ((("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone) OR (("endsAt" IS NULL) AND ("startsAt" > '2026-10-25 13:30:35.606'::timestamp without time zone))) AND (status = ('PUBLIE'::cstring)::"EventStatus"))
              Rows Removed by Filter: 39
              Index Searches: 1
              Buffers: shared hit=4
Planning:
  Buffers: shared hit=2
Planning Time: 0.089 ms
Execution Time: 0.036 ms
```

## 10. Sondages : liste en cours

### Instruction 1
```sql
SELECT COUNT(*)::int AS "count" FROM "polls" WHERE "groupId" = $1 AND LEAST("endsAt", COALESCE("closedAt", "endsAt")) > ($2::timestamptz AT TIME ZONE 'UTC')
```
```
Aggregate  (cost=24.83..24.85 rows=1 width=4) (actual time=0.021..0.022 rows=1.00 loops=1)
  Buffers: shared hit=3
  ->  Bitmap Heap Scan on polls  (cost=4.73..24.78 rows=20 width=0) (actual time=0.017..0.019 rows=31.00 loops=1)
        Recheck Cond: ("groupId" = 'g8'::text)
        Filter: (LEAST("endsAt", COALESCE("closedAt", "endsAt")) > '2026-10-25 15:30:35.606'::timestamp without time zone)
        Rows Removed by Filter: 29
        Heap Blocks: exact=1
        Buffers: shared hit=3
        ->  Bitmap Index Scan on "polls_groupId_endsAt_idx"  (cost=0.00..4.73 rows=60 width=0) (actual time=0.007..0.007 rows=60.00 loops=1)
              Index Cond: ("groupId" = 'g8'::text)
              Index Searches: 1
              Buffers: shared hit=2
Planning:
  Buffers: shared hit=1
Planning Time: 0.071 ms
Execution Time: 0.042 ms
```

### Instruction 2
```sql
SELECT "id" FROM "polls" WHERE "groupId" = $1 AND LEAST("endsAt", COALESCE("closedAt", "endsAt")) > ($2::timestamptz AT TIME ZONE 'UTC') ORDER BY LEAST("endsAt", COALESCE("closedAt", "endsAt")) ASC, "id" ASC LIMIT $3 OFFSET $4
```
```
Limit  (cost=25.26..25.31 rows=20 width=14) (actual time=0.028..0.030 rows=20.00 loops=1)
  Buffers: shared hit=3
  ->  Sort  (cost=25.26..25.31 rows=20 width=14) (actual time=0.028..0.028 rows=20.00 loops=1)
        Sort Key: (LEAST("endsAt", COALESCE("closedAt", "endsAt"))), id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=3
        ->  Bitmap Heap Scan on polls  (cost=4.73..24.83 rows=20 width=14) (actual time=0.019..0.023 rows=31.00 loops=1)
              Recheck Cond: ("groupId" = 'g8'::text)
              Filter: (LEAST("endsAt", COALESCE("closedAt", "endsAt")) > '2026-10-25 15:30:35.606'::timestamp without time zone)
              Rows Removed by Filter: 29
              Heap Blocks: exact=1
              Buffers: shared hit=3
              ->  Bitmap Index Scan on "polls_groupId_endsAt_idx"  (cost=0.00..4.73 rows=60 width=0) (actual time=0.008..0.008 rows=60.00 loops=1)
                    Index Cond: ("groupId" = 'g8'::text)
                    Index Searches: 1
                    Buffers: shared hit=2
Planning:
  Buffers: shared hit=1
Planning Time: 0.076 ms
Execution Time: 0.042 ms
```

### Instruction 3
```sql
SELECT "public"."polls"."id", "public"."polls"."groupId", "public"."polls"."projectId", "public"."polls"."createdByUserId", "public"."polls"."question", "public"."polls"."format"::text, "public"."polls"."multiple", "public"."polls"."anonyme", "public"."polls"."resultatsApresReponse", "public"."polls"."endsAt", "public"."polls"."closedAt", "public"."polls"."closedByUserId", "public"."polls"."publishClaimedAt", "public"."polls"."publishNotifiedAt", "public"."polls"."reminderAt", "public"."polls"."reminderClaimedAt", "public"."polls"."reminderSentAt", "public"."polls"."resultsClaimedAt", "public"."polls"."resultsNotifiedAt", "public"."polls"."sealedAt", "public"."polls"."sealedMemberCount", "public"."polls"."anonMinRespondents", "public"."polls"."publishAttempts", "public"."polls"."reminderAttempts", "public"."polls"."resultsAttempts", "public"."polls"."debatSujetId", "public"."polls"."even ...
```
```
Bitmap Heap Scan on polls  (cost=13.05..33.39 rows=20 width=293) (actual time=0.026..0.031 rows=20.00 loops=1)
  Recheck Cond: (id = ANY ('{q8_30,q8_31,q8_32,q8_33,q8_34,q8_35,q8_36,q8_37,q8_38,q8_39,q8_40,q8_41,q8_42,q8_43,q8_44,q8_45,q8_46,q8_47,q8_48,q8_49}'::text[]))
  Heap Blocks: exact=1
  Buffers: shared hit=5
  ->  Bitmap Index Scan on polls_pkey  (cost=0.00..12.99 rows=20 width=0) (actual time=0.015..0.015 rows=20.00 loops=1)
        Index Cond: (id = ANY ('{q8_30,q8_31,q8_32,q8_33,q8_34,q8_35,q8_36,q8_37,q8_38,q8_39,q8_40,q8_41,q8_42,q8_43,q8_44,q8_45,q8_46,q8_47,q8_48,q8_49}'::text[]))
        Index Searches: 1
        Buffers: shared hit=2
Planning:
  Buffers: shared hit=67
Planning Time: 0.111 ms
Execution Time: 0.039 ms
```

## 11. Sondages : en cours d'un groupe

### Instruction 1
```sql

        SELECT "id" FROM "polls" WHERE "groupId" = $1 AND LEAST("endsAt", COALESCE("closedAt", "endsAt")) > ($2::timestamptz AT TIME ZONE 'UTC')
        ORDER BY "createdAt" DESC, "id" DESC LIMIT $3
```
```
Limit  (cost=25.21..25.26 rows=20 width=14) (actual time=0.024..0.025 rows=20.00 loops=1)
  Buffers: shared hit=3
  ->  Sort  (cost=25.21..25.26 rows=20 width=14) (actual time=0.023..0.024 rows=20.00 loops=1)
        Sort Key: "createdAt" DESC, id DESC
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=3
        ->  Bitmap Heap Scan on polls  (cost=4.73..24.78 rows=20 width=14) (actual time=0.015..0.019 rows=31.00 loops=1)
              Recheck Cond: ("groupId" = 'g8'::text)
              Filter: (LEAST("endsAt", COALESCE("closedAt", "endsAt")) > '2026-10-25 15:30:35.606'::timestamp without time zone)
              Rows Removed by Filter: 29
              Heap Blocks: exact=1
              Buffers: shared hit=3
              ->  Bitmap Index Scan on "polls_groupId_endsAt_idx"  (cost=0.00..4.73 rows=60 width=0) (actual time=0.006..0.006 rows=60.00 loops=1)
                    Index Cond: ("groupId" = 'g8'::text)
                    Index Searches: 1
                    Buffers: shared hit=2
Planning:
  Buffers: shared hit=1
Planning Time: 0.060 ms
Execution Time: 0.035 ms
```

### Instruction 2
```sql
SELECT "public"."polls"."id", "public"."polls"."groupId", "public"."polls"."projectId", "public"."polls"."createdByUserId", "public"."polls"."question", "public"."polls"."format"::text, "public"."polls"."multiple", "public"."polls"."anonyme", "public"."polls"."resultatsApresReponse", "public"."polls"."endsAt", "public"."polls"."closedAt", "public"."polls"."closedByUserId", "public"."polls"."publishClaimedAt", "public"."polls"."publishNotifiedAt", "public"."polls"."reminderAt", "public"."polls"."reminderClaimedAt", "public"."polls"."reminderSentAt", "public"."polls"."resultsClaimedAt", "public"."polls"."resultsNotifiedAt", "public"."polls"."sealedAt", "public"."polls"."sealedMemberCount", "public"."polls"."anonMinRespondents", "public"."polls"."publishAttempts", "public"."polls"."reminderAttempts", "public"."polls"."resultsAttempts", "public"."polls"."debatSujetId", "public"."polls"."even ...
```
```
Bitmap Heap Scan on polls  (cost=13.05..33.39 rows=20 width=293) (actual time=0.028..0.033 rows=20.00 loops=1)
  Recheck Cond: (id = ANY ('{q8_60,q8_59,q8_58,q8_57,q8_56,q8_55,q8_54,q8_53,q8_52,q8_51,q8_50,q8_49,q8_48,q8_47,q8_46,q8_45,q8_44,q8_43,q8_42,q8_41}'::text[]))
  Heap Blocks: exact=1
  Buffers: shared hit=3
  ->  Bitmap Index Scan on polls_pkey  (cost=0.00..12.99 rows=20 width=0) (actual time=0.022..0.022 rows=20.00 loops=1)
        Index Cond: (id = ANY ('{q8_60,q8_59,q8_58,q8_57,q8_56,q8_55,q8_54,q8_53,q8_52,q8_51,q8_50,q8_49,q8_48,q8_47,q8_46,q8_45,q8_44,q8_43,q8_42,q8_41}'::text[]))
        Index Searches: 1
        Buffers: shared hit=2
Planning:
  Buffers: shared hit=1
Planning Time: 0.064 ms
Execution Time: 0.042 ms
```

## 12. Annonces : liste

### Instruction 1
```sql
SELECT COUNT(*) FROM (SELECT "public"."announcements"."id" FROM "public"."announcements" WHERE ("public"."announcements"."groupId" = $1 AND "public"."announcements"."retireeAt" IS NULL AND "public"."announcements"."publishAt" <= $2 AND ("public"."announcements"."endsAt" IS NULL OR "public"."announcements"."endsAt" > $3)) OFFSET $4) AS "sub"
```
```
Aggregate  (cost=30.50..30.51 rows=1 width=8) (actual time=0.031..0.031 rows=1.00 loops=1)
  Buffers: shared hit=4
  ->  Bitmap Heap Scan on announcements  (cost=5.10..29.50 rows=80 width=32) (actual time=0.019..0.027 rows=80.00 loops=1)
        Recheck Cond: (("groupId" = 'g8'::text) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
        Filter: (("retireeAt" IS NULL) AND (("endsAt" IS NULL) OR ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)))
        Heap Blocks: exact=2
        Buffers: shared hit=4
        ->  Bitmap Index Scan on "announcements_groupId_publishAt_idx"  (cost=0.00..5.08 rows=80 width=0) (actual time=0.011..0.011 rows=80.00 loops=1)
              Index Cond: (("groupId" = 'g8'::text) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
              Index Searches: 1
              Buffers: shared hit=2
Planning Time: 0.065 ms
Execution Time: 0.042 ms
```

### Instruction 2
```sql
SELECT "public"."announcements"."id", "public"."announcements"."groupId", "public"."announcements"."projectId", "public"."announcements"."createdByUserId", "public"."announcements"."titre", "public"."announcements"."texte", "public"."announcements"."niveau"::text, "public"."announcements"."epingleeAt", "public"."announcements"."publishAt", "public"."announcements"."endsAt", "public"."announcements"."readConfirmationRequired", "public"."announcements"."retireeAt", "public"."announcements"."retireeParUserId", "public"."announcements"."notifiedAt", "public"."announcements"."notifyClaimedAt", "public"."announcements"."createdAt", "public"."announcements"."updatedAt" FROM "public"."announcements" WHERE ("public"."announcements"."groupId" = $1 AND "public"."announcements"."retireeAt" IS NULL AND "public"."announcements"."publishAt" <= $2 AND ("public"."announcements"."endsAt" IS NULL OR "publi ...
```
```
Limit  (cost=2.21..26.83 rows=20 width=177) (actual time=0.030..0.031 rows=20.00 loops=1)
  Buffers: shared hit=5
  ->  Incremental Sort  (cost=2.21..100.70 rows=80 width=177) (actual time=0.029..0.030 rows=20.00 loops=1)
        Sort Key: "publishAt" DESC, id DESC
        Presorted Key: "publishAt"
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
        Buffers: shared hit=5
        ->  Index Scan Backward using "announcements_groupId_publishAt_idx" on announcements  (cost=0.28..98.12 rows=80 width=177) (actual time=0.012..0.018 rows=21.00 loops=1)
              Index Cond: (("groupId" = 'g8'::text) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
              Filter: (("retireeAt" IS NULL) AND (("endsAt" IS NULL) OR ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)))
              Index Searches: 1
              Buffers: shared hit=5
Planning:
  Buffers: shared hit=21
Planning Time: 0.082 ms
Execution Time: 0.042 ms
```

## 13. Annonces : en cours d'un groupe

### Instruction 1
```sql
SELECT "public"."announcements"."id", "public"."announcements"."groupId", "public"."announcements"."projectId", "public"."announcements"."createdByUserId", "public"."announcements"."titre", "public"."announcements"."texte", "public"."announcements"."niveau"::text, "public"."announcements"."epingleeAt", "public"."announcements"."publishAt", "public"."announcements"."endsAt", "public"."announcements"."readConfirmationRequired", "public"."announcements"."retireeAt", "public"."announcements"."retireeParUserId", "public"."announcements"."notifiedAt", "public"."announcements"."notifyClaimedAt", "public"."announcements"."createdAt", "public"."announcements"."updatedAt" FROM "public"."announcements" WHERE ("public"."announcements"."groupId" = $1 AND "public"."announcements"."retireeAt" IS NULL AND "public"."announcements"."publishAt" <= $2 AND ("public"."announcements"."endsAt" IS NULL OR "publi ...
```
```
Limit  (cost=2.21..26.83 rows=20 width=177) (actual time=0.035..0.037 rows=20.00 loops=1)
  Buffers: shared hit=3
  ->  Incremental Sort  (cost=2.21..100.70 rows=80 width=177) (actual time=0.035..0.035 rows=20.00 loops=1)
        Sort Key: "publishAt" DESC, id DESC
        Presorted Key: "publishAt"
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
        Buffers: shared hit=3
        ->  Index Scan Backward using "announcements_groupId_publishAt_idx" on announcements  (cost=0.28..98.12 rows=80 width=177) (actual time=0.015..0.024 rows=21.00 loops=1)
              Index Cond: (("groupId" = 'g8'::text) AND ("publishAt" <= '2026-10-25 15:30:35.606'::timestamp without time zone))
              Filter: (("retireeAt" IS NULL) AND (("endsAt" IS NULL) OR ("endsAt" > '2026-10-25 15:30:35.606'::timestamp without time zone)))
              Index Searches: 1
              Buffers: shared hit=3
Planning Time: 0.063 ms
Execution Time: 0.057 ms
```

## 14. Projets d'un groupe

### Instruction 1
```sql
SELECT "public"."projects"."id", "public"."projects"."groupId", "public"."projects"."name", "public"."projects"."pourquoi", "public"."projects"."quoi", "public"."projects"."qui", "public"."projects"."quand", "public"."projects"."createdByUserId", "public"."projects"."status"::text, "public"."projects"."closedAt", "public"."projects"."closedByUserId", "public"."projects"."createdAt" FROM "public"."projects" WHERE "public"."projects"."groupId" = $1 ORDER BY "public"."projects"."createdAt" ASC OFFSET $2
```
```
Sort  (cost=2.31..2.32 rows=4 width=221) (actual time=0.015..0.015 rows=4.00 loops=1)
  Sort Key: "createdAt"
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=1
  ->  Seq Scan on projects  (cost=0.00..2.27 rows=4 width=221) (actual time=0.008..0.012 rows=4.00 loops=1)
        Filter: ("groupId" = 'g8'::text)
        Rows Removed by Filter: 96
        Buffers: shared hit=1
Planning:
  Buffers: shared hit=27
Planning Time: 0.068 ms
Execution Time: 0.022 ms
```

## 15. Sujets d'un projet

### Instruction 1
```sql
SELECT "public"."sujets"."id", "public"."sujets"."projectId", "public"."sujets"."groupId", "public"."sujets"."title", "public"."sujets"."description", "public"."sujets"."authorUserId", "public"."sujets"."status"::text, "public"."sujets"."voteInteretOuvertAt", "public"."sujets"."voteInteretDeadlineAt", "public"."sujets"."debatOuvertAt", "public"."sujets"."debatDeadlineAt", "public"."sujets"."refusMotif", "public"."sujets"."relectureDeadline", "public"."sujets"."voteFinalOuvertAt", "public"."sujets"."voteFinalDeadline", "public"."sujets"."voteFinalProlongeAt", "public"."sujets"."anonymatMode"::text, "public"."sujets"."sourcePollId", "public"."sujets"."createdAt" FROM "public"."sujets" WHERE "public"."sujets"."projectId" = $1 ORDER BY "public"."sujets"."createdAt" DESC OFFSET $2
```
```
Sort  (cost=20.53..20.57 rows=15 width=223) (actual time=0.034..0.034 rows=15.00 loops=1)
  Sort Key: "createdAt" DESC
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=12
  ->  Bitmap Heap Scan on sujets  (cost=4.39..20.24 rows=15 width=223) (actual time=0.019..0.029 rows=15.00 loops=1)
        Recheck Cond: ("projectId" = 'p8_1'::text)
        Heap Blocks: exact=2
        Buffers: shared hit=12
        ->  Bitmap Index Scan on "sujets_projectId_idx"  (cost=0.00..4.39 rows=15 width=0) (actual time=0.007..0.007 rows=15.00 loops=1)
              Index Cond: ("projectId" = 'p8_1'::text)
              Index Searches: 1
              Buffers: shared hit=2
Planning:
  Buffers: shared hit=36
Planning Time: 0.085 ms
Execution Time: 0.044 ms
```

### Instruction 2
```sql
SELECT "public"."projects"."id", "public"."projects"."closedAt" FROM "public"."projects" WHERE "public"."projects"."id" IN ($1) OFFSET $2
```
```
Seq Scan on projects  (cost=0.00..2.25 rows=1 width=13) (actual time=0.006..0.010 rows=1.00 loops=1)
  Filter: (id = 'p8_1'::text)
  Rows Removed by Filter: 99
  Buffers: shared hit=1
Planning Time: 0.030 ms
Execution Time: 0.014 ms
```


## Constats (régénéré après la tranche 14, corrections de l'évaluation 001)

- L'accueil lit désormais `vote_final_participations` (et non plus `votes_finaux`) : 14 instructions, constant que la personne ait 1 ou 20 groupes (tests « requêtes constantes »).
- Notifications paginées (`LIMIT/OFFSET`, tri `createdAt DESC, id DESC`) : l'index `notifications(userId, createdAt DESC, id DESC)` (migration `20261026110000`) permet de servir une page sans tri pour une personne qui a beaucoup de notifications ; sur ce jeu d'essai (≈ 83 notifications par personne) le planificateur peut encore préférer un parcours bitmap + tri, ce qui est correct à cette taille.
- « Tout lire » : une seule instruction `UPDATE`.
- Les `Seq Scan` restants portent sur des tables minuscules (groupes, projets, sanctions, responsables) ou vides du jeu d'essai.
