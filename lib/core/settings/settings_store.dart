import 'package:flutter/material.dart';

/// Where the user's language and theme choices live. Reads are synchronous
/// (the values are loaded before the app starts); writes persist in the
/// background.
abstract interface class SettingsStore {
  /// Null means "follow the device".
  Locale? get locale;

  ThemeMode get themeMode;

  void setLocale(Locale? locale);

  void setThemeMode(ThemeMode mode);
}

/// Keeps choices in memory only. The default in tests.
final class InMemorySettingsStore implements SettingsStore {
  InMemorySettingsStore({this.locale, this.themeMode = ThemeMode.system});

  @override
  Locale? locale;

  @override
  ThemeMode themeMode;

  @override
  void setLocale(Locale? locale) => this.locale = locale;

  @override
  void setThemeMode(ThemeMode mode) => themeMode = mode;
}
