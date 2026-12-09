import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/health/data/dio_health_repository.dart';
import 'package:mawid/features/health/domain/health_repository.dart';
import 'package:mawid/features/health/domain/health_response.dart';
import 'package:mawid/features/health/presentation/health_screen.dart';

import '../../../helpers/pump_app.dart';

class _ScriptedRepository implements HealthRepository {
  _ScriptedRepository(this.responses);

  /// Each call takes the next entry: a [HealthResponse], an [AppFailure], or a [Completer].
  final List<Object> responses;
  int calls = 0;

  @override
  Future<HealthResponse> fetch() async {
    final next = responses[calls++];
    if (next is Completer<HealthResponse>) return next.future;
    if (next is AppFailure) throw next;
    return next as HealthResponse;
  }
}

const _ok = HealthResponse(status: 'ok', version: 'sha-1', uptime: 61.9);

void main() {
  for (final locale in const [Locale('en'), Locale('ar')]) {
    final isAr = locale.languageCode == 'ar';

    testWidgets('[${locale.languageCode}] loading then data', (tester) async {
      final pending = Completer<HealthResponse>();
      final repo = _ScriptedRepository([pending]);
      await tester.pumpLocalized(
        const HealthScreen(),
        locale: locale,
        overrides: [healthRepositoryProvider.overrideWithValue(repo)],
      );
      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(
        Directionality.of(tester.element(find.byType(CircularProgressIndicator))),
        isAr ? TextDirection.rtl : TextDirection.ltr,
      );

      pending.complete(_ok);
      await tester.pumpAndSettle();

      expect(find.text(isAr ? 'السيرفر شغال' : 'The API is up'), findsOneWidget);
      expect(find.text(isAr ? 'الإصدار: sha-1' : 'Version: sha-1'), findsOneWidget);
      expect(find.text(isAr ? 'شغال من: 61 ثانية' : 'Uptime: 61 s'), findsOneWidget);
    });

    testWidgets('[${locale.languageCode}] network error, then retry succeeds', (tester) async {
      final repo = _ScriptedRepository([const AppFailure(code: AppErrorCode.network), _ok]);
      await tester.pumpLocalized(
        const HealthScreen(),
        locale: locale,
        overrides: [healthRepositoryProvider.overrideWithValue(repo)],
      );
      await tester.pumpAndSettle();

      expect(
        find.text(
          isAr
              ? 'مش قادرين نوصل للسيرفر. اتأكد من النت وحاول تاني.'
              : "Can't reach the server. Check your connection and try again.",
        ),
        findsOneWidget,
      );

      await tester.tap(find.text(isAr ? 'حاول تاني' : 'Retry'));
      await tester.pumpAndSettle();

      expect(repo.calls, 2);
      expect(find.text(isAr ? 'السيرفر شغال' : 'The API is up'), findsOneWidget);
    });
  }

  testWidgets('server error shows the generic message and the request id', (tester) async {
    final repo = _ScriptedRepository([
      const AppFailure(code: AppErrorCode.internalError, requestId: 'req-42'),
    ]);
    await tester.pumpLocalized(
      const HealthScreen(),
      overrides: [healthRepositoryProvider.overrideWithValue(repo)],
    );
    await tester.pumpAndSettle();

    expect(find.text('Something went wrong. Please try again.'), findsOneWidget);
    expect(find.text('Reference: req-42'), findsOneWidget);
  });
}
