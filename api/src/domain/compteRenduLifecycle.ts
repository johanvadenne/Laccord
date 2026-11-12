/**
 * Logique pure du cycle Relecture -> Vote final du compte rendu (spec.md
 * §Règles précises, R-800 à R-843).
 *
 * Sans Prisma ni horloge système, comme `sujetLifecycle.ts` et
 * `choixLifecycle.ts` — testée unitairement avec des dates injectées.
 */
import type {
  ArgumentOrientation,
  CompteRenduContenu,
  CompteRenduSection,
  CompteRenduSectionKey,
  PointAccordStatut,
  ProblemeStatus,
  QuestionStatus,
  ChoixStatus,
} from "./types";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** R-40/R-250 (reprise) : relecture par défaut, 48h après la clôture du débat. */
export const RELECTURE_DEFAULT_DURATION_MS = 48 * HOUR_MS;

/** Vote final par défaut, 7 jours après l'approbation et la publication. */
export const VOTE_FINAL_DEFAULT_DURATION_MS = 7 * DAY_MS;

export function computeRelectureDeadline(closedAt: Date): Date {
  return new Date(closedAt.getTime() + RELECTURE_DEFAULT_DURATION_MS);
}

export function computeVoteFinalDeadline(approvedAt: Date): Date {
  return new Date(approvedAt.getTime() + VOTE_FINAL_DEFAULT_DURATION_MS);
}

/**
 * R-92 distingue deux garanties qui se recouvrent largement mais pas
 * entièrement : les **faits verrouillés** (résultats, chiffres, points
 * d'accord, réponses et solutions retenues) et les **sections protégées**
 * (résultats, participation, désaccords, positions minoritaires). Un retrait
 * ne doit jamais pouvoir s'appliquer à l'une ou l'autre catégorie — toutes
 * deux décrivent un fait déjà établi (résultat d'un vote, une mesure de
 * dissensus, ou une réponse/solution/option déjà retenue par le groupe)
 * plutôt qu'un récit qu'un administrateur pourrait nuancer. `choixTranches`
 * (options retenues sur les choix à faire) relève de la même logique que les
 * réponses/solutions retenues bien que R-92 ne la nomme pas explicitement.
 */
export const PROTECTED_SECTION_KEYS: readonly CompteRenduSectionKey[] = [
  "voteInteret",
  "participation",
  "pointsDesaccord",
  "positionsMinoritaires",
  "pointsAccord",
  "questionsReponses",
  "problemesSolutions",
  "choixTranches",
];

export function isProtectedSection(sectionKey: CompteRenduSectionKey): boolean {
  return PROTECTED_SECTION_KEYS.includes(sectionKey);
}

// ---------------------------------------------------------------------------
// Génération du contenu à la clôture du débat (R-800/801) : une fonction pure
// qui ne fait que mettre en forme des données déjà calculées ailleurs
// (balance Pour/Contre, points d'accord, issues des Questions/Problèmes/Choix)
// — aucun nouveau seuil, aucune nouvelle règle de décision ici.
// ---------------------------------------------------------------------------

export interface CompteRenduArgumentInput {
  id: string;
  text: string | null;
  authorUserId: string;
  dAccordCount: number;
  pasDAccordCount: number;
}

export interface CompteRenduPointAccordInput {
  argumentId: string;
  argumentOrientation: ArgumentOrientation;
  argumentText: string;
  statut: PointAccordStatut;
  pour: { dAccord: number; pasDAccord: number };
  contre: { dAccord: number; pasDAccord: number };
}

export interface CompteRenduQuestionInput {
  id: string;
  title: string;
  status: QuestionStatus;
  retainedResponseText: string | null;
  closureComment: string | null;
}

export interface CompteRenduProblemeInput {
  id: string;
  title: string;
  status: ProblemeStatus;
  retainedSolutionTitle: string | null;
  closureComment: string | null;
}

export interface CompteRenduChoixInput {
  id: string;
  title: string;
  status: ChoixStatus;
  retainedOptionLabel: string | null;
}

export interface BuildCompteRenduInput {
  sujetTitle: string;
  sujetDescription: string;
  voteInteret: { participantCount: number; breakdown: { oui: number; non: number } | null } | null;
  avisBreakdown: { pour: number; contre: number; sansAvis: number } | null;
  participantsCount: number;
  pointsAccord: CompteRenduPointAccordInput[];
  argumentsPour: CompteRenduArgumentInput[];
  argumentsContre: CompteRenduArgumentInput[];
  questions: CompteRenduQuestionInput[];
  problemes: CompteRenduProblemeInput[];
  choix: CompteRenduChoixInput[];
}

const MAX_POINTS_DESACCORD_SHOWN = 5;

/**
 * Seuil de rapport minorité/majorité en deçà duquel un argument ne mérite pas
 * le terme « désaccord » dans le compte rendu. La spec ne précise pas cette
 * règle (voir feedback-001.md, Bug majeur #1 : des arguments n'ayant reçu
 * AUCUNE réaction contradictoire — par ex. 1 D'accord / 0 Pas d'accord — se
 * retrouvaient listés comme des "désaccords"), donc le choix est documenté
 * explicitement ici plutôt que laissé implicite dans le filtre :
 * - Un désaccord suppose d'abord une contradiction réelle : au moins une
 *   réaction de CHAQUE type (≥1 D'accord ET ≥1 Pas d'accord). Un argument qui
 *   n'a reçu aucune réaction d'un des deux types n'a pas été contesté, il n'a
 *   simplement pas (encore) suscité l'autre type de réaction.
 * - Au-delà de cette présence minimale, le type minoritaire doit représenter
 *   au moins un tiers du type majoritaire (ratio ≥ 1/3) pour écarter les
 *   arguments quasi unanimes (ex. 10 D'accord / 1 Pas d'accord : un avis
 *   dissident isolé, pas un clivage). 1/3 est délibérément plus permissif que
 *   le seuil de consensus à 60 % utilisé pour les points d'accord
 *   (`POINT_ACCORD_RATIO` dans pointAccordLifecycle.ts) : il s'agit ici
 *   seulement d'exclure les cas les plus extrêmes, pas d'exiger un équilibre
 *   parfait 50/50 pour qualifier un point de « désaccord ».
 */
export const POINTS_DESACCORD_MIN_MINORITY_RATIO = 1 / 3;

/** Vrai si l'argument a reçu des réactions des deux types, avec une répartition
 * suffisamment équilibrée pour mériter le terme « désaccord » (voir le seuil
 * documenté ci-dessus). */
function hasGenuineDisagreement(a: CompteRenduArgumentInput): boolean {
  const { dAccordCount, pasDAccordCount } = a;
  if (dAccordCount < 1 || pasDAccordCount < 1) return false;
  const minority = Math.min(dAccordCount, pasDAccordCount);
  const majority = Math.max(dAccordCount, pasDAccordCount);
  return minority / majority >= POINTS_DESACCORD_MIN_MINORITY_RATIO;
}

function argumentLigne(a: CompteRenduArgumentInput) {
  return {
    cle: a.id,
    texte: `« ${a.text ?? ""} » — ${a.dAccordCount} d'accord, ${a.pasDAccordCount} pas d'accord.`,
    meta: { authorUserId: a.authorUserId, dAccordCount: a.dAccordCount, pasDAccordCount: a.pasDAccordCount },
  };
}

export function buildCompteRenduContenu(input: BuildCompteRenduInput): CompteRenduContenu {
  const {
    sujetTitle,
    sujetDescription,
    voteInteret,
    avisBreakdown,
    participantsCount,
    pointsAccord,
    argumentsPour,
    argumentsContre,
    questions,
    problemes,
    choix,
  } = input;

  const pointsAccordValidesCount = pointsAccord.filter((p) => p.statut === "VALIDE").length;
  const questionsTraitees = questions.filter((q) => q.status !== "OUVERTE").length;
  const problemesResolus = problemes.filter((p) => p.status !== "OUVERT").length;
  const choixTranches = choix.filter((c) => c.status === "OPTION_RETENUE").length;

  const enBref = [
    `Sujet : ${sujetTitle}.`,
    `${argumentsPour.length} raison(s) pour, ${argumentsContre.length} raison(s) contre, ${pointsAccordValidesCount} point(s) d'accord validé(s).`,
    `${questionsTraitees}/${questions.length} question(s) traitée(s), ${problemesResolus}/${problemes.length} problème(s) résolu(s), ${choixTranches}/${choix.length} choix tranché(s). ${participantsCount} participant(s) au débat.`,
  ];

  const leSujet: CompteRenduSection = {
    titre: "Le sujet",
    lignes: [{ cle: "description", texte: sujetDescription }],
  };

  const voteInteretSection: CompteRenduSection = {
    titre: "Résultat du vote d'intérêt",
    lignes: voteInteret?.breakdown
      ? [
          {
            cle: "resultat",
            texte: `${voteInteret.breakdown.oui} Oui, ${voteInteret.breakdown.non} Non (${voteInteret.participantCount} votant(s)).`,
          },
        ]
      : [{ cle: "resultat", texte: "Le débat a été ouvert directement, sans vote d'intérêt préalable." }],
  };

  const participationSection: CompteRenduSection = {
    titre: "Participation",
    lignes: [
      { cle: "participants", texte: `${participantsCount} participant(s) distinct(s) au débat.` },
      {
        cle: "avis",
        texte: avisBreakdown
          ? `Avis général : ${avisBreakdown.pour} Pour, ${avisBreakdown.contre} Contre, ${avisBreakdown.sansAvis} Sans avis.`
          : "Aucun avis général n'a été donné pendant le débat.",
      },
    ],
  };

  const pointsAccordSection: CompteRenduSection = {
    titre: "Points d'accord",
    lignes: pointsAccord.map((p) => ({
      cle: p.argumentId,
      texte: `« ${p.argumentText} » — ${p.statut === "VALIDE" ? "Validé" : "En cours"} (Pour : ${p.pour.dAccord} d'accord/${p.pour.pasDAccord} pas d'accord ; Contre : ${p.contre.dAccord} d'accord/${p.contre.pasDAccord} pas d'accord).`,
      meta: { argumentOrientation: p.argumentOrientation, statut: p.statut },
    })),
  };

  const argumentsPourSection: CompteRenduSection = { titre: "Raisons d'être pour", lignes: argumentsPour.map(argumentLigne) };
  const argumentsContreSection: CompteRenduSection = { titre: "Raisons d'être contre", lignes: argumentsContre.map(argumentLigne) };

  // Points de désaccord (protégé) : raisons ayant suscité une contradiction
  // réelle (réactions des deux types, dans un rapport suffisamment équilibré
  // — voir `hasGenuineDisagreement` ci-dessus) et n'ayant pas atteint le seuil
  // de point d'accord. Un argument qui n'a reçu AUCUNE réaction d'un des deux
  // types n'est pas un désaccord : il n'a simplement pas (encore) suscité
  // l'autre type de réaction (feedback-001.md, Bug majeur #1).
  const pointAccordArgumentIds = new Set(pointsAccord.map((p) => p.argumentId));
  const disagreementCandidates = [...argumentsPour, ...argumentsContre]
    .filter((a) => !pointAccordArgumentIds.has(a.id) && hasGenuineDisagreement(a))
    .sort((a, b) => b.dAccordCount + b.pasDAccordCount - (a.dAccordCount + a.pasDAccordCount))
    .slice(0, MAX_POINTS_DESACCORD_SHOWN);
  const pointsDesaccordSection: CompteRenduSection = {
    titre: "Points de désaccord",
    lignes:
      disagreementCandidates.length > 0
        ? disagreementCandidates.map(argumentLigne)
        : [{ cle: "aucun", texte: "Aucun point de désaccord marqué n'a émergé du débat." }],
  };

  // Positions minoritaires (protégé) : le plus petit des deux camps Pour/Contre parmi les avis exprimés.
  let positionsMinoritairesLignes;
  if (avisBreakdown && avisBreakdown.pour + avisBreakdown.contre > 0) {
    const total = avisBreakdown.pour + avisBreakdown.contre;
    const minoritaire = avisBreakdown.pour <= avisBreakdown.contre ? "POUR" : "CONTRE";
    const minoritaireCount = minoritaire === "POUR" ? avisBreakdown.pour : avisBreakdown.contre;
    const pct = Math.round((minoritaireCount / total) * 100);
    positionsMinoritairesLignes =
      avisBreakdown.pour === avisBreakdown.contre
        ? [{ cle: "minorite", texte: "Les avis Pour et Contre exprimés sont à égalité : aucune position minoritaire ne se dégage." }]
        : [{ cle: "minorite", texte: `La position minoritaire (${minoritaire === "POUR" ? "Pour" : "Contre"}) représente ${pct} % des avis exprimés.` }];
  } else {
    positionsMinoritairesLignes = [{ cle: "minorite", texte: "Pas assez d'avis exprimés pour dégager une position minoritaire." }];
  }
  const positionsMinoritairesSection: CompteRenduSection = { titre: "Positions minoritaires", lignes: positionsMinoritairesLignes };

  const questionsReponsesSection: CompteRenduSection = {
    titre: "Questions et réponses",
    lignes: questions.map((q) => ({
      cle: q.id,
      texte:
        q.status === "REPONDUE"
          ? `« ${q.title} » — Réponse retenue : ${q.retainedResponseText ?? "(réponse introuvable)"}`
          : q.status === "SANS_REPONSE"
            ? `« ${q.title} » — Restée sans réponse retenue.${q.closureComment ? ` ${q.closureComment}` : ""}`
            : `« ${q.title} » — Encore ouverte au moment de la clôture du débat.`,
    })),
  };

  const problemesSolutionsSection: CompteRenduSection = {
    titre: "Problèmes et solutions",
    lignes: problemes.map((p) => ({
      cle: p.id,
      texte:
        p.status === "RESOLU"
          ? `« ${p.title} » — Solution retenue : ${p.retainedSolutionTitle ?? "(solution introuvable)"}`
          : p.status === "NON_RESOLU"
            ? `« ${p.title} » — Resté non résolu.${p.closureComment ? ` ${p.closureComment}` : ""}`
            : `« ${p.title} » — Encore ouvert au moment de la clôture du débat.`,
    })),
  };

  const choixTranchesSection: CompteRenduSection = {
    titre: "Choix à faire tranchés",
    lignes: choix.map((c) => ({
      cle: c.id,
      texte:
        c.status === "OPTION_RETENUE"
          ? `« ${c.title} » — Option retenue : ${c.retainedOptionLabel ?? "(option introuvable)"}`
          : c.status === "NON_DETERMINE"
            ? `« ${c.title} » — Vote clos sans option déterminée (égalité).`
            : `« ${c.title} » — Encore en discussion ou en vote au moment de la clôture du débat.`,
    })),
  };

  const propositionVoteSection: CompteRenduSection = {
    titre: "Ce qui sera soumis au vote final",
    lignes: [{ cle: "proposition", texte: `${sujetTitle} — ${sujetDescription}` }],
  };

  return {
    enBref,
    sections: {
      leSujet,
      voteInteret: voteInteretSection,
      participation: participationSection,
      pointsAccord: pointsAccordSection,
      argumentsPour: argumentsPourSection,
      argumentsContre: argumentsContreSection,
      pointsDesaccord: pointsDesaccordSection,
      positionsMinoritaires: positionsMinoritairesSection,
      questionsReponses: questionsReponsesSection,
      problemesSolutions: problemesSolutionsSection,
      choixTranches: choixTranchesSection,
      propositionVote: propositionVoteSection,
    },
    resultatVote: null,
  };
}

/**
 * R-830/831 : applique un retrait à `contenuActuel` — marque la ligne comme
 * retirée plutôt que de la supprimer du tableau (la mention « Retiré »
 * reste visible et lisible comme texte, revue a11y). Pure : ne vérifie pas
 * ici si la section est protégée (fait par le service, avant d'appeler ceci).
 */
export function applyRetraitToContenu(contenu: CompteRenduContenu, sectionCle: CompteRenduSectionKey, ligneCle: string): CompteRenduContenu {
  const section = contenu.sections[sectionCle];
  const lignes = section.lignes.map((l) =>
    l.cle === ligneCle ? { ...l, texte: `[Retiré] ${l.texte}`, meta: { ...l.meta, retire: true } } : l,
  );
  return { ...contenu, sections: { ...contenu.sections, [sectionCle]: { ...section, lignes } } };
}
