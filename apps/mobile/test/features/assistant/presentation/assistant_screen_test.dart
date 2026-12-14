import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/router.dart';
import 'package:mawid/app/routes.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/data/dio_agent_repository.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/presentation/chat_bubbles.dart';
import 'package:mawid/features/assistant/presentation/tool_trace.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../../helpers/fake_agent_repository.dart';
import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();

    group('[${locale.languageCode}] assistant screen', () {
      late FakeAgentRepository agent;
      late FakeBookingsRepository bookings;

      setUp(() {
        bookings = FakeBookingsRepository();
        agent = FakeAgentRepository(bookings: bookings);
      });

      Future<ProviderContainer> open(WidgetTester tester) async {
        tester.view
          ..physicalSize = const Size(412, 915)
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final container = await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.patient,
          overrides: [
            agentRepositoryProvider.overrideWithValue(agent),
            bookingsRepositoryProvider.overrideWithValue(bookings),
          ],
        );
        container.read(routerProvider).go(AppRoutes.patientAssistant);
        await tester.pumpAndSettle();
        return container;
      }

      Future<void> type(WidgetTester tester, String text) async {
        await tester.enterText(find.byKey(const Key('assistant-input')), text);
        await tester.pump();
      }

      IconButton sendButton(WidgetTester tester) =>
          tester.widget<IconButton>(find.byKey(const Key('assistant-send')));

      testWidgets('shows the header, welcome, suggestions and the layout direction', (
        tester,
      ) async {
        await open(tester);
        expect(find.text(l10n.assistantTitle), findsOneWidget);
        expect(find.text(l10n.assistantSubtitle), findsOneWidget);
        expect(find.text(l10n.assistantHello), findsOneWidget);
        expect(find.text(l10n.assistantSuggestion1), findsOneWidget);
        expect(find.text(l10n.assistantInputHint), findsOneWidget);
        expect(
          Directionality.of(tester.element(find.text(l10n.assistantTitle))),
          isAr ? TextDirection.rtl : TextDirection.ltr,
        );
        // Nothing typed yet: Send is disabled.
        expect(sendButton(tester).onPressed, isNull);
        expect(agent.latestCalls, 1);
      });

      testWidgets('a suggestion sends, streams the answer and offers the options', (tester) async {
        await open(tester);
        agent.stream = StreamController<AgentEvent>();
        await tester.tap(find.byKey(const Key('suggestion-0')));
        await tester.pump();

        expect(agent.sent.single.text, l10n.assistantSuggestion1);
        // User bubble (teal) and the "Checking…" indicator while nothing has arrived.
        expect(find.text(l10n.assistantSuggestion1), findsNWidgets(2));
        expect(find.byKey(const Key('assistant-thinking')), findsOneWidget);

        // Input is disabled while the answer streams.
        await type(tester, 'next');
        expect(sendButton(tester).onPressed, isNull);
        expect(tester.widget<ActionChip>(find.byKey(const Key('suggestion-0'))).onPressed, isNull);

        for (final event in slotsAnswer().take(4)) {
          agent.stream!.add(event);
        }
        await tester.pump();
        expect(find.byKey(const Key('assistant-thinking')), findsNothing);
        expect(find.text('Here are the free times.'), findsOneWidget);
        // The trace stays collapsed behind a progress word while the answer streams.
        expect(find.text('tool → search_doctors(specialty: "dentistry")'), findsNothing);
        expect(find.textContaining(l10n.assistantToolsWorking), findsOneWidget);

        for (final event in slotsAnswer().skip(4)) {
          agent.stream!.add(event);
        }
        await agent.stream!.close();
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('option-0')), findsOneWidget);
        expect(find.text('Dr. Ahmed · 6:00 PM'), findsOneWidget);
        expect(sendButton(tester).onPressed, isNotNull);
      });

      testWidgets('the tool trace stays left-to-right and monospace', (tester) async {
        await open(tester);
        agent.answers.add(slotsAnswer());
        await type(tester, 'dentist');
        await tester.tap(find.byKey(const Key('assistant-send')));
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(const Key('tool-trace-toggle')));
        await tester.pumpAndSettle();
        final trace = find.byType(ToolTrace);
        expect(trace, findsOneWidget);
        final text = find.descendant(of: trace, matching: find.textContaining('tool →'));
        expect(Directionality.of(tester.element(text)), TextDirection.ltr);
        expect(tester.widget<Text>(text).style?.fontFamily, 'RobotoMono');
        // The bubble around it still follows the app's direction.
        expect(
          Directionality.of(tester.element(find.text('Here are the free times.'))),
          isAr ? TextDirection.rtl : TextDirection.ltr,
        );
        // The input was cleared on send.
        expect(find.text('dentist'), findsOneWidget);
      });

      testWidgets('enter sends the typed message', (tester) async {
        await open(tester);
        agent.answers.add(slotsAnswer());
        await type(tester, 'hello');
        await tester.testTextInput.receiveAction(TextInputAction.send);
        await tester.pumpAndSettle();
        expect(agent.sent.single.text, 'hello');
      });

      testWidgets('tapping an option sends it; then the card books on Confirm', (tester) async {
        await open(tester);
        agent.answers
          ..add(slotsAnswer())
          ..add(proposalAnswer());
        await tester.tap(find.byKey(const Key('suggestion-0')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('option-0')));
        await tester.pumpAndSettle();

        expect(agent.sent.last.text, 'Dr. Ahmed · 5:30 PM');
        expect(find.byKey(const Key('option-0')), findsNothing);
        expect(find.text(l10n.assistantCardBook), findsOneWidget);
        final doctor = isAr ? 'د. أحمد سمير · أسنان' : 'Dr. Ahmed Samir · Dentistry';
        expect(find.text(doctor), findsOneWidget);
        expect(find.textContaining('5:30'), findsWidgets);
        expect(find.text('${l10n.confirmRowFee}: ${l10n.feeEgp(300)}'), findsOneWidget);

        await tester.tap(find.byKey(const Key('card-confirm-act1')));
        await tester.pumpAndSettle();

        expect(agent.confirmed, ['act1']);
        expect(find.byKey(const Key('card-confirm-act1')), findsNothing);
        expect(find.text(l10n.assistantBooked), findsOneWidget);
      });

      testWidgets('Not now shows Not booked', (tester) async {
        await open(tester);
        agent.answers.add(proposalAnswer());
        await type(tester, 'book');
        await tester.tap(find.byKey(const Key('assistant-send')));
        await tester.pumpAndSettle();

        await tester.tap(find.byKey(const Key('card-dismiss-act1')));
        await tester.pumpAndSettle();
        expect(agent.dismissed, ['act1']);
        expect(find.text(l10n.assistantNotBooked), findsOneWidget);
      });

      testWidgets('a taken slot disables the card with a localized message', (tester) async {
        await open(tester);
        agent
          ..answers.add(proposalAnswer())
          ..confirmFailure = const AppFailure(code: AppErrorCode.slotTaken, statusCode: 409);
        await type(tester, 'book');
        await tester.tap(find.byKey(const Key('assistant-send')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('card-confirm-act1')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.bookSlotTaken), findsOneWidget);
        expect(find.byKey(const Key('card-confirm-act1')), findsNothing);
      });

      testWidgets('resumed cards show their state: booked, not booked and expired', (tester) async {
        agent.conversation = AgentConversation(
          id: 'c1',
          messages: [
            StoredAgentMessage(
              id: 'm1',
              fromUser: false,
              content: 'One',
              proposal: makeProposal(id: 'a1', status: ProposalStatus.confirmed),
            ),
            StoredAgentMessage(
              id: 'm2',
              fromUser: false,
              content: 'Two',
              proposal: makeProposal(
                id: 'a2',
                kind: ProposalKind.cancel,
                status: ProposalStatus.dismissed,
              ),
            ),
            StoredAgentMessage(
              id: 'm3',
              fromUser: false,
              content: 'Three',
              proposal: makeProposal(
                id: 'a3',
                expiresAt: testNow.subtract(const Duration(minutes: 1)),
              ),
            ),
          ],
        );
        await open(tester);

        expect(find.text(l10n.assistantBooked), findsOneWidget);
        expect(find.text(l10n.assistantKept), findsOneWidget);
        expect(find.text(l10n.assistantCardCancel), findsOneWidget);
        expect(find.text(l10n.assistantExpired), findsOneWidget);
        expect(find.byKey(const Key('card-confirm-a3')), findsNothing);
      });

      testWidgets('a pending reschedule card offers Confirm / Not now', (tester) async {
        agent.conversation = AgentConversation(
          id: 'c1',
          messages: [
            StoredAgentMessage(
              id: 'm1',
              fromUser: false,
              content: 'Move?',
              proposal: makeProposal(id: 'r1', kind: ProposalKind.reschedule),
            ),
          ],
        );
        await open(tester);
        expect(find.text(l10n.assistantCardReschedule), findsOneWidget);
        expect(find.text(l10n.assistantConfirm), findsOneWidget);
        expect(find.text(l10n.assistantNotNow), findsOneWidget);
      });

      testWidgets('a failed answer shows a friendly message and retries', (tester) async {
        await open(tester);
        agent.nextSendFailure = const AppFailure(code: AppErrorCode.aiUnavailable);
        await type(tester, 'hi');
        await tester.tap(find.byKey(const Key('assistant-send')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.assistantUnavailable), findsOneWidget);
        final retry = find.text(l10n.retry);
        expect(retry, findsOneWidget);

        agent.answers.add(slotsAnswer());
        await tester.tap(retry);
        await tester.pumpAndSettle();
        expect(agent.sent, hasLength(2));
        expect(find.text(l10n.assistantUnavailable), findsNothing);
        expect(find.text('Here are the free times.'), findsOneWidget);
      });

      testWidgets('a failed resume says so and can be retried', (tester) async {
        agent.latestFailure = const AppFailure(code: AppErrorCode.network);
        await open(tester);
        expect(find.text(l10n.assistantResumeFailed), findsOneWidget);

        agent.latestFailure = null;
        await tester.tap(find.widgetWithText(TextButton, l10n.retry));
        await tester.pumpAndSettle();
        expect(find.text(l10n.assistantResumeFailed), findsNothing);
        expect(agent.latestCalls, 2);
      });
    });
  }

  test('assistantFailureMessage maps every answer failure', () {
    final l10n = AppLocalizationsEn();
    String message(AppErrorCode code) => assistantFailureMessage(l10n, AppFailure(code: code));
    expect(message(AppErrorCode.aiUnavailable), l10n.assistantUnavailable);
    expect(message(AppErrorCode.aiTimeout), l10n.assistantTimeout);
    expect(message(AppErrorCode.rateLimited), l10n.errorRateLimited);
    expect(message(AppErrorCode.demoQuotaExceeded), l10n.assistantDemoLimit);
    expect(message(AppErrorCode.network), l10n.errorNetwork);
    expect(message(AppErrorCode.internalError), l10n.errorGeneric);
  });

  test('messageDirection follows the words, not the app language', () {
    expect(messageDirection('Tap Confirm on the card.'), TextDirection.ltr);
    expect(messageDirection('اضغط تأكيد على الكارت.'), TextDirection.rtl);
    expect(messageDirection(''), TextDirection.ltr);
  });
}
