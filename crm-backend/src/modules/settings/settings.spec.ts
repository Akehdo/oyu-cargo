import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_PRICING, parsePricingSettings } from "./pricing-settings";
import { SettingsService } from "./settings.service";

describe("pricing settings", () => {
  it("uses 2150 per kg and the package prices until staff change them", async () => {
    const service = new SettingsService({
      appSetting: { findUnique: async () => null },
    } as never);

    assert.deepEqual(await service.getPricing(), {
      unit_price: 2150,
      packages: { large: 50, medium: 40, small: 30 },
    });
  });

  it("keeps whole valid prices and replaces broken values with defaults", () => {
    assert.deepEqual(
      parsePricingSettings({
        unit_price: 2300,
        packages: { large: 70, medium: 45.5, small: -1 },
        extra: true,
      }),
      {
        unit_price: 2300,
        packages: {
          large: 70,
          medium: DEFAULT_PRICING.packages.medium,
          small: DEFAULT_PRICING.packages.small,
        },
      },
    );
    assert.deepEqual(parsePricingSettings("broken"), DEFAULT_PRICING);
    assert.equal(parsePricingSettings({ unit_price: 0 }).unit_price, 2150);
  });

  it("stores only the known fields", async () => {
    const writes: unknown[] = [];
    const service = new SettingsService({
      appSetting: { upsert: async (args: unknown) => writes.push(args) },
    } as never);

    const saved = await service.updatePricing({
      unit_price: 2200,
      packages: { large: 60, medium: 50, small: 0, huge: 1 } as never,
    });

    const value = {
      unit_price: 2200,
      packages: { large: 60, medium: 50, small: 0 },
    };
    assert.deepEqual(saved, value);
    assert.deepEqual(writes, [
      {
        create: { key: "pricing", value },
        update: { value },
        where: { key: "pricing" },
      },
    ]);
  });
});
