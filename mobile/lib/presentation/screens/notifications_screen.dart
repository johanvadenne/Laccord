import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../domain/failure.dart';
import '../../domain/models.dart';
import '../../domain/notification_grouping.dart';
import '../../domain/notification_link.dart';
import '../../domain/result.dart';
import '../notifications_controller.dart';
import '../providers.dart';
import '../widgets/async_result_view.dart';

/// Centre de notifications : groupé par jour, ouverture = lu + navigation.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  @override
  void initState() {
    super.initState();
    // À la (ré)ouverture, la liste gardée en mémoire peut être périmée :
    // rechargement silencieux (la liste actuelle reste visible). Si le
    // contrôleur vient d'être créé, son propre chargement initial suffit.
    final state = ref.read(notificationsProvider);
    if (state is! NotificationsLoading) {
      Future<void>.microtask(
        () => ref.read(notificationsProvider.notifier).load(silent: true),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    ref
      ..watch(realtimeSyncProvider)
      // Une hausse du compteur poussée par le flux rafraîchit la liste en silence.
      ..listen<int?>(unreadCountProvider, (previous, next) {
        if (previous != null && next != null && next > previous) {
          ref.read(notificationsProvider.notifier).load(silent: true);
        }
      });
    final state = ref.watch(notificationsProvider);
    final now = ref.watch(clockProvider)();
    final hasUnread = state is NotificationsLoaded && state.items.any((n) => n.isUnread);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          TextButton.icon(
            onPressed: hasUnread ? () => _markAll(context, ref) : null,
            icon: const Icon(Icons.done_all),
            label: const Text('Tout lire'),
          ),
        ],
      ),
      body: SafeArea(
        child: switch (state) {
          NotificationsLoading() => const LoadingIndicator(
              label: 'Chargement des notifications',
            ),
          NotificationsFailed(:final failure) => FailurePanel(
              failure: failure,
              onRetry: () => ref.read(notificationsProvider.notifier).load(),
            ),
          NotificationsLoaded(:final items) when items.isEmpty => const EmptyState(
              icon: Icons.notifications_none,
              title: 'Rien de nouveau',
              message: 'Vous êtes à jour. Les nouveautés de vos groupes apparaîtront ici.',
            ),
          NotificationsLoaded(:final items) => _NotificationList(
              groups: groupNotificationsByDay(items, now),
            ),
        },
      ),
    );
  }

  Future<void> _markAll(BuildContext context, WidgetRef ref) async {
    final clock = ref.read(clockProvider);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        scrollable: true,
        title: const Text('Tout marquer comme lu ?'),
        content: const Text(
          'Toutes vos notifications non lues seront marquées comme lues.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Annuler'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Tout lire'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    final result = await ref.read(notificationsProvider.notifier).markAllRead(clock());
    if (!context.mounted) return;
    if (result case Err(:final failure)) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(failure.userMessage)));
    }
  }
}

class _NotificationList extends ConsumerWidget {
  const _NotificationList({required this.groups});

  final List<NotificationDayGroup> groups;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return RefreshIndicator(
      onRefresh: () => ref.read(notificationsProvider.notifier).load(silent: true),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          for (final group in groups) ...[
            Semantics(
              header: true,
              child: Container(
                width: double.infinity,
                color: theme.colorScheme.primaryContainer,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                child: Text(
                  group.label,
                  style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
            ),
            for (final n in group.notifications) ...[
              NotificationTile(
                notification: n,
                onTap: () => _open(context, ref, n),
              ),
              const Divider(),
            ],
          ],
        ],
      ),
    );
  }

  Future<void> _open(BuildContext context, WidgetRef ref, AppNotification n) async {
    final failure = await ref.read(notificationsProvider.notifier).markRead(n);
    if (!context.mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    if (failure is UnauthenticatedFailure) return;
    if (failure is ForbiddenFailure || failure is NotFoundFailure) {
      // La notification n'existe plus pour nous : on ne navigue pas.
      messenger.showSnackBar(
        const SnackBar(content: Text("Cette notification n'est plus disponible.")),
      );
      return;
    }
    // Échec réseau ou serveur du marquage : la destination reste légitime, on
    // y va quand même, puis on prévient que le marquage n'a pas abouti.
    final target = parseLienUrl(n.lienUrl);
    Future<void>? navigation;
    if (target is HomeTarget) {
      context.go(target.location); // l'accueil remplace la pile
    } else if (target is! NotificationCenterTarget) {
      navigation = context.push<void>(target.location);
    }
    if (failure != null) {
      messenger.showSnackBar(SnackBar(content: Text(failure.userMessage)));
    }
    await navigation;
  }
}

/// Ligne de notification. Non lue = pastille pleine + texte « Non lue »
/// (jamais la couleur seule).
class NotificationTile extends StatelessWidget {
  const NotificationTile({super.key, required this.notification, required this.onTap});

  final AppNotification notification;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final n = notification;
    final unread = n.isUnread;
    final accent = theme.brightness == Brightness.dark
        ? LaccordColors.darkNovelty
        : LaccordColors.novelty;
    final parts = <String>[
      unread ? 'Non lue' : 'Lue',
      if (n.important) 'Important',
      n.titre,
      if (n.groupedCount > 1) '${n.groupedCount} événements',
      formatTime(n.createdAt),
    ];
    return Semantics(
      button: true,
      label: parts.join('. '),
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: kMinTarget + 16),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 6, right: 12),
                  child: Icon(
                    unread ? Icons.circle : Icons.circle_outlined,
                    size: 14,
                    color: unread ? accent : theme.colorScheme.outline,
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        n.titre,
                        style: theme.textTheme.bodyLarge?.copyWith(
                          fontWeight: unread ? FontWeight.w700 : FontWeight.w400,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 12,
                        runSpacing: 2,
                        children: [
                          Text(
                            unread ? 'Non lue' : 'Lue',
                            style: theme.textTheme.bodySmall?.copyWith(
                              fontWeight: unread ? FontWeight.w700 : FontWeight.w400,
                              color: unread ? accent : theme.colorScheme.onSurfaceVariant,
                            ),
                          ),
                          if (n.important)
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.priority_high,
                                  size: 14,
                                  color: theme.brightness == Brightness.dark
                                      ? const Color(0xFFFB923C)
                                      : LaccordColors.action,
                                ),
                                Text('Important', style: theme.textTheme.bodySmall),
                              ],
                            ),
                          if (n.groupedCount > 1)
                            Text(
                              '${n.groupedCount} événements',
                              style: theme.textTheme.bodySmall,
                            ),
                          Text(
                            formatTime(n.createdAt),
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
