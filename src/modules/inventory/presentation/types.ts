export interface InventorySelectItem {
  readonly id: string;
  readonly label: string;
  readonly skuId?: string;
  readonly multiplier?: number;
  readonly storageMode?: "static" | "dynamic";
  readonly expiryDate?: string | null;
}
