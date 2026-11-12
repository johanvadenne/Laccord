import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/access_models.dart';
import '../../domain/sujet_status.dart';
import '../debate/debate_providers.dart';
import '../debate/debate_widgets.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/nav_tile.dart';
import '../widgets/wrapping_button.dart';

/// Sujets d'un projet.
class ProjectScreen extends ConsumerWidget {
  const ProjectScreen({super.key, required this.projectId});

  final String projectId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sujets = ref.watch(sujetsProvider(projectId));
    final project = ref.watch(projectProvider(projectId)).asData?.value;
    final loaded = project?.fold(ok: (p) => p, err: (_) => null);
    final title = loaded?.name ?? 'Sujets';
    final membership = loaded == null ? null : membershipIn(ref, loaded.groupId);
    final closed = loaded?.closed ?? false;
    final canPropose = loaded != null && (membership?.isActive ?? false) && !closed;
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: const [BellButton()]),
      body: SafeArea(
        child: AsyncResultView(
          value: sujets,
          loadingLabel: 'Chargement des sujets',
          onRetry: () => ref.invalidate(sujetsProvider(projectId)),
          builder: (context, data) {
            return ListView(
              children: [
                if (closed)
                  const Padding(
                    padding: EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: NoticeBox(icon: Icons.lock_outline, live: true, text: projectClosedMessage),
                  ),
                if (canPropose)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: WrappingButton.filled(
                        onPressed: () => context.push(
                          '/projets/${Uri.encodeComponent(projectId)}/sujet-nouveau',
                        ),
                        icon: const Icon(Icons.add),
                        label: const Text('Proposer un sujet'),
                      ),
                    ),
                  ),
                if (data.isEmpty)
                  const SizedBox(
                    height: 280,
                    child: EmptyState(
                      icon: Icons.forum_outlined,
                      title: 'Aucun sujet',
                      message: "Aucun sujet n'a encore été proposé dans ce projet.",
                    ),
                  )
                else
                  for (final s in data) ...[
                    NavTile(
                      title: s.title,
                      subtitle: sujetStageInfo(s.status).label,
                      onTap: () => context.push('/sujets/${Uri.encodeComponent(s.id)}'),
                    ),
                    const Divider(),
                  ],
              ],
            );
          },
        ),
      ),
    );
  }
}
