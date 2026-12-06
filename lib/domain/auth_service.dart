/// Why a sign-in operation failed. Screens map this to localized text; the raw
/// provider message is never shown to the user.
enum AuthFailure {
  invalidCredentials,
  emailInUse,
  weakPassword,
  invalidEmail,
  tooManyRequests,
  userDisabled,
  network,
  unknown,
}

/// The signed-in user. Only what the UI needs.
final class AuthUser {
  const AuthUser({required this.uid, this.email});

  final String uid;
  final String? email;
}

final class AuthException implements Exception {
  const AuthException(this.failure, {this.code});

  final AuthFailure failure;

  /// Provider error code, for logs only. Never shown to the user.
  final String? code;

  @override
  String toString() => 'AuthException($failure)';
}

/// Provider-agnostic sign-in. The app depends on this, never on Firebase types.
/// Operations throw [AuthException] for expected failures.
abstract interface class AuthService {
  AuthUser? get currentUser;

  /// Emits the current user (or null) first, then every change.
  Stream<AuthUser?> authStateChanges();

  Future<void> signInWithEmail({
    required String email,
    required String password,
  });

  Future<void> signUpWithEmail({
    required String email,
    required String password,
  });

  Future<void> sendPasswordReset({required String email});

  Future<void> signOut();

  /// A bearer token for the gateway, or null when nobody is signed in.
  /// [forceRefresh] asks the provider for a new token, not a cached one.
  Future<String?> idToken({required bool forceRefresh});
}
