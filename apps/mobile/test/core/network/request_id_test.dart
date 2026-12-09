import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/network/request_id.dart';

final _uuidV4 = RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');

void main() {
  test('generates RFC 4122 v4 UUIDs the API accepts', () {
    for (var i = 0; i < 50; i++) {
      expect(newRequestId(), matches(_uuidV4));
    }
  });

  test('ids are unique', () {
    final ids = {for (var i = 0; i < 100; i++) newRequestId()};
    expect(ids, hasLength(100));
  });

  test('is deterministic with a seeded random', () {
    expect(newRequestId(Random(1)), newRequestId(Random(1)));
  });
}
