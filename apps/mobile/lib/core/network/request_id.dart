import 'dart:math';

final Random _random = Random.secure();

/// Returns a random RFC 4122 version-4 UUID.
///
/// The API only reuses an incoming `x-request-id` when it is a UUID (it rejects free-form values
/// to stop log injection), so the client must send exactly this format.
String newRequestId([Random? random]) {
  final rng = random ?? _random;
  final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-'
      '${hex.substring(16, 20)}-${hex.substring(20)}';
}
