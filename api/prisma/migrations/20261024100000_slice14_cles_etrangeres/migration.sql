-- Tranche 14 : clés étrangères vers users(id) pour les colonnes *UserId qui n'en avaient pas, et index manquants.
-- Politique ON DELETE (voir doc/integrite-referentielle.md) :
--   CASCADE  : données dérivées d'une personne (réactions, intérêts, soutiens, suivis, avis, votes, inscriptions) ;
--   RESTRICT : historique et contenus signés (auteurs, modération, projets, tâches, journal) ;
--   SET NULL : actions de modération ou de clôture nullables (masqué par, clos par, traité par...).
-- Les contraintes sont posées NOT VALID : elles s'appliquent immédiatement à toute nouvelle ligne, sans lire les lignes
-- existantes ni bloquer les écritures. La migration suivante les VALIDE si (et seulement si) aucun orphelin n'existe.
-- Additive : aucune donnée n'est modifiée ni supprimée. Retour arrière : DROP CONSTRAINT / DROP INDEX (voir le document).

-- CreateIndex
CREATE INDEX "argument_reactions_userId_idx" ON "argument_reactions"("userId");

-- CreateIndex
CREATE INDEX "argument_replies_authorUserId_idx" ON "argument_replies"("authorUserId");

-- CreateIndex
CREATE INDEX "arguments_authorUserId_idx" ON "arguments"("authorUserId");

-- CreateIndex
CREATE INDEX "arguments_masqueByUserId_idx" ON "arguments"("masqueByUserId");

-- CreateIndex
CREATE INDEX "choix_authorUserId_idx" ON "choix"("authorUserId");

-- CreateIndex
CREATE INDEX "choix_masqueByUserId_idx" ON "choix"("masqueByUserId");

-- CreateIndex
CREATE INDEX "choix_ai_reactions_userId_idx" ON "choix_ai_reactions"("userId");

-- CreateIndex
CREATE INDEX "choix_avantages_inconvenients_authorUserId_idx" ON "choix_avantages_inconvenients"("authorUserId");

-- CreateIndex
CREATE INDEX "choix_avis_rapide_userId_idx" ON "choix_avis_rapide"("userId");

-- CreateIndex
CREATE INDEX "choix_votes_userId_idx" ON "choix_votes"("userId");

-- CreateIndex
CREATE INDEX "compte_rendu_notes_authorUserId_idx" ON "compte_rendu_notes"("authorUserId");

-- CreateIndex
CREATE INDEX "compte_rendu_retraits_retireByUserId_idx" ON "compte_rendu_retraits"("retireByUserId");

-- CreateIndex
CREATE INDEX "compte_rendu_signalements_authorUserId_idx" ON "compte_rendu_signalements"("authorUserId");

-- CreateIndex
CREATE INDEX "compte_rendu_signalements_repondByUserId_idx" ON "compte_rendu_signalements"("repondByUserId");

-- CreateIndex
CREATE INDEX "comptes_rendus_approuveByUserId_idx" ON "comptes_rendus"("approuveByUserId");

-- CreateIndex
CREATE INDEX "group_notification_preferences_groupId_idx" ON "group_notification_preferences"("groupId");

-- CreateIndex
CREATE INDEX "moderation_journal_entries_authorUserId_idx" ON "moderation_journal_entries"("authorUserId");

-- CreateIndex
CREATE INDEX "notifications_sujetId_idx" ON "notifications"("sujetId");

-- CreateIndex
CREATE INDEX "points_accord_validatedByUserId_idx" ON "points_accord"("validatedByUserId");

-- CreateIndex
CREATE INDEX "probleme_avis_userId_idx" ON "probleme_avis"("userId");

-- CreateIndex
CREATE INDEX "problemes_authorUserId_idx" ON "problemes"("authorUserId");

-- CreateIndex
CREATE INDEX "problemes_closedByUserId_idx" ON "problemes"("closedByUserId");

-- CreateIndex
CREATE INDEX "problemes_masqueByUserId_idx" ON "problemes"("masqueByUserId");

-- CreateIndex
CREATE INDEX "projects_closedByUserId_idx" ON "projects"("closedByUserId");

-- CreateIndex
CREATE INDEX "projects_createdByUserId_idx" ON "projects"("createdByUserId");

-- CreateIndex
CREATE INDEX "question_interests_userId_idx" ON "question_interests"("userId");

-- CreateIndex
CREATE INDEX "question_response_supports_userId_idx" ON "question_response_supports"("userId");

-- CreateIndex
CREATE INDEX "question_responses_authorUserId_idx" ON "question_responses"("authorUserId");

-- CreateIndex
CREATE INDEX "questions_authorUserId_idx" ON "questions"("authorUserId");

-- CreateIndex
CREATE INDEX "questions_closedByUserId_idx" ON "questions"("closedByUserId");

-- CreateIndex
CREATE INDEX "questions_masqueByUserId_idx" ON "questions"("masqueByUserId");

-- CreateIndex
CREATE INDEX "responsables_proposedByUserId_idx" ON "responsables"("proposedByUserId");

-- CreateIndex
CREATE INDEX "sanctions_appliedByUserId_idx" ON "sanctions"("appliedByUserId");

-- CreateIndex
CREATE INDEX "sanctions_contestationExamineByUserId_idx" ON "sanctions"("contestationExamineByUserId");

-- CreateIndex
CREATE INDEX "signalements_identiteReveleeByUserId_idx" ON "signalements"("identiteReveleeByUserId");

-- CreateIndex
CREATE INDEX "signalements_reporterUserId_idx" ON "signalements"("reporterUserId");

-- CreateIndex
CREATE INDEX "signalements_traiteByUserId_idx" ON "signalements"("traiteByUserId");

-- CreateIndex
CREATE INDEX "solution_replies_authorUserId_idx" ON "solution_replies"("authorUserId");

-- CreateIndex
CREATE INDEX "solution_supports_userId_idx" ON "solution_supports"("userId");

-- CreateIndex
CREATE INDEX "solutions_authorUserId_idx" ON "solutions"("authorUserId");

-- CreateIndex
CREATE INDEX "sujet_avis_userId_idx" ON "sujet_avis"("userId");

-- CreateIndex
CREATE INDEX "sujet_pseudonymes_userId_idx" ON "sujet_pseudonymes"("userId");

-- CreateIndex
CREATE INDEX "sujet_suivis_userId_idx" ON "sujet_suivis"("userId");

-- CreateIndex
CREATE INDEX "sujets_authorUserId_idx" ON "sujets"("authorUserId");

-- CreateIndex
CREATE INDEX "tache_aides_userId_idx" ON "tache_aides"("userId");

-- CreateIndex
CREATE INDEX "tache_benevoles_inscriptions_userId_idx" ON "tache_benevoles_inscriptions"("userId");

-- CreateIndex
CREATE INDEX "tache_nouvelles_authorUserId_idx" ON "tache_nouvelles"("authorUserId");

-- CreateIndex
CREATE INDEX "tache_responsables_userId_idx" ON "tache_responsables"("userId");

-- CreateIndex
CREATE INDEX "taches_createdByUserId_idx" ON "taches"("createdByUserId");

-- CreateIndex
CREATE INDEX "votes_interet_userId_idx" ON "votes_interet"("userId");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sujets" ADD CONSTRAINT "sujets_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sujet_avis" ADD CONSTRAINT "sujet_avis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "votes_interet" ADD CONSTRAINT "votes_interet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "arguments" ADD CONSTRAINT "arguments_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "arguments" ADD CONSTRAINT "arguments_masqueByUserId_fkey" FOREIGN KEY ("masqueByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "argument_reactions" ADD CONSTRAINT "argument_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "argument_replies" ADD CONSTRAINT "argument_replies_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_masqueByUserId_fkey" FOREIGN KEY ("masqueByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "question_interests" ADD CONSTRAINT "question_interests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "question_responses" ADD CONSTRAINT "question_responses_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "question_response_supports" ADD CONSTRAINT "question_response_supports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sujet_suivis" ADD CONSTRAINT "sujet_suivis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "problemes" ADD CONSTRAINT "problemes_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "problemes" ADD CONSTRAINT "problemes_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "problemes" ADD CONSTRAINT "problemes_masqueByUserId_fkey" FOREIGN KEY ("masqueByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "probleme_avis" ADD CONSTRAINT "probleme_avis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "solutions" ADD CONSTRAINT "solutions_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "solution_supports" ADD CONSTRAINT "solution_supports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "solution_replies" ADD CONSTRAINT "solution_replies_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "choix" ADD CONSTRAINT "choix_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "choix" ADD CONSTRAINT "choix_masqueByUserId_fkey" FOREIGN KEY ("masqueByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "choix_avantages_inconvenients" ADD CONSTRAINT "choix_avantages_inconvenients_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "choix_ai_reactions" ADD CONSTRAINT "choix_ai_reactions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "choix_avis_rapide" ADD CONSTRAINT "choix_avis_rapide_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "choix_votes" ADD CONSTRAINT "choix_votes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "points_accord" ADD CONSTRAINT "points_accord_validatedByUserId_fkey" FOREIGN KEY ("validatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "comptes_rendus" ADD CONSTRAINT "comptes_rendus_approuveByUserId_fkey" FOREIGN KEY ("approuveByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "compte_rendu_notes" ADD CONSTRAINT "compte_rendu_notes_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "compte_rendu_retraits" ADD CONSTRAINT "compte_rendu_retraits_retireByUserId_fkey" FOREIGN KEY ("retireByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "compte_rendu_signalements" ADD CONSTRAINT "compte_rendu_signalements_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "compte_rendu_signalements" ADD CONSTRAINT "compte_rendu_signalements_repondByUserId_fkey" FOREIGN KEY ("repondByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "responsables" ADD CONSTRAINT "responsables_proposedByUserId_fkey" FOREIGN KEY ("proposedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "responsables" ADD CONSTRAINT "responsables_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "tache_responsables" ADD CONSTRAINT "tache_responsables_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "tache_aides" ADD CONSTRAINT "tache_aides_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "tache_benevoles_inscriptions" ADD CONSTRAINT "tache_benevoles_inscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "tache_nouvelles" ADD CONSTRAINT "tache_nouvelles_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sujet_pseudonymes" ADD CONSTRAINT "sujet_pseudonymes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_identiteReveleeByUserId_fkey" FOREIGN KEY ("identiteReveleeByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_traiteByUserId_fkey" FOREIGN KEY ("traiteByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sanctions" ADD CONSTRAINT "sanctions_appliedByUserId_fkey" FOREIGN KEY ("appliedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sanctions" ADD CONSTRAINT "sanctions_contestationExamineByUserId_fkey" FOREIGN KEY ("contestationExamineByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "sanctions" ADD CONSTRAINT "sanctions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "moderation_journal_entries" ADD CONSTRAINT "moderation_journal_entries_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

