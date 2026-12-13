import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/presentation/chat_notifier.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

import '../support/pump_until.dart';

/// Page object for the Assistant tab, driving the real API with its scripted fake model
/// (`AI_PROVIDER=fake`): never the real AI API.
class AssistantRobot {
  AssistantRobot(this.tester, this.locale, this.container);

  final WidgetTester tester;
  final Locale locale;
  final ProviderContainer container;

  AppLocalizations get _l10n => lookupAppLocalizations(locale);

  ChatState get _chat => container.read(chatProvider);

  /// The model answers through the network and a tool loop; give it more than a screen load.
  static const _answerTimeout = Duration(seconds: 40);

  /// Opens the tab and waits for the last conversation to load.
  Future<void> open() async {
    await tester.tap(find.text(_l10n.tabAssistant).last);
    await tester.pumpAndSettle();
    await pumpUntilFound(tester, find.text(_l10n.assistantTitle));
    await pumpUntilGone(tester, find.byKey(const Key('assistant-loading')));
    await tester.pumpAndSettle();
    expect(_chat.resumeFailure, isNull);
  }

  /// Taps the first suggestion (the booking prompt) and waits for the answer's quick replies.
  Future<List<AgentOption>> askForADentist() async {
    final before = _chat.messages.length;
    await tester.tap(find.byKey(const Key('suggestion-0')));
    await tester.pump();
    expect(find.text(_l10n.assistantSuggestion1), findsNWidgets(2));
    await _waitForAnswer(before);
    final answer = _chat.messages.last;
    expect(answer.failure, isNull);
    expect(answer.tools.map((t) => t.name), containsAll(['search_doctors', 'get_availability']));
    expect(find.byKey(Key('tool-trace-${answer.id}')), findsOneWidget);
    expect(answer.options, isNotEmpty, reason: 'the fake model offers free times');
    await pumpUntilFound(tester, find.byKey(const Key('option-0')));
    return answer.options;
  }

  /// Taps the quick reply at [index] and waits for the confirm card; returns its proposal.
  Future<AgentProposal> pick(int index) async {
    final before = _chat.messages.length;
    final chip = find.byKey(Key('option-$index'));
    await tester.ensureVisible(chip);
    await tester.pumpAndSettle();
    await tester.tap(chip);
    await tester.pump();
    await _waitForAnswer(before);
    final proposal = _chat.messages.last.proposal;
    expect(proposal, isNotNull, reason: 'the fake model proposes the picked time');
    expect(proposal!.kind, ProposalKind.book);
    await pumpUntilFound(tester, find.byKey(Key('card-confirm-${proposal.id}')));
    await tester.pumpAndSettle();
    expect(find.text(_l10n.assistantCardBook), findsWidgets);
    return proposal;
  }

  /// Taps Confirm and waits for the "Booked" pill.
  Future<void> confirm(AgentProposal proposal) async {
    final button = find.byKey(Key('card-confirm-${proposal.id}'));
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await pumpUntilFound(tester, find.byKey(Key('card-pill-${proposal.id}')));
    await tester.pumpAndSettle();
    expect(
      find.descendant(
        of: find.byKey(Key('card-pill-${proposal.id}')),
        matching: find.text(_l10n.assistantBooked),
      ),
      findsOneWidget,
    );
  }

  /// Opens My bookings and finds the visit the assistant booked, labelled as such.
  Future<Booking> expectInMyBookings(AgentProposal proposal) async {
    await tester.tap(find.text(_l10n.tabBookings).last);
    await tester.pumpAndSettle();
    await pumpUntilFound(tester, find.byKey(const Key('bookings-list')));
    await pumpUntilGone(tester, find.byType(CircularProgressIndicator));
    await tester.pumpAndSettle();

    final upcoming = await container.read(upcomingBookingsProvider.future);
    final booking = upcoming.firstWhere(
      (b) => b.startsAt == proposal.startsAt && b.doctorId == proposal.doctorId,
    );
    expect(booking.source, BookingSource.agent);

    // The list builds lazily and the seeded patient has other visits: scroll to the card.
    final meta = find.text(_l10n.bookingMeta(_l10n.sourceAgent, booking.code));
    final scrollable = find.descendant(
      of: find.byKey(const Key('bookings-list')),
      matching: find.byType(Scrollable),
    );
    await tester.scrollUntilVisible(meta, 300, scrollable: scrollable.first, maxScrolls: 100);
    expect(meta, findsOneWidget);
    return booking;
  }

  /// Leaves the database as the journey found it, when the visit can still be cancelled (a time
  /// later today may already be inside the 2-hour cancel window).
  Future<void> cleanUp(Booking booking) async {
    if (!booking.canChange(DateTime.now())) return;
    await container.read(bookingActionsProvider).cancel(booking.id);
    await container.read(upcomingBookingsProvider.future);
    await tester.pumpAndSettle();
  }

  /// Waits until the answer to the message sent after [before] messages is complete.
  Future<void> _waitForAnswer(int before) async {
    final deadline = DateTime.now().add(_answerTimeout);
    while (_chat.messages.length < before + 2 || _chat.streaming) {
      final failed = _chat.messages.where((m) => m.failure != null).firstOrNull;
      if (failed != null) {
        throw TestFailure('The assistant answer failed: ${failed.failure}');
      }
      if (DateTime.now().isAfter(deadline)) {
        throw TestFailure('Timed out waiting for the assistant. On screen: ${visibleTexts()}');
      }
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pumpAndSettle();
  }
}
