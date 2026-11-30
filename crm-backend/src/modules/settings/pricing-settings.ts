/** Prices the CRM fills into a new issuance. All amounts are whole tenge. */
export type PricingSettings = {
  /** Default price per kilogram in the issuance form. */
  unit_price: number;
  /** Price of each package size added to the issuance total. */
  packages: {
    large: number;
    medium: number;
    small: number;
  };
};

export const PRICING_SETTINGS_KEY = "pricing";
export const MAX_SETTING_PRICE = 1_000_000;

export const DEFAULT_PRICING: PricingSettings = {
  unit_price: 2150,
  packages: { large: 50, medium: 40, small: 30 },
};

/** Settings stored as JSON: keep only known fields, fall back to defaults. */
export function parsePricingSettings(value: unknown): PricingSettings {
  const source = isObject(value) ? value : {};
  const packages = isObject(source.packages) ? source.packages : {};

  return {
    unit_price: price(source.unit_price, DEFAULT_PRICING.unit_price, 1),
    packages: {
      large: price(packages.large, DEFAULT_PRICING.packages.large),
      medium: price(packages.medium, DEFAULT_PRICING.packages.medium),
      small: price(packages.small, DEFAULT_PRICING.packages.small),
    },
  };
}

function price(value: unknown, fallback: number, min = 0): number {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= MAX_SETTING_PRICE
    ? value
    : fallback;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
