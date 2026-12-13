import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/data/sse_parser.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';

import '../../../helpers/fake_agent_repository.dart';

Stream<List<int>> _chunks(List<List<int>> chunks) => Stream.fromIterable(chunks);

Future<List<(String, String)>> _parse(List<List<int>> chunks) async => [
  await for (final m in parseSse(_chunks(chunks))) (m.event, m.data),
];

void main() {
  group('parseSse', () {
    test('reads events with their names and data', () async {
      final events = await _parse([
        utf8.encode('event: meta\ndata: {"a":1}\n\nevent: token\ndata: "Hi"\n\n'),
      ]);
      expect(events, [('meta', '{"a":1}'), ('token', '"Hi"')]);
    });

    test('joins an event split across chunks anywhere, even inside a UTF-8 letter', () async {
      final bytes = utf8.encode('event: token\ndata: "أهلًا"\n\n');
      // Cut in the middle of the first Arabic letter (2 bytes in UTF-8) and inside the name.
      final cut = utf8.encode('event: token\ndata: "').length + 1;
      final events = await _parse([bytes.sublist(0, 3), bytes.sublist(3, cut), bytes.sublist(cut)]);
      expect(events, [('token', '"أهلًا"')]);
    });

    test('joins multi-line data with newlines and accepts CRLF line endings', () async {
      final events = await _parse([utf8.encode('event: note\r\ndata: one\r\ndata:two\r\n\r\n')]);
      expect(events, [('note', 'one\ntwo')]);
    });

    test('skips heartbeat comments and unknown fields; defaults the name to message', () async {
      final events = await _parse([utf8.encode(': ping\n\nid: 7\nretry: 10\ndata: x\n\n')]);
      expect(events, [('message', 'x')]);
    });

    test('drops a half-received event when the stream ends', () async {
      final events = await _parse([
        utf8.encode('event: done\ndata: {}\n\nevent: token\ndata: "x"'),
      ]);
      expect(events, [('done', '{}')]);
    });

    test('a blank line without data dispatches nothing', () async {
      expect(await _parse([utf8.encode('event: lonely\n\n')]), isEmpty);
    });
  });

  group('decodeAgentEvent', () {
    AgentEvent? decode(String event, Object? data) =>
        decodeAgentEvent(SseMessage(event, jsonEncode(data)));

    test('decodes every event of the contract', () {
      final meta = decode('meta', {'conversationId': 'c1', 'messageId': 'm1', 'locale': 'en'});
      expect(meta, isA<AgentMetaEvent>().having((e) => e.conversationId, 'conv', 'c1'));

      final tool = decode('tool', {
        'name': 'get_availability',
        'args': {'doctorId': 'd1', 'days': 2},
        'ok': true,
        'summary': '3 slots',
      });
      expect(
        (tool! as AgentToolEvent).call.trace,
        'tool → get_availability(doctorId: "d1", days: 2)',
      );

      expect((decode('token', 'Hi ')! as AgentTokenEvent).text, 'Hi ');

      final options = decode('options', [
        {'doctorId': 'd1', 'startsAt': '2026-12-10T17:30:00+02:00', 'label': 'A · 5:30 PM'},
      ]);
      expect((options! as AgentOptionsEvent).options.single.label, 'A · 5:30 PM');

      final action = decode('action', actionCardJson());
      final proposal = (action! as AgentActionEvent).proposal;
      expect(proposal.id, 'act1');
      expect(proposal.kind, ProposalKind.book);
      expect(proposal.status, ProposalStatus.pending);
      expect(proposal.feeEgp, 300);
      expect(proposal.specialty.nameAr, 'أسنان');

      expect(decode('done', {'messageId': 'm1'}), isA<AgentDoneEvent>());
      expect(
        decode('error', {'code': 'AI_TIMEOUT', 'message': 'x'}),
        isA<AgentErrorEvent>().having((e) => e.code, 'code', AppErrorCode.aiTimeout),
      );
      expect(
        decode('error', {'code': 'SOMETHING_NEW', 'message': 'x'}),
        isA<AgentErrorEvent>().having((e) => e.code, 'code', AppErrorCode.aiUnavailable),
      );
    });

    test('ignores unknown events and unreadable payloads', () {
      expect(decode('typing', {'x': 1}), isNull);
      expect(decodeAgentEvent(const SseMessage('token', 'not json')), isNull);
      expect(decode('action', {'actionId': 'a'}), isNull);
      expect(decode('meta', 'nope'), isNull);
    });
  });
}
