import { eq, or, sql } from "drizzle-orm";
import { type AuthProviderId, normalizeIdentifier } from "@/modules/auth/domain";
import { getDatabase } from "@/shared/db/client";
import { accounts, type UserRecord, users } from "@/shared/db/schema";

export interface AuthUserSummary {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly username: string;
  readonly displayName: string;
  readonly image: string | null;
  readonly lastVisitedWarehouseId: string | null;
}

function toSummary(record: UserRecord): AuthUserSummary {
  return {
    id: record.id,
    email: record.email,
    emailVerified: record.emailVerified,
    username: record.username,
    displayName: record.displayName,
    image: record.image,
    lastVisitedWarehouseId: record.lastVisitedWarehouseId,
  };
}

function isForeignKeyViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23503" || candidate.cause?.code === "23503";
}

export class AuthUserRepository {
  async findById(userId: string): Promise<AuthUserSummary | null> {
    const database = getDatabase();
    const rows = await database.select().from(users).where(eq(users.id, userId)).limit(1);
    const record = rows[0];
    return record ? toSummary(record) : null;
  }

  async findByEmail(rawEmail: string): Promise<AuthUserSummary | null> {
    const normalized = normalizeIdentifier(rawEmail);
    const database = getDatabase();
    const rows = await database
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalized}`)
      .limit(1);
    const record = rows[0];
    return record ? toSummary(record) : null;
  }

  async findByUsername(rawUsername: string): Promise<AuthUserSummary | null> {
    const normalized = normalizeIdentifier(rawUsername);
    const database = getDatabase();
    const rows = await database
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${normalized}`)
      .limit(1);
    const record = rows[0];
    return record ? toSummary(record) : null;
  }

  async findByEmailOrUsername(rawIdentifier: string): Promise<AuthUserSummary | null> {
    const normalized = normalizeIdentifier(rawIdentifier);
    const database = getDatabase();
    const rows = await database
      .select()
      .from(users)
      .where(
        or(
          sql`lower(${users.email}) = ${normalized}`,
          sql`lower(${users.username}) = ${normalized}`,
        ),
      )
      .limit(1);
    const record = rows[0];
    return record ? toSummary(record) : null;
  }

  async listProviderIds(userId: string): Promise<AuthProviderId[]> {
    const database = getDatabase();
    const rows = await database
      .select({ providerId: accounts.providerId })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    const providers: AuthProviderId[] = [];
    for (const row of rows) {
      if (row.providerId === "credential" || row.providerId === "google") {
        providers.push(row.providerId);
      }
    }
    return providers;
  }

  async updateProfile(
    userId: string,
    input: { readonly displayName: string; readonly username: string },
  ): Promise<AuthUserSummary | null> {
    const database = getDatabase();
    const rows = await database
      .update(users)
      .set({
        displayName: input.displayName,
        username: input.username,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    const record = rows[0];
    return record ? toSummary(record) : null;
  }

  async updateLastVisitedWarehouse(userId: string, warehouseId: string | null): Promise<void> {
    const database = getDatabase();
    // Guard against concurrent warehouse deletion violating fk_users_last_visited_warehouse (23503),
    // including in-flight READ COMMITTED deletes where the subquery sees the pre-commit row.
    const safeWarehouseId = warehouseId
      ? sql<string | null>`(SELECT id FROM warehouses WHERE id = ${warehouseId})`
      : null;
    try {
      await database
        .update(users)
        .set({
          lastVisitedWarehouseId: safeWarehouseId,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    } catch (error) {
      if (warehouseId !== null && isForeignKeyViolationError(error)) {
        await database
          .update(users)
          .set({
            lastVisitedWarehouseId: null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId));
        return;
      }
      throw error;
    }
  }
}
