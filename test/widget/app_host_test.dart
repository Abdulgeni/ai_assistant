import 'package:ai_assistant/app_host.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/fake_auth_service.dart';

final StateProvider<int> _counter = StateProvider<int>((ref) => 0);
final Provider<String> _who = Provider<String>((ref) => 'unset');

Widget _host(FakeAuthService auth, List<String?> seen) => AppHost(
      auth: auth,
      overridesFor: (String? userId) {
        seen.add(userId);
        return <Override>[_who.overrideWithValue(userId ?? 'anon')];
      },
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: Consumer(
          builder: (BuildContext context, WidgetRef ref, Widget? child) =>
              GestureDetector(
            onTap: () => ref.read(_counter.notifier).state++,
            child: Text(
              '${ref.watch(_who)}|${ref.watch(currentUserIdProvider)}'
              '|${ref.watch(_counter)}',
            ),
          ),
        ),
      ),
    );

void main() {
  testWidgets('signed out: the scope belongs to nobody',
      (WidgetTester tester) async {
    final List<String?> seen = <String?>[];
    await tester.pumpWidget(_host(FakeAuthService(), seen));
    await tester.pump();
    expect(find.text('anon|null|0'), findsOneWidget);
    expect(seen, <String?>[null]);
  });

  testWidgets('a known user gets their scope on the first frame',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      _host(
        FakeAuthService(user: const AuthUser(uid: 'u9')),
        <String?>[],
      ),
    );
    await tester.pump();
    expect(find.text('u9|u9|0'), findsOneWidget);
  });

  testWidgets('a different user starts from a completely fresh state',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_host(auth, <String?>[]));
    await tester.pump();

    await auth.signInWithEmail(email: 'a@b.co', password: 'x');
    await tester.pumpAndSettle();
    await tester.tap(find.byType(GestureDetector));
    await tester.pump();
    expect(find.text('uid-a@b.co|uid-a@b.co|1'), findsOneWidget);

    await auth.signOut();
    await tester.pumpAndSettle();
    expect(find.text('anon|null|0'), findsOneWidget);

    await auth.signInWithEmail(email: 'b@b.co', password: 'x');
    await tester.pumpAndSettle();
    expect(find.text('uid-b@b.co|uid-b@b.co|0'), findsOneWidget);
  });

  testWidgets('switching straight from one user to another also resets',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_host(auth, <String?>[]));
    await tester.pump();
    await auth.signInWithEmail(email: 'a@b.co', password: 'x');
    await tester.pumpAndSettle();
    await tester.tap(find.byType(GestureDetector));
    await tester.pump();

    await auth.signInWithEmail(email: 'b@b.co', password: 'x');
    await tester.pumpAndSettle();
    expect(find.text('uid-b@b.co|uid-b@b.co|0'), findsOneWidget);
  });

  testWidgets('the same user signing in again keeps their state',
      (WidgetTester tester) async {
    final FakeAuthService auth = FakeAuthService();
    await tester.pumpWidget(_host(auth, <String?>[]));
    await tester.pump();
    await auth.signInWithEmail(email: 'a@b.co', password: 'x');
    await tester.pumpAndSettle();
    await tester.tap(find.byType(GestureDetector));
    await tester.pump();

    await auth.signInWithEmail(email: 'a@b.co', password: 'x');
    await tester.pumpAndSettle();
    expect(find.text('uid-a@b.co|uid-a@b.co|1'), findsOneWidget);
  });
}
