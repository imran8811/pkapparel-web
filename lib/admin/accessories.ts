import { amountToCents, centsToText } from "@/lib/admin/quotation-price";
import type { StyleAccessory } from "@/lib/admin/types";

/*
 * The accessories of a style, one by one (owner request 2026-12-25), in Admin → Quotations and Price calculation: a
 * fixed list of items, then any others staff name. All are optional: an empty one costs nothing and is not saved. Prices
 * are per piece, except the carton box: the price of one carton ÷ the pieces in it, to the paisa, exactly like the API
 * (App\Services\Quotations::accessories). A style's accessories cost is their total.
 */

export type AccessoryRow = {
  /** item: on the fixed list, priced per piece; carton: priced per carton; other: named by staff. */
  kind: "item" | "carton" | "other";
  name: string;
  /** Rupees per piece, as typed; unused for a carton. */
  price: string;
  /** Rupees for one carton, and the pieces in it, as typed; only for a carton. */
  carton_price: string;
  carton_pieces: string;
};

const CARTON = "Carton box";
const FIXED_ITEMS = ["Brand label", "Care label", "Hang tag", "Printed poly bag", "Stickers", "Zipper", "Buttons and rivets", "Thread", CARTON];

/** The single amount of a quotation, or of defaults, made before the items were listed. */
export const UNSPLIT_ACCESSORIES = "Not split into items";

/** With the fixed list, at most the API's 30 per style. */
export const MAX_OTHER_ACCESSORIES = 30 - FIXED_ITEMS.length;

export const otherAccessory = (name = "", price = ""): AccessoryRow => ({ kind: "other", name, price, carton_price: "", carton_pieces: "" });

/** The rows of the form: every fixed item, filled in from the saved ones, then the others. */
export function accessoryRows(saved: StyleAccessory[] | undefined, totalCents: number): AccessoryRow[] {
  const items = saved ?? [];
  const find = (name: string) => items.find((item) => item.name.toLowerCase() === name.toLowerCase());
  const fixed = FIXED_ITEMS.map((name): AccessoryRow => {
    const item = find(name);
    if (name !== CARTON) return { ...otherAccessory(name, centsToText(item?.cents ?? 0)), kind: "item" };
    return { kind: "carton", name, price: "", carton_price: centsToText(item?.carton_cents ?? 0), carton_pieces: item?.carton_pieces ? String(item.carton_pieces) : "" };
  });
  const others = items.filter((item) => !FIXED_ITEMS.some((name) => name.toLowerCase() === item.name.toLowerCase())).map((item) => otherAccessory(item.name, centsToText(item.cents)));
  if (items.length === 0 && totalCents > 0) others.push(otherAccessory(UNSPLIT_ACCESSORIES, centsToText(totalCents)));
  return [...fixed, ...others];
}

/** "50", "1,000" → pieces; 0 when empty; null when it is not a whole number from 1 to 100,000. */
function pieces(typed: string): number | null {
  const clean = typed.replace(/[,\s]/g, "");
  if (clean === "") return 0;
  const count = /^\d{1,6}$/.test(clean) ? Number(clean) : 0;
  return count >= 1 && count <= 100_000 ? count : null;
}

/** What a row adds to the cost of one piece, in paisa: 0 while it is empty or incomplete. */
export function accessoryCents(row: AccessoryRow): number {
  if (row.kind !== "carton") return amountToCents(row.price) ?? 0;
  const count = pieces(row.carton_pieces);
  return count ? Math.floor((2 * (amountToCents(row.carton_price) ?? 0) + count) / (2 * count)) : 0;
}

export const accessoriesTotal = (rows: AccessoryRow[]): number => rows.reduce((sum, row) => sum + accessoryCents(row), 0);

export type AccessoryField = "name" | "price" | "carton_price" | "carton_pieces";

const AMOUNT_PROBLEM = "Enter an amount in rupees, e.g. 8 or 8.50.";
const MAX_CENTS = 100_000_000;

/** What is wrong with a row, by field; nothing for an empty one. */
export function accessoryProblems(row: AccessoryRow, index: number, rows: AccessoryRow[]): Partial<Record<AccessoryField, string>> {
  const problems: Partial<Record<AccessoryField, string>> = {};
  const amount = (field: "price" | "carton_price") => {
    const cents = amountToCents(row[field]);
    if (cents === null) problems[field] = AMOUNT_PROBLEM;
    else if (cents > MAX_CENTS) problems[field] = "This amount is too large.";
    return cents;
  };
  if (row.kind === "carton") {
    const price = amount("carton_price");
    const count = pieces(row.carton_pieces);
    if (count === null) problems.carton_pieces = "Enter a whole number of pieces, e.g. 50.";
    else if (price && count === 0) problems.carton_pieces = "Enter the pieces in one carton.";
    else if (count > 0 && price === 0) problems.carton_price = "Enter the price of one carton.";
    return problems;
  }
  const cents = amount("price");
  if (row.kind === "other") {
    const name = row.name.trim().toLowerCase();
    if (name === "" && cents !== 0) problems.name = "Enter the item's name.";
    else if (name !== "" && rows.some((other, at) => at < index && other.name.trim().toLowerCase() === name)) problems.name = "This item is already in the list.";
  }
  return problems;
}

/**
 * The rows as the API saves them, without the empty ones, and their total. `error` when a row cannot be saved as typed:
 * the row itself says what is wrong.
 */
export function accessoriesBody(rows: AccessoryRow[]): { items: StyleAccessory[]; totalCents: number; error: string | null } {
  const wrong = rows.some((row, index) => Object.keys(accessoryProblems(row, index, rows)).length > 0);
  const items = rows.flatMap((row): StyleAccessory[] => {
    const cents = accessoryCents(row);
    if (row.kind === "carton") {
      const cartonCents = amountToCents(row.carton_price) ?? 0;
      return cartonCents > 0 ? [{ name: row.name, cents, carton_cents: cartonCents, carton_pieces: pieces(row.carton_pieces) || null }] : [];
    }
    // An item staff named is kept without a price too, e.g. labels the buyer supplies.
    const name = row.name.trim();
    return cents > 0 || (row.kind === "other" && name !== "") ? [{ name, cents, carton_cents: null, carton_pieces: null }] : [];
  });
  return { items, totalCents: accessoriesTotal(rows), error: wrong ? "Check the accessories: some cannot be saved as typed." : null };
}
