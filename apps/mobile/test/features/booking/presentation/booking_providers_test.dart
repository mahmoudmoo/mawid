import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/auth/presentation/auth_notifier.dart';
import 'package:mawid/features/booking/data/dio_availability_repository.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';
import 'package:mawid/features/doctors/data/dio_doctors_repository.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

void main() {
  test('signed out, nothing is fetched; signed in, the data loads', () async {
    final doctors = FakeDoctorsRepository();
    final availability = FakeAvailabilityRepository();
    final auth = FakeAuthRepository();
    final store = MemorySecureStore();
    final container = ProviderContainer(
      overrides: [
        ...await baseOverrides(auth: auth, store: store),
        doctorsRepositoryProvider.overrideWithValue(doctors),
        availabilityRepositoryProvider.overrideWithValue(availability),
      ],
    );
    addTearDown(container.dispose);
    // Keep the auth notifier (and the providers under test) alive, as the router does.
    container
      ..listen(authNotifierProvider, (_, _) {})
      ..listen(doctorsProvider(null), (_, _) {})
      ..listen(availabilityProvider('d1'), (_, _) {})
      ..listen(specialtiesProvider, (_, _) {})
      ..listen(doctorProvider('d1'), (_, _) {});
    await container.read(authNotifierProvider.future);

    expect(container.read(authNotifierProvider).valueOrNull, isNull);
    await Future<void>.delayed(Duration.zero);
    expect(doctors.doctorsCalls, isEmpty);
    expect(availability.calls, isEmpty);
    expect(container.read(doctorsProvider(null)).isLoading, isTrue);

    await container.read(authNotifierProvider.notifier).signIn(email: 'a@b.co', password: 'x');
    await container.read(doctorsProvider(null).future);
    await container.read(availabilityProvider('d1').future);
    await container.read(doctorProvider('d1').future);
    await container.read(specialtiesProvider.future);

    expect(doctors.doctorsCalls, [null]);
    expect(availability.calls, ['d1']);
  });
}
