import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mawid/app/theme.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/features/assistant/presentation/chat_bubbles.dart';
import 'package:mawid/features/assistant/presentation/chat_notifier.dart';

/// Longest message the API accepts (`AGENT_MESSAGE_MAX_LENGTH`).
const assistantMessageMaxLength = 1000;

/// The patient's Assistant tab (`m-agent`): chat with the clinic's AI assistant, which looks up
/// doctors and times with real tools (shown as a trace) and proposes bookings the patient
/// confirms on a card.
class AssistantScreen extends ConsumerStatefulWidget {
  const AssistantScreen({super.key});

  @override
  ConsumerState<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends ConsumerState<AssistantScreen> {
  final _input = TextEditingController();

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _send(String text) {
    if (text.trim().isEmpty || ref.read(chatProvider).streaming) return;
    _input.clear();
    ref.read(chatProvider.notifier).send(text);
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(chatProvider);
    final notifier = ref.read(chatProvider.notifier);
    final now = ref.watch(clockProvider)();
    final optionsId = state.optionsMessageId;
    final streaming = state.streaming;

    // Newest first in a reversed list: the view stays pinned to the bottom as answers stream in,
    // without scrolling by hand.
    final items = <Widget>[
      for (final m in state.messages.reversed)
        Padding(
          key: ValueKey('message-${m.id}'),
          padding: const EdgeInsetsDirectional.only(bottom: 10),
          child:
              m.fromUser
                  ? UserBubble(message: m, onRetry: streaming ? null : () => notifier.retry(m.id))
                  : AnswerGroup(
                    message: m,
                    now: now,
                    showOptions: m.id == optionsId,
                    onOption: streaming ? null : notifier.pickOption,
                    onConfirm: () => notifier.confirm(m.id),
                    onDismiss: () => notifier.dismiss(m.id),
                  ),
        ),
      if (state.resuming)
        const Padding(
          key: Key('assistant-loading'),
          padding: EdgeInsetsDirectional.only(bottom: 10),
          child: Center(
            child: SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2)),
          ),
        ),
      if (state.resumeFailure != null)
        Padding(
          key: const Key('assistant-resume-failed'),
          padding: const EdgeInsetsDirectional.only(bottom: 10),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  context.l10n.assistantResumeFailed,
                  style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.error),
                ),
              ),
              TextButton(
                onPressed: () => ref.invalidate(chatProvider),
                child: Text(context.l10n.retry),
              ),
            ],
          ),
        ),
      const Padding(padding: EdgeInsetsDirectional.only(bottom: 10), child: WelcomeBubble()),
    ];

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            const _Header(),
            Expanded(
              child: Semantics(
                liveRegion: true,
                // A short chat starts at the top like the prototype; a long one fills the space
                // and stays pinned to the newest message.
                child: Align(
                  alignment: AlignmentDirectional.topCenter,
                  child: ListView(
                    key: const Key('assistant-list'),
                    reverse: true,
                    shrinkWrap: true,
                    padding: const EdgeInsetsDirectional.fromSTEB(14, 14, 14, 4),
                    children: items,
                  ),
                ),
              ),
            ),
            _Suggestions(onPick: streaming ? null : _send),
            _InputBar(controller: _input, enabled: !streaming, onSend: _send),
          ],
        ),
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header();

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Container(
      padding: const EdgeInsetsDirectional.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: Theme.of(context).colorScheme.outlineVariant)),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: brandTeal, borderRadius: BorderRadius.circular(12)),
            child: const Icon(Icons.auto_awesome, color: Colors.white, size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(
                  header: true,
                  child: Text(
                    l10n.assistantTitle,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  l10n.assistantSubtitle,
                  style: const TextStyle(
                    fontSize: 12,
                    color: brandTeal,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The three suggested prompts, scrolling sideways.
class _Suggestions extends StatelessWidget {
  const _Suggestions({required this.onPick});

  /// `null` while an answer is streaming.
  final ValueChanged<String>? onPick;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final prompts = [
      l10n.assistantSuggestion1,
      l10n.assistantSuggestion2,
      l10n.assistantSuggestion3,
    ];
    return SizedBox(
      height: 56,
      child: ListView.separated(
        key: const Key('assistant-suggestions'),
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 0),
        itemCount: prompts.length,
        separatorBuilder: (_, _) => const SizedBox(width: 6),
        itemBuilder:
            (context, i) => ActionChip(
              key: Key('suggestion-$i'),
              label: Text(prompts[i]),
              onPressed: onPick == null ? null : () => onPick!(prompts[i]),
              backgroundColor: Colors.white,
              shape: const StadiumBorder(),
              side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
            ),
      ),
    );
  }
}

class _InputBar extends StatelessWidget {
  const _InputBar({required this.controller, required this.enabled, required this.onSend});

  final TextEditingController controller;

  /// `false` while an answer is streaming: one question at a time.
  final bool enabled;
  final ValueChanged<String> onSend;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(12, 10, 12, 12),
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              label: l10n.assistantInputLabel,
              child: TextField(
                key: const Key('assistant-input'),
                controller: controller,
                textInputAction: TextInputAction.send,
                onSubmitted: enabled ? onSend : null,
                maxLines: 4,
                minLines: 1,
                inputFormatters: [LengthLimitingTextInputFormatter(assistantMessageMaxLength)],
                decoration: InputDecoration(
                  hintText: l10n.assistantInputHint,
                  filled: true,
                  fillColor: Colors.white,
                  isDense: true,
                  contentPadding: const EdgeInsetsDirectional.symmetric(
                    horizontal: 14,
                    vertical: 14,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          ListenableBuilder(
            listenable: controller,
            builder:
                (context, _) => IconButton.filled(
                  key: const Key('assistant-send'),
                  tooltip: l10n.assistantSend,
                  style: IconButton.styleFrom(
                    minimumSize: const Size(48, 48),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed:
                      enabled && controller.text.trim().isNotEmpty
                          ? () => onSend(controller.text)
                          : null,
                  // arrow_forward mirrors itself in RTL (points left in Arabic).
                  icon: const Icon(Icons.arrow_forward),
                ),
          ),
        ],
      ),
    );
  }
}
