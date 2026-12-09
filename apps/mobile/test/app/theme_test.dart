import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/app/theme.dart';

void main() {
  test('Arabic uses IBM Plex Sans Arabic with Inter as fallback', () {
    final theme = buildAppTheme(const Locale('ar'));
    expect(theme.textTheme.bodyMedium?.fontFamily, 'IBMPlexSansArabic');
    expect(theme.textTheme.bodyMedium?.fontFamilyFallback, ['Inter']);
  });

  test('English uses Inter with IBM Plex Sans Arabic as fallback', () {
    final theme = buildAppTheme(const Locale('en'));
    expect(theme.textTheme.bodyMedium?.fontFamily, 'Inter');
    expect(theme.textTheme.bodyMedium?.fontFamilyFallback, ['IBMPlexSansArabic']);
  });

  test('Material 3, brand primary and 48 dp touch targets', () {
    final theme = buildAppTheme(const Locale('en'));
    expect(theme.useMaterial3, isTrue);
    expect(theme.colorScheme.primary, brandTeal);
    expect(theme.materialTapTargetSize, MaterialTapTargetSize.padded);
    expect(theme.filledButtonTheme.style?.minimumSize?.resolve({}), const Size(48, 48));
    expect(theme.iconButtonTheme.style?.minimumSize?.resolve({}), const Size(48, 48));
  });
}
