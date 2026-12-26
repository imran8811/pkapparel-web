"use client";

import { useState, type ComponentProps } from "react";
import { PlusIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { inputClass } from "@/components/admin/styles";
import { Button } from "@/components/ui/button";
import { accessoriesTotal, accessoryCents, accessoryProblems, MAX_OTHER_ACCESSORIES, otherAccessory, UNSPLIT_ACCESSORIES, type AccessoryField, type AccessoryRow } from "@/lib/admin/accessories";
import { formatPaisa } from "@/lib/admin/quotation-price";
import { cn } from "@/lib/utils";

/**
 * A style's accessories, each with its price per piece (quotation form and price calculator): the fixed items side by
 * side, the carton box with the price of a carton and the pieces in it, then the items staff add. All are optional.
 */
export function AccessoriesFields({ name, rows, onChange, error }: { /** The form's name of the list: its error is hidden once an item changes. */ name: string; rows: AccessoryRow[]; onChange: (rows: AccessoryRow[]) => void; error?: string }) {
  // The item just added, so its name can be typed straight away.
  const [added, setAdded] = useState<number | null>(null);
  const total = accessoriesTotal(rows);
  const others = rows.filter((row) => row.kind === "other");
  const unsplit = others.some((row) => row.name === UNSPLIT_ACCESSORIES && accessoryCents(row) > 0);
  const field = (index: number, key: AccessoryField) => ({
    name,
    value: rows[index][key],
    onChange: (value: string) => onChange(rows.map((row, at) => (at === index ? { ...row, [key]: value } : row))),
    problem: accessoryProblems(rows[index], index, rows)[key],
  });
  const add = () => {
    setAdded(rows.length);
    onChange([...rows, otherAccessory()]);
  };

  return (
    <div className="@container grid gap-3">
      <div className="grid grid-cols-2 items-start gap-3 @md:grid-cols-3 @2xl:grid-cols-5">
        {rows.map((row, index) =>
          row.kind === "item" ? (
            <Cell key={row.name} label={row.name} placeholder="0" inputMode="decimal" {...field(index, "price")} />
          ) : row.kind === "carton" ? (
            <div key={row.name} role="group" aria-label={row.name} className="col-span-2 grid grid-cols-2 items-start gap-x-3 gap-y-1">
              <Cell label={`${row.name} (Rs each)`} placeholder="e.g. 300" inputMode="decimal" {...field(index, "carton_price")} />
              <Cell label="Pieces per carton" placeholder="e.g. 50" inputMode="numeric" {...field(index, "carton_pieces")} />
              {accessoryCents(row) > 0 ? (
                <p className="col-span-2 text-xs text-muted-foreground">
                  = <strong className="font-semibold text-foreground tabular-nums">{formatPaisa(accessoryCents(row))}</strong> per piece
                </p>
              ) : null}
            </div>
          ) : null,
        )}
      </div>

      {others.length > 0 ? (
        <ul className="grid gap-3">
          {rows.map((row, index) =>
            row.kind === "other" ? (
              <li key={index} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-start gap-3">
                <Cell label="Other item" placeholder="e.g. Drawcord" maxLength={60} autoFocus={index === added} {...field(index, "name")} />
                <Cell label="Rs per piece" placeholder="0" inputMode="decimal" {...field(index, "price")} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={row.name.trim() ? `Remove ${row.name.trim()}` : "Remove this item"}
                  title="Remove"
                  onClick={() => onChange(rows.filter((_, at) => at !== index))}
                  className="mt-6 text-muted-foreground"
                >
                  <XIcon />
                </Button>
              </li>
            ) : null,
          )}
        </ul>
      ) : null}

      {unsplit ? (
        <p className="flex items-start gap-1.5 text-xs text-stitch-700">
          <TriangleAlertIcon className="mt-px size-3.5 shrink-0" /> “{UNSPLIT_ACCESSORIES}” is the single accessories amount used before. When you enter the items’ own prices, remove it, or they are counted twice.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button type="button" variant="outline" size="xs" onClick={add} disabled={others.length >= MAX_OTHER_ACCESSORIES}>
          <PlusIcon /> Add another item
        </Button>
        <p className="text-sm text-muted-foreground">
          All accessories: <strong className="font-semibold text-foreground tabular-nums">{formatPaisa(total)}</strong> per piece
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

function Cell({
  label,
  value,
  onChange,
  problem,
  ...props
}: { label: string; value: string; onChange: (value: string) => void; problem?: string } & Omit<ComponentProps<"input">, "value" | "onChange" | "className">) {
  return (
    <label className="grid content-start gap-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={problem ? true : undefined} className={cn(inputClass, "text-foreground tabular-nums")} {...props} />
      {problem ? <span className="text-destructive">{problem}</span> : null}
    </label>
  );
}
