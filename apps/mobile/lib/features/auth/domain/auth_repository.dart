import 'package:mawid/features/auth/domain/session.dart';

/// The auth API as the app uses it. Implementations throw only `AppFailure`.
abstract interface class AuthRepository {
  /// `POST /auth/login`. Throws `invalidCredentials` for a wrong email or password.
  Future<Session> login({required String email, required String password});

  /// `POST /auth/signup` (always creates a patient). Throws `emailTaken` for a used email.
  Future<Session> signup({
    required String fullName,
    required String email,
    required String password,
    required String locale,
  });

  /// `POST /auth/google`: the API verifies the Google [idToken], then signs in, links or creates
  /// a patient. Throws `googleTokenInvalid`, `googleEmailUnverified` or `googleSignInDisabled`.
  Future<Session> google({required String idToken, required String locale});

  /// `POST /auth/refresh`: rotates the refresh token. The old one is dead after this call.
  Future<Session> refresh(String refreshToken);

  /// `POST /auth/logout`: revokes the refresh token server-side.
  Future<void> logout(String refreshToken);

  /// `GET /me` with an explicit access token.
  Future<AuthUser> me(String accessToken);
}
