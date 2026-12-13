import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';

AppFailure _malformed(String what) =>
    AppFailure(code: AppErrorCode.unknown, message: 'Malformed $what payload');

/// One tool the assistant ran while answering (`tool` event), shown as a trace line so the
/// patient sees exactly what it looked up or proposed.
@immutable
class AgentToolCall {
  const AgentToolCall({required this.name, required this.args, required this.ok});

  factory AgentToolCall.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final name = json['name'];
      final args = json['args'];
      if (name is String) {
        return AgentToolCall(
          name: name,
          args: args is Map<String, dynamic> ? args : const {},
          ok: json['ok'] != false,
        );
      }
    }
    throw _malformed('tool');
  }

  final String name;
  final Map<String, dynamic> args;

  /// The tool answered without an error.
  final bool ok;

  /// `tool → get_availability(doctorId: "d1", date: "2026-12-10")`: values JSON-encoded so a
  /// string reads quoted and a number does not, like the prototype.
  String get trace {
    final params = args.entries.map((e) => '${e.key}: ${jsonEncode(e.value)}').join(', ');
    return 'tool → $name($params)';
  }
}

/// A quick reply the assistant offered; tapping it sends [label] as the next message.
@immutable
class AgentOption {
  const AgentOption({required this.doctorId, required this.startsAt, required this.label});

  factory AgentOption.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final doctorId = json['doctorId'];
      final startsAt = json['startsAt'];
      final label = json['label'];
      if (doctorId is String && startsAt is String && label is String) {
        return AgentOption(doctorId: doctorId, startsAt: startsAt, label: label);
      }
    }
    throw _malformed('option');
  }

  final String doctorId;
  final String startsAt;
  final String label;
}

/// What a proposal would do once the patient confirms it.
enum ProposalKind {
  book('BOOK'),
  cancel('CANCEL'),
  reschedule('RESCHEDULE');

  const ProposalKind(this.wire);

  final String wire;

  static ProposalKind fromWire(Object? value) =>
      values.firstWhere((k) => k.wire == value, orElse: () => throw _malformed('action kind'));
}

/// Server-side state of a proposal (`PendingActionStatus`).
enum ProposalStatus {
  pending('PENDING'),
  confirmed('CONFIRMED'),
  dismissed('DISMISSED'),
  expired('EXPIRED'),
  failed('FAILED');

  const ProposalStatus(this.wire);

  final String wire;

  static ProposalStatus fromWire(Object? value) =>
      values.firstWhere((s) => s.wire == value, orElse: () => throw _malformed('action status'));
}

/// A change the assistant proposed — nothing happens until the patient taps Confirm on its card
/// (the API books only from `POST /agent/actions/:id/confirm`, never from the model).
///
/// Built from the stream's `action` event (`AgentActionCard`, always pending) or from a resumed
/// message (`AgentAction`, with its current status).
@immutable
class AgentProposal {
  const AgentProposal({
    required this.id,
    required this.kind,
    required this.status,
    required this.expiresAt,
    required this.doctorId,
    required this.doctorNameEn,
    required this.doctorNameAr,
    required this.specialty,
    required this.feeEgp,
    required this.startsAt,
  });

  factory AgentProposal.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final id = json['actionId'] ?? json['id'];
      final expiresAt = json['expiresAt'];
      final startsAt = json['startsAt'];
      final doctor = json['doctor'];
      if (id is String &&
          expiresAt is String &&
          startsAt is String &&
          doctor is Map<String, dynamic>) {
        final doctorId = doctor['id'];
        final nameEn = doctor['nameEn'];
        final nameAr = doctor['nameAr'];
        final fee = json['fee'] ?? doctor['feeEgp'];
        final expires = DateTime.tryParse(expiresAt);
        if (doctorId is String &&
            nameEn is String &&
            nameAr is String &&
            fee is int &&
            expires != null) {
          return AgentProposal(
            id: id,
            kind: ProposalKind.fromWire(json['kind']),
            status:
                json.containsKey('status')
                    ? ProposalStatus.fromWire(json['status'])
                    : ProposalStatus.pending,
            expiresAt: expires,
            doctorId: doctorId,
            doctorNameEn: nameEn,
            doctorNameAr: nameAr,
            specialty: Specialty.fromJson(doctor['specialty']),
            feeEgp: fee,
            startsAt: startsAt,
          );
        }
      }
    }
    throw _malformed('action');
  }

  final String id;
  final ProposalKind kind;
  final ProposalStatus status;

  /// After this instant the API refuses to confirm (`ACTION_EXPIRED`).
  final DateTime expiresAt;
  final String doctorId;
  final String doctorNameEn;
  final String doctorNameAr;
  final Specialty specialty;
  final int feeEgp;

  /// The slot to book (BOOK), the visit to cancel (CANCEL) or the new slot (RESCHEDULE), in the
  /// clinic's offset.
  final String startsAt;

  String doctorName(String languageCode) => languageCode == 'ar' ? doctorNameAr : doctorNameEn;

  WallTime get time => WallTime.parse(startsAt);

  /// Still waiting for the patient at [now]. A card left open past [expiresAt] is shown as
  /// expired without a round trip; the API would refuse it anyway.
  bool isOpenAt(DateTime now) => status == ProposalStatus.pending && now.isBefore(expiresAt);

  AgentProposal withStatus(ProposalStatus next) => AgentProposal(
    id: id,
    kind: kind,
    status: next,
    expiresAt: expiresAt,
    doctorId: doctorId,
    doctorNameEn: doctorNameEn,
    doctorNameAr: doctorNameAr,
    specialty: specialty,
    feeEgp: feeEgp,
    startsAt: startsAt,
  );
}

/// Answer of a confirm: the proposal (now confirmed) and the booking it produced.
@immutable
class ConfirmedProposal {
  const ConfirmedProposal({required this.proposal, required this.booking});

  final AgentProposal proposal;
  final Booking booking;
}

/// One stored message of a resumed conversation.
@immutable
class StoredAgentMessage {
  const StoredAgentMessage({
    required this.id,
    required this.fromUser,
    required this.content,
    this.options = const [],
    this.proposal,
  });

  factory StoredAgentMessage.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final id = json['id'];
      final role = json['role'];
      final content = json['content'];
      final options = json['options'];
      final action = json['action'];
      if (id is String && (role == 'user' || role == 'assistant') && content is String) {
        return StoredAgentMessage(
          id: id,
          fromUser: role == 'user',
          content: content,
          options: [
            if (options is List)
              for (final o in options) AgentOption.fromJson(o),
          ],
          proposal: action == null ? null : AgentProposal.fromJson(action),
        );
      }
    }
    throw _malformed('chat message');
  }

  final String id;
  final bool fromUser;
  final String content;
  final List<AgentOption> options;
  final AgentProposal? proposal;
}

/// The patient's latest conversation (`GET /agent/conversations/me`).
@immutable
class AgentConversation {
  const AgentConversation({required this.id, required this.messages});

  final String id;

  /// Oldest first.
  final List<StoredAgentMessage> messages;
}

/// One event of the streamed answer (`AgentStreamEvent` in `packages/shared`).
sealed class AgentEvent {
  const AgentEvent();
}

/// First event: which conversation the answer belongs to.
final class AgentMetaEvent extends AgentEvent {
  const AgentMetaEvent({required this.conversationId, required this.messageId});

  final String conversationId;
  final String messageId;
}

final class AgentToolEvent extends AgentEvent {
  const AgentToolEvent(this.call);

  final AgentToolCall call;
}

/// A piece of the answer's text, appended as it arrives.
final class AgentTokenEvent extends AgentEvent {
  const AgentTokenEvent(this.text);

  final String text;
}

final class AgentOptionsEvent extends AgentEvent {
  const AgentOptionsEvent(this.options);

  final List<AgentOption> options;
}

final class AgentActionEvent extends AgentEvent {
  const AgentActionEvent(this.proposal);

  final AgentProposal proposal;
}

/// The answer is complete and stored.
final class AgentDoneEvent extends AgentEvent {
  const AgentDoneEvent();
}

/// The answer failed (`AI_TIMEOUT`, `AI_UNAVAILABLE`); nothing of it was stored.
final class AgentErrorEvent extends AgentEvent {
  const AgentErrorEvent(this.code);

  final AppErrorCode code;
}
