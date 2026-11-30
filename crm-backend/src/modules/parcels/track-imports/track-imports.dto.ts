import { Type } from "class-transformer";
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";

import { ParcelStatus } from "../../../prisma/generated";
import { IsTrackNumberList } from "../../../shared/validation";

export class CreateTrackImportDto {
  @IsString({ message: "invalid value" })
  @IsNotEmpty({ message: "field is required" })
  @MaxLength(255, { message: "file name must be at most 255 characters" })
  file_name!: string;

  @IsTrackNumberList()
  track_numbers!: string[];

  /** Applied right after saving; omit to only save the list. */
  @IsOptional()
  @IsEnum(ParcelStatus, { message: "invalid value" })
  status?: ParcelStatus;
}

export class ApplyTrackImportStatusDto {
  @IsEnum(ParcelStatus, { message: "invalid value" })
  status!: ParcelStatus;
}

export class ListTrackImportsDto {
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
