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
