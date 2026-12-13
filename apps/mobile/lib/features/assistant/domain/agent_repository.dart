import 'package:mawid/features/assistant/domain/agent_models.dart';

/// The patient's chat with the clinic's assistant. Implementations throw (or, for [send], emit)
/// only `AppFailure`.
abstract interface class AgentRepository {
  /// Sends [text] and streams the answer's events as they arrive. Without [conversationId] the
  /// API starts a new conversation (announced in the first, `meta`, event). A failure before the
  /// stream starts (503 `AI_UNAVAILABLE`, 429, offline) is emitted as an `AppFailure` error.
  Stream<AgentEvent> send({required String text, String? conversationId});

  /// The latest conversation with its recent messages, or `null` if the patient has none yet.
  Future<AgentConversation?> latest();

  /// Carries out a proposal; the only way the assistant changes a booking.
  Future<ConfirmedProposal> confirm(String actionId);

  /// Declines a proposal; nothing is booked or cancelled.
  Future<AgentProposal> dismiss(String actionId);
}
