import 'package:ai_assistant/core/config/app_config.dart';
import 'package:ai_assistant/core/network/sse_client.dart';
import 'package:ai_assistant/data/auth/auth_token_provider.dart';
import 'package:ai_assistant/data/local/app_database.dart';
import 'package:ai_assistant/data/repositories/ai_repository_impl.dart';
import 'package:ai_assistant/data/repositories/chat_repository_impl.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:ai_assistant/presentation/providers/auth_providers.dart';
import 'package:ai_assistant/presentation/providers/core_providers.dart';
import 'package:ai_assistant/presentation/providers/gateway_url_providers.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The signed-in user's own database. With nobody signed in there is no
/// database at all: failing here is deliberate, so chats can never end up in
/// a file shared between users.
final appDatabaseProvider = Provider<AppDatabase>((ref) {
  final String? userId = ref.watch(currentUserIdProvider);
  if (userId == null) {
    throw StateError('The chat database needs a signed-in user.');
  }
  final AppDatabase database = AppDatabase.forUser(userId);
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
/// abstract, for the scope of [userId] (null when signed out). `AppHost`
/// supplies the auth service and user id itself. Tests pass fakes instead.
List<Override> productionOverrides({String? userId}) => <Override>[
      // The gateway address the user chose (if any) wins over the built-in one.
      appConfigProvider.overrideWith(
        (ref) => withGatewayOverride(
          AppConfig.fromEnvironment(),
          ref.watch(gatewayUrlProvider),
        ),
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
