import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/failure.dart';
import '../../domain/home_models.dart';

import '../home_controller.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';
import '../widgets/bell_button.dart';
import '../widgets/home_group_tile.dart';
import '../widgets/home_widgets.dart';
import '../widgets/wrapping_button.dart';

String roleLabel(String role) => switch (role) {
      'ADMINISTRATEUR' => 'Administrateur',
      'MODERATEUR' => 'Modérateur',
      'MEMBRE' => 'Membre',
      _ => role,
    };

/// Accueil : groupes de l'utilisateur (une seule lecture agrégée), indicateurs
/// d'actions et de nouveautés, mise à jour en direct (flux SSE).
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> with RouteAware {
  RouteObserver<ModalRoute<void>>? _observer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final route = ModalRoute.of(context);
    final observer = ref.read(routeObserverProvider);
    if (route != null && _observer != observer) {
      _observer?.unsubscribe(this);
      _observer = observer..subscribe(this, route);
    }
  }

  @override
  void dispose() {
    _observer?.unsubscribe(this);
    super.dispose();
  }

  /// Retour sur l'écran : l'ordre reçu en direct est enfin appliqué (R-222).
  @override
  void didPopNext() {
    ref.read(homeProvider.notifier).applyPendingOrder();
  }

  @override
  Widget build(BuildContext context) {
    // Maintient le flux SSE ouvert tant que l'accueil est affiché.
    ref.watch(realtimeSyncProvider);
    final state = ref.watch(homeProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mes groupes'),
        actions: [
          const BellButton(),
          IconButton(
            tooltip: 'Se déconnecter',
            icon: const Icon(Icons.logout),
            onPressed: () => _confirmLogout(context),
          ),
        ],
      ),
      body: SafeArea(child: _body(context, state)),
    );
  }

  Widget _body(BuildContext context, HomeState state) {
    final controller = ref.read(homeProvider.notifier);
    final items = state.items;
    if (items == null) {
      if (state.loading) return const HomeSkeleton();
      return FailurePanel(
        failure: state.failure ?? const ServerFailure(),
        onRetry: () => controller.load(),
      );
    }
    if (items.isEmpty) {
      return RefreshIndicator(
        onRefresh: _refresh,
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: EmptyState(
                icon: Icons.groups_outlined,
                title: "Aucun groupe pour l'instant",
                message:
                    "Vous ne faites partie d'aucun groupe. Collez le lien ou le code d'invitation reçu pour demander à en rejoindre un.",
                action: WrappingButton.filled(
                  onPressed: () => _open('/rejoindre'),
                  icon: const Icon(Icons.group_add_outlined),
                  label: const Text('Rejoindre un groupe'),
                ),
              ),
            ),
          ),
        ),
      );
    }
    final pinnedCount = state.pinnedCount;
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        itemCount: items.length + 1,
        separatorBuilder: (_, _) => const Divider(),
        itemBuilder: (context, index) {
          if (index == items.length) return _footer(context);
          final g = items[index];
          return HomeGroupTile(
            key: ValueKey(g.groupId),
            group: g,
            pinnedCount: pinnedCount,
            busy: state.busyIds.contains(g.groupId),
            onOpen: () => _open('/groupes/${Uri.encodeComponent(g.groupId)}'),
            onAction: (action) => _onAction(g, action),
            onAcknowledge: () => _report(controller.acknowledgeRefusal(g)),
          );
        },
      ),
    );
  }

  Widget _footer(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Wrap(
        spacing: 12,
        runSpacing: 12,
        children: [
          WrappingButton.outlined(
            onPressed: () => _open('/rejoindre'),
            icon: const Icon(Icons.group_add_outlined),
            label: const Text('Rejoindre un groupe'),
          ),
          WrappingButton.outlined(
            onPressed: () => _open('/preferences-notifications'),
            icon: const Icon(Icons.tune),
            label: const Text('Préférences de notification'),
          ),
        ],
      ),
    );
  }

  Future<void> _refresh() async {
    final failure = await ref.read(homeProvider.notifier).load();
    await ref.read(unreadCountProvider.notifier).refresh();
    if (failure != null && mounted) _showFailure(failure);
  }

  Future<void> _open(String location) async {
    await context.push<void>(location);
  }

  Future<void> _onAction(HomeGroup g, GroupMenuAction action) async {
    final controller = ref.read(homeProvider.notifier);
    switch (action) {
      case GroupMenuAction.markRead:
        await _report(controller.markRead(g));
      case GroupMenuAction.pin:
        await _report(controller.pin(g));
      case GroupMenuAction.unpin:
        await _report(controller.unpin(g));
      case GroupMenuAction.moveUp:
        await _report(controller.move(g, up: true));
      case GroupMenuAction.moveDown:
        await _report(controller.move(g, up: false));
      case GroupMenuAction.notificationSettings:
        await _open('/preferences-notifications');
      case GroupMenuAction.cancelRequest:
        final confirmed = await _confirm(
          title: "Annuler la demande d'adhésion ?",
          message:
              'Votre demande pour rejoindre « ${g.name} » sera retirée. Vous pourrez en refaire une avec une nouvelle invitation.',
          confirmLabel: 'Annuler ma demande',
          cancelLabel: 'Garder ma demande',
        );
        if (confirmed) await _report(controller.cancelRequest(g));
    }
  }

  Future<void> _report(Future<HomeActionResult> action) async {
    final failure = (await action).failure;
    if (failure != null && mounted) _showFailure(failure);
  }

  void _showFailure(AppFailure failure) {
    if (failure is UnauthenticatedFailure) return; // retour connexion en cours
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(failure.userMessage)));
  }

  Future<bool> _confirm({
    required String title,
    required String message,
    required String confirmLabel,
    required String cancelLabel,
  }) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(cancelLabel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(confirmLabel),
          ),
        ],
      ),
    );
    return result == true;
  }

  Future<void> _confirmLogout(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: const Text('Se déconnecter ?'),
        content: const Text(
          'Vous devrez saisir un nouveau code reçu par e-mail pour revenir.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Annuler'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Se déconnecter'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await ref.read(sessionProvider.notifier).logout();
    }
  }
}
