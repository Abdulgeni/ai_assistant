import 'package:ai_assistant/core/settings/settings_store.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Where language and theme are kept. In memory unless the app host supplies
/// the persistent store; tests use the default.
final settingsStoreProvider = Provider<SettingsStore>(
  (ref) => InMemorySettingsStore(),
);

/// User language override. Null means "follow the device".
class LocaleController extends Notifier<Locale?> {
  @override
  Locale? build() => ref.read(settingsStoreProvider).locale;

  void setLocale(Locale? locale) {
    ref.read(settingsStoreProvider).setLocale(locale);
    state = locale;
  }
}

class ThemeModeController extends Notifier<ThemeMode> {
  @override
  ThemeMode build() => ref.read(settingsStoreProvider).themeMode;

  void setThemeMode(ThemeMode mode) {
    ref.read(settingsStoreProvider).setThemeMode(mode);
    state = mode;
  }
}

final localeProvider = NotifierProvider<LocaleController, Locale?>(
  LocaleController.new,
);

final themeModeProvider = NotifierProvider<ThemeModeController, ThemeMode>(
  ThemeModeController.new,
);
