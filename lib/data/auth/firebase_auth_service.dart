import 'package:ai_assistant/data/auth/auth_error_mapping.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Thin adapter over [FirebaseAuth]. Needs `Firebase.initializeApp()` first.
final class FirebaseAuthService implements AuthService {
  FirebaseAuthService(this._auth);

  final FirebaseAuth _auth;

  static AuthUser? _toUser(User? user) =>
      user == null ? null : AuthUser(uid: user.uid, email: user.email);

  Future<T> _guard<T>(Future<T> Function() action) async {
    try {
      return await action();
    } on FirebaseAuthException catch (e) {
      throw AuthException(mapAuthErrorCode(e.code), code: e.code);
    }
  }

  @override
  AuthUser? get currentUser => _toUser(_auth.currentUser);

  @override
  Stream<AuthUser?> authStateChanges() => _auth.authStateChanges().map(_toUser);

  @override
  Future<void> signInWithEmail({
    required String email,
    required String password,
  }) =>
      _guard<void>(() async {
        await _auth.signInWithEmailAndPassword(
          email: email.trim(),
          password: password,
        );
      });

  @override
  Future<void> signUpWithEmail({
    required String email,
    required String password,
  }) =>
      _guard<void>(() async {
        await _auth.createUserWithEmailAndPassword(
          email: email.trim(),
          password: password,
        );
      });

  @override
  Future<void> sendPasswordReset({required String email}) =>
      _guard<void>(() async {
        await _auth.sendPasswordResetEmail(email: email.trim());
      });

  @override
  Future<void> signOut() => _auth.signOut();

  @override
  Future<String?> idToken({required bool forceRefresh}) {
    final User? user = _auth.currentUser;
    if (user == null) return Future<String?>.value();
    return _guard<String?>(() => user.getIdToken(forceRefresh));
  }
}
