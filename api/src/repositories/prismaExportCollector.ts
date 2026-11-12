import type { PrismaClient } from "@prisma/client";
import type { ExportCollector } from "../domain/dataExportService";

/** Borne par table : l'export reste de taille raisonnable meme pour un compte tres actif (VPS 2 Go). */
const LIMIT = 20_000;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * Rassemble LES DONNEES DE LA PERSONNE (R-1330), rien d'autre :
 *  - jamais un vote ni un avis (vote d'interet, vote de choix, vote final, avis sur un sujet ou un probleme, avis rapides) : R-1331, les votes secrets
 *    ne sont pas relies a l'identite. Les REACTIONS publiques (« d'accord / pas d'accord » sur un argument) et les soutiens ne sont pas des votes : elles
 *    figurent dans l'export (type et date seulement, jamais la contribution d'autrui) ;
 *  - les sanctions recues figurent avec leur motif (la personne l'a deja recu et le voit dans « Mes sanctions ») mais JAMAIS l'identite de qui les a prononcees ;
 *  - jamais les reponses d'un sondage ANONYME (ni meme la participation), ni un bulletin, ni une enveloppe ;
 *  - jamais le nom, l'adresse ou un identifiant d'une autre personne (les contenus sont donnes sans auteur ni destinataire) ;
 *  - jamais un jeton, une empreinte de session ou de code.
 */
export function createPrismaExportCollector(prisma: PrismaClient): ExportCollector {
  return {
    async collect(userId) {
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true, createdAt: true } });
      if (!user) return null;
      const take = LIMIT + 1; // une ligne de plus que la borne : permet de DIRE qu'une rubrique est tronquee

      const [memberships, sessions, devices, notifPref, groupNotifPref, displayPref] = await Promise.all([
        prisma.membership.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, take, select: { role: true, status: true, displayName: true, createdAt: true, group: { select: { name: true } } } }),
        prisma.session.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 200, select: { device: true, createdAt: true, lastSeenAt: true, expiresAt: true, revokedAt: true } }),
        prisma.knownDevice.findMany({ where: { userId }, orderBy: { firstSeenAt: "asc" }, take: 200, select: { label: true, firstSeenAt: true, lastSeenAt: true } }),
        prisma.notificationPreference.findUnique({ where: { userId }, select: { canalEmail: true } }),
        prisma.groupNotificationPreference.findMany({ where: { userId }, take, select: { mode: true, group: { select: { name: true } } } }),
        prisma.userPreference.findUnique({ where: { userId }, select: { theme: true, palette: true, bullesNouveautes: true, bullesActions: true } }),
      ]);

      const [sujets, args, argReplies, questions, questionResponses, problemes, solutions, solutionReplies, choix, avantages, notes, nouvelles] = await Promise.all([
        prisma.sujet.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { title: true, description: true, createdAt: true } }),
        prisma.argument.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { orientation: true, text: true, detail: true, estAnonyme: true, withdrawnAt: true, createdAt: true } }),
        prisma.argumentReply.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { text: true, createdAt: true } }),
        prisma.question.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { title: true, detail: true, estAnonyme: true, createdAt: true } }),
        prisma.questionResponse.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { text: true, createdAt: true } }),
        prisma.probleme.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { title: true, detail: true, estAnonyme: true, createdAt: true } }),
        prisma.solution.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { title: true, detail: true, createdAt: true } }),
        prisma.solutionReply.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { text: true, createdAt: true } }),
        prisma.choix.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { title: true, detail: true, estAnonyme: true, createdAt: true } }),
        prisma.choixAvantageInconvenient.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { type: true, text: true, createdAt: true } }),
        prisma.compteRenduNote.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { type: true, text: true, createdAt: true } }),
        prisma.tacheNouvelle.findMany({ where: { authorUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { texte: true, createdAt: true } }),
      ]);

      const [announcements, eventsOrganized, eventResponses, polls, pollAnswers] = await Promise.all([
        prisma.announcement.findMany({ where: { createdByUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { titre: true, texte: true, niveau: true, publishAt: true, createdAt: true, group: { select: { name: true } } } }),
        prisma.event.findMany({ where: { OR: [{ organizerUserId: userId }, { createdByUserId: userId }] }, take, orderBy: { createdAt: "asc" }, select: { titre: true, description: true, categorie: true, startsAt: true, endsAt: true, lieu: true, status: true, createdAt: true, group: { select: { name: true } } } }),
        prisma.eventResponse.findMany({ where: { userId }, take, orderBy: { respondedAt: "asc" }, select: { reponse: true, personnes: true, respondedAt: true, event: { select: { titre: true, startsAt: true } } } }),
        prisma.poll.findMany({ where: { createdByUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { question: true, format: true, anonyme: true, endsAt: true, createdAt: true, group: { select: { name: true } } } }),
        // Reponses des sondages NOMINATIFS seulement (jamais un sondage anonyme).
        prisma.pollAnswer.findMany({ where: { userId, poll: { anonyme: false } }, take, orderBy: { id: "asc" }, select: { value: true, poll: { select: { question: true } }, option: { select: { label: true, startsAt: true } } } }),
      ]);

      const [sanctions, reportsMade, tacheResp, tacheAides, responsables, pins, reactions, supportsQ, supportsS] = await Promise.all([
        prisma.sanction.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { niveau: true, motif: true, dureeJours: true, expireAt: true, createdAt: true, contestationStatut: true, contestationCommentaire: true, contestationReponse: true, group: { select: { name: true } } } }),
        prisma.signalement.findMany({ where: { reporterUserId: userId }, take, orderBy: { createdAt: "asc" }, select: { contentType: true, motif: true, commentaire: true, statut: true, createdAt: true, group: { select: { name: true } } } }),
        prisma.tacheResponsable.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { estCoResponsable: true, createdAt: true, tache: { select: { titre: true } } } }),
        prisma.tacheAide.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { statut: true, createdAt: true, tache: { select: { titre: true } } } }),
        prisma.responsable.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { statut: true, createdAt: true, sujet: { select: { title: true } } } }),
        prisma.groupPin.findMany({ where: { userId }, take, orderBy: { position: "asc" }, select: { position: true, createdAt: true, group: { select: { name: true } } } }),
        prisma.argumentReaction.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { type: true, camp: true, createdAt: true } }),
        prisma.questionResponseSupport.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
        prisma.solutionSupport.findMany({ where: { userId }, take, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      ]);

      const bundle = {
        profil: { nom: user.name, adresseEmail: user.email, compteCreeLe: user.createdAt.toISOString() },
        connexion: { methode: "adresse e-mail et code à usage unique", appareilsConnus: devices.map((d) => ({ appareil: d.label, vuPourLaPremiereFoisLe: iso(d.firstSeenAt), derniereActivite: iso(d.lastSeenAt) })) },
        journalDesConnexions: sessions.map((s) => ({ appareil: s.device, ouverteLe: iso(s.createdAt), derniereActivite: iso(s.lastSeenAt), expireLe: iso(s.expiresAt), fermeeLe: iso(s.revokedAt) })),
        groupes: memberships.map((m) => ({ groupe: m.group.name, role: m.role, statut: m.status, nomDansLeGroupe: m.displayName, adhesionLe: iso(m.createdAt) })),
        preferences: {
          affichage: displayPref ?? { theme: "AUTO", palette: "DEFAUT", bullesNouveautes: true, bullesActions: true },
          notificationsEmail: { general: notifPref?.canalEmail ?? "IMPORTANTES", parGroupe: groupNotifPref.map((g) => ({ groupe: g.group.name, mode: g.mode })) },
        },
        contributions: {
          sujetsProposes: sujets.map((s) => ({ titre: s.title, description: s.description, le: iso(s.createdAt) })),
          arguments: args.map((a) => ({ orientation: a.orientation, texte: a.text, detail: a.detail, anonyme: a.estAnonyme, retireLe: iso(a.withdrawnAt), le: iso(a.createdAt) })),
          reponsesAuxArguments: argReplies.map((r) => ({ texte: r.text, le: iso(r.createdAt) })),
          questions: questions.map((q) => ({ titre: q.title, detail: q.detail, anonyme: q.estAnonyme, le: iso(q.createdAt) })),
          reponsesAuxQuestions: questionResponses.map((r) => ({ texte: r.text, le: iso(r.createdAt) })),
          problemes: problemes.map((p) => ({ titre: p.title, detail: p.detail, anonyme: p.estAnonyme, le: iso(p.createdAt) })),
          solutions: solutions.map((s) => ({ titre: s.title, detail: s.detail, le: iso(s.createdAt) })),
          reponsesAuxSolutions: solutionReplies.map((r) => ({ texte: r.text, le: iso(r.createdAt) })),
          choix: choix.map((c) => ({ titre: c.title, detail: c.detail, anonyme: c.estAnonyme, le: iso(c.createdAt) })),
          avantagesEtInconvenients: avantages.map((a) => ({ type: a.type, texte: a.text, le: iso(a.createdAt) })),
          notesDeCompteRendu: notes.map((n) => ({ type: n.type, texte: n.text, le: iso(n.createdAt) })),
          nouvellesDeTaches: nouvelles.map((n) => ({ texte: n.texte, le: iso(n.createdAt) })),
        },
        annonces: announcements.map((a) => ({ groupe: a.group.name, titre: a.titre, texte: a.texte, niveau: a.niveau, publieeLe: iso(a.publishAt) })),
        evenementsOrganises: eventsOrganized.map((e) => ({ groupe: e.group.name, titre: e.titre, description: e.description, categorie: e.categorie, debut: iso(e.startsAt), fin: iso(e.endsAt), lieu: e.lieu, statut: e.status })),
        inscriptionsAuxEvenements: eventResponses.map((r) => ({ evenement: r.event.titre, debut: iso(r.event.startsAt), reponse: r.reponse, personnes: r.personnes, repondueLe: iso(r.respondedAt) })),
        sondagesCrees: polls.map((p) => ({ groupe: p.group.name, question: p.question, format: p.format, anonyme: p.anonyme, finLe: iso(p.endsAt) })),
        reponsesAuxSondagesNominatifs: pollAnswers.map((a) => ({ sondage: a.poll.question, option: a.option.label ?? iso(a.option.startsAt), valeur: a.value })),
        sanctionsRecues: sanctions.map((x) => ({ groupe: x.group.name, niveau: x.niveau, motif: x.motif, dureeJours: x.dureeJours, finLe: iso(x.expireAt), prononceeLe: iso(x.createdAt), contestation: x.contestationStatut, commentaireDeContestation: x.contestationCommentaire, reponseALaContestation: x.contestationReponse })),
        signalementsEmis: reportsMade.map((x) => ({ groupe: x.group.name, typeDeContenu: x.contentType, motif: x.motif, commentaire: x.commentaire, statut: x.statut, le: iso(x.createdAt) })),
        responsabilitesEtAides: {
          taches: tacheResp.map((x) => ({ tache: x.tache.titre, coResponsable: x.estCoResponsable, depuisLe: iso(x.createdAt) })),
          aides: tacheAides.map((x) => ({ tache: x.tache.titre, statut: x.statut, le: iso(x.createdAt) })),
          designationsDeSujet: responsables.map((x) => ({ sujet: x.sujet.title, statut: x.statut, le: iso(x.createdAt) })),
        },
        groupesEpingles: pins.map((x) => ({ groupe: x.group.name, position: x.position, depuisLe: iso(x.createdAt) })),
        reactions: {
          surDesArguments: reactions.map((x) => ({ type: x.type, camp: x.camp, le: iso(x.createdAt) })),
          soutiensAuxReponses: supportsQ.map((x) => ({ le: iso(x.createdAt) })),
          soutiensAuxSolutions: supportsS.map((x) => ({ le: iso(x.createdAt) })),
        },
      };
      return capBundle(bundle);
    },
  };
}

/**
 * Applique la borne (20 000 lignes) par rubrique et DIT quelles rubriques sont tronquees (« rubriquesTronquees ») : la copie n'est jamais
 * silencieusement incomplete. Parcourt les rubriques de premier et de second niveau.
 */
export function capBundle<T extends Record<string, unknown>>(bundle: T, limit = LIMIT): T & { rubriquesTronquees: string[]; limiteParRubrique: number } {
  const truncated: string[] = [];
  const cap = (value: unknown, path: string): unknown => {
    if (Array.isArray(value)) {
      if (value.length > limit) {
        truncated.push(path);
        return value.slice(0, limit);
      }
      return value;
    }
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, cap(v, path ? `${path}.${k}` : k)]));
    }
    return value;
  };
  const capped = cap(bundle, "") as T;
  return { ...capped, rubriquesTronquees: truncated, limiteParRubrique: limit };
}
