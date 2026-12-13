import 'dart:async';

import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/domain/agent_repository.dart';
import 'package:mawid/features/booking/domain/booking.dart';

import 'fakes.dart';

/// The API's `action` event payload (a pending BOOK card) for tests.
Map<String, Object?> actionCardJson({
  String id = 'act1',
  String kind = 'BOOK',
  String startsAt = '2026-12-10T17:30:00+02:00',
  String expiresAt = '2026-12-10T17:10:00Z',
}) => {
  'actionId': id,
  'kind': kind,
  'doctor': {
    'id': 'd1',
    'nameEn': 'Dr. Ahmed Samir',
    'nameAr': 'د. أحمد سمير',
    'specialty': {'key': 'dentistry', 'nameEn': 'Dentistry', 'nameAr': 'أسنان'},
    'feeEgp': 300,
  },
  'startsAt': startsAt,
  'endsAt': '2026-12-10T18:00:00+02:00',
  'timeZone': 'Africa/Cairo',
  'fee': 300,
  'expiresAt': expiresAt,
  'booking': null,
};

/// A pending BOOK proposal that is still open at `testNow`.
AgentProposal makeProposal({
  String id = 'act1',
  ProposalKind kind = ProposalKind.book,
  ProposalStatus status = ProposalStatus.pending,
  DateTime? expiresAt,
}) => AgentProposal(
  id: id,
  kind: kind,
  status: status,
  expiresAt: expiresAt ?? testNow.add(const Duration(minutes: 10)),
  doctorId: 'd1',
  doctorNameEn: 'Dr. Ahmed Samir',
  doctorNameAr: 'د. أحمد سمير',
  specialty: dentistry,
  feeEgp: 300,
  startsAt: '2026-12-10T17:30:00+02:00',
);

const _options = [
  AgentOption(doctorId: 'd1', startsAt: '2026-12-10T17:30:00+02:00', label: 'Dr. Ahmed · 5:30 PM'),
  AgentOption(doctorId: 'd1', startsAt: '2026-12-10T18:00:00+02:00', label: 'Dr. Ahmed · 6:00 PM'),
];

/// The scripted answer to a booking request: trace, text, options.
List<AgentEvent> slotsAnswer() => const [
  AgentMetaEvent(conversationId: 'c1', messageId: 'm1'),
  AgentToolEvent(AgentToolCall(name: 'search_doctors', args: {'specialty': 'dentistry'}, ok: true)),
  AgentTokenEvent('Here are '),
  AgentTokenEvent('the free times.'),
  AgentOptionsEvent(_options),
  AgentDoneEvent(),
];

/// The scripted answer to an option pick: a proposal to confirm.
List<AgentEvent> proposalAnswer([AgentProposal? proposal]) => [
  const AgentMetaEvent(conversationId: 'c1', messageId: 'm2'),
  const AgentToolEvent(AgentToolCall(name: 'propose_booking', args: {'doctorId': 'd1'}, ok: true)),
  const AgentTokenEvent('Please confirm.'),
  AgentActionEvent(proposal ?? makeProposal()),
  const AgentDoneEvent(),
];

/// Scriptable [AgentRepository]: each [send] plays the next script from [answers] (events, then
/// an optional failure); [stream] lets a test feed events by hand to observe streaming.
class FakeAgentRepository implements AgentRepository {
  FakeAgentRepository({this.conversation, this.bookings});

  AgentConversation? conversation;
  AppFailure? latestFailure;

  /// Where confirmed BOOK proposals land, as the API would add them.
  final FakeBookingsRepository? bookings;

  final List<List<AgentEvent>> answers = [];

  /// Thrown after the scripted events of the next [send] (once).
  AppFailure? nextSendFailure;

  /// When set, [send] streams from it instead of [answers].
  StreamController<AgentEvent>? stream;

  AppFailure? confirmFailure;
  AppFailure? dismissFailure;
  Completer<void>? gate;

  final List<({String text, String? conversationId})> sent = [];
  final List<String> confirmed = [];
  final List<String> dismissed = [];
  int latestCalls = 0;

  @override
  Stream<AgentEvent> send({required String text, String? conversationId}) async* {
    sent.add((text: text, conversationId: conversationId));
    final live = stream;
    if (live != null) {
      yield* live.stream;
      return;
    }
    final events = answers.isEmpty ? const <AgentEvent>[] : answers.removeAt(0);
    for (final event in events) {
      yield event;
    }
    final failure = nextSendFailure;
    if (failure != null) {
      nextSendFailure = null;
      throw failure;
    }
  }

  @override
  Future<AgentConversation?> latest() async {
    latestCalls++;
    if (latestFailure != null) throw latestFailure!;
    return conversation;
  }

  @override
  Future<ConfirmedProposal> confirm(String actionId) async {
    confirmed.add(actionId);
    await gate?.future;
    if (confirmFailure != null) throw confirmFailure!;
    final booking = makeBooking(
      id: 'agent-b1',
      code: 'MW-3001',
      startsAt: '2026-12-12T17:30:00+02:00',
      source: BookingSource.agent,
    );
    bookings?.bookings.add(booking);
    return ConfirmedProposal(
      proposal: makeProposal(id: actionId, status: ProposalStatus.confirmed),
      booking: booking,
    );
  }

  @override
  Future<AgentProposal> dismiss(String actionId) async {
    dismissed.add(actionId);
    if (dismissFailure != null) throw dismissFailure!;
    return makeProposal(id: actionId, status: ProposalStatus.dismissed);
  }
}
