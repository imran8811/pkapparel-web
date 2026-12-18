import type { Role } from "@/lib/admin/types";

/*
 * Who may use which part of the admin. The API enforces the same rules;
 * these only decide what the panel shows.
 */
const ACCESS = {
  content: ["admin", "editor"],
  inquiries: ["admin", "sales"],
  orders: ["admin", "sales", "production"],
  /** Hold, cancel, ready date, charges, ready to ship, shipped, documents. */
  order_workflow: ["admin", "sales"],
  /** Production stages and photos. */
  production: ["admin", "sales", "production"],
  /** The payment queue (seen by sales; only admins confirm, reject or record: owner decision 2026-10-16). */
  payments: ["admin", "sales"],
  payments_review: ["admin"],
  customers: ["admin", "sales"],
  /** Invoices made by hand for buyers outside the website (samples, proforma, final invoices). */
  invoices: ["admin", "sales"],
  /** Quotations: styles costed per piece, the buyer's PDF and the costing sheet. */
  quotations: ["admin", "sales"],
  /** Price calculation: a price per piece from a product's usual sizes and costs. */
  price_calculation: ["admin", "sales"],
  /** Saving a product's values as the price calculation's defaults, for all staff. */
  price_defaults: ["admin"],
  /** Shipping rates and add-ons (prices used at checkout). */
  commerce: ["admin", "sales"],
  settings: ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Area = keyof typeof ACCESS;

export function can(role: Role, area: Area): boolean {
  return (ACCESS[area] as readonly Role[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrator",
  editor: "Editor",
  sales: "Sales",
  production: "Production",
};
