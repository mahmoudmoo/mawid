import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/session_controller.dart';

void main() {
  test('starts signed out, previews a role, signs out', () {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final controller = container.read(sessionControllerProvider.notifier);

    expect(container.read(sessionControllerProvider), isNull);

    controller.startPreview(UserRole.doctor);
    expect(container.read(sessionControllerProvider)?.role, UserRole.doctor);

    controller.signOut();
    expect(container.read(sessionControllerProvider), isNull);
  });
}
