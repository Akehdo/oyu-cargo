import { Injectable } from "@nestjs/common";

import { Prisma, UserRole } from "../../../prisma/generated";
import { PrismaService } from "../../../prisma/prisma.service";
import { createPaginationParams } from "../../../shared/pagination";
import { OldUserRowDto } from "./old-users.dto";
import { normalizeImportedPhone } from "./old-users";

export type OldUsersImportResult = {
  created: number;
  updated: number;
  /** Rows not saved, with the reason, by row number of the file. */
  skipped: Array<{ row: number; reason: string }>;
  /** Rows already registered in the cabinet, matched by phone. */
  registered: number;
};

export type OldUsersStatus = "all" | "registered" | "pending";

@Injectable()
export class OldUsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Upsert by phone: a re-uploaded file updates names, code and city instead of
   * duplicating clients. Clients who already have an account are marked as registered.
   */
  async import(rows: OldUserRowDto[]): Promise<OldUsersImportResult> {
    const result: OldUsersImportResult = {
      created: 0,
      registered: 0,
      skipped: [],
      updated: 0,
    };
    const phones = new Set<string>();
    const codes = new Set<number>();

    await this.prisma.$transaction(
      async (tx) => {
        for (const row of rows) {
          const skip = (reason: string) => result.skipped.push({ row: row.row, reason });
          const phone = normalizeImportedPhone(row.phone);
          const firstName = row.first_name.trim();
          const lastName = row.last_name.trim();
          if (!phone) {
            skip("неверный номер телефона");
            continue;
          }
          if (!firstName && !lastName) {
            skip("нет имени");
            continue;
          }
          if (phones.has(phone)) {
            skip("номер повторяется в файле");
            continue;
          }
          if (row.code !== undefined && codes.has(row.code)) {
            skip(`код ${row.code} повторяется в файле`);
            continue;
          }

          if (row.code !== undefined) {
            const holder = await tx.oldUser.findUnique({
              select: { phone: true },
              where: { code: row.code },
            });
            if (holder && holder.phone !== phone) {
              skip(`код ${row.code} уже записан за другим номером`);
              continue;
            }
          }

          phones.add(phone);
          if (row.code !== undefined) codes.add(row.code);
          const data = {
            city: row.city?.trim() || null,
            code: row.code ?? null,
            firstName,
            lastName,
          };
          const existing = await tx.oldUser.findUnique({
            select: { id: true },
            where: { phone },
          });
          if (existing) {
            await tx.oldUser.update({ data, where: { id: existing.id } });
            result.updated += 1;
          } else {
            await tx.oldUser.create({ data: { ...data, phone } });
            result.created += 1;
          }
        }

        // Clients who signed up before the base was uploaded.
        result.registered = await tx.$executeRaw`
          UPDATE old_users o
          SET registered_user_id = u.id, registered_at = u.created_at, updated_at = now()
          FROM users u
          WHERE u.phone = o.phone AND u.role = ${UserRole.user}::"UserRole"
            AND o.registered_user_id IS NULL`;
      },
      { maxWait: 10_000, timeout: 60_000 },
    );

    return result;
  }

  async list(status: OldUsersStatus = "all", q?: string, page?: number, limit?: number) {
    const params = createPaginationParams(page, limit);
    const where: Prisma.OldUserWhereInput = {
      ...(status === "registered" && { registeredUserId: { not: null } }),
      ...(status === "pending" && { registeredUserId: null }),
      ...searchFilter(q),
    };

    const [items, total, all, registered] = await this.prisma.$transaction([
      this.prisma.oldUser.findMany({
        include: { registeredUser: { select: { clientProfile: { select: { code: true } } } } },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
        skip: params.offset,
        take: params.limit,
        where,
      }),
      this.prisma.oldUser.count({ where }),
      this.prisma.oldUser.count(),
      this.prisma.oldUser.count({ where: { registeredUserId: { not: null } } }),
    ]);

    return {
      items,
      limit: params.limit,
      page: params.page,
      stats: { pending: all - registered, registered, total: all },
      total,
    };
  }
}

function searchFilter(q?: string): Prisma.OldUserWhereInput {
  const query = q?.trim();
  if (!query) return {};
  const digits = query.replace(/\D/g, "");
  if (digits && digits.length === query.replace(/[\s()+-]/g, "").length) {
    return {
      OR: [
        // 8 747… and +7 747… are the same number: compare the last 10 digits.
        { phone: { contains: digits.length >= 10 ? digits.slice(-10) : digits } },
        ...(digits.length === 5 ? [{ code: Number(digits) }] : []),
      ],
    };
  }
  return {
    OR: [
      { firstName: { contains: query, mode: "insensitive" } },
      { lastName: { contains: query, mode: "insensitive" } },
      { city: { contains: query, mode: "insensitive" } },
    ],
  };
}
