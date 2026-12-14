import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/notifications/data/dio_notifications_repository.dart';

import '../../helpers/fakes.dart';

Map<String, Object?> _notification() => {
  'id': 'n1',
  'type': 'BOOKING_CANCELLED_BY_CLINIC',
  'readAt': null,
  'createdAt': '2026-12-10T08:00:00.000Z',
  'payload': {
    'bookingId': 'b1',
    'bookingCode': 'MW-2041',
    'startsAt': '2026-12-12T16:30:00+02:00',
    'timeZone': 'Africa/Cairo',
    'doctorNameEn': 'Dr. A',
    'doctorNameAr': 'د. أ',
    'title': {'en': 't', 'ar': 'ع'},
    'body': {'en': 'b', 'ar': 'ن'},
  },
};

void main() {
  late ScriptedAdapter adapter;
  late DioNotificationsRepository repository;

  void script(Future<Reply> Function(RequestOptions) respond) {
    adapter = ScriptedAdapter(respond);
    repository = DioNotificationsRepository(
      Dio(BaseOptions(baseUrl: 'http://api.test'))..httpClientAdapter = adapter,
    );
  }

  test('lists the first page, then the next with the cursor', () async {
    script(
      (_) async => Reply(200, {
        'notifications': [_notification()],
        'nextCursor': 'c2',
      }),
    );

    final first = await repository.list();
    await repository.list(cursor: first.nextCursor);

    expect(adapter.requests[0].path, '/notifications/me');
    expect(adapter.requests[0].queryParameters, isEmpty);
    expect(adapter.requests[1].queryParameters, {'cursor': 'c2'});
  });

  test('reads the unread count and rejects a malformed answer', () async {
    script((_) async => const Reply(200, {'count': 3}));
    expect(await repository.unreadCount(), 3);

    script((_) async => const Reply(200, {'count': 'x'}));
    await expectLater(repository.unreadCount(), throwsA(isA<AppFailure>()));
  });

  test('marks one and all read with POST', () async {
    script((_) async => const Reply(200, {'updated': 1}));

    await repository.markRead('n 1');
    await repository.markAllRead();

    expect(adapter.requests[0].method, 'POST');
    expect(adapter.requests[0].path, '/notifications/n%201/read');
    expect(adapter.requests[1].path, '/notifications/read-all');
  });

  test('maps an error answer to an AppFailure', () async {
    script((_) async => Reply(404, errorJson('NOT_FOUND')));

    await expectLater(repository.markRead('x'), throwsA(isA<AppFailure>()));
  });
}
