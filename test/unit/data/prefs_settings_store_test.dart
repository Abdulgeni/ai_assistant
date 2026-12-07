import 'package:ai_assistant/core/settings/settings_store.dart';
import 'package:ai_assistant/data/settings/prefs_settings_store.dart';
import 'package:ai_assistant/presentation/providers/app_settings_providers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<PrefsSettingsStore> _store([Map<String, Object> initial = const <String, Object>{}]) async {
  SharedPreferences.setMockInitialValues(initial);
  return PrefsSettingsStore(await SharedPreferences.getInstance());
}

void main() {
  test('defaults: follow the device, system theme', () async {
    final PrefsSettingsStore store = await _store();
    expect(store.locale, isNull);
    expect(store.themeMode, ThemeMode.system);
  });

  test('choices are read back, including after a "restart"', () async {
    final PrefsSettingsStore first = await _store();
    first.setLocale(const Locale('ar'));
    first.setThemeMode(ThemeMode.dark);
    expect(first.locale, const Locale('ar'));
    expect(first.themeMode, ThemeMode.dark);

    // Same underlying preferences, new store object: what a restart does.
    final PrefsSettingsStore second = PrefsSettingsStore(await SharedPreferences.getInstance());
    expect(second.locale, const Locale('ar'));
    expect(second.themeMode, ThemeMode.dark);
  });

  test('clearing the language goes back to following the device', () async {
    final PrefsSettingsStore store = await _store(<String, Object>{
      PrefsSettingsStore.localeKey: 'en',
    });
    expect(store.locale, const Locale('en'));
    store.setLocale(null);
    expect(store.locale, isNull);
  });

  test('unknown stored values fall back to defaults instead of throwing', () async {
    final PrefsSettingsStore store = await _store(<String, Object>{
      PrefsSettingsStore.localeKey: 'fr',
      PrefsSettingsStore.themeKey: 'neon',
    });
    expect(store.locale, isNull);
    expect(store.themeMode, ThemeMode.system);
  });

  test('wrongly typed stored values also fall back', () async {
    final PrefsSettingsStore store = await _store(<String, Object>{
      PrefsSettingsStore.localeKey: 3,
      PrefsSettingsStore.themeKey: true,
    });
    expect(store.locale, isNull);
    expect(store.themeMode, ThemeMode.system);
  });

  test('controllers write through to the store and start from it', () {
    final SettingsStore store = InMemorySettingsStore(
      locale: const Locale('ar'),
      themeMode: ThemeMode.light,
    );
    ProviderContainer make() => ProviderContainer(
          overrides: <Override>[settingsStoreProvider.overrideWithValue(store)],
        );

    final ProviderContainer a = make();
    addTearDown(a.dispose);
    expect(a.read(localeProvider), const Locale('ar'));
    expect(a.read(themeModeProvider), ThemeMode.light);

    a.read(localeProvider.notifier).setLocale(const Locale('en'));
    a.read(themeModeProvider.notifier).setThemeMode(ThemeMode.dark);
    expect(store.locale, const Locale('en'));
    expect(store.themeMode, ThemeMode.dark);

    // A fresh container (a new user's scope) sees the saved choices.
    final ProviderContainer b = make();
    addTearDown(b.dispose);
    expect(b.read(localeProvider), const Locale('en'));
    expect(b.read(themeModeProvider), ThemeMode.dark);
  });
}
