import 'package:ai_assistant/domain/gateway_url.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  String? norm(String s, {bool cleartext = false}) =>
      normalizeGatewayUrl(s, allowCleartext: cleartext);

  test('accepts https and strips a trailing slash and whitespace', () {
    expect(norm('https://gw.example.com'), 'https://gw.example.com');
    expect(norm('  https://gw.example.com/  '), 'https://gw.example.com');
    expect(norm('HTTPS://GW.Example.com'), 'https://gw.example.com');
  });

  test('keeps an explicit port', () {
    expect(norm('https://gw.example.com:8443'), 'https://gw.example.com:8443');
  });

  test('http only when cleartext is allowed', () {
    expect(norm('http://192.168.1.5:8080'), isNull);
    expect(
      norm('http://192.168.1.5:8080', cleartext: true),
      'http://192.168.1.5:8080',
    );
  });

  test('refuses other schemes and missing parts', () {
    expect(norm(''), isNull);
    expect(norm('   '), isNull);
    expect(norm('gw.example.com'), isNull);
    expect(norm('localhost:8080'), isNull);
    expect(norm('ftp://gw.example.com', cleartext: true), isNull);
    expect(norm('https://'), isNull);
    expect(norm('javascript:alert(1)', cleartext: true), isNull);
  });

  test('refuses paths, queries, fragments and credentials', () {
    expect(norm('https://gw.example.com/v1'), isNull);
    expect(norm('https://gw.example.com/?a=1'), isNull);
    expect(norm('https://gw.example.com/#x'), isNull);
    expect(norm('https://user:pw@gw.example.com'), isNull);
  });

  test('refuses very long input', () {
    expect(norm('https://${'a' * 3000}.com'), isNull);
  });
}
