import type { AppError, Result } from "@/shared/errors";
import type { AuthProviderId, RateLimitScope } from "../domain";

export interface AuthUserRecord {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly username: string;
  readonly displayName: string;
  readonly image: string | null;
  readonly lastVisitedWarehouseId: string | null;
}

export interface AuthUserRepositoryPort {
  findById(userId: string): Promise<AuthUserRecord | null>;
  findByEmail(rawEmail: string): Promise<AuthUserRecord | null>;
  findByUsername(rawUsername: string): Promise<AuthUserRecord | null>;
  findByEmailOrUsername(rawIdentifier: string): Promise<AuthUserRecord | null>;
  listProviderIds(userId: string): Promise<AuthProviderId[]>;
  updateProfile(
    userId: string,
    input: { readonly displayName: string; readonly username: string },
  ): Promise<AuthUserRecord | null>;
  updateLastVisitedWarehouse(userId: string, warehouseId: string | null): Promise<void>;
}

export interface AuthRateLimitPort {
  getAttemptStatus(input: {
    readonly scope: RateLimitScope;
    readonly rawKey: string;
    readonly now?: Date;
  }): Promise<{
    readonly allowed: boolean;
    readonly attemptCount: number;
    readonly maxAttempts: number;
    readonly retryAfterSeconds: number;
  }>;
  consumeAttempt(input: {
    readonly scope: RateLimitScope;
    readonly rawKey: string;
    readonly now?: Date;
  }): Promise<{
    readonly allowed: boolean;
    readonly attemptCount: number;
    readonly maxAttempts: number;
    readonly retryAfterSeconds: number;
  }>;
}

export interface AuthProviderPort {
  signUpEmail(input: {
    readonly email: string;
    readonly username: string;
    readonly displayName: string;
    readonly password: string;
  }): Promise<Result<{ readonly userId: string }, AppError>>;
  signInEmail(input: {
    readonly email: string;
    readonly password: string;
  }): Promise<Result<{ readonly userId: string }, AppError>>;
  signOut(): Promise<Result<void, AppError>>;
  changePassword(input: {
    readonly currentPassword: string;
    readonly newPassword: string;
  }): Promise<Result<void, AppError>>;
  setInitialPassword(input: { readonly newPassword: string }): Promise<Result<void, AppError>>;
  linkGoogleAccount(input: { readonly callbackURL: string }): Promise<Result<void, AppError>>;
}

export interface AuthPorts {
  readonly users: AuthUserRepositoryPort;
  readonly rateLimits: AuthRateLimitPort;
  readonly provider: AuthProviderPort;
}
