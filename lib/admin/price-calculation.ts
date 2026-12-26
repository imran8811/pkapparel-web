import { accessoriesBody, accessoriesTotal, accessoryRows, type AccessoryRow } from "@/lib/admin/accessories";
import { amountToCents, centsToText, SINGLE_COST_KEYS, stylePrice, type SingleCostKey, type StylePrice } from "@/lib/admin/quotation-price";
import type { FabricUnit, QuotationCostKey, SavedPriceDefaults } from "@/lib/admin/types";
import { inSentence } from "@/lib/format";

/*
 * Admin → Price calculation (owner request 2026-12-17): the price per piece of a product for a buyer's quotation,
 * worked out from its usual sizes, fabric and costs.
 *
 * - A product is a department and a kind of garment: "Men's jeans pants" (men-jeans-pant). Boys and Girls are
 *   departments of the calculator only: the wholesale shop has Men and Women.
 * - Its sizes are regular sizes and big sizes, from one size up (40 and up for men's jeans). Big sizes use more fabric,
 *   so they get a price of their own (the owner chose this over a price per size); every other cost is the same.
 * - A price is worked out exactly like a quotation's style (stylePrice): fabric rate × fabric per piece + the other
 *   costs, then the profit, then shipping, in rupees or at the exchange rate.
 * - The starting values below are estimates. An admin saves a product's real values as its defaults, for all staff
 *   (PUT /v1/admin/price-defaults/{product}); saved values replace the starting ones.
 */

export const PRICE_DEPARTMENTS = [
  { slug: "men", name: "Men", possessive: "Men's" },
  { slug: "women", name: "Women", possessive: "Women's" },
  { slug: "boys", name: "Boys", possessive: "Boys'" },
  { slug: "girls", name: "Girls", possessive: "Girls'" },
] as const;

export type PriceDepartment = (typeof PRICE_DEPARTMENTS)[number]["slug"];

/** What staff type for a product: rupee amounts and decimals as text, like a quotation's style. */
export type PriceValues = {
  sizes: string[];
  /** The first of the big sizes; "" when every size has one price. */
  big_from: string;
  fabric: string;
  fabric_unit: FabricUnit;
  /** Rupees per metre, yard or kg. */
  fabric_rate: string;
  /** Fabric per piece in the regular sizes (or every size). */
  consumption: string;
  /** Fabric per piece in the big sizes. */
  big_consumption: string;
  /** One by one: the fixed list, then the items staff add. */
  accessories: AccessoryRow[];
  extra_label: string;
  profit_type: "percent" | "amount";
  profit_percent: string;
  profit_amount: string;
  /** Rupees per piece, added after the profit. */
  shipping: string;
} & Record<SingleCostKey, string>;

export type PriceProduct = {
  /** "men-jeans-pant": the address (?product=) and the key of its saved defaults. */
  key: string;
  department: PriceDepartment;
  /** The kind of garment, as in the shop: "jeans-pant". */
  kind: string;
  /** "Jeans pants" */
  name: string;
  /** "Men's jeans pants" */
  title: string;
  /** The starting values (estimates) until an admin saves the product's own. */
  start: PriceValues;
};

/* ---------------------------------------------------------------------------------------------------------------- */
/* Starting values. Sizes per department; fabric per kind of garment; fabric per piece and costs per department.     */
/* ---------------------------------------------------------------------------------------------------------------- */

type SizeRun = { sizes: string[]; bigFrom: string };

const SIZE_RUNS = {
  menWaist: { sizes: ["30", "32", "34", "36", "38", "40"], bigFrom: "40" },
  womenWaist: { sizes: ["26", "28", "30", "32", "34", "36"], bigFrom: "36" },
  menLetter: { sizes: ["S", "M", "L", "XL", "XXL"], bigFrom: "XXL" },
  womenLetter: { sizes: ["XS", "S", "M", "L", "XL"], bigFrom: "XL" },
  /** Boys and girls by age (owner's choice); 10 years and up use clearly more fabric. */
  kids: { sizes: ["4Y", "6Y", "8Y", "10Y", "12Y", "14Y"], bigFrom: "10Y" },
} satisfies Record<string, SizeRun>;

/** Fabric per piece [regular sizes, big sizes], wastage included, and the costs per piece in rupees (the rest are 0). */
type DepartmentStart = { use: [string, string]; costs: Partial<Record<QuotationCostKey, number>> };

type KindStart = {
  slug: string;
  name: string;
  /** Waist sizes in inches (bottoms) or letter sizes (tops and jackets), for men and women. */
  sizes: "waist" | "letter";
  fabric: string;
  unit: FabricUnit;
  /** Rupees per unit. */
  rate: number;
  departments: Partial<Record<PriceDepartment, DepartmentStart>>;
};

const STARTING_PROFIT_PERCENT = "15";

/** In the shop's order. Men and boys have no skirts; women and girls no cargo trousers or chinos (as in the shop). */
const KINDS: KindStart[] = [
  {
    slug: "jeans-pant",
    name: "Jeans pants",
    sizes: "waist",
    fabric: "Stretch denim, 11 oz",
    unit: "m",
    rate: 900,
    departments: {
      men: { use: ["1.30", "1.42"], costs: { cutting: 20, stitching: 220, washing: 150, packing: 35, accessories: 160, overhead: 80 } },
      women: { use: ["1.15", "1.27"], costs: { cutting: 20, stitching: 210, washing: 150, packing: 35, accessories: 150, overhead: 80 } },
      boys: { use: ["0.80", "1.05"], costs: { cutting: 15, stitching: 170, washing: 110, packing: 30, accessories: 120, overhead: 60 } },
      girls: { use: ["0.75", "1.00"], costs: { cutting: 15, stitching: 170, washing: 110, packing: 30, accessories: 120, overhead: 60 } },
    },
  },
  {
    slug: "denim-jacket",
    name: "Denim jackets",
    sizes: "letter",
    fabric: "Rigid denim, 12 oz",
    unit: "m",
    rate: 850,
    departments: {
      men: { use: ["1.75", "1.90"], costs: { cutting: 30, stitching: 400, washing: 160, packing: 45, accessories: 180, overhead: 120 } },
      women: { use: ["1.45", "1.60"], costs: { cutting: 30, stitching: 380, washing: 160, packing: 45, accessories: 170, overhead: 110 } },
      boys: { use: ["0.95", "1.25"], costs: { cutting: 25, stitching: 300, washing: 120, packing: 35, accessories: 140, overhead: 80 } },
      girls: { use: ["0.90", "1.20"], costs: { cutting: 25, stitching: 300, washing: 120, packing: 35, accessories: 140, overhead: 80 } },
    },
  },
  {
    slug: "jeans-short",
    name: "Jeans shorts",
    sizes: "waist",
    fabric: "Stretch denim, 11 oz",
    unit: "m",
    rate: 900,
    departments: {
      men: { use: ["0.75", "0.82"], costs: { cutting: 15, stitching: 160, washing: 120, packing: 30, accessories: 130, overhead: 60 } },
      women: { use: ["0.55", "0.62"], costs: { cutting: 15, stitching: 150, washing: 120, packing: 30, accessories: 120, overhead: 60 } },
      boys: { use: ["0.45", "0.60"], costs: { cutting: 12, stitching: 120, washing: 90, packing: 25, accessories: 100, overhead: 45 } },
      girls: { use: ["0.40", "0.55"], costs: { cutting: 12, stitching: 120, washing: 90, packing: 25, accessories: 100, overhead: 45 } },
    },
  },
  {
    slug: "cargo-trouser",
    name: "Cargo trousers",
    sizes: "waist",
    fabric: "Cotton twill, 300 GSM",
    unit: "m",
    rate: 650,
    departments: {
      men: { use: ["1.45", "1.58"], costs: { cutting: 25, stitching: 280, washing: 90, packing: 35, accessories: 170, overhead: 90 } },
      boys: { use: ["0.90", "1.15"], costs: { cutting: 18, stitching: 210, washing: 70, packing: 30, accessories: 130, overhead: 65 } },
    },
  },
  {
    slug: "chino-pant",
    name: "Chino pants",
    sizes: "waist",
    fabric: "Stretch cotton twill, 280 GSM",
    unit: "m",
    rate: 650,
    departments: {
      men: { use: ["1.30", "1.42"], costs: { cutting: 20, stitching: 200, washing: 80, packing: 35, accessories: 130, overhead: 80 } },
      boys: { use: ["0.80", "1.05"], costs: { cutting: 15, stitching: 160, washing: 60, packing: 30, accessories: 100, overhead: 60 } },
    },
  },
  {
    slug: "denim-skirt",
    name: "Denim skirts",
    sizes: "waist",
    fabric: "Stretch denim, 10 oz",
    unit: "m",
    rate: 900,
    departments: {
      women: { use: ["0.70", "0.80"], costs: { cutting: 15, stitching: 150, washing: 120, packing: 30, accessories: 110, overhead: 60 } },
      girls: { use: ["0.45", "0.60"], costs: { cutting: 12, stitching: 120, washing: 90, packing: 25, accessories: 90, overhead: 45 } },
    },
  },
  {
    slug: "t-shirt",
    name: "T-shirts",
    sizes: "letter",
    fabric: "Single jersey, 180 GSM, 100% cotton",
    unit: "kg",
    rate: 1700,
    departments: {
      men: { use: ["0.23", "0.27"], costs: { cutting: 8, stitching: 60, washing: 20, packing: 20, accessories: 25, overhead: 30 } },
      women: { use: ["0.19", "0.22"], costs: { cutting: 8, stitching: 60, washing: 20, packing: 20, accessories: 25, overhead: 30 } },
      boys: { use: ["0.12", "0.17"], costs: { cutting: 6, stitching: 45, washing: 15, packing: 15, accessories: 20, overhead: 25 } },
      girls: { use: ["0.11", "0.16"], costs: { cutting: 6, stitching: 45, washing: 15, packing: 15, accessories: 20, overhead: 25 } },
    },
  },
  {
    slug: "hoodie",
    name: "Hoodies",
    sizes: "letter",
    fabric: "Fleece, 320 GSM, 80% cotton, 20% polyester",
    unit: "kg",
    rate: 1800,
    departments: {
      men: { use: ["0.65", "0.75"], costs: { cutting: 15, stitching: 200, washing: 30, packing: 40, accessories: 70, overhead: 70 } },
      women: { use: ["0.55", "0.63"], costs: { cutting: 15, stitching: 190, washing: 30, packing: 40, accessories: 65, overhead: 70 } },
      boys: { use: ["0.35", "0.50"], costs: { cutting: 12, stitching: 150, washing: 25, packing: 30, accessories: 55, overhead: 50 } },
      girls: { use: ["0.33", "0.47"], costs: { cutting: 12, stitching: 150, washing: 25, packing: 30, accessories: 55, overhead: 50 } },
    },
  },
  {
    slug: "polo-shirt",
    name: "Polo shirts",
    sizes: "letter",
    fabric: "Pique, 220 GSM, 100% cotton",
    unit: "kg",
    rate: 1900,
    departments: {
      men: { use: ["0.30", "0.35"], costs: { cutting: 10, stitching: 110, washing: 20, packing: 25, accessories: 85, overhead: 45 } },
      women: { use: ["0.25", "0.29"], costs: { cutting: 10, stitching: 105, washing: 20, packing: 25, accessories: 80, overhead: 45 } },
      boys: { use: ["0.16", "0.22"], costs: { cutting: 8, stitching: 85, washing: 15, packing: 20, accessories: 65, overhead: 35 } },
      girls: { use: ["0.15", "0.21"], costs: { cutting: 8, stitching: 85, washing: 15, packing: 20, accessories: 65, overhead: 35 } },
    },
  },
];

const costTexts = (make: (key: SingleCostKey) => string) => Object.fromEntries(SINGLE_COST_KEYS.map((key) => [key, make(key)])) as Record<SingleCostKey, string>;

function sizeRun(department: PriceDepartment, kind: KindStart): SizeRun {
  if (department === "boys" || department === "girls") return SIZE_RUNS.kids;
  if (kind.sizes === "waist") return department === "men" ? SIZE_RUNS.menWaist : SIZE_RUNS.womenWaist;
  return department === "men" ? SIZE_RUNS.menLetter : SIZE_RUNS.womenLetter;
}

function startingValues(kind: KindStart, start: DepartmentStart, run: SizeRun): PriceValues {
  return {
    sizes: [...run.sizes],
    big_from: run.bigFrom,
    fabric: kind.fabric,
    fabric_unit: kind.unit,
    fabric_rate: String(kind.rate),
    consumption: start.use[0],
    big_consumption: start.use[1],
    ...costTexts((key) => (start.costs[key] ? String(start.costs[key]) : "")),
    // The estimates are for all accessories together: one amount to replace with the items' own prices.
    accessories: accessoryRows([], (start.costs.accessories ?? 0) * 100),
    extra_label: "",
    profit_type: "percent",
    profit_percent: STARTING_PROFIT_PERCENT,
    profit_amount: "",
    shipping: "",
  };
}

/** Every product of the calculator: by department, then in the shop's order of kinds. */
export const PRICE_PRODUCTS: PriceProduct[] = PRICE_DEPARTMENTS.flatMap((department) =>
  KINDS.flatMap((kind) => {
    const start = kind.departments[department.slug];
    if (!start) return [];
    return [
      {
        key: `${department.slug}-${kind.slug}`,
        department: department.slug,
        kind: kind.slug,
        name: kind.name,
        title: `${department.possessive} ${inSentence(kind.name)}`,
        start: startingValues(kind, start, sizeRun(department.slug, kind)),
      },
    ];
  }),
);

export function findPriceProduct(key: string | null | undefined): PriceProduct | undefined {
  return PRICE_PRODUCTS.find((product) => product.key === key);
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Saved defaults                                                                                                    */
/* ---------------------------------------------------------------------------------------------------------------- */

/** A product's saved defaults as the form types them. */
export function valuesFromSaved(saved: SavedPriceDefaults): PriceValues {
  return {
    sizes: [...saved.sizes],
    big_from: saved.big_from ?? "",
    fabric: saved.fabric ?? "",
    fabric_unit: saved.fabric_unit,
    fabric_rate: centsToText(saved.fabric_rate_cents),
    consumption: saved.consumption === "0" ? "" : saved.consumption,
    big_consumption: saved.big_consumption === "0" ? "" : saved.big_consumption,
    ...costTexts((key) => centsToText(saved[`${key}_cents`] ?? 0)),
    accessories: accessoryRows(saved.accessories, saved.accessories_cents ?? 0),
    extra_label: saved.extra_label ?? "",
    profit_type: saved.profit_type,
    profit_percent: saved.profit_percent ?? "",
    profit_amount: saved.profit_type === "amount" ? centsToText(saved.profit_cents) : "",
    shipping: centsToText(saved.shipping_cents),
  };
}

/** What a product starts from: its saved defaults, else its starting values. */
export function defaultValues(product: PriceProduct, saved: Record<string, SavedPriceDefaults>): PriceValues {
  const own = saved[product.key];
  return own ? valuesFromSaved(own) : product.start;
}

export function sameValues(a: PriceValues, b: PriceValues): boolean {
  return (Object.keys(a) as (keyof PriceValues)[]).every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

/**
 * The values as the API saves them (PUT /v1/admin/price-defaults/{product}): rupees in paisa. `errors` names the
 * amounts that are not amounts, by the form's field names.
 */
export function defaultsBody(values: PriceValues): { body: Record<string, unknown>; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const typed = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const rupees = (field: keyof PriceValues) => {
    const paisa = amountToCents(typed(values[field]));
    if (paisa === null) errors[field] = "Enter an amount in rupees, e.g. 120 or 85.50.";
    return paisa ?? 0;
  };
  const accessories = accessoriesBody(Array.isArray(values.accessories) ? values.accessories : []);
  if (accessories.error) errors.accessories = accessories.error;
  const profitType = values.profit_type === "amount" ? "amount" : "percent";
  const body = {
    sizes: Array.isArray(values.sizes) ? values.sizes.map(String) : [],
    big_from: typed(values.big_from) || null,
    fabric: typed(values.fabric) || null,
    fabric_unit: values.fabric_unit,
    fabric_rate_cents: rupees("fabric_rate"),
    consumption: typed(values.consumption) || null,
    big_consumption: typed(values.big_consumption) || null,
    ...Object.fromEntries(SINGLE_COST_KEYS.map((key) => [`${key}_cents`, rupees(key)])),
    accessories: accessories.items,
    accessories_cents: accessories.totalCents,
    extra_label: typed(values.extra_label) || null,
    profit_type: profitType,
    profit_percent: profitType === "percent" ? typed(values.profit_percent) || null : null,
    profit_cents: profitType === "amount" ? rupees("profit_amount") : 0,
    shipping_cents: rupees("shipping"),
  };
  return { body, errors };
}

/** The API's name of a field → the form's: fabric_rate_cents → fabric_rate, profit_cents → profit_amount, accessories.1.cents → accessories. */
export function formField(name: string): string {
  if (name.startsWith("accessories")) return "accessories";
  return name === "profit_cents" ? "profit_amount" : name.replace(/_cents$/, "");
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Sizes and prices                                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

/** "all": no big sizes, one price for every size. */
export type SizeGroup = { kind: "all" | "regular" | "big"; sizes: string[]; consumption: string };

/** The regular and the big sizes, each with its fabric per piece; one group when there are no big sizes. */
export function sizeGroups(values: PriceValues): SizeGroup[] {
  const at = values.big_from ? values.sizes.indexOf(values.big_from) : -1;
  if (at < 1) return [{ kind: "all", sizes: values.sizes, consumption: values.consumption }];
  return [
    { kind: "regular", sizes: values.sizes.slice(0, at), consumption: values.consumption },
    { kind: "big", sizes: values.sizes.slice(at), consumption: values.big_consumption },
  ];
}

/** "30–38", or "40" for one size. */
export function sizeRange(sizes: string[]): string {
  return sizes.length > 1 ? `${sizes[0]}–${sizes[sizes.length - 1]}` : (sizes[0] ?? "");
}

/** An exchange rate as typed ("Rs 280.50") → "280.50". */
export const cleanRate = (rate: string) => rate.replace(/rs\.?|[,\s]/gi, "");

/** The price of a group of sizes: its fabric per piece with the product's rate, costs and profit (like a quotation). */
export function groupPrice(values: PriceValues, consumption: string, currency: string, rate: string): StylePrice {
  return stylePrice(
    {
      fabricRateCents: amountToCents(values.fabric_rate) ?? 0,
      fabricConsumption: consumption,
      costs: { ...(Object.fromEntries(SINGLE_COST_KEYS.map((key) => [key, amountToCents(values[key]) ?? 0])) as Record<SingleCostKey, number>), accessories: accessoriesTotal(values.accessories) },
      profitType: values.profit_type,
      profitPercent: values.profit_percent,
      profitCents: amountToCents(values.profit_amount) ?? 0,
      shippingCents: amountToCents(values.shipping) ?? 0,
    },
    currency,
    cleanRate(rate),
  );
}

export const MAX_SIZES = 20;
const MAX_SIZE_LENGTH = 20;
const SIZE_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .\/+()'"-]*$/u;
const LETTER_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL"];
const LETTER_ALIASES: Record<string, string> = { "2XS": "XXS", "2XL": "XXL", XXXL: "3XL", XXXXL: "4XL", XXXXXL: "5XL" };
const sizeCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** A size as typed, tidied: " xl " → "XL", "2xl" → "XXL", "10y" → "10Y"; longer words keep their case ("One size"). */
export function tidySize(typed: string): string {
  const size = typed.trim().replace(/\s+/g, " ");
  if (!/^[a-z0-9]{1,6}$/i.test(size)) return size;
  const upper = size.toUpperCase();
  return LETTER_ALIASES[upper] ?? upper;
}

/** Why a (tidied) size cannot be added to the list, or null when it can. */
export function sizeProblem(size: string, sizes: string[]): string | null {
  if (size === "") return "Enter the size.";
  if (sizes.length >= MAX_SIZES) return `A product has at most ${MAX_SIZES} sizes.`;
  if (size.length > MAX_SIZE_LENGTH || !SIZE_PATTERN.test(size)) return `Write the size with up to ${MAX_SIZE_LENGTH} letters, numbers, spaces and . / - + ( ) ' "`;
  const same = sizes.find((other) => other.toLowerCase() === size.toLowerCase());
  return same === undefined ? null : `Size ${same} is already in the list.`;
}

function compareSizes(a: string, b: string): number {
  const first = LETTER_SIZES.indexOf(a);
  const second = LETTER_SIZES.indexOf(b);
  return first >= 0 && second >= 0 ? first - second : sizeCollator.compare(a, b);
}

/** The sizes with one more, in its place by size: 31 between 30 and 32, XXL after XL, 16Y after 14Y. */
export function withSize(sizes: string[], size: string): string[] {
  const at = sizes.findIndex((other) => compareSizes(size, other) < 0);
  return at < 0 ? [...sizes, size] : [...sizes.slice(0, at), size, ...sizes.slice(at)];
}

/** The values without a size. When it was the first big size, the big sizes start at the next one. */
export function withoutSize(values: PriceValues, size: string): PriceValues {
  const at = values.sizes.indexOf(size);
  const sizes = values.sizes.filter((other) => other !== size);
  let bigFrom = values.big_from === size ? (values.sizes[at + 1] ?? "") : values.big_from;
  // The first size cannot start the big sizes: there would be no regular sizes.
  if (sizes.indexOf(bigFrom) < 1) bigFrom = "";
  return { ...values, sizes, big_from: bigFrom };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Checks while typing (the API checks the same when an admin saves)                                                 */
/* ---------------------------------------------------------------------------------------------------------------- */

export type NumberCheck = "amount" | "consumption" | "percent" | "rate";

/** Why a typed number cannot be used, or null (empty counts as 0). */
export function numberProblem(check: NumberCheck, value: string): string | null {
  const typed = value.trim();
  if (typed === "") return null;
  switch (check) {
    case "amount":
      return amountToCents(typed) === null ? "Enter an amount in rupees, e.g. 120 or 85.50." : null;
    case "consumption":
      return /^\d{1,4}(\.\d{1,3})?$/.test(typed) ? null : "Enter a number with up to 3 decimals, e.g. 1.35.";
    case "percent":
      return /^\d{1,3}(\.\d{1,2})?$/.test(typed) ? null : "Enter a percentage, e.g. 15 or 12.5.";
    case "rate":
      return /^\d{1,6}(\.\d{1,4})?$/.test(cleanRate(typed)) ? null : "Enter the rate, e.g. 280.50.";
  }
}
