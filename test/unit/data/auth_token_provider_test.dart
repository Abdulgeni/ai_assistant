import 'dart:async';

import 'package:ai_assistant/data/auth/auth_token_provider.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:flutter_test/flutter_test.dart';

class FakeAuthService implements AuthService {
  FakeAuthService({this.user});

  AuthUser? user;
  final List<bool> calls = <bool>[];
  Future<String?> Function() next = () async => 'token';

  @override
  AuthUser? get currentUser => user;

  @override
  Future<String?> idToken({required bool forceRefresh}) {
    calls.add(forceRefresh);
    return next();
  }

  @override
  Stream<AuthUser?> authStateChanges() => const Stream<AuthUser?>.empty();

  @override
  Future<void> sendPasswordReset({required String email}) async {}

  @override
  Future<void> signInWithEmail({
    required String email,
    required String password,
  }) async {}

  @override
  Future<void> signOut() async {}

  @override
  Future<void> signUpWithEmail({
    required String email,
    required String password,
  }) async {}
}

const AuthUser _user = AuthUser(uid: 'u1', email: 'a@b.c');

void main() {
  test('signed out: the dev fallback is used and the service is not asked',
      () async {
    final FakeAuthService auth = FakeAuthService();
    final TokenFetcher fetch = tokenFetcherFor(auth, devFallbackToken: 'dev');
    expect(await fetch(forceRefresh: false), 'dev');
    expect(await fetch(forceRefresh: true), 'dev');
    expect(auth.calls, isEmpty);
  });

  test('signed out: no fallback, or an empty one, gives null', () async {
    final FakeAuthService auth = FakeAuthService();
    expect(await tokenFetcherFor(auth)(forceRefresh: false), isNull);
    expect(
      await tokenFetcherFor(auth, devFallbackToken: '')(forceRefresh: false),
      isNull,
    );
  });

  test('signed in: the real token wins over the fallback, flag passed on',
      () async {
    final FakeAuthService auth = FakeAuthService(user: _user);
    final TokenFetcher fetch = tokenFetcherFor(auth, devFallbackToken: 'dev');
    expect(await fetch(forceRefresh: false), 'token');
    expect(await fetch(forceRefresh: true), 'token');
    expect(auth.calls, <bool>[false, true]);
  });

  test('concurrent forced refreshes share one request', () async {
    final FakeAuthService auth = FakeAuthService(user: _user);
    final Completer<String?> gate = Completer<String?>();
    auth.next = () => gate.future;
    final TokenFetcher fetch = tokenFetcherFor(auth);

    final Future<String?> a = fetch(forceRefresh: true);
    final Future<String?> b = fetch(forceRefresh: true);
    expect(auth.calls, <bool>[true]);

    gate.complete('fresh');
    expect(await a, 'fresh');
    expect(await b, 'fresh');

    // After it finished, the next forced refresh asks again.
    auth.next = () async => 'fresher';
    expect(await fetch(forceRefresh: true), 'fresher');
    expect(auth.calls, <bool>[true, true]);
  });

  test('non-forced requests are never merged', () async {
    final FakeAuthService auth = FakeAuthService(user: _user);
    final TokenFetcher fetch = tokenFetcherFor(auth);
    await Future.wait(<Future<String?>>[
      fetch(forceRefresh: false),
      fetch(forceRefresh: false),
    ]);
    expect(auth.calls, <bool>[false, false]);
  });

  test('a failed refresh propagates, and the next one tries again', () async {
    final FakeAuthService auth = FakeAuthService(user: _user);
    auth.next = () async => throw const AuthException(AuthFailure.network);
    final TokenFetcher fetch = tokenFetcherFor(auth);

    await expectLater(
      fetch(forceRefresh: true),
      throwsA(isA<AuthException>()),
    );

    auth.next = () async => 'recovered';
    expect(await fetch(forceRefresh: true), 'recovered');
    expect(auth.calls, <bool>[true, true]);
  });

  test('a synchronous throw from the service is also an async failure',
      () async {
    final FakeAuthService auth = FakeAuthService(user: _user);
    auth.next = () => throw StateError('boom');
    final TokenFetcher fetch = tokenFetcherFor(auth);
    await expectLater(fetch(forceRefresh: true), throwsA(isA<StateError>()));
    auth.next = () async => 'ok';
    expect(await fetch(forceRefresh: true), 'ok');
  });
}
