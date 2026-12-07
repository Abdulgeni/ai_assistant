import 'dart:async';

import 'package:ai_assistant/core/localization/l10n.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/l10n/auth_messages.dart';
import 'package:ai_assistant/presentation/providers/app_settings_providers.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/widgets/gateway_url_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Email and password sign-in, account creation, and password reset.
///
/// On success nothing happens here: the auth state changes and `AuthGate`
/// replaces this screen. Passwords are never logged or kept beyond the field.
class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key});

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();
  final TextEditingController _email = TextEditingController();
  final TextEditingController _password = TextEditingController();

  bool _creating = false;
  bool _busy = false;
  bool _obscure = true;
  bool _resetSent = false;
  AuthFailure? _failure;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _run(
    Future<void> Function(AuthService auth) action, {
    bool isReset = false,
  }) async {
    setState(() {
      _busy = true;
      _failure = null;
      _resetSent = false;
    });
    try {
      await action(ref.read(authServiceProvider));
      if (!mounted) return;
      setState(() => _resetSent = isReset);
    } on AuthException catch (e) {
      if (!mounted) return;
      setState(() => _failure = e.failure);
    } on Object {
      if (!mounted) return;
      setState(() => _failure = AuthFailure.unknown);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _submit() {
    if (_busy) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final String email = _email.text;
    final String password = _password.text;
    final bool creating = _creating;
    unawaited(
      _run(
        (AuthService auth) => creating
            ? auth.signUpWithEmail(email: email, password: password)
            : auth.signInWithEmail(email: email, password: password),
      ),
    );
  }

  void _forgotPassword() {
    if (_busy) return;
    final String email = _email.text.trim();
    if (email.isEmpty) {
      setState(() {
        _failure = AuthFailure.invalidEmail;
        _resetSent = false;
      });
      return;
    }
    unawaited(
      _run(
        (AuthService auth) => auth.sendPasswordReset(email: email),
        isReset: true,
      ),
    );
  }

  void _toggleMode() {
    setState(() {
      _creating = !_creating;
      _failure = null;
      _resetSent = false;
    });
  }

  void _toggleLanguage() {
    final bool arabic = Localizations.localeOf(context).languageCode == 'ar';
    ref
        .read(localeProvider.notifier)
        .setLocale(Locale(arabic ? 'en' : 'ar'));
  }

  String? _required(String? value) =>
      value == null || value.trim().isEmpty ? context.l10n.fieldRequired : null;

  @override
  Widget build(BuildContext context) {
    final ThemeData theme = Theme.of(context);
    final AuthFailure? failure = _failure;
    return Scaffold(
      appBar: AppBar(
        actions: <Widget>[
          IconButton(
            tooltip: context.l10n.gatewayAddressTitle,
            icon: const Icon(Icons.dns_rounded),
            onPressed: _busy ? null : () => openGatewayUrlDialog(context),
          ),
          IconButton(
            tooltip: context.l10n.switchLanguage,
            icon: const Icon(Icons.translate_rounded),
            onPressed: _toggleLanguage,
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsetsDirectional.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Form(
                  key: _formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      Semantics(
                        header: true,
                        child: Text(
                          _creating
                              ? context.l10n.createAccountTitle
                              : context.l10n.signInTitle,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.headlineMedium,
                        ),
                      ),
                      const SizedBox(height: 24),
                      TextFormField(
                        controller: _email,
                        enabled: !_busy,
                        keyboardType: TextInputType.emailAddress,
                        textInputAction: TextInputAction.next,
                        textDirection: TextDirection.ltr,
                        autofillHints: const <String>[AutofillHints.email],
                        decoration: InputDecoration(
                          labelText: context.l10n.emailLabel,
                        ),
                        validator: _required,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _password,
                        enabled: !_busy,
                        obscureText: _obscure,
                        textInputAction: TextInputAction.done,
                        textDirection: TextDirection.ltr,
                        autofillHints: <String>[
                          if (_creating)
                            AutofillHints.newPassword
                          else
                            AutofillHints.password,
                        ],
                        onFieldSubmitted: (String _) => _submit(),
                        decoration: InputDecoration(
                          labelText: context.l10n.passwordLabel,
                          suffixIcon: IconButton(
                            tooltip: _obscure
                                ? context.l10n.showPassword
                                : context.l10n.hidePassword,
                            icon: Icon(
                              _obscure
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                            onPressed: () =>
                                setState(() => _obscure = !_obscure),
                          ),
                        ),
                        validator: _required,
                      ),
                      if (failure != null) ...<Widget>[
                        const SizedBox(height: 12),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            authFailureMessage(context, failure),
                            textAlign: TextAlign.center,
                            style: TextStyle(color: theme.colorScheme.error),
                          ),
                        ),
                      ],
                      if (_resetSent) ...<Widget>[
                        const SizedBox(height: 12),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            context.l10n.passwordResetSent,
                            textAlign: TextAlign.center,
                          ),
                        ),
                      ],
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _busy ? null : _submit,
                        child: _busy
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : Text(
                                _creating
                                    ? context.l10n.createAccountAction
                                    : context.l10n.signInAction,
                              ),
                      ),
                      const SizedBox(height: 8),
                      TextButton(
                        onPressed: _busy ? null : _toggleMode,
                        child: Text(
                          _creating
                              ? context.l10n.switchToSignIn
                              : context.l10n.switchToCreateAccount,
                        ),
                      ),
                      if (!_creating)
                        TextButton(
                          onPressed: _busy ? null : _forgotPassword,
                          child: Text(context.l10n.forgotPassword),
                        ),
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
