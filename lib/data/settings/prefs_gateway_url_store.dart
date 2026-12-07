import 'dart:async';

import 'package:ai_assistant/domain/gateway_url.dart';
import 'package:ai_assistant/domain/gateway_url_store.dart';
import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:shared_preferences/shared_preferences.dart';

/// Keeps the gateway address on the device. Reads are synchronous and never
/// throw: a missing, wrongly typed or no-longer-acceptable value reads as null.
final class PrefsGatewayUrlStore implements GatewayUrlStore {
  PrefsGatewayUrlStore(this._prefs);

  static const String _key = 'settings.gatewayUrl';

  final SharedPreferences _prefs;

  @override
  String? get url {
    final Object? stored = _prefs.get(_key);
    if (stored is! String) return null;
    return normalizeGatewayUrl(stored, allowCleartext: !kReleaseMode);
  }

  @override
  void setUrl(String? url) {
    if (url == null) {
      unawaited(_prefs.remove(_key));
    } else {
      unawaited(_prefs.setString(_key, url));
    }
  }
}
