import 'dart:async';

import 'package:flutter/foundation.dart' show kDebugMode, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/config.dart';
import 'core/theme.dart';
import 'presentation/config_error_app.dart';
import 'presentation/external_actions.dart' show cleanupStaleIcsFolders;
import 'presentation/providers.dart';
import 'presentation/router.dart';
import 'presentation/widgets/resync_on_resume.dart';

void main() {
  final unsupported = unsupportedPlatformError(web: kIsWeb);
  if (unsupported != null) {
    runApp(ConfigErrorApp(message: unsupported));
    return;
  }
  const release = !kDebugMode;
  final baseUrl = resolveApiBaseUrl(kApiBaseUrl, release: release);
  final error = apiBaseUrlError(baseUrl, release: release);
  if (error != null) {
    // Configuration invalide (ex. release sans https) : aucun appel réseau.
    runApp(ConfigErrorApp(message: error));
    return;
  }
  // Un fichier .ics oublié (mobile : nettoyage différé) ne reste pas dans le
  // dossier temporaire au-delà d'une heure.
  unawaited(cleanupStaleIcsFolders());
  runApp(
    ProviderScope(

      overrides: [apiBaseUrlProvider.overrideWithValue(baseUrl)],
      child: const LaccordApp(),
    ),
  );
}

class LaccordApp extends ConsumerWidget {
  const LaccordApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: 'Laccord',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      locale: const Locale('fr'),
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      supportedLocales: const [Locale('fr')],
      routerConfig: ref.watch(routerProvider),
      builder: (context, child) => ResyncOnResume(child: child!),
    );
  }
}
