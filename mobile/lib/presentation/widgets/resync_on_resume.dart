import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers.dart';

/// Relit compteur et notifications quand l'application revient au premier
/// plan (le flux SSE a pu être suspendu par le système sans que rien ne soit
/// rejoué à la reprise).
class ResyncOnResume extends ConsumerStatefulWidget {
  const ResyncOnResume({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<ResyncOnResume> createState() => _ResyncOnResumeState();
}

class _ResyncOnResumeState extends ConsumerState<ResyncOnResume>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Retour au premier plan = retour sur l'écran : l'ordre de l'accueil
      // reçu entre-temps est enfin appliqué (R-222).
      if (ref.exists(homeProvider)) {
        ref.read(homeProvider.notifier).applyKnownOrder();
      }
      // L'heure a pu changer de jour pendant l'absence.
      ref.read(clockTickProvider.notifier).tick();
      ref.read(resyncProvider)();

    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
