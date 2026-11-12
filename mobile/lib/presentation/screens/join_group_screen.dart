import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../domain/failure.dart';
import '../../domain/group_models.dart';
import '../../domain/invitation_token.dart';
import '../../domain/result.dart';
import '../providers.dart';

/// Rejoindre un groupe : lien ou code d'invitation collé, confirmation du nom
/// du groupe, puis demande d'adhésion (validée par un administrateur).
class JoinGroupScreen extends ConsumerStatefulWidget {
  const JoinGroupScreen({super.key});

  @override
  ConsumerState<JoinGroupScreen> createState() => _JoinGroupScreenState();
}

class _JoinGroupScreenState extends ConsumerState<JoinGroupScreen> {
  final _controller = TextEditingController();
  final _focus = FocusNode();
  String? _error;
  bool _busy = false;
  String? _token;
  InvitationInfo? _info;
  String? _sent;

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    if (_busy) return;
    final token = extractInvitationToken(_controller.text);
    if (token == null) {
      setState(() => _error =
          "Ce lien ou ce code n'est pas valide. Collez le lien reçu (il se termine par /rejoindre/ puis le code) ou saisissez seulement le code.");
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final result = await ref.read(membershipRepositoryProvider).invitationInfo(token);
    if (!mounted) return;
    switch (result) {
      case Ok(:final value):
        setState(() {
          _busy = false;
          _token = token;
          _info = value;
        });
      case Err(:final failure):
        setState(() {
          _busy = false;
          _error = failure is NotFoundFailure || failure is ForbiddenFailure
              ? "Cette invitation n'existe pas ou n'est plus valide. Demandez un nouveau lien à l'administrateur du groupe."
              : failure.userMessage;
        });
    }
  }

  Future<void> _join() async {
    final token = _token;
    if (_busy || token == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final result = await ref.read(membershipRepositoryProvider).join(token);
    if (!mounted) return;
    switch (result) {
      case Ok(:final value):
        await ref.read(homeProvider.notifier).reload();
        if (!mounted) return;
        setState(() {
          _busy = false;
          _sent = value.status == 'ACTIF'
              ? 'Vous faites déjà partie de ce groupe.'
              : "Votre demande est envoyée. Un administrateur du groupe doit la valider : vous la retrouverez sur l'accueil, en attente.";
        });
      case Err(:final failure):
        setState(() {
          _busy = false;
          _error = failure.userMessage;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Rejoindre un groupe')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (_sent != null) ..._sentView(theme) else if (_info != null) ..._confirmView(theme) else ..._pasteView(theme),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _pasteView(ThemeData theme) => [
        Text(
          'Une personne du groupe vous a envoyé un lien d\'invitation ? Collez-le ci-dessous, ou saisissez seulement le code qui le termine.',
          style: theme.textTheme.bodyLarge,
        ),
        const SizedBox(height: 16),
        TextField(
          controller: _controller,
          focusNode: _focus,
          keyboardType: TextInputType.url,
          autocorrect: false,
          enableSuggestions: false,
          textInputAction: TextInputAction.go,
          onSubmitted: (_) => _lookup(),
          decoration: InputDecoration(
            labelText: "Lien ou code d'invitation (obligatoire)",
            hintText: 'https://…/rejoindre/…',
            errorText: _error,
            errorMaxLines: 6,
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy ? null : _lookup,
          child: Text(_busy ? 'Vérification…' : 'Continuer'),
        ),
      ];

  List<Widget> _confirmView(ThemeData theme) => [
        Semantics(
          header: true,
          child: Text(
            'Vous êtes invité(e) à rejoindre « ${_info!.groupName} »',
            style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          'Votre demande sera transmise aux administrateurs du groupe. Vous pourrez y entrer dès qu\'elle sera acceptée.',
          style: theme.textTheme.bodyLarge,
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Semantics(
            liveRegion: true,
            child: Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          ),
        ],
        const SizedBox(height: 20),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            FilledButton(
              onPressed: _busy ? null : _join,
              child: Text(_busy ? 'Envoi…' : 'Demander à rejoindre'),
            ),
            OutlinedButton(
              onPressed: _busy
                  ? null
                  : () => setState(() {
                        _info = null;
                        _token = null;
                        _error = null;
                      }),
              child: const Text('Utiliser un autre lien'),
            ),
          ],
        ),
      ];

  List<Widget> _sentView(ThemeData theme) => [
        Semantics(
          liveRegion: true,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.check_circle_outline, color: theme.colorScheme.primary),
              const SizedBox(width: 12),
              Expanded(child: Text(_sent!, style: theme.textTheme.bodyLarge)),
            ],
          ),
        ),
        const SizedBox(height: 20),
        FilledButton(
          onPressed: () => context.go('/'),
          child: const Text('Retour à mes groupes'),
        ),
      ];
}
