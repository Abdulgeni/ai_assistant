import 'package:ai_assistant/data/settings/prefs_gateway_url_store.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<PrefsGatewayUrlStore> storeWith(Map<String, Object> initial) async {
  SharedPreferences.setMockInitialValues(initial);
  return PrefsGatewayUrlStore(await SharedPreferences.getInstance());
}

void main() {
  test('reads null when nothing is saved', () async {
    expect((await storeWith(<String, Object>{})).url, isNull);
  });

  test('saved address reads back, also from a new store', () async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    PrefsGatewayUrlStore(prefs).setUrl('https://gw.example.com');
    await Future<void>.delayed(Duration.zero);
    expect(PrefsGatewayUrlStore(prefs).url, 'https://gw.example.com');
  });

  test('setUrl(null) forgets the address', () async {
    final PrefsGatewayUrlStore store = await storeWith(
      <String, Object>{'settings.gatewayUrl': 'https://gw.example.com'},
    );
    expect(store.url, 'https://gw.example.com');
    store.setUrl(null);
    await Future<void>.delayed(Duration.zero);
    expect(store.url, isNull);
  });

  test('wrongly typed or unacceptable stored values read as null', () async {
    expect(
      (await storeWith(<String, Object>{'settings.gatewayUrl': 42})).url,
      isNull,
    );
    expect(
      (await storeWith(<String, Object>{'settings.gatewayUrl': 'ftp://x.y'}))
          .url,
      isNull,
    );
    expect(
      (await storeWith(<String, Object>{'settings.gatewayUrl': 'junk'})).url,
      isNull,
    );
  });
}
