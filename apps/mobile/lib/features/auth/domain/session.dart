import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';

/// Roles the API knows. Patients and doctors use the app; clinic admins are sent to the web
/// dashboard (the app only shows them a pointer).
enum UserRole {
  patient('PATIENT'),
  doctor('DOCTOR'),
  clinicAdmin('CLINIC_ADMIN');

  const UserRole(this.wireValue);

  /// The value of `role` in the API's JSON.
  final String wireValue;

  static UserRole? fromWire(Object? value) {
    for (final role in values) {
      if (role.wireValue == value) return role;
    }
    return null;
  }
}

/// The signed-in user (the API's `Me`, minus fields the app does not use yet).
@immutable
class AuthUser {
  const AuthUser({
    required this.id,
    required this.fullName,
    required this.email,
    required this.role,
    this.doctorId,
  });

  /// Throws an [AppFailure] when the payload is not a user we understand, so a malformed
  /// response surfaces as a normal error instead of a cast exception deep in the UI.
  factory AuthUser.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final id = json['id'];
      final fullName = json['fullName'];
      final email = json['email'];
      final role = UserRole.fromWire(json['role']);
      if (id is String && fullName is String && email is String && role != null) {
        final doctorId = json['doctorId'];
        return AuthUser(
          id: id,
          fullName: fullName,
          email: email,
          role: role,
          doctorId: doctorId is String && doctorId.isNotEmpty ? doctorId : null,
        );
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed user payload');
  }

  final String id;
  final String fullName;
  final String email;
  final UserRole role;

  /// The doctor profile this account is linked to (doctors only).
  final String? doctorId;

  /// Up to two initials for the avatar.
  String get initials {
    final parts = fullName.trim().split(RegExp(r'\s+')).where((part) => part.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    final letters = parts.take(2).map((part) => String.fromCharCode(part.runes.first));
    return letters.join().toUpperCase();
  }
}

/// A signed-in session: the user plus the bearer tokens (`X-Client: mobile` mode).
///
/// Security: only the refresh token is ever persisted (in the platform keystore); the short-lived
/// access token lives in memory and is re-issued on every app start.
@immutable
class Session {
  const Session({required this.user, required this.accessToken, required this.refreshToken});

  /// Parses the API's mobile session body `{ user, accessToken, refreshToken, expiresIn }`.
  factory Session.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final access = json['accessToken'];
      final refresh = json['refreshToken'];
      if (access is String && refresh is String && access.isNotEmpty && refresh.isNotEmpty) {
        return Session(
          user: AuthUser.fromJson(json['user']),
          accessToken: access,
          refreshToken: refresh,
        );
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed session payload');
  }

  final AuthUser user;
  final String accessToken;
  final String refreshToken;

  UserRole get role => user.role;
}
