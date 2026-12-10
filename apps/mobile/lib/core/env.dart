/// Build-time configuration, injected with `--dart-define` so no URL or secret is hard-coded
/// in source. The `pnpm mobile:*` scripts pass `API_URL`; the default targets `pnpm dev`.
abstract final class Env {
  /// Base URL of the Mawid API, without a trailing slash.
  static const String apiUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'http://localhost:4000',
  );

  /// URL of the clinic dashboard (web), where clinic admins are sent.
  static const String dashboardUrl = String.fromEnvironment(
    'DASHBOARD_URL',
    defaultValue: 'https://mawid-web-seven.vercel.app',
  );
}
