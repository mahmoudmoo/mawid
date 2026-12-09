import 'package:flutter/widgets.dart';
import 'package:mawid/l10n/gen/app_localizations.dart';

export 'package:mawid/l10n/gen/app_localizations.dart';

/// Shorthand so widgets read copy as `context.l10n.tabHome` — every visible string comes
/// from the ARB files (Standards §11).
extension L10nX on BuildContext {
  AppLocalizations get l10n => AppLocalizations.of(this);
}
