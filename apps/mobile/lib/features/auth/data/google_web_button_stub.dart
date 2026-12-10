import 'package:flutter/widgets.dart';

/// Non-web builds never show Google's web button (they use their own button + `signIn`).
Widget buildGoogleWebButton({required String locale}) => const SizedBox.shrink();
