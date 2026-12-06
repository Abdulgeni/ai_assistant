import 'package:ai_assistant/domain/auth_service.dart';

/// Same shape as the gateway client's token callback.
typedef TokenFetcher = Future<String?> Function({required bool forceRefresh});

/// Builds the token callback for the gateway client.
///
///  * Signed in: the provider's token. Concurrent forced refreshes share one
///    request, so a burst of 401s cannot trigger a burst of refreshes.
///  * Signed out: [devFallbackToken] (development builds only, passed in by the
///    caller), otherwise null.
///
/// Errors from the provider propagate; the caller turns them into an
/// "unauthorized" failure.
TokenFetcher tokenFetcherFor(AuthService auth, {String? devFallbackToken}) {
  Future<String?>? refreshing;

  return ({required bool forceRefresh}) {
    if (auth.currentUser == null) {
      final String? fallback = devFallbackToken;
      return Future<String?>.value(
        fallback == null || fallback.isEmpty ? null : fallback,
      );
    }
    if (!forceRefresh) {
      return Future<String?>.sync(() => auth.idToken(forceRefresh: false));
    }
    final Future<String?>? inFlight = refreshing;
    if (inFlight != null) return inFlight;
    final Future<String?> started =
        Future<String?>.sync(() => auth.idToken(forceRefresh: true))
            .whenComplete(() => refreshing = null);
    refreshing = started;
    return started;
  };
}
