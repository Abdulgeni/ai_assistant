import 'package:ai_assistant/core/config/app_config.dart';
import 'package:ai_assistant/core/localization/generated/app_localizations.dart';
import 'package:ai_assistant/domain/gateway_url_store.dart';
import 'package:ai_assistant/presentation/providers/core_providers.dart';
import 'package:ai_assistant/presentation/providers/gateway_url_providers.dart';
import 'package:ai_assistant/presentation/screens/sign_in_screen.dart';
import 'package:ai_assistant/presentation/widgets/gateway_url_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

Widget harness(
  InMemoryGatewayUrlStore store, {
  Locale locale = const Locale('en'),
  Widget? home,
}) {
  return ProviderScope(
    overrides: <Override>[
      gatewayUrlStoreProvider.overrideWithValue(store),
      appConfigProvider.overrideWith(
        (ref) => withGatewayOverride(
          const AppConfig(gatewayBaseUrl: '', devAuthToken: ''),
          ref.watch(gatewayUrlProvider),
        ),
      ),
    ],
    child: MaterialApp(
      locale: locale,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home ??
          Scaffold(
            body: Builder(
              builder: (BuildContext context) => TextButton(
                onPressed: () => openGatewayUrlDialog(context),
                child: const Text('open'),
              ),
            ),
          ),
    ),
  );
}

Future<void> openDialog(WidgetTester tester) async {
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('saving a valid address stores it and closes the dialog',
      (WidgetTester tester) async {
    final InMemoryGatewayUrlStore store = InMemoryGatewayUrlStore();
    await tester.pumpWidget(harness(store));
    await openDialog(tester);

    await tester.enterText(find.byType(TextField), 'https://gw.example.com/');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(store.url, 'https://gw.example.com');
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('an invalid address shows an error and keeps the dialog open',
      (WidgetTester tester) async {
    final InMemoryGatewayUrlStore store = InMemoryGatewayUrlStore();
    await tester.pumpWidget(harness(store));
    await openDialog(tester);

    await tester.enterText(find.byType(TextField), 'not an address');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(store.url, isNull);
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(find.textContaining('https://gateway.example.com'), findsWidgets);
  });

  testWidgets('shows the current address and "Use default" clears it',
      (WidgetTester tester) async {
    final InMemoryGatewayUrlStore store =
        InMemoryGatewayUrlStore('https://old.example.com');
    await tester.pumpWidget(harness(store));
    await openDialog(tester);

    expect(find.text('https://old.example.com'), findsOneWidget);
    await tester.tap(find.text('Use default'));
    await tester.pumpAndSettle();

    expect(store.url, isNull);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('cancel changes nothing', (WidgetTester tester) async {
    final InMemoryGatewayUrlStore store =
        InMemoryGatewayUrlStore('https://old.example.com');
    await tester.pumpWidget(harness(store));
    await openDialog(tester);

    await tester.enterText(find.byType(TextField), 'https://new.example.com');
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(store.url, 'https://old.example.com');
  });

  testWidgets('the address field stays left-to-right in Arabic',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      harness(InMemoryGatewayUrlStore(), locale: const Locale('ar')),
    );
    await openDialog(tester);

    expect(find.text('عنوان الخادم'), findsWidgets);
    final TextField field = tester.widget<TextField>(find.byType(TextField));
    expect(field.textDirection, TextDirection.ltr);
  });

  testWidgets('the sign-in screen has a button that opens the dialog',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      harness(InMemoryGatewayUrlStore(), home: const SignInScreen()),
    );
    await tester.tap(find.byTooltip('Server address'));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
  });
}
