import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';

/// What the clinic did to the patient's visit (`NotificationTypeSchema` in `packages/shared`).
enum NotificationKind {
  /// The doctor blocked time over the visit; the visit stays booked and needs a new time.
  needsReschedule('BOOKING_NEEDS_RESCHEDULE'),

  /// The clinic cancelled the visit.
  cancelledByClinic('BOOKING_CANCELLED_BY_CLINIC');

  const NotificationKind(this.wire);

  final String wire;

  static NotificationKind? fromWire(Object? value) {
    for (final kind in values) {
      if (kind.wire == value) return kind;
    }
    return null;
  }
}

AppFailure _malformed() =>
    const AppFailure(code: AppErrorCode.unknown, message: 'Malformed notification payload');

String _text(Object? json, String language) {
  if (json is Map<String, dynamic>) {
    final value = json[language];
    if (value is String) return value;
  }
  throw _malformed();
}

/// One in-app notification. The text arrives in both languages, so a language change re-renders
/// old notifications without another request.
@immutable
class AppNotification {
  const AppNotification({
    required this.id,
    required this.kind,
    required this.bookingId,
    required this.bookingCode,
    required this.startsAt,
    required this.titleEn,
    required this.titleAr,
    required this.bodyEn,
    required this.bodyAr,
    required this.createdAt,
    this.readAt,
  });

  factory AppNotification.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final payload = json['payload'];
      final kind = NotificationKind.fromWire(json['type']);
      final id = json['id'];
      final createdAt = json['createdAt'];
      if (kind != null && id is String && createdAt is String && payload is Map<String, dynamic>) {
        final bookingId = payload['bookingId'];
        final bookingCode = payload['bookingCode'];
        final startsAt = payload['startsAt'];
        if (bookingId is String && bookingCode is String && startsAt is String) {
          final readAt = json['readAt'];
          return AppNotification(
            id: id,
            kind: kind,
            bookingId: bookingId,
            bookingCode: bookingCode,
            startsAt: startsAt,
            titleEn: _text(payload['title'], 'en'),
            titleAr: _text(payload['title'], 'ar'),
            bodyEn: _text(payload['body'], 'en'),
            bodyAr: _text(payload['body'], 'ar'),
            createdAt: DateTime.parse(createdAt),
            readAt: readAt is String ? DateTime.parse(readAt) : null,
          );
        }
      }
    }
    throw _malformed();
  }

  final String id;
  final NotificationKind kind;
  final String bookingId;
  final String bookingCode;

  /// Start of the visit this is about, in the clinic's offset.
  final String startsAt;
  final String titleEn;
  final String titleAr;
  final String bodyEn;
  final String bodyAr;
  final DateTime createdAt;
  final DateTime? readAt;

  bool get isRead => readAt != null;

  String title(String languageCode) => languageCode == 'ar' ? titleAr : titleEn;

  String body(String languageCode) => languageCode == 'ar' ? bodyAr : bodyEn;

  AppNotification markedRead(DateTime at) => AppNotification(
    id: id,
    kind: kind,
    bookingId: bookingId,
    bookingCode: bookingCode,
    startsAt: startsAt,
    titleEn: titleEn,
    titleAr: titleAr,
    bodyEn: bodyEn,
    bodyAr: bodyAr,
    createdAt: createdAt,
    readAt: readAt ?? at,
  );
}

/// One page of `GET /notifications/me`, newest first.
@immutable
class NotificationPage {
  const NotificationPage({required this.items, this.nextCursor});

  factory NotificationPage.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final items = json['notifications'];
      final cursor = json['nextCursor'];
      if (items is List<dynamic>) {
        return NotificationPage(
          items: [for (final n in items) AppNotification.fromJson(n)],
          nextCursor: cursor is String ? cursor : null,
        );
      }
    }
    throw _malformed();
  }

  final List<AppNotification> items;

  /// Pass back to load the next page; `null` on the last one.
  final String? nextCursor;

  bool get hasMore => nextCursor != null;
}
