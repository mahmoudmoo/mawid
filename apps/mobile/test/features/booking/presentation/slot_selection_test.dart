import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/features/booking/presentation/booking_providers.dart';

void main() {
  ProviderContainer container(List<String> doctorIds) {
    final c = ProviderContainer();
    addTearDown(c.dispose);
    // Auto-disposed providers need a listener to keep their state between reads.
    for (final id in doctorIds) {
      c.listen(slotSelectionProvider(id), (_, _) {});
    }
    return c;
  }

  test('starts with nothing picked', () {
    final c = container(['d1']);

    expect(c.read(slotSelectionProvider('d1')).date, isNull);
    expect(c.read(slotSelectionProvider('d1')).slot, isNull);
  });

  test('picking a slot keeps its day; picking another day clears the slot', () {
    final c = container(['d1']);
    final notifier = c.read(slotSelectionProvider('d1').notifier)
      ..pickSlot('2026-12-10', '2026-12-10T16:00:00+02:00');
    expect(c.read(slotSelectionProvider('d1')).slot, '2026-12-10T16:00:00+02:00');

    notifier.pickDay('2026-12-12');
    expect(c.read(slotSelectionProvider('d1')).date, '2026-12-12');
    expect(c.read(slotSelectionProvider('d1')).slot, isNull);
  });

  test('each doctor has their own selection', () {
    final c = container(['d1', 'd2']);

    c.read(slotSelectionProvider('d1').notifier).pickDay('2026-12-12');

    expect(c.read(slotSelectionProvider('d2')).date, isNull);
  });
}
