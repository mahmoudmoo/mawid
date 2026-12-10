import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/auth/domain/session.dart';

import '../../../helpers/fakes.dart';

void main() {
  group('UserRole.fromWire', () {
    test('maps the API roles and rejects anything else', () {
      expect(UserRole.fromWire('PATIENT'), UserRole.patient);
      expect(UserRole.fromWire('DOCTOR'), UserRole.doctor);
      expect(UserRole.fromWire('CLINIC_ADMIN'), UserRole.clinicAdmin);
      expect(UserRole.fromWire('ROOT'), isNull);
      expect(UserRole.fromWire(null), isNull);
    });
  });

  group('Session.fromJson', () {
    test('parses the mobile session body', () {
      final session = Session.fromJson(sessionJson(role: 'DOCTOR'));
      expect(session.role, UserRole.doctor);
      expect(session.user.email, 'youssef@example.com');
      expect(session.accessToken, 'access-1');
      expect(session.refreshToken, 'refresh-1');
    });

    test('throws an AppFailure for malformed payloads', () {
      final bad = <Object?>[
        null,
        'x',
        <String, Object>{},
        {...sessionJson(), 'accessToken': ''},
        {...sessionJson(), 'refreshToken': 3},
        {...sessionJson(), 'user': 'x'},
        {
          ...sessionJson(),
          'user': {'id': 'u', 'fullName': 'n', 'email': 'e', 'role': 'ROOT'},
        },
      ];
      for (final json in bad) {
        expect(() => Session.fromJson(json), throwsA(isA<AppFailure>()), reason: '$json');
      }
    });
  });

  group('AuthUser.initials', () {
    test('uses the first letters of the first two words', () {
      expect(makeUser(fullName: 'youssef ali hassan').initials, 'YA');
      expect(makeUser(fullName: 'Mariam').initials, 'M');
      expect(makeUser(fullName: 'يوسف علي').initials, 'يع');
      expect(makeUser(fullName: '   ').initials, '?');
    });
  });
}
