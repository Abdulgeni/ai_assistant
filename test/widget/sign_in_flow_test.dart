import 'package:ai_assistant/core/localization/generated/app_localizations.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/screens/auth_gate.dart';
import 'package:ai_assistant/presentation/screens/sign_in_screen.dart';
import 'package:ai_assistant/presentation/widgets/auth/sign_out_button.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_auth_service.dart';

Widget _app(FakeAuthService auth, {Locale locale = const Locale('en')}) =>
    ProviderScope(
      overrides: <Override>[authServiceProvider.overrideWithValue(auth)],
      child: MaterialApp(
        locale: locale,
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: const AuthGate(
          signedIn: Scaffold(
            body: Center(child: Text('CHAT-SCREEN')),
            floatingActionButton: SignOutButton(),
          ),
        ),
      ),
    );

Finder get _emailField => find.byType(TextFormField).first;
Finder get _passwordField => find.byType(TextFormField).last;

void main() {
  testWidgets('shows a spinner first, then sign-in when signed out',
      (WidgetTester tester) async {
    await tester.pumpWidget(_app(FakeAuthService()));
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.pump();
    expect(find.byType(SignInScreen), findsOneWidget);
    expect(find.text('CHAT-SCREEN'), findsNothing);
  });

  testWidgets('a signed-in user goes straight to the chat',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      _app(FakeAuthService(user: const AuthUser(uid: 'u'))),
    );
    await tester.pump();
    expect(find.text('CHAT-SCREEN'), findsOneWidget);
    expect(find.byType(SignInScreen), findsNothing);
  });

  testWidgets('empty fields are rejected without calling the service',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_app(auth));
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pump();
    expect(find.text('Required'), findsNWidgets(2));
    expect(auth.calls, isEmpty);
  });

  testWidgets('signing in opens the chat, and signing out comes back',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_app(auth));
    await tester.pump();
    await tester.enterText(_emailField, 'a@b.co');
    await tester.enterText(_passwordField, 'secret-pass');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(auth.calls, <String>['signIn:a@b.co']);
    expect(find.text('CHAT-SCREEN'), findsOneWidget);

    await tester.tap(find.byType(SignOutButton));
    await tester.pumpAndSettle();
    expect(auth.calls.last, 'signOut');
    expect(find.byType(SignInScreen), findsOneWidget);
  });

  testWidgets('a wrong password shows one generic message and stays put',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService()
      ..failNext = const AuthException(AuthFailure.invalidCredentials);
    await tester.pumpWidget(_app(auth));
    await tester.pump();
    await tester.enterText(_emailField, 'a@b.co');
    await tester.enterText(_passwordField, 'nope');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Incorrect email or password.'), findsOneWidget);
    expect(find.byType(SignInScreen), findsOneWidget);
    // The button works again (not stuck busy).
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Sign in'))
          .onPressed,
      isNotNull,
    );
  });

  testWidgets('create-account mode calls sign-up',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_app(auth));
    await tester.pump();
    await tester.tap(find.text('New here? Create an account'));
    await tester.pump();
    expect(find.text('Forgot password?'), findsNothing);
    await tester.enterText(_emailField, 'new@b.co');
    await tester.enterText(_passwordField, 'longenough');
    await tester.tap(find.widgetWithText(FilledButton, 'Create account'));
    await tester.pumpAndSettle();
    expect(auth.calls, <String>['signUp:new@b.co']);
    expect(find.text('CHAT-SCREEN'), findsOneWidget);
  });

  testWidgets('password reset needs an email, then confirms generically',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_app(auth));
    await tester.pump();

    await tester.tap(find.text('Forgot password?'));
    await tester.pump();
    expect(find.text('Enter a valid email address.'), findsOneWidget);
    expect(auth.calls, isEmpty);

    await tester.enterText(_emailField, 'a@b.co');
    await tester.tap(find.text('Forgot password?'));
    await tester.pumpAndSettle();
    expect(auth.calls, <String>['reset:a@b.co']);
    expect(
      find.text('If an account exists for this email, a reset link was sent.'),
      findsOneWidget,
    );
  });

  testWidgets('the password field hides text until toggled',
      (WidgetTester tester) async {
    await tester.pumpWidget(_app(FakeAuthService()));
    await tester.pump();
    EditableText field() => tester.widget<EditableText>(
          find.descendant(
            of: _passwordField,
            matching: find.byType(EditableText),
          ),
        );
    expect(field().obscureText, isTrue);
    await tester.tap(find.byTooltip('Show password'));
    await tester.pump();
    expect(field().obscureText, isFalse);
  });

  testWidgets('Arabic: right-to-left layout and Arabic text',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      _app(FakeAuthService(), locale: const Locale('ar')),
    );
    await tester.pump();
    expect(
      Directionality.of(tester.element(find.byType(SignInScreen))),
      TextDirection.rtl,
    );
    expect(find.text('تسجيل الدخول'), findsWidgets);
    expect(find.text('البريد الإلكتروني'), findsOneWidget);
  });
}
