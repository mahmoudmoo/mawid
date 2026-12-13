import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/clock.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/reminders/reminder_providers.dart';
import 'package:mawid/core/reminders/reminder_scheduler.dart';
import 'package:mawid/features/assistant/data/dio_agent_repository.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/presentation/chat_notifier.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/data/dio_bookings_repository.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';

import '../../../helpers/fake_agent_repository.dart';
import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

void main() {
  late FakeAgentRepository agent;
  late FakeBookingsRepository bookings;
  late FakeAvailabilityRepository availability;

  /// A signed-in patient's container with the chat resumed.
  Future<ProviderContainer> makeContainer({
    FakeLocalNotifications? notifications,
    DateTime? now,
  }) async {
    final auth = FakeAuthRepository();
    final container = ProviderContainer(
      overrides: [
        ...await baseOverrides(auth: auth),
        agentRepositoryProvider.overrideWithValue(agent),
        bookingsRepositoryProvider.overrideWithValue(bookings),
        availabilityRepositoryProvider.overrideWithValue(availability),
        if (notifications != null) localNotificationsProvider.overrideWithValue(notifications),
        if (now != null) clockProvider.overrideWithValue(() => now),
      ],
    );
    addTearDown(container.dispose);
    final authSub = container.listen(authNotifierProvider, (_, _) {});
    final chatSub = container.listen(chatProvider, (_, _) {});
    addTearDown(authSub.close);
    addTearDown(chatSub.close);
    await container.read(authNotifierProvider.future);
    await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
    await pumpEventQueue();
    return container;
  }

  setUp(() {
    bookings = FakeBookingsRepository();
    availability = FakeAvailabilityRepository();
    agent = FakeAgentRepository(bookings: bookings);
  });

  ChatState stateOf(ProviderContainer c) => c.read(chatProvider);
  ChatNotifier notifierOf(ProviderContainer c) => c.read(chatProvider.notifier);

  group('resume', () {
    test('signed out: nothing is loaded', () async {
      final container = ProviderContainer(
        overrides: [...await baseOverrides(), agentRepositoryProvider.overrideWithValue(agent)],
      );
      addTearDown(container.dispose);
      await container.read(authNotifierProvider.future);
      expect(container.read(chatProvider).resuming, isFalse);
      await pumpEventQueue();
      expect(agent.latestCalls, 0);
    });

    test('loads the last conversation into bubbles', () async {
      agent.conversation = AgentConversation(
        id: 'c7',
        messages: [
          const StoredAgentMessage(id: 'm1', fromUser: true, content: 'Book me'),
          StoredAgentMessage(
            id: 'm2',
            fromUser: false,
            content: 'Confirm?',
            proposal: makeProposal(status: ProposalStatus.confirmed),
          ),
        ],
      );
      final container = await makeContainer();
      final state = stateOf(container);
      expect(state.resuming, isFalse);
      expect(state.conversationId, 'c7');
      expect(state.messages.map((m) => m.text), ['Book me', 'Confirm?']);
      expect(state.messages.last.cardPhase(testNow), CardPhase.confirmed);

      // The next message continues that conversation.
      agent.answers.add(slotsAnswer());
      await notifierOf(container).send('more');
      expect(agent.sent.single.conversationId, 'c7');
    });

    test('a failed load is reported and the chat still works', () async {
      agent.latestFailure = const AppFailure(code: AppErrorCode.network);
      final container = await makeContainer();
      expect(stateOf(container).resumeFailure?.code, AppErrorCode.network);
      expect(stateOf(container).resuming, isFalse);
    });
  });

  group('send', () {
    test('streams events into the answer bubble', () async {
      final container = await makeContainer();
      agent.stream = StreamController<AgentEvent>();
      final sending = notifierOf(container).send('  I need a dentist  ');
      await pumpEventQueue();

      var state = stateOf(container);
      expect(agent.sent.single.text, 'I need a dentist');
      expect(agent.sent.single.conversationId, isNull);
      expect(state.messages.first.fromUser, isTrue);
      expect(state.messages.last.streaming, isTrue);
      expect(state.streaming, isTrue);
      expect(state.optionsMessageId, isNull);

      for (final event in slotsAnswer().take(4)) {
        agent.stream!.add(event);
      }
      await pumpEventQueue();
      state = stateOf(container);
      expect(state.conversationId, 'c1');
      expect(state.messages.last.text, 'Here are the free times.');
      expect(state.messages.last.tools.single.name, 'search_doctors');
      expect(state.streaming, isTrue);

      // A second message while streaming is ignored.
      await notifierOf(container).send('again');
      expect(agent.sent, hasLength(1));

      for (final event in slotsAnswer().skip(4)) {
        agent.stream!.add(event);
      }
      await agent.stream!.close();
      await sending;
      state = stateOf(container);
      expect(state.streaming, isFalse);
      expect(state.messages.last.options, hasLength(2));
      expect(state.optionsMessageId, state.messages.last.id);
    });

    test('blank messages are not sent', () async {
      final container = await makeContainer();
      await notifierOf(container).send('   ');
      expect(agent.sent, isEmpty);
      expect(stateOf(container).messages, isEmpty);
    });

    test('picking an option sends its label and hides the options', () async {
      final container = await makeContainer();
      agent.answers
        ..add(slotsAnswer())
        ..add(proposalAnswer());
      await notifierOf(container).send('dentist');
      final option = stateOf(container).messages.last.options.first;

      await notifierOf(container).pickOption(option);

      expect(agent.sent.last.text, option.label);
      final state = stateOf(container);
      expect(state.messages[2].text, option.label);
      expect(state.messages.last.proposal?.id, 'act1');
      expect(state.optionsMessageId, isNull);
    });

    test('an error event marks the message as failed and drops the answer', () async {
      final container = await makeContainer();
      agent.answers.add([
        const AgentMetaEvent(conversationId: 'c1', messageId: 'm1'),
        const AgentErrorEvent(AppErrorCode.aiTimeout),
      ]);
      await notifierOf(container).send('hi');

      final state = stateOf(container);
      expect(state.messages, hasLength(1));
      expect(state.messages.single.failure?.code, AppErrorCode.aiTimeout);
      expect(state.streaming, isFalse);
    });

    test('a stream that ends without done is a network failure', () async {
      final container = await makeContainer();
      agent.answers.add([const AgentTokenEvent('half')]);
      await notifierOf(container).send('hi');
      expect(stateOf(container).messages.single.failure?.code, AppErrorCode.network);
    });

    test('a refused request (503 AI_UNAVAILABLE) fails the message', () async {
      final container = await makeContainer();
      agent.nextSendFailure = const AppFailure(code: AppErrorCode.aiUnavailable, statusCode: 503);
      await notifierOf(container).send('hi');
      expect(stateOf(container).messages.single.failure?.code, AppErrorCode.aiUnavailable);
    });

    test('retry sends the failed message again', () async {
      final container = await makeContainer();
      agent.nextSendFailure = const AppFailure(code: AppErrorCode.network);
      await notifierOf(container).send('hi');
      final failed = stateOf(container).messages.single;

      agent.answers.add(slotsAnswer());
      await notifierOf(container).retry(failed.id);

      expect(agent.sent.map((s) => s.text), ['hi', 'hi']);
      final state = stateOf(container);
      expect(state.messages, hasLength(2));
      expect(state.messages.first.failure, isNull);
      expect(state.messages.last.text, 'Here are the free times.');

      // Retrying a message that did not fail does nothing.
      await notifierOf(container).retry(state.messages.first.id);
      expect(agent.sent, hasLength(2));
    });

    test('signing out stops a running answer and clears the chat', () async {
      final container = await makeContainer();
      agent.stream = StreamController<AgentEvent>();
      final sending = notifierOf(container).send('hi');
      await pumpEventQueue();

      await container.read(authNotifierProvider.notifier).signOut();
      await pumpEventQueue();
      agent.stream!.add(const AgentTokenEvent('late'));
      await agent.stream!.close();
      await sending;

      expect(stateOf(container).messages, isEmpty);
    });
  });

  group('confirm card', () {
    Future<(ProviderContainer, int)> withProposal({
      FakeLocalNotifications? notifications,
      AgentProposal? proposal,
      DateTime? now,
    }) async {
      final container = await makeContainer(notifications: notifications, now: now);
      agent.answers.add(proposalAnswer(proposal));
      await notifierOf(container).send('book it');
      return (container, stateOf(container).messages.last.id);
    }

    test('confirm books, shows Booked and refreshes bookings and availability', () async {
      final (container, id) = await withProposal();
      final upcoming = container.listen(upcomingBookingsProvider, (_, _) {});
      addTearDown(upcoming.close);
      await container.read(upcomingBookingsProvider.future);
      final listsBefore = bookings.listCalls;
      final availabilityBefore = availability.calls.length;

      final confirming = notifierOf(container).confirm(id);
      expect(stateOf(container).messages.last.cardPhase(testNow), CardPhase.busy);
      // A double tap while the first is in flight does nothing.
      await notifierOf(container).confirm(id);
      await confirming;

      expect(agent.confirmed, ['act1']);
      expect(stateOf(container).messages.last.cardPhase(testNow), CardPhase.confirmed);
      final list = await container.read(upcomingBookingsProvider.future);
      expect(bookings.listCalls, greaterThan(listsBefore));
      expect(list.map((b) => b.code), contains('MW-3001'));
      await container.read(availabilityProvider('d1').future);
      expect(availability.calls.length, greaterThan(availabilityBefore));
    });

    test('a confirmed booking gets its local reminders scheduled', () async {
      final notifications = FakeLocalNotifications();
      final (container, id) = await withProposal(notifications: notifications);
      final sync = container.listen(reminderSyncProvider, (_, _) {});
      addTearDown(sync.close);
      await container.read(upcomingBookingsProvider.future);
      await pumpEventQueue();
      expect(notifications.scheduled, isEmpty);

      await notifierOf(container).confirm(id);
      await container.read(upcomingBookingsProvider.future);
      await pumpEventQueue();

      expect(
        notifications.scheduled.keys,
        containsAll([
          reminderId('agent-b1', const Duration(hours: 24)),
          reminderId('agent-b1', const Duration(hours: 2)),
        ]),
      );
    });

    test('Not now dismisses and shows Not booked', () async {
      final (container, id) = await withProposal();
      await notifierOf(container).dismiss(id);
      expect(agent.dismissed, ['act1']);
      expect(stateOf(container).messages.last.cardPhase(testNow), CardPhase.dismissed);
      expect(agent.confirmed, isEmpty);
    });

    test('SLOT_TAKEN fails the card for good and reloads availability', () async {
      final (container, id) = await withProposal();
      agent.confirmFailure = const AppFailure(code: AppErrorCode.slotTaken, statusCode: 409);
      await notifierOf(container).confirm(id);
      final message = stateOf(container).messages.last;
      expect(message.cardPhase(testNow), CardPhase.failed);
      expect(message.cardFailure?.code, AppErrorCode.slotTaken);

      // A failed card cannot be confirmed again.
      await notifierOf(container).confirm(id);
      expect(agent.confirmed, hasLength(1));
    });

    test('ACTION_EXPIRED shows the card as expired', () async {
      final (container, id) = await withProposal();
      agent.confirmFailure = const AppFailure(code: AppErrorCode.actionExpired, statusCode: 410);
      await notifierOf(container).confirm(id);
      expect(stateOf(container).messages.last.cardPhase(testNow), CardPhase.expired);
    });

    test('ACTION_ALREADY_RESOLVED closes the card', () async {
      final (container, id) = await withProposal();
      agent.dismissFailure = const AppFailure(code: AppErrorCode.actionAlreadyResolved);
      await notifierOf(container).dismiss(id);
      expect(stateOf(container).messages.last.cardPhase(testNow), CardPhase.closed);
    });

    test('a network error keeps the card open to try again', () async {
      final (container, id) = await withProposal();
      agent.confirmFailure = const AppFailure(code: AppErrorCode.network);
      await notifierOf(container).confirm(id);
      final message = stateOf(container).messages.last;
      expect(message.cardPhase(testNow), CardPhase.open);
      expect(message.cardFailure?.code, AppErrorCode.network);

      agent.confirmFailure = null;
      await notifierOf(container).confirm(id);
      expect(stateOf(container).messages.last.cardPhase(testNow), CardPhase.confirmed);
      expect(stateOf(container).messages.last.cardFailure, isNull);
    });

    test('a card left open past its expiry is expired without calling the API', () async {
      final later = testNow.add(const Duration(minutes: 11));
      final (container, id) = await withProposal(now: later);
      expect(stateOf(container).messages.last.cardPhase(later), CardPhase.expired);
      await notifierOf(container).confirm(id);
      expect(agent.confirmed, isEmpty);
    });

    test('an unknown message id is ignored', () async {
      final (container, _) = await withProposal();
      await notifierOf(container).confirm(999);
      await notifierOf(container).dismiss(999);
      expect(agent.confirmed, isEmpty);
      expect(agent.dismissed, isEmpty);
    });
  });
}
