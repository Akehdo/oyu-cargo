import type { ApiRequestOptions } from "../../shared/api/http";
import type { PackageType } from "../records/types";

type ApiClient = <TResponse = unknown>(
  path: string,
  options?: ApiRequestOptions,
) => Promise<TResponse>;

export type SizedPackageType = Exclude<PackageType, "none">;

/** Prices filled into a new issuance; whole tenge. */
export type PricingSettings = {
  unit_price: number;
  packages: Record<SizedPackageType, number>;
};

export const defaultPricing: PricingSettings = {
  unit_price: 2150,
  packages: { large: 50, medium: 40, small: 30 },
};

export const packageNames: Record<PackageType, string> = {
  none: "Без пакета",
  large: "Большой",
  medium: "Средний",
  small: "Маленький",
};

export const sizedPackageTypes: SizedPackageType[] = ["large", "medium", "small"];

export function packagePricesFor(
  pricing: PricingSettings,
): Record<PackageType, number> {
  return { none: 0, ...pricing.packages };
}

export function packageOptionsFor(pricing: PricingSettings) {
  const prices = packagePricesFor(pricing);
  return (Object.keys(packageNames) as PackageType[]).map((value) => ({
    value,
    label:
      value === "none" ? packageNames.none : `${packageNames[value]} — ${prices[value]}`,
  }));
}

/** Keep only whole prices; anything else falls back to the default. */
export function normalizePricing(value: unknown): PricingSettings {
  const source = isObject(value) ? value : {};
  const packages = isObject(source.packages) ? source.packages : {};
  const price = (item: unknown, fallback: number, min = 0) =>
    typeof item === "number" && Number.isInteger(item) && item >= min ? item : fallback;

  return {
    unit_price: price(source.unit_price, defaultPricing.unit_price, 1),
    packages: {
      large: price(packages.large, defaultPricing.packages.large),
      medium: price(packages.medium, defaultPricing.packages.medium),
      small: price(packages.small, defaultPricing.packages.small),
    },
  };
}

export async function getPricingRequest(api: ApiClient): Promise<PricingSettings> {
  return normalizePricing(await api<unknown>("/settings/pricing"));
}

export async function updatePricingRequest(
  api: ApiClient,
  pricing: PricingSettings,
): Promise<PricingSettings> {
  return normalizePricing(
    await api<unknown>("/settings/pricing", { method: "PUT", body: pricing }),
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
