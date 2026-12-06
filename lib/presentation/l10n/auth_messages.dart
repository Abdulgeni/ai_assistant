import 'package:ai_assistant/core/localization/l10n.dart';
import 'package:ai_assistant/domain/auth_service.dart';
import 'package:flutter/widgets.dart';

/// The user-facing text for a sign-in failure.
String authFailureMessage(BuildContext context, AuthFailure failure) =>
    switch (failure) {
      AuthFailure.invalidCredentials => context.l10n.authInvalidCredentials,
      AuthFailure.emailInUse => context.l10n.authEmailInUse,
      AuthFailure.weakPassword => context.l10n.authWeakPassword,
      AuthFailure.invalidEmail => context.l10n.authInvalidEmail,
      AuthFailure.tooManyRequests => context.l10n.authTooManyRequests,
      AuthFailure.userDisabled => context.l10n.authUserDisabled,
      AuthFailure.network => context.l10n.authNetwork,
      AuthFailure.unknown => context.l10n.authUnknown,
    };
