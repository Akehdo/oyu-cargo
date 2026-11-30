import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";

import { TrackImport } from "../../../prisma/generated";
import { createPaginationMeta } from "../../../shared/pagination";
import { trackNumbersFromJson } from "../../../shared/track-numbers";
import { TelegramService } from "../../../telegram/telegram.service";
import { AdminOnly } from "../../auth/decorators/auth.decorator";
import {
  ApplyTrackImportStatusDto,
  CreateTrackImportDto,
  ListTrackImportsDto,
} from "./track-imports.dto";
import {
  ApplyTrackImportResult,
  TrackImportsService,
} from "./track-imports.service";

@Controller("track-imports")
@AdminOnly()
export class TrackImportsController {
  constructor(
    private readonly imports: TrackImportsService,
    private readonly telegram: TelegramService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateTrackImportDto) {
    return this.respond(
      await this.imports.create(dto.file_name, dto.track_numbers, dto.status),
    );
  }

  @Get()
  async list(@Query() dto: ListTrackImportsDto) {
    const result = await this.imports.list(dto.page, dto.limit);
    return {
      items: result.items.map((item) => trackImportResponse(item)),
      meta: createPaginationMeta(result.page, result.limit, result.total),
    };
  }

  @Get(":id")
  async get(@Param("id", new ParseUUIDPipe()) id: string) {
    return trackImportResponse(await this.imports.get(id), true);
  }

  @Put(":id/status")
  @HttpCode(HttpStatus.OK)
  async applyStatus(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: ApplyTrackImportStatusDto,
  ) {
    return this.respond(await this.imports.applyStatus(id, dto.status));
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  async delete(@Param("id", new ParseUUIDPipe()) id: string) {
    return trackImportResponse(await this.imports.delete(id));
  }

  private respond({ result, trackImport }: ApplyTrackImportResult) {
    if (result && trackImport.status) {
      const changed = [...result.updated, ...result.created];
      if (changed.length > 0) {
        void this.telegram.notifyParcelStatusChanged(
          changed,
          trackImport.status,
        );
      }
    }
    return {
      item: trackImportResponse(trackImport),
      result: result && {
        created: result.created.length,
        skipped: result.skipped,
        unchanged: result.unchanged,
        updated: result.updated.length,
      },
    };
  }
}

function trackImportResponse(item: TrackImport, withTracks = false) {
  return {
    created_at: item.createdAt,
    file_name: item.fileName,
    id: item.id,
    status: item.status,
    status_applied_at: item.statusAppliedAt,
    track_count: item.trackCount,
    updated_at: item.updatedAt,
    ...(withTracks && {
      track_numbers: trackNumbersFromJson(item.trackNumbers),
    }),
  };
}
