import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Thin wrapper over the platform keystore (Android Keystore; session storage on web).
///
/// Security: refresh tokens (MAW-8) must live here, never in `shared_preferences`, which is
/// plain text on disk and readable from a device backup. Keeping one wrapper means the storage
/// policy is decided in a single, testable place.
class SecureStore {
  SecureStore(this._storage);

  final FlutterSecureStorage _storage;

  Future<String?> read(String key) => _storage.read(key: key);

  Future<void> write(String key, String value) => _storage.write(key: key, value: value);

  Future<void> delete(String key) => _storage.delete(key: key);
}

final secureStoreProvider = Provider<SecureStore>(
  (ref) => SecureStore(const FlutterSecureStorage()),
);
