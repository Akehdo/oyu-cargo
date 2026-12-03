import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

import { CLIENT_CODE_MAX, CLIENT_CODE_MIN } from "../client-code";

/** The admin panel sends a large file in several requests (64 KB body limit). */
export const MAX_OLD_USERS_PER_IMPORT = 500;

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class OldUserRowDto {
  /** Row number in the file, echoed in the report. */
  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(1, { message: "invalid value" })
  row!: number;

  @Transform(trim)
  @IsString({ message: "invalid value" })
  @MaxLength(100, { message: "name is too long" })
  first_name!: string;

  @Transform(trim)
  @IsString({ message: "invalid value" })
  @MaxLength(100, { message: "name is too long" })
  last_name!: string;

  @IsString({ message: "invalid value" })
  @MaxLength(40, { message: "invalid value" })
  phone!: string;

  /** Rows without a code are not kept: the client gets a new code at signup. */
  @Type(() => Number)
  @IsInt({ message: "Личный код должен состоять из 5 цифр." })
  @Min(CLIENT_CODE_MIN, { message: "Личный код должен состоять из 5 цифр." })
  @Max(CLIENT_CODE_MAX, { message: "Личный код должен состоять из 5 цифр." })
  code!: number;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: "invalid value" })
  @MaxLength(100, { message: "city is too long" })
  city?: string;
}

export class ImportOldUsersDto {
  @IsArray({ message: "invalid value" })
  @ArrayMinSize(1, { message: "field is required" })
  @ArrayMaxSize(MAX_OLD_USERS_PER_IMPORT, {
    message: `no more than ${MAX_OLD_USERS_PER_IMPORT} rows per request`,
  })
  @ValidateNested({ each: true })
  @Type(() => OldUserRowDto)
  rows!: OldUserRowDto[];
}

export class ListOldUsersDto {
  @IsOptional()
  @IsIn(["all", "registered", "pending"], { message: "invalid value" })
  status?: "all" | "registered" | "pending";

  @IsOptional()
  @Transform(trim)
  @IsString({ message: "invalid value" })
  @MaxLength(100, { message: "invalid value" })
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(1, { message: "invalid value" })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: "invalid value" })
  @Min(1, { message: "invalid value" })
  @Max(100, { message: "invalid value" })
  limit?: number;
}

export class LookupPhoneDto {
  @IsString({ message: "invalid value" })
  @MaxLength(30, { message: "invalid value" })
  phone!: string;
}
