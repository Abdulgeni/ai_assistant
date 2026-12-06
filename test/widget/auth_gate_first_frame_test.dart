import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/screens/auth_gate.dart';
import 'package:ai_assistant/presentation/screens/sign_in_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_auth_service.dart';

Widget _app(FakeAuthService auth) => ProviderScope(
      overrides: <Override>[authServiceProvider.overrideWithValue(auth)],
      child: const MaterialApp(
        home: AuthGate(signedIn: Scaffold(body: Text('CHAT-SCREEN'))),
      ),
    );

void main() {
  testWidgets('a known user sees the chat on the very first frame',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      _app(FakeAuthService(user: const AuthUser(uid: 'u'))),
    );
    expect(find.text('CHAT-SCREEN'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('nobody known: a spinner first, never the sign-in form',
      (WidgetTester tester) async {
    await tester.pumpWidget(_app(FakeAuthService()));
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.byType(SignInScreen), findsNothing);
    expect(find.text('CHAT-SCREEN'), findsNothing);
  });
}
