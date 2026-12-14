import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/doctor/data/dio_time_off_repository.dart';
import 'package:mawid/features/doctor/data/dio_week_stats_repository.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/domain/week_stats.dart';
import 'package:mawid/features/doctor/presentation/doctor_screens.dart';
import 'package:mawid/features/doctor/presentation/time_format.dart';
import 'package:mawid/l10n/gen/app_localizations_ar.dart';
import 'package:mawid/l10n/gen/app_localizations_en.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

TimeOffBlock _block({String id = 't1', String? reason = 'Conference'}) => TimeOffBlock(
  id: id,
  start: const WallTime(date: '2026-12-13', minutes: 16 * 60),
  end: const WallTime(date: '2026-12-13', minutes: 18 * 60),
  reason: reason,
);

/// A tall phone: the whole screen and the 48-item time menus fit without scrolling.
void _tallScreen(WidgetTester tester) {
  tester.view
    ..physicalSize = const Size(800, 3200)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';
    final l10n = isAr ? AppLocalizationsAr() : AppLocalizationsEn();
    final sunday = isAr ? 'الأحد 13 ديسمبر' : 'Sunday 13 December';
    final blockedWhen = isAr ? '$sunday · 4:00 م – 6:00 م' : '$sunday · 4:00 PM – 6:00 PM';

    Future<FakeTimeOffRepository> pump(WidgetTester tester, {FakeTimeOffRepository? repo}) async {
      _tallScreen(tester);
      final fake = repo ?? FakeTimeOffRepository();
      await tester.pumpLocalized(
        const DoctorTimeOffScreen(),
        locale: locale,
        overrides: [timeOffRepositoryProvider.overrideWithValue(fake)],
      );
      await tester.pumpAndSettle();
      return fake;
    }

    Future<void> pick(WidgetTester tester, Key dropdown, String text) async {
      await tester.tap(find.byKey(dropdown));
      await tester.pumpAndSettle();
      await tester.tap(find.text(text).last);
      await tester.pumpAndSettle();
    }

    group('[${locale.languageCode}] Time off screen', () {
      testWidgets('renders in the right direction with the form and the empty list', (
        tester,
      ) async {
        await pump(tester);

        expect(
          Directionality.of(tester.element(find.byKey(const Key('time-off-block')))),
          isAr ? TextDirection.rtl : TextDirection.ltr,
        );
        expect(find.text(l10n.timeOffIntro), findsOneWidget);
        expect(find.text(l10n.timeOffBlock), findsOneWidget);
        expect(find.text(l10n.timeOffNotifyInfo), findsOneWidget);
        expect(find.byKey(const Key('time-off-empty')), findsOneWidget);
        // The first open day is preselected and the clock reads 12-hour with Latin digits.
        expect(find.text(sunday), findsOneWidget);
        expect(find.text(isAr ? '4:00 م' : '4:00 PM'), findsOneWidget);
        expect(find.text(isAr ? '6:00 م' : '6:00 PM'), findsOneWidget);
        expect(find.byKey(const Key('time-off-week-summary')), findsOneWidget);
      });

      testWidgets('the weekly summary card shows the numbers of the doctor', (tester) async {
        _tallScreen(tester);
        await tester.pumpLocalized(
          const DoctorTimeOffScreen(),
          locale: locale,
          overrides: [
            weekStatsRepositoryProvider.overrideWithValue(
              FakeWeekStatsRepository(
                stats: const WeekStats(
                  week: '2026-W50',
                  bookings: 9,
                  viaAssistant: 3,
                  noShowPct: 4.2,
                ),
              ),
            ),
          ],
        );
        await tester.pumpAndSettle();

        final card = find.byKey(const Key('time-off-week-summary'));
        expect(
          find.descendant(of: card, matching: find.text(l10n.timeOffWeekTitle)),
          findsOneWidget,
        );
        expect(tester.widget<Text>(find.byKey(const Key('week-bookings'))).data, '9');
        expect(tester.widget<Text>(find.byKey(const Key('week-assistant'))).data, '3');
        expect(tester.widget<Text>(find.byKey(const Key('week-no-shows'))).data, '4.2%');
        expect(find.text(l10n.timeOffWeekBookings), findsOneWidget);
        expect(find.text(l10n.timeOffWeekAssistant), findsOneWidget);
        expect(find.text(l10n.timeOffWeekNoShows), findsOneWidget);
      });

      testWidgets('the weekly summary shows whole percentages and dashes without data', (
        tester,
      ) async {
        _tallScreen(tester);
        final stats = FakeWeekStatsRepository(
          stats: const WeekStats(week: '2026-W50', bookings: 4, viaAssistant: 1, noShowPct: 25),
        );
        await tester.pumpLocalized(
          const DoctorTimeOffScreen(),
          locale: locale,
          overrides: [weekStatsRepositoryProvider.overrideWithValue(stats)],
        );
        await tester.pumpAndSettle();
        expect(tester.widget<Text>(find.byKey(const Key('week-no-shows'))).data, '25%');

        // A failed load leaves dashes and does not break the time-off form.
        stats.failure = const AppFailure(code: AppErrorCode.network);
        await tester.pumpLocalized(
          const DoctorTimeOffScreen(),
          locale: locale,
          overrides: [weekStatsRepositoryProvider.overrideWithValue(stats)],
        );
        await tester.pumpAndSettle();
        expect(tester.widget<Text>(find.byKey(const Key('week-bookings'))).data, '—');
        expect(tester.widget<Text>(find.byKey(const Key('week-no-shows'))).data, '—');
        expect(find.text(l10n.timeOffBlock), findsOneWidget);
      });

      testWidgets('a week without outcomes shows a labelled empty no-show state', (tester) async {
        _tallScreen(tester);
        final semantics = tester.ensureSemantics();
        final stats = FakeWeekStatsRepository(
          stats: const WeekStats(week: '2026-W50', bookings: 3, viaAssistant: 1, noShowPct: null),
        );
        await tester.pumpLocalized(
          const DoctorTimeOffScreen(),
          locale: locale,
          overrides: [weekStatsRepositoryProvider.overrideWithValue(stats)],
        );
        await tester.pumpAndSettle();

        expect(tester.widget<Text>(find.byKey(const Key('week-no-shows'))).data, '—');
        // The card merges its children into one node, so the dash reads as "no data yet".
        final label = tester.getSemantics(find.byKey(const Key('time-off-week-summary'))).label;
        expect(label, contains('${l10n.timeOffWeekNoShows}: ${l10n.timeOffWeekNoData}'));
        expect(label, isNot(contains('—')));
        semantics.dispose();
      });

      testWidgets('closed days are listed but cannot be picked', (tester) async {
        await pump(tester);
        await tester.tap(find.byKey(const Key('time-off-day')));
        await tester.pumpAndSettle();

        final closed = l10n.timeOffClosedDay(isAr ? 'السبت 12 ديسمبر' : 'Saturday 12 December');
        expect(find.text(closed), findsOneWidget);
        await tester.tap(find.text(closed), warnIfMissed: false);
        await tester.pumpAndSettle();
        // The menu is still open and the selection did not move.
        expect(find.text(closed), findsOneWidget);
      });

      testWidgets('blocks the chosen time with the clinic offset and lists it', (tester) async {
        final repo = await pump(tester);

        await pick(
          tester,
          const Key('time-off-day'),
          isAr ? 'الاثنين 14 ديسمبر' : 'Monday 14 December',
        );
        await pick(tester, const Key('time-off-from'), isAr ? '9:30 ص' : '9:30 AM');
        await pick(tester, const Key('time-off-to'), isAr ? '11:00 ص' : '11:00 AM');
        await tester.enterText(find.byKey(const Key('time-off-reason')), 'Training');
        await tester.ensureVisible(find.byKey(const Key('time-off-block')));
        await tester.tap(find.byKey(const Key('time-off-block')));
        await tester.pumpAndSettle();

        expect(repo.blockCalls, [
          {
            'startsAt': '2026-12-14T09:30:00+02:00',
            'endsAt': '2026-12-14T11:00:00+02:00',
            'reason': 'Training',
          },
        ]);
        expect(find.text(l10n.timeOffBlocked), findsOneWidget);
        final monday = isAr ? 'الاثنين 14 ديسمبر' : 'Monday 14 December';
        final when = isAr ? '$monday · 9:30 ص – 11:00 ص' : '$monday · 9:30 AM – 11:00 AM';
        expect(find.text(when), findsOneWidget);
        expect(find.text('Training'), findsOneWidget);
        expect(find.byKey(const Key('time-off-empty')), findsNothing);
      });

      testWidgets('validates that To is after From and sends nothing', (tester) async {
        final repo = await pump(tester);

        await pick(tester, const Key('time-off-from'), isAr ? '8:00 م' : '8:00 PM');
        await tester.ensureVisible(find.byKey(const Key('time-off-block')));
        await tester.tap(find.byKey(const Key('time-off-block')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.timeOffEndBeforeStart), findsOneWidget);
        expect(repo.blockCalls, isEmpty);

        // Fixing the range clears the message and the block goes through.
        await pick(tester, const Key('time-off-to'), isAr ? '9:00 م' : '9:00 PM');
        expect(find.text(l10n.timeOffEndBeforeStart), findsNothing);
        await tester.tap(find.byKey(const Key('time-off-block')));
        await tester.pumpAndSettle();
        expect(repo.blockCalls, hasLength(1));
      });

      testWidgets('warns when the block overlaps confirmed bookings', (tester) async {
        final repo = FakeTimeOffRepository()..affected = 2;
        await pump(tester, repo: repo);

        await tester.ensureVisible(find.byKey(const Key('time-off-block')));
        await tester.tap(find.byKey(const Key('time-off-block')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.timeOffAffected(2)), findsOneWidget);
      });

      testWidgets('shows a friendly error when blocking fails', (tester) async {
        final repo =
            FakeTimeOffRepository()..blockFailure = const AppFailure(code: AppErrorCode.network);
        await pump(tester, repo: repo);

        await tester.ensureVisible(find.byKey(const Key('time-off-block')));
        await tester.tap(find.byKey(const Key('time-off-block')));
        await tester.pumpAndSettle();

        expect(find.text(l10n.errorNetwork), findsOneWidget);
        expect(repo.blocks, isEmpty);
      });

      testWidgets('lists blocked times with their reason', (tester) async {
        await pump(tester, repo: FakeTimeOffRepository(blocks: [_block()]));

        expect(find.text(blockedWhen), findsOneWidget);
        expect(find.text('Conference'), findsOneWidget);
        expect(find.byKey(const Key('time-off-empty')), findsNothing);
      });

      testWidgets('shows both dates for a block that spans days', (tester) async {
        const spanning = TimeOffBlock(
          id: 't2',
          start: WallTime(date: '2026-12-13', minutes: 16 * 60),
          end: WallTime(date: '2026-12-14', minutes: 9 * 60),
        );
        await pump(tester, repo: FakeTimeOffRepository(blocks: [spanning]));

        final monday = isAr ? 'الاثنين 14 ديسمبر' : 'Monday 14 December';
        final expected = l10n.timeOffWhenSpan(
          isAr ? '$sunday 4:00 م' : '$sunday 4:00 PM',
          isAr ? '$monday 9:00 ص' : '$monday 9:00 AM',
        );
        expect(find.text(expected), findsOneWidget);
      });

      testWidgets('unblock asks first; cancel keeps the block', (tester) async {
        final repo = await pump(tester, repo: FakeTimeOffRepository(blocks: [_block()]));

        await tester.ensureVisible(find.byKey(const Key('unblock-t1')));
        await tester.tap(find.byKey(const Key('unblock-t1')));
        await tester.pumpAndSettle();
        expect(find.text(l10n.timeOffUnblockTitle), findsOneWidget);
        expect(find.text(l10n.timeOffUnblockBody(blockedWhen)), findsOneWidget);

        await tester.tap(find.byKey(const Key('unblock-cancel')));
        await tester.pumpAndSettle();

        expect(repo.unblocked, isEmpty);
        expect(find.text(blockedWhen), findsOneWidget);
      });

      testWidgets('confirming unblocks and refreshes the list', (tester) async {
        final repo = await pump(tester, repo: FakeTimeOffRepository(blocks: [_block()]));

        await tester.ensureVisible(find.byKey(const Key('unblock-t1')));
        await tester.tap(find.byKey(const Key('unblock-t1')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('unblock-confirm')));
        await tester.pumpAndSettle();

        expect(repo.unblocked, ['t1']);
        expect(find.text(l10n.timeOffUnblocked), findsOneWidget);
        expect(find.byKey(const Key('time-off-empty')), findsOneWidget);
      });

      testWidgets('explains when the doctor has no working days', (tester) async {
        final days = [
          const TimeOffDay(date: '2026-12-13', weekday: 0, offset: '+02:00', open: false),
        ];
        await pump(tester, repo: FakeTimeOffRepository(days: days));

        expect(find.byKey(const Key('time-off-no-open-days')), findsOneWidget);
        expect(find.byKey(const Key('time-off-block')), findsNothing);
      });

      testWidgets('shows an error with retry when the days cannot load', (tester) async {
        _tallScreen(tester);
        final repo = FakeTimeOffRepository();
        final failing = _FailingDaysRepository(repo);
        await tester.pumpLocalized(
          const DoctorTimeOffScreen(),
          locale: locale,
          overrides: [timeOffRepositoryProvider.overrideWithValue(failing)],
        );
        await tester.pumpAndSettle();

        expect(find.text(l10n.errorNetwork), findsOneWidget);
        failing.fail = false;
        await tester.tap(find.text(l10n.retry));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('time-off-block')), findsOneWidget);
      });

      testWidgets('shows an error with retry when the list cannot load', (tester) async {
        final repo =
            FakeTimeOffRepository()
              ..listFailure = const AppFailure(code: AppErrorCode.internalError);
        await pump(tester, repo: repo);

        expect(find.text(l10n.errorGeneric), findsOneWidget);
        repo.listFailure = null;
        await tester.tap(find.text(l10n.retry));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('time-off-empty')), findsOneWidget);
      });

      testWidgets('shows a spinner while loading', (tester) async {
        _tallScreen(tester);
        final gate = Completer<List<TimeOffDay>>();
        await tester.pumpLocalized(
          const DoctorTimeOffScreen(),
          locale: locale,
          overrides: [timeOffRepositoryProvider.overrideWithValue(_GatedRepository(gate.future))],
        );
        await tester.pump();
        expect(find.byType(CircularProgressIndicator), findsOneWidget);
        gate.complete(defaultTimeOffDays());
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('time-off-block')), findsOneWidget);
      });
    });
  }

  group('AppLocalizations time helpers', () {
    final en = AppLocalizationsEn();
    final ar = AppLocalizationsAr();

    test('clock writes a 12-hour time with Latin digits', () {
      expect(en.clock(0), '12:00 AM');
      expect(en.clock(12 * 60), '12:00 PM');
      expect(en.clock(16 * 60 + 30), '4:30 PM');
      expect(ar.clock(9 * 60 + 15), '9:15 ص');
      expect(ar.clock(18 * 60), '6:00 م');
    });
  });
}

class _FailingDaysRepository extends FakeTimeOffRepository {
  _FailingDaysRepository(FakeTimeOffRepository base) : super(blocks: base.blocks);

  bool fail = true;

  @override
  Future<List<TimeOffDay>> days() async {
    if (fail) throw const AppFailure(code: AppErrorCode.network);
    return daysResult;
  }
}

class _GatedRepository extends FakeTimeOffRepository {
  _GatedRepository(this._days);

  final Future<List<TimeOffDay>> _days;

  @override
  Future<List<TimeOffDay>> days() => _days;
}
