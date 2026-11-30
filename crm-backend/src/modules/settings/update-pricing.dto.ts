import { Type } from "class-transformer";
import { IsInt, Max, Min, ValidateNested } from "class-validator";

import { MAX_SETTING_PRICE } from "./pricing-settings";

export class PackagePricesDto {
  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(0, { message: "invalid value" })
  @Max(MAX_SETTING_PRICE, { message: "amount is too large" })
  large!: number;

  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(0, { message: "invalid value" })
  @Max(MAX_SETTING_PRICE, { message: "amount is too large" })
  medium!: number;

  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(0, { message: "invalid value" })
  @Max(MAX_SETTING_PRICE, { message: "amount is too large" })
  small!: number;
}

export class UpdatePricingDto {
  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(1, { message: "invalid value" })
  @Max(MAX_SETTING_PRICE, { message: "amount is too large" })
  unit_price!: number;

  @ValidateNested()
  @Type(() => PackagePricesDto)
  packages!: PackagePricesDto;
}
