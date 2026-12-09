// Gate proof (MAW-3): loads lib/core/gate_proof.dart without exercising it, so its lines count as
// uncovered and the 80 % gate must fail. Reverted before merge.
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/gate_proof.dart';

void main() {
  test('gate proof is loaded but not exercised', () {
    expect(gateProof, isNotNull);
  });
}
