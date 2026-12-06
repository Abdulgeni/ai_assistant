import 'package:ai_assistant/domain/auth_service.dart';

/// Maps a Firebase Auth error code to an [AuthFailure].
///
/// Wrong password and unknown account are deliberately the same failure: the
/// UI must not reveal whether an email has an account.
AuthFailure mapAuthErrorCode(String code) => switch (code) {
      'invalid-credential' ||
      'invalid-login-credentials' ||
      'wrong-password' ||
      'user-not-found' =>
        AuthFailure.invalidCredentials,
      'email-already-in-use' => AuthFailure.emailInUse,
      'weak-password' => AuthFailure.weakPassword,
      'invalid-email' => AuthFailure.invalidEmail,
      'too-many-requests' => AuthFailure.tooManyRequests,
      'user-disabled' => AuthFailure.userDisabled,
      'network-request-failed' => AuthFailure.network,
      _ => AuthFailure.unknown,
    };
