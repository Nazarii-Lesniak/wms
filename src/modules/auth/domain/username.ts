export function normalizeIdentifier(rawIdentifier: string): string {
  return rawIdentifier.trim().toLowerCase();
}

export interface AutoUsernameSeed {
  readonly email: string;
  readonly displayName?: string | null;
  readonly suffix?: string;
}

const MAX_USERNAME_LENGTH = 30;
const MIN_PREFIX_LENGTH = 3;

function sanitizeAsciiSegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .replace(/[_-]{2,}/g, "_");
}

function generateDefaultSuffix(): string {
  return Math.random().toString(36).slice(2, 6).padEnd(4, "0");
}

/**
 * Produces a deterministic or collision-safe ASCII username conforming to ^[A-Za-z0-9_-]{3,30}$
 * for first-time Google OAuth account holders.
 */
export function generateAutoUsername(seed: AutoUsernameSeed): string {
  const emailLocalPart = seed.email.split("@")[0] ?? "";
  const sanitizedEmail = sanitizeAsciiSegment(emailLocalPart);
  const sanitizedName = seed.displayName ? sanitizeAsciiSegment(seed.displayName) : "";

  const baseCandidate =
    sanitizedEmail.length >= MIN_PREFIX_LENGTH
      ? sanitizedEmail
      : sanitizedName.length >= MIN_PREFIX_LENGTH
        ? sanitizedName
        : "user";

  const rawSuffix = seed.suffix ? sanitizeAsciiSegment(seed.suffix) : generateDefaultSuffix();
  const suffix = rawSuffix.length > 0 ? rawSuffix.slice(0, 8) : "0001";
  const maxBaseLength = MAX_USERNAME_LENGTH - suffix.length - 1;
  const trimmedBase = baseCandidate.slice(0, Math.max(MIN_PREFIX_LENGTH, maxBaseLength));

  return `${trimmedBase}_${suffix}`;
}
