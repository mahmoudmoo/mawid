import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/auth/presentation/account_menu.dart';

import '../../../helpers/fakes.dart';
import '../../../helpers/pump_app.dart';

void main() {
  testWidgets('renders nothing while signed out', (tester) async {
    await tester.pumpLocalized(const Scaffold(body: AccountMenu()));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('avatar-menu')), findsNothing);
  });

  for (final (locale, flipped, signOut) in [
    (const Locale('en'), false, 'Sign out'),
    (const Locale('ar'), true, 'خروج'),
  ]) {
    group('[${locale.languageCode}]', () {
      testWidgets('shows initials, then name, email and a mirrored sign-out arrow', (tester) async {
        await tester.pumpMawidApp(deviceLocale: locale, signInAs: UserRole.doctor);

        expect(find.text('YA'), findsOneWidget);

        await tester.tap(find.byKey(const Key('avatar-menu')));
        await tester.pumpAndSettle();

        expect(find.text('Youssef Ali'), findsOneWidget);
        expect(find.text('youssef@example.com'), findsOneWidget);
        expect(find.text(signOut), findsOneWidget);
        final flip = tester.widget<Transform>(
          find.descendant(of: find.byKey(const Key('sign-out')), matching: find.byType(Transform)),
        );
        expect(flip.transform.storage[0], flipped ? -1 : 1);
      });

      testWidgets('signing out revokes the session and returns to sign-in', (tester) async {
        final repository = FakeAuthRepository();
        final store = MemorySecureStore();
        await tester.pumpMawidApp(
          deviceLocale: locale,
          signInAs: UserRole.patient,
          auth: repository,
          store: store,
        );
        expect(store.values, isNotEmpty);

        await tester.tap(find.byKey(const Key('avatar-menu')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('sign-out')));
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('submit')), findsOneWidget);
        expect(store.values, isEmpty);
        expect(repository.calls.last, startsWith('logout:'));
      });
    });
  }
}
