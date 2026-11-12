import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/result.dart';
import '../providers.dart';

/// Connexion en deux temps : e-mail, puis code à 6 chiffres.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _emailController = TextEditingController();
  final _codeController = TextEditingController();
  final _emailFocus = FocusNode();
  final _codeFocus = FocusNode();
  final _formKey = GlobalKey<FormState>();

  bool _codeStep = false;
  bool _busy = false;
  String? _error;
  String? _info;

  static final _emailPattern = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

  @override
  void dispose() {
    _emailController.dispose();
    _codeController.dispose();
    _emailFocus.dispose();
    _codeFocus.dispose();
    super.dispose();
  }

  String get _email => _emailController.text.trim();

  Future<void> _requestCode({required bool resend}) async {
    if (_busy) return;
    if (!_emailPattern.hasMatch(_email)) {
      setState(() => _error = 'Saisissez une adresse e-mail valide, par exemple nom@exemple.fr.');
      _emailFocus.requestFocus();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _info = null;
    });
    try {
      final result = await ref.read(sessionProvider.notifier).requestCode(_email);
      if (!mounted) return;
      switch (result) {
        case Ok():
          ref.read(sessionProvider.notifier).clearNotice();
          setState(() {
            _codeStep = true;
            _info = resend
                ? 'Un nouveau code vient de vous être envoyé.'
                : 'Si cette adresse est valide, un code à 6 chiffres vient de vous être envoyé.';
          });
          _codeFocus.requestFocus();
        case Err(:final failure):
          setState(() => _error = failure.userMessage);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verifyCode() async {
    if (_busy) return;
    final code = _codeController.text.trim();
    if (!RegExp(r'^[0-9]{6}$').hasMatch(code)) {
      setState(() => _error = 'Le code comporte exactement 6 chiffres.');
      _codeFocus.requestFocus();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result = await ref.read(sessionProvider.notifier).verifyCode(_email, code);
      if (!mounted) return;
      switch (result) {
        case Ok():
          // La redirection du routeur prend le relais.
          break;
        case Err(:final failure):
          setState(() => _error = failure.userMessage);
          _codeController.clear();
          _codeFocus.requestFocus();
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _changeAddress() {
    setState(() {
      _codeStep = false;
      _error = null;
      _info = null;
      _codeController.clear();
    });
    _emailFocus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final notice = ref.watch(sessionProvider.select((s) => s.notice));
    return Scaffold(
      appBar: AppBar(title: const Text('Laccord')),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Form(
                key: _formKey,
                child: FocusTraversalGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          'Connexion',
                          style: theme.textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        _codeStep
                            ? 'Saisissez le code reçu par e-mail.'
                            : 'Entrez votre adresse e-mail : nous vous envoyons un code à 6 chiffres. Pas de mot de passe à retenir.',
                        style: theme.textTheme.bodyLarge,
                      ),
                      if (notice != null) ...[
                        const SizedBox(height: 16),
                        _Banner(message: notice, icon: Icons.info_outline),
                      ],
                      const SizedBox(height: 24),
                      TextField(
                        controller: _emailController,
                        focusNode: _emailFocus,
                        enabled: !_codeStep && !_busy,
                        keyboardType: TextInputType.emailAddress,
                        textInputAction: TextInputAction.done,
                        autofillHints: const [AutofillHints.email],
                        autocorrect: false,
                        enableSuggestions: false,
                        onChanged: (_) =>
                            ref.read(sessionProvider.notifier).clearNotice(),
                        onSubmitted: (_) => _requestCode(resend: false),
                        decoration: const InputDecoration(
                          labelText: 'Adresse e-mail',
                          hintText: 'nom@exemple.fr',
                        ),
                      ),
                      if (_codeStep) ...[
                        const SizedBox(height: 16),
                        TextField(
                          controller: _codeController,
                          focusNode: _codeFocus,
                          enabled: !_busy,
                          autofocus: true,
                          keyboardType: TextInputType.number,
                          textInputAction: TextInputAction.done,
                          autofillHints: const [AutofillHints.oneTimeCode],
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                            LengthLimitingTextInputFormatter(6),
                          ],
                          onSubmitted: (_) => _verifyCode(),
                          style: theme.textTheme.headlineSmall?.copyWith(
                            letterSpacing: 6,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                          decoration: const InputDecoration(
                            labelText: 'Code à 6 chiffres',
                            counterText: '',
                          ),
                        ),
                      ],
                      // Région vivante : l'erreur est annoncée sans déplacer le focus.
                      Semantics(
                        liveRegion: true,
                        container: true,
                        child: _error == null
                            ? const SizedBox(height: 12)
                            : Padding(
                                padding: const EdgeInsets.only(top: 12),
                                child: _Banner(
                                  message: _error!,
                                  icon: Icons.error_outline,
                                  isError: true,
                                ),
                              ),
                      ),
                      if (_info != null && _error == null)
                        Semantics(
                          liveRegion: true,
                          container: true,
                          child: Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(_info!, style: theme.textTheme.bodyMedium),
                          ),
                        ),
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _busy
                            ? null
                            : (_codeStep ? _verifyCode : () => _requestCode(resend: false)),
                        child: _busy
                            ? Semantics(
                                label: 'Envoi en cours',
                                child: const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(strokeWidth: 2.5),
                                ),
                              )
                            : Text(_codeStep ? 'Se connecter' : 'Recevoir le code'),
                      ),
                      if (_codeStep) ...[
                        const SizedBox(height: 8),
                        TextButton(
                          onPressed: _busy ? null : () => _requestCode(resend: true),
                          child: const Text('Renvoyer le code'),
                        ),
                        TextButton(
                          onPressed: _busy ? null : _changeAddress,
                          child: const Text("Changer d'adresse e-mail"),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Message encadré : icône + texte (jamais la couleur seule).
class _Banner extends StatelessWidget {
  const _Banner({required this.message, required this.icon, this.isError = false});

  final String message;
  final IconData icon;
  final bool isError;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final color = isError ? scheme.error : scheme.primary;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        border: Border.all(color: color, width: 1.5),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(child: Icon(icon, color: color)),
          const SizedBox(width: 12),
          Expanded(child: Text(message)),
        ],
      ),
    );
  }
}
