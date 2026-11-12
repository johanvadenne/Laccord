/// Blocs de la page d'un sujet selon son étape (hors débat).
library;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../domain/models.dart';
import 'debate_widgets.dart';
import 'interest_sections.dart';
import 'sujet_page_state.dart';

/// Mention commune : ce qui se fait sur le web.
const String onWebOnly =
    "Le suivi des tâches et des responsables se fait depuis l'application web.";

String _sujetPath(Sujet s, String tail) => '/sujets/${Uri.encodeComponent(s.id)}/$tail';

class StageSection extends StatelessWidget {
  const StageSection({super.key, required this.sujetId, required this.data, required this.sectionKey});

  final String sujetId;
  final SujetData data;

  /// Clé d'ancrage de la section « Réalisation » (lien profond).
  final GlobalKey sectionKey;

  @override
  Widget build(BuildContext context) {
    final s = data.sujet;
    final access = data.access;
    switch (s.status) {
      case 'EN_ATTENTE_VALIDATION':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Proposition en attente de validation'),
            if (access.isAuthor)
              const Text('Votre proposition est en attente de validation. Vous serez informé(e) de la décision.'),
            if (!access.canSeePending)
              const NoticeBox(
                text: "Cette proposition n'est visible que par son auteur, les administrateurs et les modérateurs.",
              ),
          ],
        );
      case 'PROPOSE':
        return const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SectionTitle('Sujet proposé'),
            Text("Ce sujet a été validé. Il n'est pas encore en débat."),
            HintText("Seul un administrateur peut ouvrir le vote d'intérêt ou le débat."),
          ],
        );
      case 'VOTE_INTERET':
        return InterestSection(sujetId: sujetId, data: data);
      case 'PAS_RETENU':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Sujet pas retenu'),
            const Text(
              "Le vote d'intérêt n'a pas atteint le seuil nécessaire (10 % de participation "
              'et majorité de Oui). Ce sujet pourra être reproposé plus tard.',
            ),
            InterestResult(interest: data.interest),
          ],
        );
      case 'REFUSE':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Proposition refusée'),
            if (s.refusMotif != null) Text('Motif : ${s.refusMotif}'),
          ],
        );
      case 'RELECTURE':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Relecture du compte rendu'),
            const Text('Le compte rendu du débat a été généré et est en cours de relecture.'),
            LinkRow(
              label: 'Consulter le compte rendu',
              onTap: () => context.push(_sujetPath(s, 'compte-rendu')),
            ),
          ],
        );
      case 'VOTE_FINAL':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Vote final en cours'),
            const Text('Le compte rendu a été approuvé et publié. Vous pouvez voter dès maintenant.'),
            LinkRow(
              label: 'Consulter le compte rendu approuvé',
              onTap: () => context.push(_sujetPath(s, 'compte-rendu')),
            ),
            LinkRow(
              label: access.canVoteFinal ? 'Voter / consulter la participation' : 'Consulter la participation',
              onTap: () => context.push(_sujetPath(s, 'vote-final')),
            ),
          ],
        );
      case 'VALIDE':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Sujet validé'),
            const Text('Ce sujet a été validé par le vote final. Place à la réalisation !'),
            LinkRow(
              label: 'Consulter le résultat du vote final',
              onTap: () => context.push(_sujetPath(s, 'vote-final')),
            ),
            KeyedSubtree(key: sectionKey, child: const HintText(onWebOnly)),
          ],
        );
      case 'REFUSE_AU_VOTE':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionTitle('Refusé au vote'),
            const Text("Ce sujet n'a pas été validé par le vote final."),
            LinkRow(
              label: 'Consulter le résultat du vote final',
              onTap: () => context.push(_sujetPath(s, 'vote-final')),
            ),
          ],
        );
      case 'REALISATION':
      case 'TERMINE':
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            KeyedSubtree(
              key: sectionKey,
              child: SectionTitle(s.status == 'TERMINE' ? 'Sujet terminé' : 'Réalisation en cours'),
            ),
            const Text(onWebOnly),
            LinkRow(
              label: 'Revoir le résultat du vote final',
              onTap: () => context.push(_sujetPath(s, 'vote-final')),
            ),
            LinkRow(
              label: 'Revoir le compte rendu',
              onTap: () => context.push(_sujetPath(s, 'compte-rendu')),
            ),
          ],
        );
      default:
        return const NoticeBox(
          text: "Ce statut n'est pas connu de cette version de l'application. "
              "Consultez ce sujet sur l'application web.",
        );
    }
  }
}
