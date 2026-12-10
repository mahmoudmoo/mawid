import 'package:flutter/material.dart';
import 'package:mawid/core/l10n/l10n.dart';
import 'package:mawid/core/widgets/brand_logo.dart';

/// Shown while the stored session is restored at launch (a network round trip).
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Semantics(
          label: context.l10n.loadingLabel,
          child: const Column(
            mainAxisSize: MainAxisSize.min,
            children: [BrandLogo(size: 64), SizedBox(height: 24), CircularProgressIndicator()],
          ),
        ),
      ),
    );
  }
}
