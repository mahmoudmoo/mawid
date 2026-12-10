import 'package:flutter/widgets.dart';
import 'package:google_sign_in_web/web_only.dart' as gsi;

/// Google's own "Continue with Google" button (GIS `renderButton`), so it follows Google's
/// branding rules by construction. Only compiled into the web build.
/// Keyed by [locale]: GIS draws the label once, so a language switch must build a new button.
Widget buildGoogleWebButton({required String locale}) => KeyedSubtree(
  key: ValueKey('google-web-button-$locale'),
  child: gsi.renderButton(
    configuration: gsi.GSIButtonConfiguration(
      type: gsi.GSIButtonType.standard,
      theme: gsi.GSIButtonTheme.outline,
      size: gsi.GSIButtonSize.large,
      text: gsi.GSIButtonText.continueWith,
      shape: gsi.GSIButtonShape.rectangular,
      logoAlignment: gsi.GSIButtonLogoAlignment.center,
      minimumWidth: 300,
      locale: locale,
    ),
  ),
);
