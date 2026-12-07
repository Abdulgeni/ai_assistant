import 'package:ai_assistant/domain/auth_service.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Must be overridden in the root `ProviderScope` (the app host wires
/// Firebase; tests supply fakes).
final authServiceProvider = Provider<AuthService>(
  (ref) => throw UnimplementedError(
    'authServiceProvider must be overridden in ProviderScope.',
  ),
);

/// The signed-in user, or null. Loading until the first auth state arrives.
final authStateProvider = StreamProvider<AuthUser?>(
  (ref) => ref.watch(authServiceProvider).authStateChanges(),
);

/// The user this provider scope belongs to. `AppHost` builds a fresh scope for
/// every user, so anything stored per user (the chat database) is bound to it.
/// Null when nobody is signed in.
final currentUserIdProvider = Provider<String?>((ref) => null);
