import 'package:ai_assistant/data/local/database_naming.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('each user gets their own file name', () {
    expect(databaseNameForUser('abc123'), 'ai_assistant_u_abc123');
    expect(databaseNameForUser('abc123'), isNot(databaseNameForUser('abc124')));
  });

  test('it never collides with the old shared database', () {
    expect(databaseNameForUser('a'), isNot('ai_assistant'));
  });

  test('letters and digits up to 128 characters are accepted', () {
    expect(databaseNameForUser('A' * 128), 'ai_assistant_u_${'A' * 128}');
  });

  test('anything that could escape or collide is refused', () {
    for (final String bad in <String>[
      '',
      '../x',
      'a/b',
      r'a\b',
      'a.b',
      'a b',
      'a_b',
      'a-b',
      'س',
      'a' * 129,
      'a\u0000b',
    ]) {
      expect(() => databaseNameForUser(bad), throwsArgumentError, reason: bad);
    }
  });

  test('the error never contains the id itself', () {
    expect(
      () => databaseNameForUser('secret/../id'),
      throwsA(
        isA<ArgumentError>().having(
          (ArgumentError e) => e.toString().contains('secret'),
          'mentions the id',
          isFalse,
        ),
      ),
    );
  });
}
