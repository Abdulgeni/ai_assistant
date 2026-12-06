import 'package:ai_assistant/core/network/sse_client.dart';
import 'package:ai_assistant/data/auth/auth_token_provider.dart';
import 'package:ai_assistant/data/auth/firebase_auth_service.dart';
import 'package:ai_assistant/data/local/app_database.dart';
import 'package:ai_assistant/data/repositories/ai_repository_impl.dart';
import 'package:ai_assistant/data/repositories/chat_repository_impl.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/providers/core_providers.dart';
import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';

final appDatabaseProvider = Provider<AppDatabase>((ref) {
  final AppDatabase database = AppDatabase();
  ref.onDispose(database.close);
  return database;
});

final dioProvider = Provider<Dio>((ref) {
  final Dio dio = Dio(
    BaseOptions(
      baseUrl: ref.watch(appConfigProvider).gatewayBaseUrl,
      connectTimeout: const Duration(seconds: 15),
      sendTimeout: const Duration(seconds: 30),
      // receiveTimeout is intentionally unset: SseClient owns stream timeouts.
    ),
  );
  ref.onDispose(dio.close);
  return dio;
});

final sseClientProvider = Provider<SseClient>(
  (ref) => SseClient(ref.watch(dioProvider)),
);

/// The signed-in user's Firebase token (refreshed on demand, concurrent
/// refreshes shared). Debug builds fall back to `DEV_AUTH_TOKEN` while nobody
/// is signed in, which only works against a gateway in hs256 dev mode.
final authTokenProviderProvider = Provider<AuthTokenProvider>((ref) {
  final AuthService auth = ref.watch(authServiceProvider);
  final String devToken = ref.watch(appConfigProvider).devAuthToken;
  return tokenFetcherFor(
    auth,
    devFallbackToken: kDebugMode ? devToken : null,
  );
});

/// The real implementations of the dependencies `core_providers.dart` leaves
/// abstract. Tests pass fakes instead of calling this.
List<Override> productionOverrides() => <Override>[
      authServiceProvider.overrideWith(
        (ref) => FirebaseAuthService(FirebaseAuth.instance),
      ),
      chatRepositoryProvider.overrideWith(
        (ref) => ChatRepositoryImpl(ref.watch(appDatabaseProvider)),
      ),
      llmClientProvider.overrideWith(
        (ref) => GatewayLlmClient(
          sseClient: ref.watch(sseClientProvider),
          authTokenProvider: ref.watch(authTokenProviderProvider),
        ),
      ),
    ];
