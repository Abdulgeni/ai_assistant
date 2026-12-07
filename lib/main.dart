import 'package:ai_assistant/app.dart';
import 'package:ai_assistant/app_host.dart';
import 'package:ai_assistant/bootstrap.dart';
import 'package:ai_assistant/core/theme/font_licenses.dart';
import 'package:ai_assistant/data/auth/firebase_auth_service.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  registerFontLicenses();
  await Firebase.initializeApp();
  runApp(
    AppHost(
      auth: FirebaseAuthService(FirebaseAuth.instance),
      overridesFor: (String? userId) => productionOverrides(userId: userId),
      child: const AppRoot(),
    ),
  );
}
