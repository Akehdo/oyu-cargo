import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from "@nestjs/common";

import { createPaginationMeta } from "../../../shared/pagination";
import { AdminOnly } from "../../auth/decorators/auth.decorator";
import { ImportOldUsersDto, ListOldUsersDto } from "./old-users.dto";
import { OldUsersService } from "./old-users.service";

/** CRM: the client base kept before the cabinet, and who has registered since. */
@Controller("old-users")
@AdminOnly()
export class OldUsersController {
  constructor(private readonly oldUsers: OldUsersService) {}

  @Post("import")
  @HttpCode(HttpStatus.OK)
  import(@Body() dto: ImportOldUsersDto) {
    return this.oldUsers.import(dto.rows);
  }

  @Get()
  async list(@Query() dto: ListOldUsersDto) {
    const result = await this.oldUsers.list(dto.status, dto.q, dto.page, dto.limit);
    return {
      items: result.items.map((item) => ({
        city: item.city,
        /** The code the client uses now: the old one or a new one they chose. */
        client_code: item.registeredUser?.clientProfile?.code ?? null,
        code: item.code,
        first_name: item.firstName,
        id: item.id,
        last_name: item.lastName,
        phone: item.phone,
        registered_at: item.registeredAt,
      })),
      meta: createPaginationMeta(result.page, result.limit, result.total),
      stats: result.stats,
    };
  }
}
