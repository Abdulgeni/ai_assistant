import 'package:ai_assistant/core/config/app_config.dart';
import 'package:ai_assistant/domain/gateway_url.dart';
import 'package:ai_assistant/domain/gateway_url_store.dart';
import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Where the chosen gateway address is kept. In memory unless the app host
/// supplies the persistent store; tests use the default.
final gatewayUrlStoreProvider = Provider<GatewayUrlStore>(
  (ref) => InMemoryGatewayUrlStore(),
);

/// The address the user chose, or null to use the built-in one.
class GatewayUrlController extends Notifier<String?> {
  @override
  String? build() => ref.read(gatewayUrlStoreProvider).url;

  /// Saves [input] when it is an acceptable address. Returns false (and
  /// changes nothing) when it is not.
  bool save(String input) {
    final String? normalized = normalizeGatewayUrl(
      input,
      allowCleartext: !kReleaseMode,
    );
    if (normalized == null) return false;
    ref.read(gatewayUrlStoreProvider).setUrl(normalized);
    state = normalized;
    return true;
  }

  /// Forgets the chosen address and goes back to the built-in one.
  void reset() {
    ref.read(gatewayUrlStoreProvider).setUrl(null);
    state = null;
  }
}

final gatewayUrlProvider = NotifierProvider<GatewayUrlController, String?>(
  GatewayUrlController.new,
);

/// [base] with its gateway address replaced by [chosen] when there is one.
AppConfig withGatewayOverride(AppConfig base, String? chosen) {
  if (chosen == null) return base;
  return AppConfig(
    gatewayBaseUrl: chosen,
    devAuthToken: base.devAuthToken,
  );
}
