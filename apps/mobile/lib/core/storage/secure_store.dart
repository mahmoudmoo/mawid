import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Key-value store for secrets (the refresh token).
///
/// Security: refresh tokens must live here, never in `shared_preferences`, which is plain text
/// on disk and readable from a device backup. Keeping one seam means the storage policy is
/// decided in a single, testable place.
///
/// Flutter web trade-off (ADR 0003): there is no keystore in a browser, so the web build keeps
/// the token in browser storage that page scripts can read. The web build is a demo; the APK
/// uses the Android Keystore. Reuse detection on the API limits what a stolen token is worth.
abstract interface class SecureStore {
  Future<String?> read(String key);

  Future<void> write(String key, String value);

  Future<void> delete(String key);
}

/// [SecureStore] over the platform keystore (Android Keystore; encrypted browser storage on web).
class PlatformSecureStore implements SecureStore {
  PlatformSecureStore(this._storage);

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) => _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

final secureStoreProvider = Provider<SecureStore>(
  (ref) => PlatformSecureStore(const FlutterSecureStorage()),
);
