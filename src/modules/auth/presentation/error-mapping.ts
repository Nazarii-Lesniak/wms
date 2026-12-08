import type { AppError } from "@/shared/errors";

const REASON_TO_MESSAGE_KEY: Readonly<Record<string, string>> = {
  "auth.invalid_credentials": "errors.reasons.auth_invalid_credentials",
  "auth.rate_limited": "errors.reasons.auth_rate_limited",
  "auth.unverified_email_collision": "errors.reasons.auth_unverified_email_collision",
  "auth.google_email_collision": "errors.reasons.auth_google_email_collision",
  "auth.username_taken": "errors.reasons.auth_username_taken",
  "auth.email_taken": "errors.reasons.auth_email_taken",
  "auth.external_account_already_linked": "errors.reasons.auth_external_account_already_linked",
};

export function resolveAuthErrorReasonKey(error: AppError): string {
  const reason = typeof error.details?.reason === "string" ? error.details.reason : null;
  if (reason && REASON_TO_MESSAGE_KEY[reason]) {
    return REASON_TO_MESSAGE_KEY[reason];
  }
  return `errors.${error.code}`;
}
