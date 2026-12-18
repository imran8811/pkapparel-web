"use server";

import { refresh } from "next/cache";
import { errorState, failure, success, text, type FormState } from "@/lib/admin/forms";
import { defaultsBody, findPriceProduct, formField, type PriceValues } from "@/lib/admin/price-calculation";
import { adminApi } from "@/lib/admin/session";

/* Admin → Price calculation: an admin saves a product's values as its defaults, for all staff (the API allows admins only). */

export async function savePriceDefaults(productKey: string, _previous: FormState, form: FormData): Promise<FormState> {
  const product = findPriceProduct(productKey);
  if (!product) return failure("This product is not in the price calculation.");

  let values: PriceValues;
  try {
    values = JSON.parse(text(form, "values")) as PriceValues;
  } catch {
    return failure("Something went wrong. Please try again.");
  }
  const { body, errors } = defaultsBody(values);
  if (Object.keys(errors).length > 0) return failure("Please check the highlighted fields.", errors);

  try {
    await adminApi(`/v1/admin/price-defaults/${product.key}`, { method: "PUT", body });
  } catch (error) {
    const state = errorState(error);
    if (state.fields) state.fields = Object.fromEntries(Object.entries(state.fields).map(([name, message]) => [formField(name), message]));
    return state;
  }
  refresh();
  return success(`Saved as the defaults for ${product.title}.`);
}
