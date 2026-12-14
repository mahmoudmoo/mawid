import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/features/notifications/domain/notifications_repository.dart';

/// [NotificationsRepository] over HTTP.
class DioNotificationsRepository implements NotificationsRepository {
  DioNotificationsRepository(this._dio);

  final Dio _dio;

  @override
  Future<NotificationPage> list({String? cursor}) => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/notifications/me',
      queryParameters: cursor == null ? null : {'cursor': cursor},
    );
    return NotificationPage.fromJson(response.data);
  });

  @override
  Future<int> unreadCount() => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>('/notifications/me/unread-count');
    final count = response.data?['count'];
    if (count is! int) {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed unread count');
    }
    return count;
  });

  @override
  Future<void> markRead(String id) => guardRequest(() async {
    await _dio.post<Map<String, dynamic>>('/notifications/${Uri.encodeComponent(id)}/read');
  });

  @override
  Future<void> markAllRead() => guardRequest(() async {
    await _dio.post<Map<String, dynamic>>('/notifications/read-all');
  });
}

final notificationsRepositoryProvider = Provider<NotificationsRepository>(
  (ref) => DioNotificationsRepository(ref.watch(dioProvider)),
);
