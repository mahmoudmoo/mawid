import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctors/data/dio_doctors_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockDio extends Mock implements Dio {}

Response<T> _ok<T>(T? data) =>
    Response<T>(requestOptions: RequestOptions(), statusCode: 200, data: data);

Map<String, Object> _doctorJson({String id = 'd1'}) => {
  'id': id,
  'nameEn': 'Dr. Ahmed Samir',
  'nameAr': 'د. أحمد سمير',
  'specialty': {'key': 'dentistry', 'nameEn': 'Dentistry', 'nameAr': 'أسنان'},
  'bioEn': '',
  'bioAr': '',
  'feeEgp': 300,
  'visitMinutes': 30,
  'ratingAvg': 4.9,
  'ratingCount': 128,
};

void main() {
  late _MockDio dio;
  late DioDoctorsRepository repository;

  setUp(() {
    dio = _MockDio();
    repository = DioDoctorsRepository(dio);
  });

  test('specialties GETs /specialties and decodes them', () async {
    when(() => dio.get<List<dynamic>>('/specialties')).thenAnswer(
      (_) async => _ok<List<dynamic>>([
        {'key': 'dentistry', 'nameEn': 'Dentistry', 'nameAr': 'أسنان'},
      ]),
    );

    final result = await repository.specialties();

    expect(result.single.key, 'dentistry');
    expect(result.single.name('ar'), 'أسنان');
    expect(result.single.name('en'), 'Dentistry');
  });

  test('doctors sends no specialty filter for "All"', () async {
    when(
      () => dio.get<List<dynamic>>('/doctors', queryParameters: any(named: 'queryParameters')),
    ).thenAnswer((_) async => _ok<List<dynamic>>([_doctorJson()]));

    final result = await repository.doctors();

    expect(result.single.feeEgp, 300);
    expect(result.single.ratingAvg, 4.9);
    verify(
      () => dio.get<List<dynamic>>('/doctors', queryParameters: <String, dynamic>{}),
    ).called(1);
  });

  test('doctors filters by specialty key', () async {
    when(
      () => dio.get<List<dynamic>>('/doctors', queryParameters: any(named: 'queryParameters')),
    ).thenAnswer((_) async => _ok<List<dynamic>>([_doctorJson()]));

    await repository.doctors(specialtyKey: 'dentistry');

    verify(
      () => dio.get<List<dynamic>>('/doctors', queryParameters: {'specialty': 'dentistry'}),
    ).called(1);
  });

  test('doctor GETs one doctor with the id encoded', () async {
    when(
      () => dio.get<Map<String, dynamic>>('/doctors/a%2Fb'),
    ).thenAnswer((_) async => _ok<Map<String, dynamic>>(_doctorJson(id: 'a/b')));

    final doctor = await repository.doctor('a/b');

    expect(doctor.id, 'a/b');
  });

  test('a body without the expected list is an unknown failure', () async {
    when(
      () => dio.get<List<dynamic>>('/specialties'),
    ).thenAnswer((_) async => _ok<List<dynamic>>(null));

    await expectLater(
      repository.specialties(),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('a malformed doctor is an unknown failure, not a cast error', () async {
    when(
      () => dio.get<Map<String, dynamic>>('/doctors/d1'),
    ).thenAnswer((_) async => _ok<Map<String, dynamic>>({'id': 'd1'}));

    await expectLater(
      repository.doctor('d1'),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
    );
  });

  test('dio errors surface as typed failures', () async {
    when(
      () => dio.get<List<dynamic>>('/doctors', queryParameters: any(named: 'queryParameters')),
    ).thenThrow(
      DioException(requestOptions: RequestOptions(), type: DioExceptionType.connectionError),
    );

    await expectLater(
      repository.doctors(),
      throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.network)),
    );
  });
}
