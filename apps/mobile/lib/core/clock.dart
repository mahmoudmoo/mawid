import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The device's current time. A provider so tests can pin the hour (the Home greeting).
final nowProvider = Provider<DateTime>((ref) => DateTime.now());

/// A live clock for rules that must not go stale while the app stays open (the 2-hour cancel
/// window). [nowProvider] is read once, so it only suits values fixed at start-up.
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);
