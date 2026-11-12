import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/failure.dart';
import '../../domain/result.dart';
import 'wrapping_button.dart';

/// Affiche un `AsyncValue<Result<T>>` : chargement, échec typé (message
/// français + « Réessayer ») ou données. Jamais de trace brute.
class AsyncResultView<T> extends StatelessWidget {
  const AsyncResultView({
    super.key,
    required this.value,
    required this.onRetry,
    required this.builder,
    this.loadingLabel = 'Chargement en cours',
  });

  final AsyncValue<Result<T>> value;
  final VoidCallback onRetry;
  final Widget Function(BuildContext context, T data) builder;
  final String loadingLabel;

  @override
  Widget build(BuildContext context) {
    return value.when(
      loading: () => LoadingIndicator(label: loadingLabel),
      error: (_, _) => FailurePanel(
        failure: const ServerFailure(),
        onRetry: onRetry,
      ),
      data: (result) => switch (result) {
        Ok<T>(:final value) => builder(context, value),
        Err<T>(:final failure) => FailurePanel(failure: failure, onRetry: onRetry),
      },
    );
  }
}

class LoadingIndicator extends StatelessWidget {
  const LoadingIndicator({super.key, this.label = 'Chargement en cours'});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Semantics(
        label: label,
        liveRegion: true,
        child: const Padding(
          padding: EdgeInsets.all(24),
          child: CircularProgressIndicator(),
        ),
      ),
    );
  }
}

/// Message d'échec clair + action de nouvel essai.
class FailurePanel extends StatelessWidget {
  const FailurePanel({super.key, required this.failure, this.onRetry});

  final AppFailure failure;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ExcludeSemantics(
              child: Icon(Icons.error_outline, size: 40, color: theme.colorScheme.error),
            ),
            const SizedBox(height: 12),
            Semantics(
              liveRegion: true,
              child: Text(
                failure.userMessage,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge,
              ),
            ),
            if (onRetry != null && failure is! UnauthenticatedFailure) ...[
              const SizedBox(height: 16),
              WrappingButton.outlined(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Réessayer'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// État vide avec un peu de personnalité et une action facultative.
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.action,
  });

  final IconData icon;
  final String title;
  final String message;

  /// Action proposée sous le message (ex. « Rejoindre un groupe »).
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ExcludeSemantics(
              child: Icon(icon, size: 48, color: theme.colorScheme.primary),
            ),
            const SizedBox(height: 16),
            Text(
              title,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              message,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyLarge?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            if (action != null) ...[
              const SizedBox(height: 20),
              action!,
            ],
          ],
        ),
      ),
    );
  }
}

/// Une erreur transitoire (réseau, 5xx, 429) ne vide pas une page déjà
/// affichée : la page 403/404 seule disparaît (l'élément n'est plus
/// accessible).
bool clearsDisplayedContent(AppFailure failure) =>
    failure is NotFoundFailure || failure is ForbiddenFailure;

/// Bandeau « Actualisation impossible » au-dessus d'un contenu conservé, avec
/// « Réessayer ». Le contenu affiché reste celui de la dernière lecture réussie.
class RefreshFailureBanner extends StatelessWidget {
  const RefreshFailureBanner({super.key, required this.failure, required this.onRetry});

  final AppFailure failure;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: theme.colorScheme.errorContainer,
          border: Border.all(color: theme.colorScheme.error),
        ),
        child: Semantics(
          liveRegion: true,
          container: true,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Actualisation impossible',
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: theme.colorScheme.onErrorContainer,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '${failure.userMessage} Ce que vous voyez date de la dernière lecture réussie.',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onErrorContainer,
                ),
              ),
              const SizedBox(height: 8),
              WrappingButton.outlined(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Réessayer'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Barre fine pendant une actualisation : le contenu et sa position de
/// défilement sont conservés (pas de spinner plein écran).
class RefreshingBar extends StatelessWidget {
  const RefreshingBar({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Semantics(
        label: label,
        liveRegion: true,
        child: const LinearProgressIndicator(),
      ),
    );
  }
}
