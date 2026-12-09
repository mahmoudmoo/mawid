import 'package:flutter/foundation.dart';

/// Roles that can use the mobile app. Clinic admins use the web dashboard only.
enum UserRole { patient, doctor }

/// The signed-in user as the app sees it. MAW-8 adds tokens and the profile.
@immutable
class Session {
  const Session({required this.role});

  final UserRole role;
}
