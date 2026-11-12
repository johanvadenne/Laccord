import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../domain/debate_models.dart';
import 'debate/argument_form_screen.dart';
import 'debate/choix_screens.dart';
import 'debate/probleme_screens.dart';
import 'debate/proposal_screens.dart';
import 'debate/question_screens.dart';
import 'debate/review_screens.dart';
import 'debate/sujet_screen.dart';
import 'debate/vote_final_screen.dart';
import 'providers.dart';
import 'screens/announcement_screens.dart';
import 'screens/browse_screens.dart';
import 'screens/event_screens.dart';
import 'screens/group_screens.dart';
import 'screens/home_screen.dart';
import 'screens/join_group_screen.dart';
import 'screens/login_screen.dart';
import 'screens/notifications_screen.dart';
import 'screens/poll_screens.dart';
import 'screens/preferences_screen.dart';
import 'screens/profile_screen.dart';
import 'session_controller.dart';

const _publicLogin = '/connexion';
const _profile = '/profil';
const _splash = '/demarrage';

/// Redirection selon l'état de session (testable seule).
String? redirectForSession(SessionStatus status, String location) {
  switch (status) {
    case SessionStatus.unknown:
      return location == _splash ? null : _splash;
    case SessionStatus.unauthenticated:
      return location == _publicLogin ? null : _publicLogin;
    case SessionStatus.needsProfile:
      return location == _profile ? null : _profile;
    case SessionStatus.authenticated:
      if (location == _publicLogin || location == _profile || location == _splash) {
        return '/';
      }
      return null;
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  ref
    ..listen<SessionStatus>(
      sessionProvider.select((s) => s.status),
      (_, _) => refresh.value++,
    )
    ..onDispose(refresh.dispose);

  final router = GoRouter(
    initialLocation: '/',
    refreshListenable: refresh,
    observers: [ref.watch(routeObserverProvider)],
    redirect: (context, state) => redirectForSession(
      ref.read(sessionProvider).status,
      state.uri.path,
    ),
    routes: [
      GoRoute(path: _splash, builder: (_, _) => const _Splash()),
      GoRoute(path: _publicLogin, builder: (_, _) => const LoginScreen()),
      GoRoute(path: _profile, builder: (_, _) => const ProfileScreen()),
      GoRoute(path: '/', builder: (_, _) => const HomeScreen()),
      GoRoute(
        path: '/notifications',
        builder: (_, _) => const NotificationsScreen(),
      ),
      GoRoute(path: '/rejoindre', builder: (_, _) => const JoinGroupScreen()),
      GoRoute(
        path: '/preferences-notifications',
        builder: (_, _) => const PreferencesScreen(),
      ),
      GoRoute(
        path: '/groupes/:groupId',
        builder: (_, state) => GroupScreen(
          key: ValueKey('groupe-${state.pathParameters['groupId']}'),
          groupId: state.pathParameters['groupId']!,
          initialTab: groupTabFromQuery(state.uri.queryParameters['onglet']),
        ),
        routes: [
          GoRoute(
            path: 'projet/nouveau',
            builder: (_, state) =>
                ProjectFormScreen(groupId: state.pathParameters['groupId']!),
          ),
          GoRoute(
            path: 'parametres',
            builder: (_, state) =>
                GroupSettingsScreen(groupId: state.pathParameters['groupId']!),
          ),
          GoRoute(
            path: 'annonces',
            builder: (_, state) =>
                AnnouncementsScreen(groupId: state.pathParameters['groupId']!),
            routes: [
              GoRoute(
                path: ':announcementId',
                builder: (_, state) => AnnouncementDetailScreen(
                  key: ValueKey('annonce-${state.pathParameters['announcementId']}'),
                  groupId: state.pathParameters['groupId']!,
                  announcementId: state.pathParameters['announcementId']!,
                ),
              ),
            ],
          ),
          GoRoute(
            path: 'agenda',
            builder: (_, state) => AgendaScreen(groupId: state.pathParameters['groupId']!),
          ),
          GoRoute(
            path: 'evenements/:eventId',
            builder: (_, state) => EventDetailScreen(
              key: ValueKey('evenement-${state.pathParameters['eventId']}'),
              groupId: state.pathParameters['groupId']!,
              eventId: state.pathParameters['eventId']!,
            ),
          ),
          GoRoute(
            path: 'sondages',
            builder: (_, state) => PollsScreen(groupId: state.pathParameters['groupId']!),
            routes: [
              GoRoute(
                path: ':pollId',
                builder: (_, state) => PollDetailScreen(
                  key: ValueKey('sondage-${state.pathParameters['pollId']}'),
                  groupId: state.pathParameters['groupId']!,
                  pollId: state.pathParameters['pollId']!,
                ),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: '/projets/:projectId',
        builder: (_, state) =>
            ProjectScreen(projectId: state.pathParameters['projectId']!),
        routes: [
          GoRoute(
            path: 'sujet-nouveau',
            builder: (_, state) =>
                SujetProposalScreen(projectId: state.pathParameters['projectId']!),
          ),
        ],
      ),
      GoRoute(
        path: '/sujets/:sujetId',
        builder: (_, state) => SujetScreen(
          key: ValueKey('sujet-${state.pathParameters['sujetId']}'),
          sujetId: state.pathParameters['sujetId']!,
          argumentId: state.uri.queryParameters['argument'],
          section: state.uri.queryParameters['section'],
        ),
        routes: [
          GoRoute(
            path: 'choix-nouveau',
            builder: (_, state) => ChoixFormScreen(sujetId: state.pathParameters['sujetId']!),
          ),
          GoRoute(
            path: 'choix/:choixId',
            builder: (_, state) => ChoixScreen(
              key: ValueKey('choix-${state.pathParameters['choixId']}'),
              sujetId: state.pathParameters['sujetId']!,
              choixId: state.pathParameters['choixId']!,
            ),
          ),
          GoRoute(
            path: 'compte-rendu',
            builder: (_, state) => CompteRenduScreen(
              key: ValueKey('cr-${state.pathParameters['sujetId']}'),
              sujetId: state.pathParameters['sujetId']!,
            ),
          ),
          GoRoute(
            path: 'points-accord',
            builder: (_, state) =>
                PointsAccordScreen(sujetId: state.pathParameters['sujetId']!),
          ),
          GoRoute(
            path: 'vote-final',
            builder: (_, state) => VoteFinalScreen(
              key: ValueKey('vote-${state.pathParameters['sujetId']}'),
              sujetId: state.pathParameters['sujetId']!,
            ),
          ),
          GoRoute(
            path: 'question-nouvelle',
            builder: (_, state) => QuestionFormScreen(sujetId: state.pathParameters['sujetId']!),
          ),
          GoRoute(
            path: 'questions/:questionId',
            builder: (_, state) => QuestionScreen(
              key: ValueKey('question-${state.pathParameters['questionId']}'),
              sujetId: state.pathParameters['sujetId']!,
              questionId: state.pathParameters['questionId']!,
            ),
          ),
          GoRoute(
            path: 'probleme-nouveau',
            builder: (_, state) => ProblemeFormScreen(sujetId: state.pathParameters['sujetId']!),
          ),
          GoRoute(
            path: 'problemes/:problemeId',
            builder: (_, state) => ProblemeScreen(
              key: ValueKey('probleme-${state.pathParameters['problemeId']}'),
              sujetId: state.pathParameters['sujetId']!,
              problemeId: state.pathParameters['problemeId']!,
            ),
          ),
          GoRoute(
            path: 'raison/:camp',
            builder: (_, state) => ArgumentFormScreen(
              sujetId: state.pathParameters['sujetId']!,
              orientation: state.pathParameters['camp'] == 'contre' ? Camp.contre : Camp.pour,
            ),
          ),
        ],
      ),
    ],
    errorBuilder: (context, state) => Scaffold(
      appBar: AppBar(title: const Text('Page introuvable')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text("Cette page n'existe pas."),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => context.go('/'),
                child: const Text("Retour à l'accueil"),
              ),
            ],
          ),
        ),
      ),
    ),
  );
  ref.onDispose(router.dispose);
  return router;
});

class _Splash extends StatelessWidget {
  const _Splash();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Semantics(
          label: "Ouverture de l'application",
          liveRegion: true,
          child: const CircularProgressIndicator(),
        ),
      ),
    );
  }
}
