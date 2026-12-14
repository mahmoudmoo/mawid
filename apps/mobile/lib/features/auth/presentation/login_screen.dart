import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/widgets/brand_logo.dart';
import 'package:mawid/core/widgets/google_logo.dart';
import 'package:mawid/core/widgets/language_switch.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mawid/features/auth/presentation/auth_error_message.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/auth/presentation/auth_validators.dart';

enum _Mode { signIn, signUp }

/// Sign-in / sign-up in one screen (the prototype toggles between them). On success the router
/// redirects to the role's home, so this screen never navigates itself.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();

  _Mode _mode = _Mode.signIn;
  var _obscure = true;
  var _submitting = false;
  var _autovalidate = false;
  AppFailure? _failure;
  Object? _unexpected;

  StreamSubscription<String>? _googleTokens;

  @override
  void dispose() {
    unawaited(_googleTokens?.cancel());
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  void _toggleMode() => setState(() {
    _mode = _mode == _Mode.signIn ? _Mode.signUp : _Mode.signIn;
    _failure = null;
    _unexpected = null;
    _autovalidate = false;
    _formKey.currentState?.reset();
  });

  @override
  void initState() {
    super.initState();
    // On the web Google draws its own button; the ID token arrives on this stream instead of
    // from a tap handler of ours.
    final google = ref.read(googleAuthClientProvider);
    if (google.isEnabled && !google.supportsButtonTap) {
      _googleTokens = google.idTokens.listen(
        (idToken) => _run(() => _exchangeGoogleToken(idToken)),
        onError: (Object error) => _run(() => Future<void>.error(error)),
      );
    }
  }

  String get _apiLocale => Localizations.localeOf(context).languageCode == 'ar' ? 'ar' : 'en';

  /// Runs one sign-in attempt: disables the form, clears the old error, shows the new one.
  Future<void> _run(Future<void> Function() attempt) async {
    setState(() {
      _submitting = true;
      _failure = null;
      _unexpected = null;
    });
    try {
      await attempt();
    } on AppFailure catch (failure) {
      if (mounted) setState(() => _failure = failure);
    } on Object catch (error) {
      if (mounted) setState(() => _unexpected = error);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _submit() async {
    setState(() => _autovalidate = true);
    if (!(_formKey.currentState?.validate() ?? false)) return;

    final auth = ref.read(authNotifierProvider.notifier);
    final email = _email.text.trim();
    final locale = _apiLocale;
    await _run(() async {
      if (_mode == _Mode.signIn) {
        await auth.signIn(email: email, password: _password.text);
      } else {
        await auth.signUp(
          fullName: _name.text.trim(),
          email: email,
          password: _password.text,
          locale: locale,
        );
      }
    });
  }

  /// Android: our button starts Google's account picker. A cancelled picker is not an error.
  Future<void> _continueWithGoogle() => _run(() async {
    final idToken = await ref.read(googleAuthClientProvider).signIn();
    if (idToken != null) await _exchangeGoogleToken(idToken);
  });

  /// Demo mode only: one tap signs in as the sample patient or doctor, no form needed.
  Future<void> _demo(String role) =>
      _run(() => ref.read(authNotifierProvider.notifier).signInDemo(role: role));

  Future<void> _exchangeGoogleToken(String idToken) => ref
      .read(authNotifierProvider.notifier)
      .signInWithGoogle(idToken: idToken, locale: _apiLocale);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final isSignUp = _mode == _Mode.signUp;
    final error = _failure ?? _unexpected;
    final google = ref.watch(googleAuthClientProvider);
    final demoMode = ref.watch(demoModeProvider).valueOrNull ?? false;

    return Scaffold(
      appBar: AppBar(actions: const [LanguageSwitch()]),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsetsDirectional.fromSTEB(24, 8, 24, 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Form(
                  key: _formKey,
                  autovalidateMode:
                      _autovalidate
                          ? AutovalidateMode.onUserInteraction
                          : AutovalidateMode.disabled,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const BrandLogo(),
                          const SizedBox(width: 12),
                          Text(
                            l10n.appTitle,
                            style: theme.textTheme.headlineMedium?.copyWith(
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(
                        isSignUp ? l10n.authSubtitleSignUp : l10n.authSubtitleSignIn,
                        style: theme.textTheme.bodyLarge?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 20),
                      if (google.isEnabled) ...[
                        if (google.supportsButtonTap)
                          _GoogleButton(onPressed: _submitting ? null : _continueWithGoogle)
                        else
                          Center(
                            child: google.webButton(
                              locale: Localizations.localeOf(context).languageCode,
                            ),
                          ),
                        const SizedBox(height: 16),
                        const _OrDivider(),
                        const SizedBox(height: 16),
                      ],
                      if (error != null) ...[
                        _ErrorBanner(
                          message: authErrorMessage(l10n, error),
                          details: authErrorDetails(error),
                        ),
                        const SizedBox(height: 16),
                      ],
                      if (isSignUp) ...[
                        _LabeledField(
                          label: l10n.fieldFullName,
                          child: TextFormField(
                            key: const Key('name-field'),
                            controller: _name,
                            enabled: !_submitting,
                            textInputAction: TextInputAction.next,
                            textCapitalization: TextCapitalization.words,
                            autofillHints: const [AutofillHints.name],
                            decoration: _decoration(context, hint: l10n.fieldFullNameHint),
                            validator: (value) => AuthValidators.name(l10n, value),
                          ),
                        ),
                        const SizedBox(height: 16),
                      ],
                      _LabeledField(
                        label: l10n.fieldEmail,
                        child: TextFormField(
                          key: const Key('email-field'),
                          controller: _email,
                          enabled: !_submitting,
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: TextInputAction.next,
                          // Addresses are Latin script: keep them left-to-right in Arabic too.
                          textDirection: TextDirection.ltr,
                          autofillHints: const [AutofillHints.email],
                          decoration: _decoration(
                            context,
                            hint: l10n.fieldEmailHint,
                            hintDirection: TextDirection.ltr,
                          ),
                          validator: (value) => AuthValidators.email(l10n, value),
                        ),
                      ),
                      const SizedBox(height: 16),
                      _LabeledField(
                        label: l10n.fieldPassword,
                        child: TextFormField(
                          key: const Key('password-field'),
                          controller: _password,
                          enabled: !_submitting,
                          obscureText: _obscure,
                          textInputAction: TextInputAction.done,
                          textDirection: TextDirection.ltr,
                          autofillHints: [
                            if (isSignUp) AutofillHints.newPassword else AutofillHints.password,
                          ],
                          onFieldSubmitted: (_) => _submit(),
                          decoration: _decoration(
                            context,
                            suffix: IconButton(
                              key: const Key('toggle-password'),
                              tooltip: _obscure ? l10n.showPassword : l10n.hidePassword,
                              icon: Icon(
                                _obscure
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                              ),
                              onPressed: () => setState(() => _obscure = !_obscure),
                            ),
                          ),
                          validator:
                              (value) =>
                                  isSignUp
                                      ? AuthValidators.signUpPassword(l10n, value)
                                      : AuthValidators.signInPassword(l10n, value),
                        ),
                      ),
                      const SizedBox(height: 20),
                      FilledButton(
                        key: const Key('submit'),
                        onPressed: _submitting ? null : _submit,
                        child:
                            _submitting
                                ? const SizedBox.square(
                                  dimension: 20,
                                  child: CircularProgressIndicator(
                                    key: Key('submit-progress'),
                                    strokeWidth: 2.5,
                                    color: Colors.white,
                                  ),
                                )
                                : Text(isSignUp ? l10n.signUpAction : l10n.signInAction),
                      ),
                      const SizedBox(height: 8),
                      TextButton(
                        key: const Key('switch-mode'),
                        onPressed: _submitting ? null : _toggleMode,
                        child: Text(isSignUp ? l10n.switchToSignIn : l10n.switchToSignUp),
                      ),
                      if (demoMode) ...[
                        const SizedBox(height: 8),
                        const Divider(),
                        const SizedBox(height: 12),
                        _DemoSection(
                          onPatient: _submitting ? null : () => _demo('PATIENT'),
                          onDoctor: _submitting ? null : () => _demo('DOCTOR'),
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

InputDecoration _decoration(
  BuildContext context, {
  String? hint,
  TextDirection? hintDirection,
  Widget? suffix,
}) {
  final scheme = Theme.of(context).colorScheme;
  OutlineInputBorder border(Color color, [double width = 1]) => OutlineInputBorder(
    borderRadius: BorderRadius.circular(12),
    borderSide: BorderSide(color: color, width: width),
  );
  return InputDecoration(
    hintText: hint,
    hintTextDirection: hintDirection,
    suffixIcon: suffix,
    filled: true,
    fillColor: Colors.white,
    contentPadding: const EdgeInsetsDirectional.symmetric(horizontal: 16, vertical: 14),
    border: border(scheme.outlineVariant),
    enabledBorder: border(scheme.outlineVariant),
    focusedBorder: border(scheme.primary, 2),
    errorBorder: border(scheme.error),
    focusedErrorBorder: border(scheme.error, 2),
  );
}

class _LabeledField extends StatelessWidget {
  const _LabeledField({required this.label, required this.child});

  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.labelLarge),
        const SizedBox(height: 6),
        child,
      ],
    );
  }
}

/// "Continue with Google" on Android, styled per Google's branding rules: white button, grey
/// outline, the four-colour "G", and the localized label.
class _GoogleButton extends StatelessWidget {
  const _GoogleButton({required this.onPressed});

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      key: const Key('google-button'),
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF1F1F1F),
        side: const BorderSide(color: Color(0xFF747775)),
        minimumSize: const Size.fromHeight(48),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const GoogleLogo(),
          const SizedBox(width: 12),
          Flexible(child: Text(context.l10n.continueWithGoogle, overflow: TextOverflow.ellipsis)),
        ],
      ),
    );
  }
}

/// "Try the demo as: Patient · Doctor" (demo mode only). The clinic admin demo is on the dashboard.
class _DemoSection extends StatelessWidget {
  const _DemoSection({required this.onPatient, required this.onDoctor});

  final VoidCallback? onPatient;
  final VoidCallback? onDoctor;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(l10n.demoTitle, style: theme.textTheme.labelLarge),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                key: const Key('demo-patient'),
                onPressed: onPatient,
                child: Text(l10n.demoPatient),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: OutlinedButton(
                key: const Key('demo-doctor'),
                onPressed: onDoctor,
                child: Text(l10n.demoDoctor),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          l10n.demoNote,
          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
        ),
      ],
    );
  }
}

class _OrDivider extends StatelessWidget {
  const _OrDivider();

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const Expanded(child: Divider()),
        Padding(
          padding: const EdgeInsetsDirectional.symmetric(horizontal: 12),
          child: Text(
            context.l10n.authOr,
            style: Theme.of(
              context,
            ).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
          ),
        ),
        const Expanded(child: Divider()),
      ],
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.message, this.details});

  final String message;

  /// Raw code/message for support, selectable so it can be copied from the phone.
  final String? details;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final details = this.details;
    final text = Text(message, style: TextStyle(color: scheme.onErrorContainer));
    return Semantics(
      liveRegion: true,
      child: DecoratedBox(
        key: const Key('error-banner'),
        decoration: BoxDecoration(
          color: scheme.errorContainer,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Padding(
          padding: const EdgeInsetsDirectional.all(12),
          child: Row(
            children: [
              Icon(Icons.error_outline, color: scheme.onErrorContainer, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child:
                    details == null
                        ? text
                        : Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            text,
                            const SizedBox(height: 4),
                            SelectableText(
                              context.l10n.errorDetails(details),
                              key: const Key('error-details'),
                              style: Theme.of(
                                context,
                              ).textTheme.bodySmall?.copyWith(color: scheme.onErrorContainer),
                            ),
                          ],
                        ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
