import 'dart:async';

import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Owns the provider scope and replaces it whenever the signed-in user changes.
///
/// A new scope means a fresh container: the previous user's database is
/// closed, and every notifier, buffer and lock that could still hold their
/// chats is thrown away, so nothing can leak to the next person on the device.
/// (Language and theme are in-memory settings today, so they reset as well.)
class AppHost extends StatefulWidget {
  const AppHost({
    required this.auth,
    required this.overridesFor,
    required this.child,
    super.key,
  });

  final AuthService auth;

  /// The app's dependencies for [userId] (null when signed out).
  final List<Override> Function(String? userId) overridesFor;

  final Widget child;

  @override
  State<AppHost> createState() => _AppHostState();
}

class _AppHostState extends State<AppHost> {
  String? _userId;
  StreamSubscription<AuthUser?>? _subscription;

  @override
  void initState() {
    super.initState();
    _userId = widget.auth.currentUser?.uid;
    _subscription = widget.auth.authStateChanges().listen((AuthUser? user) {
      final String? next = user?.uid;
      if (next != _userId) setState(() => _userId = next);
    });
  }

  @override
  void dispose() {
    unawaited(_subscription?.cancel());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ProviderScope(
      key: ValueKey<String?>(_userId),
      overrides: <Override>[
        authServiceProvider.overrideWithValue(widget.auth),
        currentUserIdProvider.overrideWithValue(_userId),
        ...widget.overridesFor(_userId),
      ],
      child: widget.child,
    );
  }
}
