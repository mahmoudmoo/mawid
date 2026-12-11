import 'package:flutter/material.dart';

/// Brand accent from the prototype (Standards §11).
const brandTeal = Color(0xFF0F766E);

/// Prototype surface colours.
const _ink = Color(0xFF0F172A);
const _muted = Color(0xFF475569);
const _border = Color(0xFFE2E8F0);
const _background = Color(0xFFF7FAF9);

/// Builds the light Material 3 theme for [locale].
///
/// The primary font follows the language (IBM Plex Sans Arabic for Arabic, Inter otherwise)
/// with the other as fallback, so mixed text such as an English doctor name inside Arabic copy
/// still renders in a designed face. Fonts are bundled assets, never fetched at runtime.
ThemeData buildAppTheme(Locale locale) {
  final isArabic = locale.languageCode == 'ar';
  final fontFamily = isArabic ? 'IBMPlexSansArabic' : 'Inter';
  final fallback = [if (isArabic) 'Inter' else 'IBMPlexSansArabic'];

  final scheme = ColorScheme.fromSeed(
    seedColor: brandTeal,
    primary: brandTeal,
    surface: Colors.white,
    onSurface: _ink,
    onSurfaceVariant: _muted,
    outlineVariant: _border,
  );

  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    fontFamily: fontFamily,
    fontFamilyFallback: fallback,
    scaffoldBackgroundColor: _background,
    // 48 dp minimum touch targets everywhere (Standards §11).
    materialTapTargetSize: MaterialTapTargetSize.padded,
    visualDensity: VisualDensity.standard,
  );

  const minButtonSize = WidgetStatePropertyAll(Size(48, 48));
  final buttonShape = WidgetStatePropertyAll(
    RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
  );

  return base.copyWith(
    appBarTheme: const AppBarTheme(
      backgroundColor: _background,
      foregroundColor: _ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: ButtonStyle(minimumSize: minButtonSize, shape: buttonShape),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: ButtonStyle(minimumSize: minButtonSize, shape: buttonShape),
    ),
    textButtonTheme: const TextButtonThemeData(style: ButtonStyle(minimumSize: minButtonSize)),
    iconButtonTheme: const IconButtonThemeData(style: ButtonStyle(minimumSize: minButtonSize)),
    dividerTheme: const DividerThemeData(color: _border),
    // The prototype's dark pill (booked / cancelled / moved).
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: _ink,
      contentTextStyle: const TextStyle(color: Colors.white),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
  );
}
