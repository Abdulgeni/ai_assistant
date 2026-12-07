import 'package:ai_assistant/core/localization/generated/app_localizations.dart';
import 'package:ai_assistant/presentation/providers/app_settings_providers.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/screens/sign_in_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_auth_service.dart';

Widget _app() => ProviderScope(
      overrides: <Override>[
        authServiceProvider.overrideWithValue(FakeAuthService()),
      ],
      child: Consumer(
        builder: (BuildContext context, WidgetRef ref, Widget? child) =>
            MaterialApp(
          locale: ref.watch(localeProvider) ?? const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: const SignInScreen(),
        ),
      ),
    );

void main() {
  testWidgets('the sign-in screen can switch language before signing in',
      (WidgetTester tester) async {
    await tester.pumpWidget(_app());
    expect(find.text('Email'), findsOneWidget);

    await tester.tap(find.byTooltip('Switch language'));
    await tester.pumpAndSettle();
    expect(find.text('البريد الإلكتروني'), findsOneWidget);
    expect(
      Directionality.of(tester.element(find.byType(SignInScreen))),
      TextDirection.rtl,
    );

    await tester.tap(find.byIcon(Icons.translate_rounded));
    await tester.pumpAndSettle();
    expect(find.text('Email'), findsOneWidget);
  });
}
