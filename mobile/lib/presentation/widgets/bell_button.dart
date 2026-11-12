import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../domain/notification_grouping.dart';
import '../providers.dart';

/// Cloche avec compteur. Libellé accessible = valeur réelle
/// (« 150 notifications non lues ») ; le badge visuel est plafonné à « 99+ ».
/// Aucune région vivante ici : les annonces passent par l'`Announcer`
/// temporisé, sans déplacer le focus.
class BellButton extends ConsumerWidget {
  const BellButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(unreadCountProvider);
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final badgeColor = dark ? LaccordColors.darkNovelty : LaccordColors.novelty;
    final badgeText = dark ? LaccordColors.darkBackground : Colors.white;
    final label = unreadCountLabel(count);
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: () => context.push('/notifications'),
      child: InkResponse(
        onTap: () => context.push('/notifications'),
        radius: 28,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: kMinTarget, minHeight: kMinTarget),
          child: Stack(
            alignment: Alignment.center,
            clipBehavior: Clip.none,
            children: [
              const Icon(Icons.notifications_outlined, size: 28),
              if (count != null && count > 0)
                Positioned(
                  top: 4,
                  right: 0,
                  child: Container(
                    constraints: const BoxConstraints(minWidth: 22, minHeight: 22),
                    padding: const EdgeInsets.symmetric(horizontal: 5),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: badgeColor,
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: Text(
                      unreadBadgeText(count),
                      style: TextStyle(
                        color: badgeText,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        height: 1.1,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
