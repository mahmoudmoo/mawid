import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';
import 'package:mawid/features/assistant/presentation/tool_trace.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

List<AgentToolCall> calls(int n) => [
  for (var i = 0; i < n; i++) AgentToolCall(name: 'tool_$i', args: const {'a': 'b'}, ok: true),
];

Future<void> pump(WidgetTester tester, Locale locale, int n, {bool streaming = false}) {
  return tester.pumpWidget(
    MaterialApp(
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: Scaffold(body: ToolTrace(calls: calls(n), streaming: streaming)),
    ),
  );
}

void main() {
  const expected = {
    'en': {1: 'Used 1 tool', 2: 'Used 2 tools', 3: 'Used 3 tools', 11: 'Used 11 tools'},
    'ar': {1: 'استخدم أداة', 2: 'استخدم أداتين', 3: 'استخدم 3 أدوات', 11: 'استخدم 11 أداة'},
  };

  for (final entry in expected.entries) {
    final locale = Locale(entry.key);
    group('[${entry.key}] ToolTrace', () {
      for (final count in entry.value.entries) {
        testWidgets('summarises ${count.key} tools and is collapsed by default', (tester) async {
          await pump(tester, locale, count.key);
          expect(find.textContaining(count.value), findsOneWidget);
          expect(find.byKey(const Key('tool-trace-details')), findsNothing);
          expect(find.textContaining('tool_0'), findsNothing);
        });
      }

      testWidgets('expands and collapses on tap, with a 48dp target', (tester) async {
        await pump(tester, locale, 2);
        final target = tester.getSize(find.byKey(const Key('tool-trace-toggle')));
        expect(target.height, greaterThanOrEqualTo(48));

        await tester.tap(find.byKey(const Key('tool-trace-toggle')));
        await tester.pump();
        expect(find.byKey(const Key('tool-trace-details')), findsOneWidget);
        expect(find.textContaining('tool_0'), findsOneWidget);
        expect(find.byIcon(Icons.expand_less), findsOneWidget);

        await tester.tap(find.byKey(const Key('tool-trace-toggle')));
        await tester.pump();
        expect(find.byKey(const Key('tool-trace-details')), findsNothing);
      });

      testWidgets('exposes button and expanded state to screen readers', (tester) async {
        final handle = tester.ensureSemantics();
        await pump(tester, locale, 2);
        final summary = expected[entry.key]![2]!;
        expect(
          tester.getSemantics(find.bySemanticsLabel(summary)),
          matchesSemantics(
            label: summary,
            hint: lookupAppLocalizations(locale).assistantToolsExpandHint,
            isButton: true,
            hasExpandedState: true,
            hasTapAction: true,
          ),
        );
        handle.dispose();
      });

      testWidgets('chevron points to the end of the reading direction', (tester) async {
        await pump(tester, locale, 2);
        expect(
          find.byIcon(entry.key == 'ar' ? Icons.chevron_left : Icons.chevron_right),
          findsOneWidget,
        );
      });

      testWidgets('while streaming it shows progress, stays collapsed and ignores taps', (
        tester,
      ) async {
        await pump(tester, locale, 2, streaming: true);
        final working = lookupAppLocalizations(locale).assistantToolsWorking;
        expect(find.textContaining(working), findsOneWidget);
        await tester.tap(find.byKey(const Key('tool-trace-toggle')));
        await tester.pump();
        expect(find.byKey(const Key('tool-trace-details')), findsNothing);
      });
    });
  }
}
