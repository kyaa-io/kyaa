export type AuthErrorCode =
  | "AUTHENTICATION_REQUIRED"
  | "ACCOUNT_UNAVAILABLE"
  | "IDENTITY_LINK_CONFLICT"
  | "AUTH_RATE_LIMITED"
  | "INVALID_PRIVY_IDENTITY"
  | "VERIFIED_EMAIL_REQUIRED"
  | "APPLE_REAUTHENTICATION_REQUIRED"
  | "INVALID_EMAIL"
  | "INVALID_WALLET"
  | "WALLET_ALREADY_LINKED"
  | "WALLET_RELINK_REQUIRES_REVIEW"
  | "ADMIN_NOT_ALLOWLISTED"
  | "ADMIN_DISABLED"
  | "ADMIN_GOOGLE_REQUIRED"
  | "ADMIN_EMAIL_MISMATCH"
  | "CHANNEL_OPERATOR_REQUIRED"
  | "AUTH_UNAVAILABLE";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly status: 401 | 403 | 409 | 422 | 429 | 503;

  constructor(code: AuthErrorCode, status: 401 | 403 | 409 | 422 | 429 | 503, message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = status;
  }
}
