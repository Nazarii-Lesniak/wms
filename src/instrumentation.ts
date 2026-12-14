import { registerInventoryCrossModuleProviders } from "@/modules/inventory";

export async function register(): Promise<void> {
  registerInventoryCrossModuleProviders();
}
