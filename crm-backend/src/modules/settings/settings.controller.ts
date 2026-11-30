import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";

import { AdminOnly } from "../auth/decorators/auth.decorator";
import { SettingsService } from "./settings.service";
import { UpdatePricingDto } from "./update-pricing.dto";

@Controller("settings")
@AdminOnly()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get("pricing")
  getPricing() {
    return this.settings.getPricing();
  }

  @Put("pricing")
  @HttpCode(HttpStatus.OK)
  updatePricing(@Body() dto: UpdatePricingDto) {
    return this.settings.updatePricing(dto);
  }
}
