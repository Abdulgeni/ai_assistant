import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/screens/sign_in_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Shows [signedIn] only while someone is signed in; otherwise the sign-in
/// screen. If the auth state itself fails, the sign-in screen is the safe
/// fallback, never the chat.
///
/// While the first auth state is still loading, a user the service already
/// knows is treated as signed in (no flash of a spinner); otherwise a spinner
/// is shown, never the sign-in form.
class AuthGate extends ConsumerWidget {
  const AuthGate({required this.signedIn, super.key});

  final Widget signedIn;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final AsyncValue<AuthUser?> state = ref.watch(authStateProvider);
    return state.when(
      data: (AuthUser? user) => user == null ? const SignInScreen() : signedIn,
      loading: () => ref.read(authServiceProvider).currentUser == null
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : signedIn,
      error: (Object error, StackTrace stackTrace) => const SignInScreen(),
    );
  }
}
