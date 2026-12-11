import 'package:flutter_test/flutter_test.dart';

/// Pumps frames until [finder] matches, for screens that wait on the real network (their
/// progress indicators animate forever, so `pumpAndSettle` would never return). Fails with
/// a clear message after [timeout] instead of hanging.
Future<void> pumpUntilFound(
  WidgetTester tester,
  Finder finder, {
  Duration timeout = const Duration(seconds: 20),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (finder.evaluate().isEmpty) {
    if (DateTime.now().isAfter(deadline)) {
      throw TestFailure('Timed out after $timeout waiting for $finder');
    }
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Pumps frames until [finder] no longer matches (e.g. a loading skeleton disappears), so a
/// journey never ends with requests still in flight: tearing the app down would abort them and
/// report the aborted request as an error after the test finished.
Future<void> pumpUntilGone(
  WidgetTester tester,
  Finder finder, {
  Duration timeout = const Duration(seconds: 20),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (finder.evaluate().isNotEmpty) {
    if (DateTime.now().isAfter(deadline)) {
      throw TestFailure('Timed out after $timeout waiting for $finder to disappear');
    }
    await tester.pump(const Duration(milliseconds: 100));
  }
}
