import 'dart:async';

import 'package:ai_assistant/domain/auth_service.dart';

/// In-memory [AuthService] for widget tests. Never records passwords.
class FakeAuthService implements AuthService {
  FakeAuthService({AuthUser? user}) : _user = user;

  AuthUser? _user;
  final StreamController<AuthUser?> _changes =
      StreamController<AuthUser?>.broadcast();

  /// One entry per call, e.g. `signIn:a@b.co`. Passwords are not included.
  final List<String> calls = <String>[];

  /// If set, the next sign-in, sign-up or reset throws it (once).
  AuthException? failNext;

  AuthException? _takeFailure() {
    final AuthException? failure = failNext;
    failNext = null;
    return failure;
  }

  @override
  AuthUser? get currentUser => _user;

  @override
  Stream<AuthUser?> authStateChanges() async* {
    yield _user;
    yield* _changes.stream;
  }

  void _setUser(AuthUser? user) {
    _user = user;
    _changes.add(user);
  }

  @override
  Future<void> signInWithEmail({
    required String email,
    required String password,
  }) async {
    calls.add('signIn:$email');
    final AuthException? failure = _takeFailure();
    if (failure != null) throw failure;
    _setUser(AuthUser(uid: 'uid-$email', email: email));
  }

  @override
  Future<void> signUpWithEmail({
    required String email,
    required String password,
  }) async {
    calls.add('signUp:$email');
    final AuthException? failure = _takeFailure();
    if (failure != null) throw failure;
    _setUser(AuthUser(uid: 'uid-$email', email: email));
  }

  @override
  Future<void> sendPasswordReset({required String email}) async {
    calls.add('reset:$email');
    final AuthException? failure = _takeFailure();
    if (failure != null) throw failure;
  }

  @override
  Future<void> signOut() async {
    calls.add('signOut');
    _setUser(null);
  }

  @override
  Future<String?> idToken({required bool forceRefresh}) async =>
      _user == null ? null : 'fake-token';
}
