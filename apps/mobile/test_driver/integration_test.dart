import 'package:integration_test/integration_test_driver.dart';

/// Driver half of `flutter drive` (web needs one): runs the integration test in the browser and
/// reports its result back to the CLI. Nothing app-specific lives here.
Future<void> main() => integrationDriver();
