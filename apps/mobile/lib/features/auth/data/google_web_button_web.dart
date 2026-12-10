import 'package:flutter/widgets.dart';
import 'package:google_sign_in_web/web_only.dart' as gsi;

/// Google's own "Continue with Google" button (GIS `renderButton`), so it follows Google's
/// branding rules by construction. Only compiled into the web build.
Widget buildGoogleWebButton({required String locale}) => gsi.renderButton(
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
);
