import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../prisma/prisma.service";
import {
  parsePricingSettings,
  PRICING_SETTINGS_KEY,
  PricingSettings,
} from "./pricing-settings";

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getPricing(): Promise<PricingSettings> {
    const row = await this.prisma.appSetting.findUnique({
      where: { key: PRICING_SETTINGS_KEY },
    });
    return parsePricingSettings(row?.value);
  }

  async updatePricing(input: PricingSettings): Promise<PricingSettings> {
    const value = parsePricingSettings({
      unit_price: input.unit_price,
      packages: { ...input.packages },
    });
    await this.prisma.appSetting.upsert({
      create: { key: PRICING_SETTINGS_KEY, value },
      update: { value },
      where: { key: PRICING_SETTINGS_KEY },
    });
    return value;
  }
}
