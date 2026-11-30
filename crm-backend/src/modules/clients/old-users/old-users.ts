import { ConflictException } from "@nestjs/common";

import { Prisma } from "../../../prisma/generated";
import { normalizePhone } from "../../../shared/phone";

type Db = Prisma.TransactionClient;

/**
 * Phones pasted from Excel or chats may carry invisible direction marks or
 * other separators: keep digits and the plus, then normalize as usual.
 */
export function normalizeImportedPhone(value: string): string | null {
  return normalizePhone(value.replace(/[^\d+]/g, ""));
}

/** "54321" -> "54•••": enough for the owner to recognize, little for anyone else. */
export function maskCode(code: number): string {
  return `${String(code).slice(0, 2)}•••`;
}

/** The old-base row of this phone that has no account yet. */
export async function findUnclaimedOldUser(db: Db, phone: string) {
  const oldUser = await db.oldUser.findUnique({ where: { phone } });
  return oldUser && !oldUser.registeredUserId ? oldUser : null;
}

/** A code from the old base may be claimed only with the phone it belongs to. */
export async function ensureOldCodeBelongsToPhone(
  db: Db,
  code: number,
  phone: string,
): Promise<void> {
  const owner = await db.oldUser.findUnique({
    select: { phone: true },
    where: { code },
  });
  if (owner && owner.phone !== phone) {
    const message =
      "Этот личный код принадлежит другому клиенту. Проверьте код или напишите нам в WhatsApp.";
    throw new ConflictException({
      statusCode: 409,
      error: { code: "CLIENT_CODE_TAKEN", message },
      message,
    });
  }
}

/** Codes of the old base are reserved, even when their owner picked a new one. */
export async function isOldUserCode(db: Db, code: number): Promise<boolean> {
  return Boolean(
    await db.oldUser.findUnique({ select: { id: true }, where: { code } }),
  );
}
