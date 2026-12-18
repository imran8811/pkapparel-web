import type { Metadata } from "next";
import { NoAccess, PageHeader } from "@/components/admin/page-parts";
import { PriceCalculator, type SaveAccess } from "@/components/admin/price-calculator";
import { ApiError } from "@/lib/api";
import { can } from "@/lib/admin/permissions";
import { findPriceProduct, PRICE_PRODUCTS } from "@/lib/admin/price-calculation";
import { adminApi, getStaff } from "@/lib/admin/session";
import type { QuotationDefaults, SavedPriceDefaults } from "@/lib/admin/types";

export const metadata: Metadata = { title: "Price calculation" };

/**
 * /admin/price-calculation?product=men-jeans-pant (owner request 2026-12-17, sales staff and admins): a product's price
 * per piece for a buyer's quotation, from its usual sizes and costs, with a price for its big sizes. Only admins save a
 * product's values as its defaults. See lib/admin/price-calculation.ts.
 */
export default async function PriceCalculationPage({ searchParams }: PageProps<"/admin/price-calculation">) {
  const staff = await getStaff();
  if (!can(staff.role, "price_calculation")) return <NoAccess />;

  const [defaults, saved] = await Promise.all([
    adminApi<QuotationDefaults>("/v1/admin/quotations/defaults"),
    adminApi<{ products: Record<string, SavedPriceDefaults> }>("/v1/admin/price-defaults").catch((error: unknown) => {
      // Until the API that keeps the defaults is uploaded, the page works with its starting values.
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }),
  ]);
  const search = (await searchParams) as { product?: string };
  const saveAccess: SaveAccess = !can(staff.role, "price_defaults") ? "no-role" : saved === null ? "no-api" : "admin";

  return (
    <>
      <PageHeader
        title="Price calculation"
        description="A price per piece for a buyer's quotation. Pick a product to fill in its usual sizes, fabric and costs, then change what this buyer needs. Big sizes get a price of their own."
      />
      <PriceCalculator
        initialProduct={findPriceProduct(search.product)?.key ?? PRICE_PRODUCTS[0].key}
        saved={saved?.products ?? {}}
        saveAccess={saveAccess}
        options={{ currencies: defaults.currencies, fabricUnits: defaults.fabric_units, costs: defaults.costs, exchangeRates: defaults.exchange_rates }}
      />
    </>
  );
}
