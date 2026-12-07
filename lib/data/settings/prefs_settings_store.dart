import 'dart:async';

import 'package:ai_assistant/core/settings/settings_store.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// [SettingsStore] backed by `SharedPreferences`. Stored values that are not
/// recognised (an old or edited file) fall back to the defaults, never throw.
final class PrefsSettingsStore implements SettingsStore {
  PrefsSettingsStore(this._prefs);

  final SharedPreferences _prefs;

  static const String localeKey = 'settings.locale';
  static const String themeKey = 'settings.themeMode';
  static const Set<String> _languages = <String>{'ar', 'en'};

  @override
  Locale? get locale {
    final Object? code = _prefs.get(localeKey); // untyped: never throws
    return code is String && _languages.contains(code) ? Locale(code) : null;
  }

  @override
  ThemeMode get themeMode {
    final Object? name = _prefs.get(themeKey); // untyped: never throws
    for (final ThemeMode mode in ThemeMode.values) {
      if (mode.name == name) return mode;
    }
    return ThemeMode.system;
  }

  @override
  void setLocale(Locale? locale) {
    if (locale == null) {
      unawaited(_prefs.remove(localeKey));
    } else {
      unawaited(_prefs.setString(localeKey, locale.languageCode));
    }
  }

  @override
  void setThemeMode(ThemeMode mode) {
    unawaited(_prefs.setString(themeKey, mode.name));
  }
}
