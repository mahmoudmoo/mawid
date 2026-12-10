import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/storage/secure_store.dart';
import 'package:mocktail/mocktail.dart';

class _MockStorage extends Mock implements FlutterSecureStorage {}

void main() {
  late _MockStorage storage;
  late PlatformSecureStore store;

  setUp(() {
    storage = _MockStorage();
    store = PlatformSecureStore(storage);
  });

  test('read delegates to the platform keystore', () async {
    when(() => storage.read(key: 'k')).thenAnswer((_) async => 'v');
    expect(await store.read('k'), 'v');
  });

  test('write and delete delegate to the platform keystore', () async {
    when(
      () => storage.write(key: any(named: 'key'), value: any(named: 'value')),
    ).thenAnswer((_) async {});
    when(() => storage.delete(key: any(named: 'key'))).thenAnswer((_) async {});

    await store.write('k', 'v');
    await store.delete('k');

    verify(() => storage.write(key: 'k', value: 'v')).called(1);
    verify(() => storage.delete(key: 'k')).called(1);
  });

  test('provider exposes a SecureStore', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    expect(container.read(secureStoreProvider), isA<SecureStore>());
  });
}
