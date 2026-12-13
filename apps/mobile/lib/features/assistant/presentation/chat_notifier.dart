import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/data/dio_agent_repository.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';

/// What a confirm card shows.
enum CardPhase {
  /// Waiting for the patient: Confirm / Not now.
  open,

  /// A confirm or dismiss is in flight.
  busy,

  /// Carried out ("Booked" / "Cancelled" / "Moved").
  confirmed,

  /// Declined ("Not booked" / "Kept").
  dismissed,

  /// Not confirmed within 10 minutes; ask again.
  expired,

  /// The API refused it for good (slot taken, too late to cancel…).
  failed,

  /// Already handled elsewhere (another device, or the card was gone).
  closed,
}

/// One bubble of the chat (a user message, or an assistant answer with its trace, options and
/// proposal). [id] is local and stable for the life of the screen.
@immutable
class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.fromUser,
    this.text = '',
    this.tools = const [],
    this.options = const [],
    this.proposal,
    this.streaming = false,
    this.failure,
    this.cardBusy = false,
    this.cardFailure,
  });

  final int id;
  final bool fromUser;
  final String text;
  final List<AgentToolCall> tools;
  final List<AgentOption> options;
  final AgentProposal? proposal;

  /// The answer is still arriving.
  final bool streaming;

  /// A user message whose answer failed; the bubble offers Retry.
  final AppFailure? failure;

  final bool cardBusy;

  /// Why the last confirm/dismiss of [proposal] did not go through.
  final AppFailure? cardFailure;

  /// The card's state at [now]; `null` without a proposal.
  CardPhase? cardPhase(DateTime now) {
    final p = proposal;
    if (p == null) return null;
    if (cardBusy) return CardPhase.busy;
    return switch (p.status) {
      ProposalStatus.confirmed => CardPhase.confirmed,
      ProposalStatus.dismissed => CardPhase.dismissed,
      ProposalStatus.expired => CardPhase.expired,
      ProposalStatus.failed => CardPhase.failed,
      ProposalStatus.pending
          when cardFailure?.code == AppErrorCode.actionAlreadyResolved ||
              cardFailure?.code == AppErrorCode.notFound =>
        CardPhase.closed,
      ProposalStatus.pending => p.isOpenAt(now) ? CardPhase.open : CardPhase.expired,
    };
  }

  ChatMessage copyWith({
    String? text,
    List<AgentToolCall>? tools,
    List<AgentOption>? options,
    AgentProposal? proposal,
    bool? streaming,
    AppFailure? Function()? failure,
    bool? cardBusy,
    AppFailure? Function()? cardFailure,
  }) => ChatMessage(
    id: id,
    fromUser: fromUser,
    text: text ?? this.text,
    tools: tools ?? this.tools,
    options: options ?? this.options,
    proposal: proposal ?? this.proposal,
    streaming: streaming ?? this.streaming,
    failure: failure != null ? failure() : this.failure,
    cardBusy: cardBusy ?? this.cardBusy,
    cardFailure: cardFailure != null ? cardFailure() : this.cardFailure,
  );
}

/// The whole chat screen's state.
@immutable
class ChatState {
  const ChatState({
    this.resuming = false,
    this.resumeFailure,
    this.conversationId,
    this.messages = const [],
  });

  /// The last conversation is being loaded.
  final bool resuming;

  /// Loading the last conversation failed; the chat still works (a new one starts).
  final AppFailure? resumeFailure;

  /// `null` until the first answer (or a resumed conversation) names it.
  final String? conversationId;

  /// Oldest first.
  final List<ChatMessage> messages;

  /// An answer is arriving: sending is disabled.
  bool get streaming => messages.any((m) => m.streaming);

  /// The assistant message whose options are still tappable: only the latest message, once it is
  /// complete. Older options are stale (the conversation moved on).
  int? get optionsMessageId {
    final last = messages.lastOrNull;
    if (last == null || last.fromUser || last.streaming || last.options.isEmpty) return null;
    return last.id;
  }

  ChatState copyWith({
    bool? resuming,
    AppFailure? Function()? resumeFailure,
    String? conversationId,
    List<ChatMessage>? messages,
  }) => ChatState(
    resuming: resuming ?? this.resuming,
    resumeFailure: resumeFailure != null ? resumeFailure() : this.resumeFailure,
    conversationId: conversationId ?? this.conversationId,
    messages: messages ?? this.messages,
  );
}

/// Booking errors after which the API marks a proposal FAILED: retrying cannot help.
const Set<AppErrorCode> _finalConfirmFailures = {
  AppErrorCode.slotTaken,
  AppErrorCode.outsideWorkingHours,
  AppErrorCode.bookingTooSoon,
  AppErrorCode.tooLateToCancel,
  AppErrorCode.bookingNotActive,
  AppErrorCode.conflict,
  AppErrorCode.validationError,
  AppErrorCode.badRequest,
};

/// The patient's chat with the assistant: resumes the last conversation, streams answers into
/// bubbles, and carries out (or declines) the proposals the patient taps.
///
/// Nothing is booked from a model answer: a booking happens only when the patient taps Confirm,
/// which calls the API's confirm endpoint for that proposal (Standards §10 — agent confirmation).
class ChatNotifier extends Notifier<ChatState> {
  var _nextId = 0;

  /// Bumped on every rebuild (sign-out, another user); a stream of an older generation stops
  /// writing into the state.
  var _generation = 0;

  @override
  ChatState build() {
    final userId = ref.watch(authNotifierProvider.select((a) => a.valueOrNull?.user.id));
    final generation = ++_generation;
    ref.onDispose(() => _generation++);
    if (userId == null) return const ChatState();
    Future.microtask(() => _resume(generation));
    return const ChatState(resuming: true);
  }

  bool _isCurrent(int generation) => generation == _generation;

  Future<void> _resume(int generation) async {
    try {
      final conversation = await ref.read(agentRepositoryProvider).latest();
      if (!_isCurrent(generation)) return;
      state = state.copyWith(
        resuming: false,
        conversationId: conversation?.id,
        messages: [
          for (final m in conversation?.messages ?? const <StoredAgentMessage>[])
            ChatMessage(
              id: _nextId++,
              fromUser: m.fromUser,
              text: m.content,
              options: m.options,
              proposal: m.proposal,
            ),
          // Anything typed while the history was loading stays after it.
          ...state.messages,
        ],
      );
    } on AppFailure catch (failure) {
      if (!_isCurrent(generation)) return;
      state = state.copyWith(resuming: false, resumeFailure: () => failure);
    }
  }

  /// Sends [raw] and streams the answer. Ignored while an answer is still arriving.
  Future<void> send(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || state.streaming) return;
    final generation = _generation;
    final user = ChatMessage(id: _nextId++, fromUser: true, text: text);
    final answer = ChatMessage(id: _nextId++, fromUser: false, streaming: true);
    state = state.copyWith(messages: [...state.messages, user, answer]);

    var done = false;
    try {
      final events = ref
          .read(agentRepositoryProvider)
          .send(text: text, conversationId: state.conversationId);
      await for (final event in events) {
        if (!_isCurrent(generation)) return;
        switch (event) {
          case AgentMetaEvent(:final conversationId):
            state = state.copyWith(conversationId: conversationId);
          case AgentToolEvent(:final call):
            _update(answer.id, (m) => m.copyWith(tools: [...m.tools, call]));
          case AgentTokenEvent(text: final piece):
            _update(answer.id, (m) => m.copyWith(text: m.text + piece));
          case AgentOptionsEvent(:final options):
            _update(answer.id, (m) => m.copyWith(options: options));
          case AgentActionEvent(:final proposal):
            _update(answer.id, (m) => m.copyWith(proposal: proposal));
          case AgentDoneEvent():
            done = true;
            _update(answer.id, (m) => m.copyWith(streaming: false));
          case AgentErrorEvent(:final code):
            throw AppFailure(code: code);
        }
      }
      // The connection closed without `done`: the API discarded the half answer.
      if (!done) throw const AppFailure(code: AppErrorCode.network);
    } on AppFailure catch (failure) {
      if (!_isCurrent(generation)) return;
      state = state.copyWith(
        messages: [
          for (final m in state.messages)
            if (m.id == user.id) m.copyWith(failure: () => failure) else if (m.id != answer.id) m,
        ],
      );
    }
  }

  /// Sends a failed message again (the Retry button on its bubble).
  Future<void> retry(int messageId) async {
    final failed = state.messages.where((m) => m.id == messageId && m.failure != null).firstOrNull;
    if (failed == null || state.streaming) return;
    state = state.copyWith(messages: [...state.messages.where((m) => m.id != messageId)]);
    await send(failed.text);
  }

  /// Sends a quick reply's label as the next message.
  Future<void> pickOption(AgentOption option) => send(option.label);

  /// Carries out the proposal of [messageId]. On success the booking lists and every doctor's
  /// availability are reloaded, which also re-schedules the local reminders (MAW-16).
  Future<void> confirm(int messageId) => _resolve(messageId, confirm: true);

  /// Declines the proposal of [messageId].
  Future<void> dismiss(int messageId) => _resolve(messageId, confirm: false);

  Future<void> _resolve(int messageId, {required bool confirm}) async {
    final message = state.messages.where((m) => m.id == messageId).firstOrNull;
    final proposal = message?.proposal;
    final now = ref.read(clockProvider)();
    if (message == null || proposal == null || message.cardPhase(now) != CardPhase.open) return;
    final generation = _generation;
    _update(messageId, (m) => m.copyWith(cardBusy: true, cardFailure: () => null));
    final repository = ref.read(agentRepositoryProvider);
    try {
      final AgentProposal resolved;
      if (confirm) {
        resolved = (await repository.confirm(proposal.id)).proposal;
        refreshBookings(ref.invalidate);
        refreshAvailability(ref.invalidate);
      } else {
        resolved = await repository.dismiss(proposal.id);
      }
      if (!_isCurrent(generation)) return;
      _update(messageId, (m) => m.copyWith(proposal: resolved, cardBusy: false));
    } on AppFailure catch (failure) {
      if (!_isCurrent(generation)) return;
      final status = switch (failure.code) {
        AppErrorCode.actionExpired => ProposalStatus.expired,
        final code when confirm && _finalConfirmFailures.contains(code) => ProposalStatus.failed,
        _ => proposal.status,
      };
      if (status == ProposalStatus.failed) {
        // The slot (or the visit) changed under the proposal: the pickers are out of date too.
        refreshBookings(ref.invalidate);
        refreshAvailability(ref.invalidate);
      }
      _update(
        messageId,
        (m) => m.copyWith(
          proposal: proposal.withStatus(status),
          cardBusy: false,
          cardFailure: () => failure,
        ),
      );
    }
  }

  void _update(int id, ChatMessage Function(ChatMessage) change) {
    state = state.copyWith(messages: [for (final m in state.messages) m.id == id ? change(m) : m]);
  }
}

final chatProvider = NotifierProvider<ChatNotifier, ChatState>(ChatNotifier.new);
