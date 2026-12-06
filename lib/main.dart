import 'package:ai_assistant/app.dart';
import 'package:ai_assistant/bootstrap.dart';
import 'package:ai_assistant/core/theme/font_licenses.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  registerFontLicenses();
  await Firebase.initializeApp();
  runApp(
    ProviderScope(
      overrides: productionOverrides(),
      child: const AppRoot(),
    ),
  );
}
