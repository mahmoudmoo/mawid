import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';

import '../../../helpers/fake_agent_repository.dart';
import '../../../helpers/fakes.dart';

void main() {
  test('AgentProposal reads a resumed action with its status and the doctor fee', () {
    final json =
        actionCardJson(kind: 'CANCEL')
          ..remove('actionId')
          ..remove('fee')
          ..['id'] = 'act9'
          ..['status'] = 'CONFIRMED';
    final proposal = AgentProposal.fromJson(json);
    expect(proposal.id, 'act9');
    expect(proposal.kind, ProposalKind.cancel);
    expect(proposal.status, ProposalStatus.confirmed);
    expect(proposal.feeEgp, 300);
    expect(proposal.doctorName('ar'), 'د. أحمد سمير');
    expect(proposal.doctorName('en'), 'Dr. Ahmed Samir');
    expect(proposal.time.minutes, 17 * 60 + 30);
  });

  test('AgentProposal is open only while pending and before it expires', () {
    final proposal = makeProposal(expiresAt: testNow.add(const Duration(minutes: 1)));
    expect(proposal.isOpenAt(testNow), isTrue);
    expect(proposal.isOpenAt(testNow.add(const Duration(minutes: 2))), isFalse);
    final done = proposal.withStatus(ProposalStatus.dismissed);
    expect(done.isOpenAt(testNow), isFalse);
    expect(done.id, proposal.id);
    expect(done.expiresAt, proposal.expiresAt);
  });

  test('malformed payloads become typed failures', () {
    final malformed = isA<AppFailure>().having((f) => f.code, 'code', AppErrorCode.unknown);
    expect(() => AgentProposal.fromJson(const {'id': 'x'}), throwsA(malformed));
    expect(() => AgentProposal.fromJson(actionCardJson(kind: 'TELEPORT')), throwsA(malformed));
    expect(
      () => AgentProposal.fromJson(actionCardJson()..['status'] = 'MAYBE'),
      throwsA(malformed),
    );
    expect(() => AgentOption.fromJson(const {'label': 'x'}), throwsA(malformed));
    expect(() => AgentToolCall.fromJson(const {'args': <String, Object>{}}), throwsA(malformed));
    expect(
      () => StoredAgentMessage.fromJson(const {'id': 'm', 'role': 'system'}),
      throwsA(malformed),
    );
  });

  test('a tool call without arguments still has a trace', () {
    final call = AgentToolCall.fromJson(const {
      'name': 'list_my_bookings',
      'args': null,
      'ok': false,
    });
    expect(call.trace, 'tool → list_my_bookings()');
    expect(call.ok, isFalse);
  });

  test('StoredAgentMessage reads user and assistant messages', () {
    final user = StoredAgentMessage.fromJson(const {
      'id': 'm1',
      'role': 'user',
      'content': 'Book me',
      'locale': 'en',
      'createdAt': '2026-12-10T15:00:00.000Z',
      'options': <Object>[],
      'action': null,
    });
    expect(user.fromUser, isTrue);
    expect(user.proposal, isNull);

    final answer = StoredAgentMessage.fromJson({
      'id': 'm2',
      'role': 'assistant',
      'content': 'Confirm?',
      'options': const [
        {'doctorId': 'd1', 'startsAt': '2026-12-10T17:30:00+02:00', 'label': 'A'},
      ],
      'action': actionCardJson()..['status'] = 'PENDING',
    });
    expect(answer.fromUser, isFalse);
    expect(answer.options.single.label, 'A');
    expect(answer.proposal?.status, ProposalStatus.pending);
  });
}
