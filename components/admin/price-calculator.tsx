"use client";

import { useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PlusIcon, RotateCcwIcon, SaveIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { AccessoriesFields } from "@/components/admin/accessories-fields";
import { AdminForm, FormError, SubmitButton, useAdminForm } from "@/components/admin/form";
import { Panel } from "@/components/admin/page-parts";
import { inputClass } from "@/components/admin/styles";
import { Button } from "@/components/ui/button";
import { savePriceDefaults } from "@/lib/admin/actions/price-calculation";
import {
  cleanRate,
  defaultValues,
  findPriceProduct,
  groupPrice,
  MAX_SIZES,
  numberProblem,
  PRICE_DEPARTMENTS,
  PRICE_PRODUCTS,
  sameValues,
  sizeGroups,
  sizeProblem,
  sizeRange,
  tidySize,
  withoutSize,
  withSize,
  type NumberCheck,
  type PriceProduct,
  type PriceValues,
  type SizeGroup,
} from "@/lib/admin/price-calculation";
import { accessoriesTotal } from "@/lib/admin/accessories";
import { formatPaisa, profitShare, scaled, type SingleCostKey, type StylePrice } from "@/lib/admin/quotation-price";
import { formatDay } from "@/lib/admin/time";
import type { FabricUnit, QuotationCostKey, SavedPriceDefaults } from "@/lib/admin/types";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Whether this staff member can save defaults: "no-api" while the API without saved defaults is still live. */
export type SaveAccess = "admin" | "no-role" | "no-api";

type Options = {
  currencies: string[];
  fabricUnits: { value: FabricUnit; label: string }[];
  costs: { key: QuotationCostKey; label: string }[];
  /** The latest rate used in a quotation per foreign currency: {"USD": "280.5"}. */
  exchangeRates: Record<string, string>;
};

const GROUP_TITLES: Record<SizeGroup["kind"], string> = { all: "All sizes", regular: "Regular sizes", big: "Big sizes" };

/**
 * Admin → Price calculation: the products by department on the left (a dropdown on smaller screens), the chosen
 * product's sizes, fabric, costs and profit in the middle, and its prices per piece on the right: one for the regular
 * sizes and one for the big sizes. The product is in the address (?product=men-jeans-pant), changed without reloading.
 * What staff change stays, product by product, while the page is open; an admin can save it as the product's defaults.
 */
export function PriceCalculator({ initialProduct, saved, saveAccess, options }: { initialProduct: string; saved: Record<string, SavedPriceDefaults>; saveAccess: SaveAccess; options: Options }) {
  const searchParams = useSearchParams();
  const product = findPriceProduct(searchParams.get("product")) ?? findPriceProduct(initialProduct) ?? PRICE_PRODUCTS[0];
  // Changed values per product; a product without changes shows its defaults.
  const [edits, setEdits] = useState<Record<string, PriceValues>>({});
  const [currency, setCurrency] = useState(() => (options.currencies.includes("USD") ? "USD" : (options.currencies[0] ?? "PKR")));
  // One rate per currency, so switching back and forth keeps what was typed.
  const [rates, setRates] = useState<Record<string, string>>(() => ({ ...options.exchangeRates }));

  const defaults = defaultValues(product, saved);
  const values = edits[product.key] ?? defaults;
  const changed = new Set(
    Object.entries(edits)
      .filter(([key, edited]) => {
        const other = findPriceProduct(key);
        return other !== undefined && !sameValues(edited, defaultValues(other, saved));
      })
      .map(([key]) => key),
  );

  const rate = rates[currency] ?? "";
  const groups = sizeGroups(values);
  const prices = groups.map((group) => groupPrice(values, group.consumption, currency, rate));
  const missingRate = currency !== "PKR" && scaled(cleanRate(rate), 4) === 0;

  const change = (changes: Partial<PriceValues>) => setEdits((current) => ({ ...current, [product.key]: { ...values, ...changes } }));
  const forget = (key: string) =>
    setEdits((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  const pick = (key: string) => {
    if (key !== product.key) window.history.pushState(null, "", `?product=${encodeURIComponent(key)}`);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[12rem_minmax(0,1fr)]">
      <ProductList current={product.key} changed={changed} onPick={pick} />
      <div className="grid min-w-0 content-start gap-4">
        <ProductSelect current={product.key} changed={changed} onPick={pick} />
        <AdminForm
          key={product.key}
          action={savePriceDefaults.bind(null, product.key)}
          onSuccess={() => forget(product.key)}
          // Enter in a field must not save the defaults for everyone.
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
          }}
          className="grid gap-6"
        >
          <input type="hidden" name="values" value={JSON.stringify(values)} />
          <ProductHeader product={product} saved={saved[product.key]} changed={changed.has(product.key)} saveAccess={saveAccess} onUndo={() => forget(product.key)} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
            <div className="grid min-w-0 content-start gap-6">
              <SizesPanel values={values} onChange={change} />
              <FabricPanel values={values} units={options.fabricUnits} onChange={change} />
              <CostsPanel values={values} costs={options.costs} onChange={change} />
              <AccessoriesPanel values={values} onChange={change} />
              <ProfitPanel values={values} onChange={change} />
              <PriceBar groups={groups} prices={prices} currency={currency} missingRate={missingRate} />
            </div>
            <PricePanel
              groups={groups}
              prices={prices}
              missingRate={missingRate}
              currencies={options.currencies}
              currency={currency}
              onCurrency={setCurrency}
              rate={rate}
              lastRate={options.exchangeRates[currency]}
              onRate={(typed) => setRates((current) => ({ ...current, [currency]: typed }))}
            />
          </div>
        </AdminForm>
      </div>
    </div>
  );
}

/* Choosing the product ------------------------------------------------------------------------------------------- */

const productsIn = (department: string) => PRICE_PRODUCTS.filter((product) => product.department === department);

/** The sidebar of products, on wide screens. Links, so a product opens in a new tab too. */
function ProductList({ current, changed, onPick }: { current: string; changed: Set<string>; onPick: (key: string) => void }) {
  return (
    <nav aria-label="Products" className="hidden xl:sticky xl:top-6 xl:block xl:self-start">
      <div className="max-h-[calc(100svh-3rem)] overflow-y-auto rounded-2xl border bg-white p-2">
        {PRICE_DEPARTMENTS.map((department) => (
          <div key={department.slug} className="grid gap-0.5 pb-2 last:pb-0">
            <p className="px-3 pt-2 pb-1 font-mono text-[10px] tracking-[0.2em] text-muted-foreground uppercase">{department.name}</p>
            {productsIn(department.slug).map((product) => {
              const active = product.key === current;
              return (
                <a
                  key={product.key}
                  href={`?product=${product.key}`}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    onPick(product.key);
                  }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm text-denim-900/80 transition-colors hover:bg-cotton-100 hover:text-denim-950",
                    active && "bg-denim-50 font-medium text-denim-950 shadow-[inset_3px_0_0_var(--color-stitch-500)] hover:bg-denim-50",
                  )}
                >
                  {product.name}
                  {changed.has(product.key) ? <ChangedDot /> : null}
                </a>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

/** The same choice as a dropdown, below the sidebar's width. */
function ProductSelect({ current, changed, onPick }: { current: string; changed: Set<string>; onPick: (key: string) => void }) {
  return (
    <label className="grid gap-1.5 text-sm font-medium xl:hidden">
      Product
      <select value={current} onChange={(event) => onPick(event.target.value)} className={cn(inputClass, "pr-8 font-normal")}>
        {PRICE_DEPARTMENTS.map((department) => (
          <optgroup key={department.slug} label={department.name}>
            {productsIn(department.slug).map((product) => (
              <option key={product.key} value={product.key}>
                {product.title}
                {changed.has(product.key) ? " (changed)" : ""}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function ChangedDot() {
  return (
    <span className="size-1.5 shrink-0 rounded-full bg-stitch-500" title="Changed">
      <span className="sr-only">(changed)</span>
    </span>
  );
}

/* The product's name, where its values come from, undo and save ----------------------------------------------- */

function ProductHeader({
  product,
  saved,
  changed,
  saveAccess,
  onUndo,
}: {
  product: PriceProduct;
  saved: SavedPriceDefaults | undefined;
  changed: boolean;
  saveAccess: SaveAccess;
  onUndo: () => void;
}) {
  const department = PRICE_DEPARTMENTS.find((item) => item.slug === product.department);
  let source = saved
    ? `Defaults saved by ${saved.saved_by} on ${formatDay(saved.saved_at)}.`
    : "Starting values: estimates, not checked yet." + (saveAccess === "admin" ? " Correct them and save them as the defaults." : saveAccess === "no-role" ? " An administrator can save the real ones." : "");
  if (changed) source += saveAccess === "admin" ? " Your changes count for this calculation until you save them." : " Your changes count for this calculation only.";

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 rounded-2xl border bg-white px-5 py-4">
      <div className="min-w-0">
        <p className="font-mono text-[10px] tracking-[0.2em] text-muted-foreground uppercase">{department?.name}</p>
        <h2 className="font-heading text-xl font-semibold tracking-tight text-denim-950">{product.title}</h2>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">
          {source}
          {saveAccess === "no-api" ? " Saving defaults needs the API update." : null}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onUndo} disabled={!changed} title="Back to the defaults">
          <RotateCcwIcon /> Undo changes
        </Button>
        {saveAccess === "admin" ? <SaveButton nothingToSave={Boolean(saved) && !changed} /> : null}
      </div>
      <FormError className="w-full" />
    </div>
  );
}

function SaveButton({ nothingToSave }: { nothingToSave: boolean }) {
  const { pending } = useAdminForm();
  return (
    <SubmitButton size="sm" disabled={pending || nothingToSave} title="The starting values of this product, for all staff">
      {pending ? null : <SaveIcon />} Save as defaults
    </SubmitButton>
  );
}

/* Sizes ---------------------------------------------------------------------------------------------------------- */

function SizesPanel({ values, onChange }: { values: PriceValues; onChange: (changes: Partial<PriceValues>) => void }) {
  const { state } = useAdminForm();
  const groups = sizeGroups(values);
  const bigAt = groups.length > 1 ? values.sizes.indexOf(values.big_from) : -1;
  const error = state.fields?.sizes ?? state.fields?.big_from;

  return (
    <Panel title="Sizes" description="Big sizes use more fabric, so they get a price of their own. Add or remove sizes as this buyer needs.">
      <div className="grid gap-4">
        <ul aria-label="Sizes" className="flex flex-wrap gap-2">
          {values.sizes.map((size, index) => {
            const big = bigAt > 0 && index >= bigAt;
            return (
              <li
                key={size}
                className={cn(
                  "inline-flex h-8 items-center gap-0.5 rounded-full pr-1 pl-3 text-sm font-medium tabular-nums ring-1 ring-inset",
                  big ? "bg-orange-50 text-stitch-700 ring-stitch-300" : "bg-cotton-100 text-denim-900 ring-cotton-300",
                )}
              >
                {size}
                <button
                  type="button"
                  aria-label={`Remove size ${size}`}
                  title="Remove"
                  disabled={values.sizes.length === 1}
                  onClick={() => onChange(withoutSize(values, size))}
                  className="grid size-6 place-items-center rounded-full opacity-60 transition hover:bg-black/5 hover:opacity-100 disabled:pointer-events-none disabled:opacity-25"
                >
                  <XIcon className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>

        <div className="grid items-start gap-4 sm:grid-cols-2">
          <AddSize sizes={values.sizes} onAdd={(size) => onChange({ sizes: withSize(values.sizes, size) })} />
          <label className="grid content-start gap-1 text-xs text-muted-foreground">
            <span>Big sizes</span>
            <select name="big_from" value={values.big_from} onChange={(event) => onChange({ big_from: event.target.value })} className={cn(inputClass, "pr-8 text-foreground")}>
              <option value="">None: one price for every size</option>
              {values.sizes.slice(1).map((size) => (
                <option key={size} value={size}>
                  {size} and up
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {groups.map((group) => (
            <span key={group.kind} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2.5 rounded-full ring-1 ring-inset", group.kind === "big" ? "bg-orange-50 ring-stitch-300" : "bg-cotton-100 ring-cotton-300")} />
              {GROUP_TITLES[group.kind]}: <span className="font-medium text-foreground tabular-nums">{sizeRange(group.sizes)}</span>
            </span>
          ))}
        </p>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    </Panel>
  );
}

function AddSize({ sizes, onAdd }: { sizes: string[]; onAdd: (size: string) => void }) {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = () => {
    const size = tidySize(typed);
    const reason = sizeProblem(size, sizes);
    setProblem(reason);
    if (reason === null) {
      onAdd(size);
      setTyped("");
    }
  };

  return (
    <div className="grid content-start gap-1 text-xs text-muted-foreground">
      <label htmlFor="add-size">Add a size</label>
      <div className="flex gap-2">
        <input
          id="add-size"
          name="sizes"
          value={typed}
          maxLength={20}
          placeholder={sizes.length >= MAX_SIZES ? "No more sizes" : "e.g. 42 or 3XL"}
          disabled={sizes.length >= MAX_SIZES}
          onChange={(event) => {
            setTyped(event.target.value);
            setProblem(null);
          }}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "add-size-problem" : undefined}
          className={cn(inputClass, "text-foreground")}
        />
        <Button type="button" variant="secondary" size="sm" className="h-10 rounded-lg" onClick={add} disabled={sizes.length >= MAX_SIZES}>
          <PlusIcon /> Add
        </Button>
      </div>
      {problem ? (
        <span id="add-size-problem" className="text-destructive">
          {problem}
        </span>
      ) : null}
    </div>
  );
}

/* Fabric --------------------------------------------------------------------------------------------------------- */

function FabricPanel({ values, units, onChange }: { values: PriceValues; units: Options["fabricUnits"]; onChange: (changes: Partial<PriceValues>) => void }) {
  const { state } = useAdminForm();
  const unit = values.fabric_unit;

  return (
    <Panel title="Fabric">
      <div className="grid gap-4">
        <Cell label="Fabric" name="fabric" value={values.fabric} onChange={(fabric) => onChange({ fabric })} error={state.fields?.fabric} maxLength={120} placeholder="e.g. Stretch denim, 11 oz" />
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-start gap-3">
          <Cell label="Rate (Rs)" name="fabric_rate" check="amount" inputMode="decimal" placeholder="e.g. 900" value={values.fabric_rate} onChange={(fabric_rate) => onChange({ fabric_rate })} error={state.fields?.fabric_rate} />
          <label className="grid content-start gap-1 text-xs text-muted-foreground">
            <span>Per</span>
            <select name="fabric_unit" value={unit} onChange={(event) => onChange({ fabric_unit: event.target.value as FabricUnit })} className={cn(inputClass, "pr-8 text-foreground")}>
              {units.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="grid gap-3">
          <legend className="mb-2 text-xs text-muted-foreground">Fabric per piece ({unit}), cutting wastage included</legend>
          {sizeGroups(values).map((group) => {
            const field = group.kind === "big" ? "big_consumption" : "consumption";
            const fabricCents = groupPrice(values, group.consumption, "PKR", "").fabricCostCents;
            return (
              <div key={group.kind} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <Cell
                  label={`${GROUP_TITLES[group.kind]} (${sizeRange(group.sizes)})`}
                  name={field}
                  check="consumption"
                  inputMode="decimal"
                  placeholder={unit === "kg" ? "e.g. 0.25" : "e.g. 1.35"}
                  suffix={unit}
                  value={values[field]}
                  onChange={(typed) => onChange({ [field]: typed })}
                  error={state.fields?.[field]}
                />
                <p className="pt-7 text-sm whitespace-nowrap text-muted-foreground">
                  = <strong className="font-semibold text-foreground tabular-nums">{formatPaisa(fabricCents)}</strong>
                </p>
              </div>
            );
          })}
        </fieldset>
        <p className="text-xs text-muted-foreground">Rate × fabric per piece. Leave both empty when the buyer supplies the fabric (CMT).</p>
      </div>
    </Panel>
  );
}

/* Costs ---------------------------------------------------------------------------------------------------------- */

function CostsPanel({ values, costs, onChange }: { values: PriceValues; costs: Options["costs"]; onChange: (changes: Partial<PriceValues>) => void }) {
  const { state } = useAdminForm();
  const price = groupPrice(values, "0", "PKR", "");

  return (
    <Panel title="Costs per piece (Rs)" description="The same for every size.">
      <div className="@container grid gap-4">
        <div className="grid grid-cols-2 gap-3 @md:grid-cols-3">
          {costs.filter((cost): cost is { key: SingleCostKey; label: string } => cost.key !== "accessories").map(({ key, label }) => (
            <Cell key={key} label={label} name={key} check="amount" inputMode="decimal" placeholder="0" value={values[key]} onChange={(typed) => onChange({ [key]: typed })} error={state.fields?.[key]} />
          ))}
        </div>
        {values.extra || values.extra_label ? (
          <Cell
            label="The extra cost is for"
            name="extra_label"
            maxLength={60}
            placeholder="e.g. lab testing"
            value={values.extra_label}
            onChange={(extra_label) => onChange({ extra_label })}
            error={state.fields?.extra_label}
          />
        ) : null}
        <p className="text-sm text-muted-foreground">
          Together: <strong className="font-semibold text-foreground tabular-nums">{formatPaisa(price.costCents - accessoriesTotal(values.accessories))}</strong> per piece, without the fabric and accessories.
        </p>
      </div>
    </Panel>
  );
}

/* Accessories ---------------------------------------------------------------------------------------------------- */

function AccessoriesPanel({ values, onChange }: { values: PriceValues; onChange: (changes: Partial<PriceValues>) => void }) {
  const { state } = useAdminForm();

  return (
    <Panel title="Accessories" description="Rs per piece, the same for every size. All are optional: leave out what this product does not have.">
      <AccessoriesFields name="accessories" rows={values.accessories} onChange={(accessories) => onChange({ accessories })} error={state.fields?.accessories} />
    </Panel>
  );
}

/* Profit and shipping -------------------------------------------------------------------------------------------- */

function ProfitPanel({ values, onChange }: { values: PriceValues; onChange: (changes: Partial<PriceValues>) => void }) {
  const { state } = useAdminForm();

  return (
    <Panel title="Profit and shipping">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <div role="radiogroup" aria-label="Profit as" className="flex h-10 w-fit items-center rounded-lg border bg-white p-0.5">
            {(
              [
                ["percent", "% of the cost"],
                ["amount", "Rs per piece"],
              ] as const
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={values.profit_type === type}
                onClick={() => onChange({ profit_type: type })}
                className={cn(
                  "h-full rounded-md px-3 text-sm whitespace-nowrap transition-colors",
                  values.profit_type === type ? "bg-denim-900 text-white" : "text-muted-foreground hover:text-denim-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {values.profit_type === "percent" ? (
            <Cell
              label="Profit (%)"
              name="profit_percent"
              check="percent"
              inputMode="decimal"
              placeholder="e.g. 15"
              suffix="%"
              className="max-w-40"
              value={values.profit_percent}
              onChange={(profit_percent) => onChange({ profit_percent })}
              error={state.fields?.profit_percent}
            />
          ) : (
            <Cell
              label="Profit (Rs per piece)"
              name="profit_amount"
              check="amount"
              inputMode="decimal"
              placeholder="e.g. 150"
              className="max-w-40"
              value={values.profit_amount}
              onChange={(profit_amount) => onChange({ profit_amount })}
              error={state.fields?.profit_amount}
            />
          )}
        </div>
        <div className="grid content-start gap-2">
          <Cell
            label="Shipping (Rs per piece)"
            name="shipping"
            check="amount"
            inputMode="decimal"
            placeholder="0"
            className="max-w-40"
            value={values.shipping}
            onChange={(shipping) => onChange({ shipping })}
            error={state.fields?.shipping}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">Added after the profit, so no profit is charged on it. Leave it empty for FOB and EXW prices.</p>
        </div>
      </div>
    </Panel>
  );
}

/* Prices --------------------------------------------------------------------------------------------------------- */

function PricePanel({
  groups,
  prices,
  missingRate,
  currencies,
  currency,
  onCurrency,
  rate,
  lastRate,
  onRate,
}: {
  groups: SizeGroup[];
  prices: StylePrice[];
  missingRate: boolean;
  currencies: string[];
  currency: string;
  onCurrency: (currency: string) => void;
  rate: string;
  lastRate: string | undefined;
  onRate: (rate: string) => void;
}) {
  return (
    <aside aria-label="Prices" className="grid h-fit gap-4 rounded-2xl border bg-white p-4 lg:sticky lg:top-6">
      <div className="grid grid-cols-2 items-start gap-3">
        <label className="grid content-start gap-1 text-xs text-muted-foreground">
          <span>Quote in</span>
          <select value={currency} onChange={(event) => onCurrency(event.target.value)} className={cn(inputClass, "pr-8 text-foreground")}>
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        {currency !== "PKR" ? <Cell label={`Rs for 1 ${currency}`} check="rate" inputMode="decimal" placeholder="e.g. 280.50" value={rate} onChange={onRate} /> : null}
        {currency !== "PKR" ? (
          <p className="col-span-2 -mt-1 text-xs text-muted-foreground">{lastRate ? `Last used in a quotation: Rs ${lastRate}.` : "The rupee price is divided by this."}</p>
        ) : null}
      </div>

      {groups.map((group, index) => (
        <GroupPrice
          key={group.kind}
          group={group}
          price={prices[index]}
          currency={currency}
          missingRate={missingRate}
          regular={group.kind === "big" ? prices[0] : undefined}
        />
      ))}

      <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
        Worked out like a quotation. To send the buyer a quotation, enter these values in{" "}
        <Link href="/admin/quotations/new" className="font-medium text-denim-600 hover:underline">
          a new quotation
        </Link>
        .
      </p>
    </aside>
  );
}

function GroupPrice({ group, price, currency, missingRate, regular }: { group: SizeGroup; price: StylePrice; currency: string; missingRate: boolean; regular?: StylePrice }) {
  const share = profitShare(price.profitCents, price.costCents);
  const shipping = price.priceCents - price.costCents - price.profitCents;
  const more = regular ? price.unitPriceCents - regular.unitPriceCents : 0;
  const big = group.kind === "big";

  return (
    <section aria-label={`${GROUP_TITLES[group.kind]} ${sizeRange(group.sizes)}`} className="grid gap-2.5 border-t pt-4 first-of-type:border-t-0">
      <h3 className={cn("flex items-baseline justify-between gap-2 text-xs font-semibold tracking-wide uppercase", big ? "text-stitch-700" : "text-denim-900")}>
        {GROUP_TITLES[group.kind]}
        <span className="font-mono font-medium tracking-normal tabular-nums">{sizeRange(group.sizes)}</span>
      </h3>
      <dl className="grid gap-1 text-sm">
        <SummaryRow label="Fabric" value={formatPaisa(price.fabricCostCents)} />
        <SummaryRow label="Other costs" value={formatPaisa(price.costCents - price.fabricCostCents)} />
        <div className="border-t border-denim-900/15 pt-1">
          <SummaryRow label="Total cost" value={formatPaisa(price.costCents)} strong />
        </div>
        <SummaryRow label={share ? `Profit (${share})` : "Profit"} value={formatPaisa(price.profitCents)} />
        {shipping > 0 ? <SummaryRow label="Shipping" value={formatPaisa(shipping)} /> : null}
        <SummaryRow label="Price" value={formatPaisa(price.priceCents)} strong />
      </dl>
      {price.costCents > 0 && price.profitCents === 0 ? (
        <p className="flex items-start gap-1.5 text-xs text-stitch-700">
          <TriangleAlertIcon className="mt-px size-3.5 shrink-0" /> No profit added yet.
        </p>
      ) : null}
      <div className={cn("rounded-lg px-3 py-2.5 text-white", big ? "bg-stitch-700" : "bg-denim-900")}>
        <p className={cn("text-[11px] tracking-wide uppercase", big ? "text-orange-100" : "text-stitch-300")}>Quoted per piece</p>
        <p className="font-heading text-2xl font-semibold tabular-nums">{missingRate ? "—" : formatMoney(price.unitPriceCents, currency)}</p>
        {missingRate ? <p className="text-xs text-cotton-200">Enter the exchange rate.</p> : null}
        {!missingRate && more > 0 ? <p className="text-xs text-orange-100 tabular-nums">{formatMoney(more, currency)} more than the regular sizes</p> : null}
      </div>
    </section>
  );
}

/**
 * The prices per piece at the bottom of the screen while staff scroll through the fields, on screens where the price
 * panel comes after them instead of beside them. The panel says the same, so screen readers skip this.
 */
function PriceBar({ groups, prices, currency, missingRate }: { groups: SizeGroup[]; prices: StylePrice[]; currency: string; missingRate: boolean }) {
  return (
    <div aria-hidden className="sticky bottom-3 z-10 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl bg-denim-900 px-4 py-2.5 text-white shadow-lg lg:hidden">
      {groups.map((group, index) => (
        <p key={group.kind} className="flex items-baseline gap-2">
          <span className={cn("text-xs", group.kind === "big" ? "text-stitch-300" : "text-cotton-200")}>
            {group.kind === "all" ? GROUP_TITLES.all : `${group.kind === "big" ? "Big" : "Regular"} ${sizeRange(group.sizes)}`}
          </span>
          <strong className="font-heading text-lg font-semibold tabular-nums">{missingRate ? "—" : formatMoney(prices[index].unitPriceCents, currency)}</strong>
        </p>
      ))}
      {missingRate ? <span className="text-xs text-cotton-200">Enter the exchange rate.</span> : null}
    </div>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", strong && "font-semibold")}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/* A labelled input ----------------------------------------------------------------------------------------------- */

/**
 * A field of the calculator. `check` flags a number that cannot be used while it is typed; `error` is the API's
 * answer to the last save (the form hides it once the field named `name` changes).
 */
function Cell({
  label,
  value,
  onChange,
  error,
  check,
  suffix,
  className,
  ...props
}: {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  check?: NumberCheck;
  suffix?: string;
  className?: string;
} & Omit<ComponentProps<"input">, "value" | "onChange" | "className">) {
  const problem = error ?? (check ? numberProblem(check, value) : null);
  return (
    <label className={cn("grid content-start gap-1 text-xs text-muted-foreground", className)}>
      <span>{label}</span>
      <span className="relative">
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={problem ? true : undefined}
          className={cn(inputClass, "text-foreground tabular-nums", suffix && "pr-10")}
          {...props}
        />
        {suffix ? <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">{suffix}</span> : null}
      </span>
      {problem ? <span className="text-destructive">{problem}</span> : null}
    </label>
  );
}
