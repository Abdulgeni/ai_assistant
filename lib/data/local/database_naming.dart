final RegExp _safeUserId = RegExp(r'^[A-Za-z0-9]{1,128}$');

/// The database file name (without extension) for one signed-in user.
///
/// Only letters and digits, 1 to 128 of them, which covers Firebase user ids.
/// Anything else is refused rather than escaped, so a hostile or odd id can
/// never reach another user's file or leave the app's data folder.
String databaseNameForUser(String userId) {
  if (!_safeUserId.hasMatch(userId)) {
    throw ArgumentError.value(userId.length, 'userId.length', 'not a valid user id');
  }
  return 'ai_assistant_u_$userId';
}
