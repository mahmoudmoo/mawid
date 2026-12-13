import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/data/dio_agent_repository.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';

import '../../../helpers/fake_agent_repository.dart';
import '../../../helpers/fakes.dart';
import '../../booking/domain/booking_test.dart' show bookingJson;

/// Answers with a byte stream, chunk by chunk, like the API's Server-Sent Events.
class _StreamAdapter implements HttpClientAdapter {
  _StreamAdapter(this.status, this.body, {this.contentType = 'text/event-stream'});

  final int status;
  final Stream<Uint8List> body;
  final String contentType;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody(
      body,
      status,
      headers: {
        Headers.contentTypeHeader: [contentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Stream<Uint8List> _sse(List<String> chunks) =>
    Stream.fromIterable([for (final c in chunks) Uint8List.fromList(utf8.encode(c))]);

void main() {
  DioAgentRepository repositoryWith({HttpClientAdapter? plain, HttpClientAdapter? streaming}) =>
      DioAgentRepository(
        Dio(BaseOptions(baseUrl: 'http://api.test'))
          ..httpClientAdapter = plain ?? ScriptedAdapter((_) async => const Reply(500)),
        Dio(BaseOptions(baseUrl: 'http://api.test'))
          ..httpClientAdapter = streaming ?? ScriptedAdapter((_) async => const Reply(500)),
      );

  group('send', () {
    test('POSTs the message and yields the decoded events as they arrive', () async {
      final adapter = _StreamAdapter(
        200,
        _sse([
          'event: meta\ndata: {"conversationId":"c1","messageId":"m1","locale":"en"}\n\n',
          ': ping\n\nevent: tok',
          'en\ndata: "Hello"\n\nevent: typing\ndata: {}\n\n',
          'event: done\ndata: {"messageId":"m1"}\n\n',
        ]),
      );
      final repository = repositoryWith(streaming: adapter);

      final events = await repository.send(text: 'Hi', conversationId: 'c1').toList();

      final request = adapter.requests.single;
      expect(request.method, 'POST');
      expect(request.path, '/agent/messages');
      expect(request.data, {'text': 'Hi', 'conversationId': 'c1'});
      expect(request.responseType, ResponseType.stream);
      expect(request.receiveTimeout, agentStreamIdleTimeout);
      expect(events.map((e) => e.runtimeType), [AgentMetaEvent, AgentTokenEvent, AgentDoneEvent]);
    });

    test('a new conversation is started without conversationId', () async {
      final adapter = _StreamAdapter(200, _sse(['event: done\ndata: {}\n\n']));
      await repositoryWith(streaming: adapter).send(text: 'Hi').toList();
      expect(adapter.requests.single.data, {'text': 'Hi'});
    });

    test('a refused request maps its JSON error body (503 AI_UNAVAILABLE)', () async {
      final adapter = _StreamAdapter(
        503,
        _sse([jsonEncode(errorJson('AI_UNAVAILABLE'))]),
        contentType: 'application/json',
      );
      await expectLater(
        repositoryWith(streaming: adapter).send(text: 'Hi').toList(),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.aiUnavailable)),
      );
    });

    test('a refused request with an unreadable body falls back to its status', () async {
      final adapter = _StreamAdapter(429, _sse(['<html>']), contentType: 'text/html');
      await expectLater(
        repositoryWith(streaming: adapter).send(text: 'Hi').toList(),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.rateLimited)),
      );
    });

    test('a connection that drops mid-answer is a network failure', () async {
      final body = StreamController<Uint8List>();
      final adapter = _StreamAdapter(200, body.stream);
      final events = <AgentEvent>[];
      final done = repositoryWith(streaming: adapter).send(text: 'Hi').forEach(events.add);
      body
        ..add(Uint8List.fromList(utf8.encode('event: token\ndata: "a"\n\n')))
        ..addError(Exception('socket closed'));
      await body.close();

      await expectLater(
        done,
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.network)),
      );
      expect(events.single, isA<AgentTokenEvent>());
    });

    test('bytes that are not UTF-8 are an unknown failure', () async {
      final adapter = _StreamAdapter(
        200,
        Stream.value(Uint8List.fromList([0x65, 0x76, 0xff, 0xfe, 0x0a])),
      );
      await expectLater(
        repositoryWith(streaming: adapter).send(text: 'Hi').toList(),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown)),
      );
    });

    test('offline before the stream starts is a network failure', () async {
      final adapter = ScriptedAdapter(
        (options) async =>
            throw DioException.connectionError(requestOptions: options, reason: 'offline'),
      );
      await expectLater(
        repositoryWith(streaming: adapter).send(text: 'Hi').toList(),
        throwsA(isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.network)),
      );
    });
  });

  group('latest', () {
    test('reads the conversation with its messages', () async {
      final adapter = ScriptedAdapter(
        (_) async => Reply(200, {
          'conversation': {
            'id': 'c1',
            'messages': [
              {'id': 'm1', 'role': 'user', 'content': 'Hi', 'options': <Object>[], 'action': null},
              {
                'id': 'm2',
                'role': 'assistant',
                'content': 'Confirm?',
                'options': <Object>[],
                'action': actionCardJson()..['status'] = 'DISMISSED',
              },
            ],
          },
        }),
      );
      final conversation = await repositoryWith(plain: adapter).latest();
      expect(adapter.requests.single.path, '/agent/conversations/me');
      expect(conversation?.id, 'c1');
      expect(conversation?.messages.map((m) => m.fromUser), [true, false]);
      expect(conversation?.messages.last.proposal?.status, ProposalStatus.dismissed);
    });

    test('returns null when the patient has no conversation yet', () async {
      final adapter = ScriptedAdapter((_) async => const Reply(200, {'conversation': null}));
      expect(await repositoryWith(plain: adapter).latest(), isNull);
    });

    test('rejects a malformed body', () async {
      final malformed = throwsA(
        isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown),
      );
      final empty = ScriptedAdapter((_) async => const Reply(200, <String, Object>{}));
      await expectLater(repositoryWith(plain: empty).latest(), malformed);
      final wrong = ScriptedAdapter(
        (_) async => const Reply(200, {
          'conversation': {'id': 1},
        }),
      );
      await expectLater(repositoryWith(plain: wrong).latest(), malformed);
    });
  });

  group('confirm and dismiss', () {
    test('confirm POSTs to the action and returns the proposal and the booking', () async {
      final adapter = ScriptedAdapter(
        (_) async => Reply(200, {
          'action': actionCardJson()..['status'] = 'CONFIRMED',
          'booking': bookingJson(source: 'AGENT'),
        }),
      );
      final result = await repositoryWith(plain: adapter).confirm('act1');
      expect(adapter.requests.single.method, 'POST');
      expect(adapter.requests.single.path, '/agent/actions/act1/confirm');
      expect(result.proposal.status, ProposalStatus.confirmed);
      expect(result.booking.code, 'MW-2041');
    });

    test('confirm maps 410 ACTION_EXPIRED and 409 SLOT_TAKEN', () async {
      for (final (status, code, expected) in [
        (410, 'ACTION_EXPIRED', AppErrorCode.actionExpired),
        (409, 'SLOT_TAKEN', AppErrorCode.slotTaken),
        (409, 'ACTION_ALREADY_RESOLVED', AppErrorCode.actionAlreadyResolved),
      ]) {
        final adapter = ScriptedAdapter((_) async => Reply(status, errorJson(code)));
        await expectLater(
          repositoryWith(plain: adapter).confirm('act1'),
          throwsA(isA<AppFailure>().having((f) => f.code, 'code', expected)),
        );
      }
    });

    test('dismiss POSTs to the action and returns it', () async {
      final adapter = ScriptedAdapter(
        (_) async => Reply(200, {'action': actionCardJson()..['status'] = 'DISMISSED'}),
      );
      final proposal = await repositoryWith(plain: adapter).dismiss('act1');
      expect(adapter.requests.single.path, '/agent/actions/act1/dismiss');
      expect(proposal.status, ProposalStatus.dismissed);
    });
  });
}
