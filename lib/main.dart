import 'package:ai_assistant/app.dart';
import 'package:ai_assistant/app_host.dart';
import 'package:ai_assistant/bootstrap.dart';
import 'package:ai_assistant/core/theme/font_licenses.dart';
import 'package:ai_assistant/data/auth/firebase_auth_service.dart';
import 'package:ai_assistant/data/settings/prefs_gateway_url_store.dart';
import 'package:ai_assistant/data/settings/prefs_settings_store.dart';
import 'package:ai_assistant/presentation/providers/app_settings_providers.dart';
import 'package:ai_assistant/presentation/providers/gateway_url_providers.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  registerFontLicenses();
  await Firebase.initializeApp();
  final PrefsSettingsStore settings = PrefsSettingsStore(
    await SharedPreferences.getInstance(),
  );
  final PrefsGatewayUrlStore gatewayStore = PrefsGatewayUrlStore(
    await SharedPreferences.getInstance(),
  );
  runApp(
    AppHost(
      auth: FirebaseAuthService(FirebaseAuth.instance),
      overridesFor: (String? userId) => <Override>[
        settingsStoreProvider.overrideWithValue(settings),
        gatewayUrlStoreProvider.overrideWithValue(gatewayStore),
        ...productionOverrides(userId: userId),
      ],
      child: const AppRoot(),
    ),
  );
}
