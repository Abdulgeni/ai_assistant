import 'package:ai_assistant/data/auth/auth_error_mapping.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('known Firebase codes map to failures', () {
    const Map<String, AuthFailure> expected = <String, AuthFailure>{
      'invalid-credential': AuthFailure.invalidCredentials,
      'invalid-login-credentials': AuthFailure.invalidCredentials,
      'wrong-password': AuthFailure.invalidCredentials,
      'user-not-found': AuthFailure.invalidCredentials,
      'email-already-in-use': AuthFailure.emailInUse,
      'weak-password': AuthFailure.weakPassword,
      'invalid-email': AuthFailure.invalidEmail,
      'too-many-requests': AuthFailure.tooManyRequests,
      'user-disabled': AuthFailure.userDisabled,
      'network-request-failed': AuthFailure.network,
    };
    expected.forEach((String code, AuthFailure failure) {
      expect(mapAuthErrorCode(code), failure, reason: code);
    });
  });

  test('wrong password and unknown account are indistinguishable', () {
    expect(
      mapAuthErrorCode('wrong-password'),
      mapAuthErrorCode('user-not-found'),
    );
  });

  test('anything else is unknown', () {
    for (final String code in <String>[
      '',
      'operation-not-allowed',
      'something-new',
      'INVALID-CREDENTIAL',
    ]) {
      expect(mapAuthErrorCode(code), AuthFailure.unknown, reason: code);
    }
  });
}
