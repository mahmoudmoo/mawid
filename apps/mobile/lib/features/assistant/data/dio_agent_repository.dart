import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/network/api_client.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/network/error_mapper.dart';
import 'package:mawid/features/assistant/data/sse_parser.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/domain/agent_repository.dart';
import 'package:mawid/features/booking/domain/booking.dart';

/// Longest pause between two chunks of an answer. The API sends a heartbeat every 15 s and gives
/// up on the model after 25 s, so a longer silence means the connection is gone.
const agentStreamIdleTimeout = Duration(seconds: 40);

/// [AgentRepository] over HTTP. [_streaming] carries the Server-Sent Events (see
/// `streamingDioProvider`); [_dio] the plain JSON calls.
class DioAgentRepository implements AgentRepository {
  DioAgentRepository(this._dio, this._streaming);

  final Dio _dio;
  final Dio _streaming;

  @override
  Stream<AgentEvent> send({required String text, String? conversationId}) async* {
    final ResponseBody body;
    try {
      final response = await _streaming.post<ResponseBody>(
        '/agent/messages',
        data: {'text': text, if (conversationId != null) 'conversationId': conversationId},
        options: Options(
          responseType: ResponseType.stream,
          receiveTimeout: agentStreamIdleTimeout,
          headers: {'accept': 'text/event-stream'},
        ),
      );
      final data = response.data;
      if (data == null) throw const AppFailure(code: AppErrorCode.network);
      body = data;
    } on DioException catch (error) {
      throw mapDioException(await _withDecodedBody(error));
    }

    try {
      await for (final message in parseSse(body.stream)) {
        final event = decodeAgentEvent(message);
        if (event != null) yield event;
      }
    } on DioException catch (error) {
      throw mapDioException(error);
    } on FormatException {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed event stream');
    } on Object catch (error) {
      if (error is AppFailure) rethrow;
      // The connection dropped mid-answer (socket closed, browser stream aborted).
      throw AppFailure(code: AppErrorCode.network, message: '$error');
    }
  }

  /// A refused streamed request carries its JSON error envelope as a byte stream; read it so the
  /// error maps to its real code (e.g. 503 `AI_UNAVAILABLE`) instead of a generic one.
  static Future<DioException> _withDecodedBody(DioException error) async {
    final response = error.response;
    final data = response?.data;
    if (response == null || data is! ResponseBody) return error;
    Object? decoded;
    try {
      final text = await utf8.decodeStream(data.stream);
      decoded = jsonDecode(text);
    } on Object {
      decoded = null;
    }
    return error.copyWith(
      response: Response<dynamic>(
        requestOptions: response.requestOptions,
        statusCode: response.statusCode,
        headers: response.headers,
        data: decoded,
      ),
    );
  }

  @override
  Future<AgentConversation?> latest() => guardRequest(() async {
    final response = await _dio.get<Map<String, dynamic>>('/agent/conversations/me');
    final body = response.data;
    if (body == null || !body.containsKey('conversation')) {
      throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed conversation');
    }
    final conversation = body['conversation'];
    if (conversation == null) return null;
    if (conversation is Map<String, dynamic>) {
      final id = conversation['id'];
      final messages = conversation['messages'];
      if (id is String && messages is List) {
        return AgentConversation(
          id: id,
          messages: [for (final m in messages) StoredAgentMessage.fromJson(m)],
        );
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed conversation');
  });

  @override
  Future<ConfirmedProposal> confirm(String actionId) => guardRequest(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/agent/actions/${Uri.encodeComponent(actionId)}/confirm',
    );
    return ConfirmedProposal(
      proposal: AgentProposal.fromJson(response.data?['action']),
      booking: Booking.fromJson(response.data?['booking']),
    );
  });

  @override
  Future<AgentProposal> dismiss(String actionId) => guardRequest(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/agent/actions/${Uri.encodeComponent(actionId)}/dismiss',
    );
    return AgentProposal.fromJson(response.data?['action']);
  });
}

final agentRepositoryProvider = Provider<AgentRepository>(
  (ref) => DioAgentRepository(ref.watch(dioProvider), ref.watch(streamingDioProvider)),
);
