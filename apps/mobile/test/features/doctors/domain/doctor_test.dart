import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';

import '../../../helpers/fakes.dart';

void main() {
  test('initials skip the title in both languages', () {
    final doctor = makeDoctor();

    expect(doctor.initials('en'), 'AS');
    expect(doctor.initials('ar'), 'أس');
  });

  test('initials fall back to a question mark for an empty name', () {
    expect(makeDoctor(nameEn: ' ').initials('en'), '?');
  });

  test('name follows the language', () {
    final doctor = makeDoctor();

    expect(doctor.name('en'), 'Dr. Ahmed Samir');
    expect(doctor.name('ar'), 'د. أحمد سمير');
  });

  test('fromJson rejects a malformed payload with a typed failure', () {
    expect(
      () => Doctor.fromJson(const {'id': 'x'}),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
    expect(
      () => Specialty.fromJson('nope'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('specialties are equal by key', () {
    expect(
      const Specialty(key: 'a', nameEn: 'A', nameAr: 'أ'),
      const Specialty(key: 'a', nameEn: 'Other', nameAr: 'تاني'),
    );
  });
}
