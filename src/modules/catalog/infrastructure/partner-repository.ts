import { and, asc, eq, type SQL, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import { type PartnerRecord, partners } from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { normalizeCatalogSearchBarcode, type PartnerRoleType } from "../domain";
import { escapeLikePattern } from "./sku-repository";
import type { DirectoryCursorPage, PartnerDirectoryFilters, PartnerEntity } from "./types";

function mapPartnerRecord(record: PartnerRecord): PartnerEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    partnerCode: record.partnerCode,
    name: record.name,
    roleType: record.roleType as PartnerRoleType,
    contactName: record.contactName,
    workEmail: record.workEmail,
    businessPhone: record.businessPhone,
    isActive: record.isActive,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class PartnerRepository {
  async listDirectory(
    warehouseId: string,
    filters: PartnerDirectoryFilters,
  ): Promise<DirectoryCursorPage<PartnerEntity>> {
    const database = getDatabase();
    const limit = Math.max(1, Math.min(filters.limit, 100));
    const conditions: SQL[] = [eq(partners.warehouseId, warehouseId)];

    if (filters.roleType) {
      conditions.push(eq(partners.roleType, filters.roleType));
    }
    if (filters.isActive !== undefined) {
      conditions.push(eq(partners.isActive, filters.isActive));
    }
    if (filters.search && filters.search.trim().length > 0) {
      const escapedName = escapeLikePattern(filters.search.trim());
      const escapedCode = escapeLikePattern(normalizeCatalogSearchBarcode(filters.search));
      conditions.push(
        sql`(${partners.partnerCode} ILIKE ${`%${escapedCode}%`} ESCAPE '\\' OR ${partners.name} ILIKE ${`%${escapedName}%`} ESCAPE '\\')`,
      );
    }

    if (filters.after) {
      const anchorRows = await database
        .select({ id: partners.id, partnerCode: partners.partnerCode })
        .from(partners)
        .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, filters.after)))
        .limit(1);
      const anchor = anchorRows[0];
      if (anchor) {
        conditions.push(
          sql`(${partners.partnerCode} > ${anchor.partnerCode} OR (${partners.partnerCode} = ${anchor.partnerCode} AND ${partners.id} > ${anchor.id}))`,
        );
      }
    }

    const rows = await database
      .select()
      .from(partners)
      .where(and(...conditions))
      .orderBy(asc(partners.partnerCode), asc(partners.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const items = sliced.map(mapPartnerRecord);

    return {
      items,
      hasNext,
      hasPrev: Boolean(filters.after),
      nextCursor: hasNext ? (items[items.length - 1]?.id ?? null) : null,
    };
  }

  async findByIdInTxForUpdate(
    transaction: DatabaseTransaction,
    warehouseId: string,
    partnerId: string,
  ): Promise<PartnerEntity | null> {
    const rows = await transaction
      .select()
      .from(partners)
      .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
      .for("update");
    return rows[0] ? mapPartnerRecord(rows[0]) : null;
  }

  async existsByPartnerCodeInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    partnerCode: string,
    excludePartnerId?: string,
  ): Promise<boolean> {
    const rows = await transaction
      .select({ id: partners.id })
      .from(partners)
      .where(
        and(
          eq(partners.warehouseId, warehouseId),
          eq(partners.partnerCode, partnerCode),
          excludePartnerId ? sql`${partners.id} <> ${excludePartnerId}` : undefined,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async insertPartner(
    transaction: DatabaseTransaction,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly partnerCode: string;
      readonly name: string;
      readonly roleType: PartnerRoleType;
      readonly contactName: string | null;
      readonly workEmail: string | null;
      readonly businessPhone: string | null;
    },
  ): Promise<PartnerEntity> {
    const rows = await transaction
      .insert(partners)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        partnerCode: input.partnerCode,
        name: input.name,
        roleType: input.roleType,
        contactName: input.contactName,
        workEmail: input.workEmail,
        businessPhone: input.businessPhone,
        isActive: true,
      })
      .returning();

    const inserted = rows[0];
    if (!inserted) {
      throw new Error("Failed to insert partner.");
    }
    return mapPartnerRecord(inserted);
  }

  async updatePartner(
    transaction: DatabaseTransaction,
    warehouseId: string,
    partnerId: string,
    input: {
      readonly name: string;
      readonly roleType: PartnerRoleType;
      readonly contactName: string | null;
      readonly workEmail: string | null;
      readonly businessPhone: string | null;
    },
  ): Promise<PartnerEntity | null> {
    const rows = await transaction
      .update(partners)
      .set({
        name: input.name,
        roleType: input.roleType,
        contactName: input.contactName,
        workEmail: input.workEmail,
        businessPhone: input.businessPhone,
        updatedAt: new Date(),
      })
      .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
      .returning();
    return rows[0] ? mapPartnerRecord(rows[0]) : null;
  }

  async updatePartnerActiveState(
    transaction: DatabaseTransaction,
    warehouseId: string,
    partnerId: string,
    isActive: boolean,
  ): Promise<PartnerEntity | null> {
    const rows = await transaction
      .update(partners)
      .set({ isActive, updatedAt: new Date() })
      .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
      .returning();
    return rows[0] ? mapPartnerRecord(rows[0]) : null;
  }

  async deletePartner(
    transaction: DatabaseTransaction,
    warehouseId: string,
    partnerId: string,
  ): Promise<boolean> {
    const rows = await transaction
      .delete(partners)
      .where(and(eq(partners.warehouseId, warehouseId), eq(partners.id, partnerId)))
      .returning({ id: partners.id });
    return rows.length > 0;
  }
}
