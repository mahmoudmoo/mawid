import 'package:mawid/core/storage/secure_store.dart';

/// In-memory [SecureStore]: lets tests assert what would be persisted, and lets a journey
/// "relaunch" the app by sharing one store between two launches.
class MemorySecureStore implements SecureStore {
  MemorySecureStore([Map<String, String>? initial]) : values = {...?initial};

  final Map<String, String> values;

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<void> delete(String key) async => values.remove(key);
}
