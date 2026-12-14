import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';

Map<String, Object?> _json({
  String type = 'BOOKING_NEEDS_RESCHEDULE',
  String? readAt,
  Object? title,
}) => {
  'id': 'n1',
  'type': type,
  'readAt': readAt,
  'createdAt': '2026-12-10T08:00:00.000Z',
  'payload': {
    'bookingId': 'b1',
    'bookingCode': 'MW-2041',
    'startsAt': '2026-12-12T16:30:00+02:00',
    'timeZone': 'Africa/Cairo',
    'doctorNameEn': 'Dr. Ahmed Samir',
    'doctorNameAr': 'د. أحمد سمير',
    'title': title ?? {'en': 'Needs a new time', 'ar': 'محتاج وقت جديد'},
    'body': {'en': 'Body', 'ar': 'نص'},
  },
};

void main() {
  group('AppNotification.fromJson', () {
    test('reads both languages and picks one by language code', () {
      final n = AppNotification.fromJson(_json());

      expect(n.kind, NotificationKind.needsReschedule);
      expect(n.bookingId, 'b1');
      expect(n.bookingCode, 'MW-2041');
      expect(n.title('en'), 'Needs a new time');
      expect(n.title('ar'), 'محتاج وقت جديد');
      expect(n.body('ar'), 'نص');
      expect(n.isRead, isFalse);
    });

    test('knows the cancelled-by-clinic kind and a read time', () {
      final n = AppNotification.fromJson(
        _json(type: 'BOOKING_CANCELLED_BY_CLINIC', readAt: '2026-12-10T09:00:00.000Z'),
      );

      expect(n.kind, NotificationKind.cancelledByClinic);
      expect(n.isRead, isTrue);
    });

    test('markedRead keeps the first read time', () {
      final n = AppNotification.fromJson(_json());
      final first = n.markedRead(DateTime.utc(2026, 12, 11));
      final again = first.markedRead(DateTime.utc(2026, 12, 12));

      expect(first.isRead, isTrue);
      expect(again.readAt, DateTime.utc(2026, 12, 11));
    });

    test('rejects an unknown type, a missing language and a non-object', () {
      expect(
        () => AppNotification.fromJson(_json(type: 'BOOKING_CONFIRMED')),
        throwsA(isA<AppFailure>()),
      );
      expect(
        () => AppNotification.fromJson(_json(title: {'en': 'only'})),
        throwsA(isA<AppFailure>()),
      );
      expect(() => AppNotification.fromJson('nope'), throwsA(isA<AppFailure>()));
    });
  });

  group('NotificationPage.fromJson', () {
    test('reads items and the next cursor', () {
      final page = NotificationPage.fromJson({
        'notifications': [_json()],
        'nextCursor': 'abc',
      });

      expect(page.items, hasLength(1));
      expect(page.nextCursor, 'abc');
      expect(page.hasMore, isTrue);
    });

    test('the last page has no cursor; a malformed body fails', () {
      expect(
        NotificationPage.fromJson(const {'notifications': <Object>[], 'nextCursor': null}).hasMore,
        isFalse,
      );
      expect(() => NotificationPage.fromJson(const {'nope': 1}), throwsA(isA<AppFailure>()));
    });
  });
}
