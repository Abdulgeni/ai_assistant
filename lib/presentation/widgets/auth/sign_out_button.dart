import 'dart:async';

import 'package:ai_assistant/core/localization/l10n.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// App bar action that signs the user out. `AuthGate` then shows sign-in.
class SignOutButton extends ConsumerWidget {
  const SignOutButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return IconButton(
      tooltip: context.l10n.signOut,
      icon: const Icon(Icons.logout),
      onPressed: () => unawaited(ref.read(authServiceProvider).signOut()),
    );
  }
}
