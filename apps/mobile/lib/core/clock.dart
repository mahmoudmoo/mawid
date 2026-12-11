import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The device's current time. A provider so tests can pin the hour (the Home greeting).
final nowProvider = Provider<DateTime>((ref) => DateTime.now());
