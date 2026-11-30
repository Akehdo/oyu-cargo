import { randomInt } from "crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import bcrypt from "bcryptjs";

import { ClientCodeSource, Prisma, UserRole } from "../../prisma/generated";
import { PrismaService } from "../../prisma/prisma.service";
import { normalizeEmail } from "../../shared/email";
import { normalizePhone } from "../../shared/phone";
import { AuthService } from "../auth/auth.service";
import { TokenPair } from "../auth/types/auth-types";
import { CLIENT_CODE_MAX, CLIENT_CODE_MIN } from "./client-code";
import { RegisterClientDto } from "./dto/client-auth.dto";
import { linkPastIssuances } from "./issuance-tracks";
import {
  ensureOldCodeBelongsToPhone,
  findUnclaimedOldUser,
  isOldUserCode,
  maskCode,
} from "./old-users/old-users";

/** Bump when the cargo terms text in crm-client/src/config/content.ts changes. */
export const CLIENT_TERMS_VERSION = "2026-11-18";

const CODE_ATTEMPTS = 30;
const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

@Injectable()
export class ClientAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Before signup: is the phone registered, and does the old base hold a code
   * for it. Only a masked code is returned, so the form can offer to keep it.
   */
  async lookup(rawPhone: string): Promise<{
    registered: boolean;
    old_code: { hint: string } | null;
  }> {
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      throw new BadRequestException(
        "Введите действительный мобильный номер Казахстана.",
      );
    }
    const [user, oldUser] = await Promise.all([
      this.prisma.user.findUnique({ select: { id: true }, where: { phone } }),
      findUnclaimedOldUser(this.prisma, phone),
    ]);
    const code = oldUser?.code ?? null;
    const codeFree =
      code !== null &&
      !(await this.prisma.clientProfile.findUnique({
        select: { userId: true },
        where: { code },
      }));

    return {
      old_code: !user && code !== null && codeFree ? { hint: maskCode(code) } : null,
      registered: Boolean(user),
    };
  }

  async register(
    dto: RegisterClientDto,
  ): Promise<TokenPair & { client_code: number }> {
    if (dto.terms_version !== CLIENT_TERMS_VERSION) {
      const message =
        "Обновите страницу и подтвердите актуальную редакцию условий.";
      throw new ConflictException({
        statusCode: 409,
        error: { code: "TERMS_VERSION_MISMATCH", message },
        message,
      });
    }
    const phone = normalizePhone(dto.phone);
    if (!phone) {
      throw new BadRequestException(
        "Введите действительный мобильный номер Казахстана.",
      );
    }
    const email = normalizeEmail(dto.email);
    await this.ensureContactsAreFree(email, phone);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const oldUser = await findUnclaimedOldUser(this.prisma, phone);
    let existingCode = dto.existing_code;
    if (dto.keep_old_code) {
      if (!oldUser?.code) {
        const message = "Прежний код по этому номеру не найден. Выберите новый код.";
        throw new BadRequestException({
          statusCode: 400,
          error: { code: "OLD_CODE_NOT_FOUND", message },
          message,
        });
      }
      if (existingCode !== undefined && existingCode !== oldUser.code) {
        throw new BadRequestException("Укажите либо прежний код, либо другой код.");
      }
      existingCode = oldUser.code;
    }
    if (existingCode !== undefined) {
      await this.ensureCodeIsFree(existingCode);
      await ensureOldCodeBelongsToPhone(this.prisma, existingCode, phone);
    }

    // Retry when two registrations race for the same random code.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = existingCode ?? (await this.pickFreeCode());

      try {
        const user = await this.prisma.$transaction(
          async (tx) => {
            const created = await tx.user.create({
              data: {
                clientProfile: {
                  create: {
                    code,
                    codeSource:
                      existingCode === undefined
                        ? ClientCodeSource.generated
                        : ClientCodeSource.existing,
                    name: dto.name,
                    termsAcceptedAt: new Date(),
                    termsVersion: CLIENT_TERMS_VERSION,
                  },
                },
                email,
                passwordHash,
                phone,
                role: UserRole.user,
              },
            });
            if (existingCode !== undefined) {
              await linkPastIssuances(tx, created.id, existingCode);
            }
            // The client from the old base has signed up (with either code).
            if (oldUser) {
              await tx.oldUser.updateMany({
                data: { registeredAt: new Date(), registeredUserId: created.id },
                where: { id: oldUser.id, registeredUserId: null },
              });
            }
            return created;
          },
          { maxWait: 10_000, timeout: 30_000 },
        );

        return { ...(await this.auth.issueTokens(user)), client_code: code };
      } catch (error) {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== "P2002"
        ) {
          throw error;
        }
        // A concurrent signup may have taken a contact after our availability check.
        // Only a random profile-code collision should proceed to the next attempt.
        await this.ensureContactsAreFree(email, phone);
        if (existingCode !== undefined) {
          await this.ensureCodeIsFree(existingCode);
          throw error;
        }
      }
    }

    throw new ConflictException("could not register, please retry");
  }

  /** Staff action: set a new temporary password and return it once. */
  async resetPassword(userId: string): Promise<{ password: string }> {
    const user = await this.prisma.user.findUnique({
      select: { id: true, role: true },
      where: { id: userId },
    });
    if (!user || user.role !== UserRole.user) {
      throw new NotFoundException("client not found");
    }

    const password = Array.from(
      { length: 8 },
      () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)],
    ).join("");

    await this.prisma.user.update({
      data: {
        passwordHash: await bcrypt.hash(password, 10),
        sessionVersion: { increment: 1 },
      },
      where: { id: userId },
    });
    return { password };
  }

  private async ensureContactsAreFree(
    email: string,
    phone: string,
  ): Promise<void> {
    const existing = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE phone = ${phone} OR lower(btrim(email)) = lower(${email}) LIMIT 1`;
    const seedEmail = this.config.get<string>("SEED_ADMIN_EMAIL");
    if (existing.length || (seedEmail && normalizeEmail(seedEmail) === email)) {
      const message = "Телефон или электронная почта уже используются.";
      throw new ConflictException({
        statusCode: 409,
        error: { code: "CONTACT_ALREADY_REGISTERED", message },
        message,
      });
    }
  }

  /** A code typed by an existing client must not belong to another account. */
  private async ensureCodeIsFree(code: number): Promise<void> {
    const taken = await this.prisma.clientProfile.findUnique({
      select: { userId: true },
      where: { code },
    });
    if (taken) {
      const message =
        "Этот личный код уже привязан к другому аккаунту. Напишите нам в WhatsApp.";
      throw new ConflictException({
        statusCode: 409,
        error: { code: "CLIENT_CODE_TAKEN", message },
        message,
      });
    }
  }

  /** Random 5-digit code not used by a client, past CRM issuances or the old base. */
  private async pickFreeCode(): Promise<number> {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
      const code = randomInt(CLIENT_CODE_MIN, CLIENT_CODE_MAX + 1);
      const [profile, record, oldCode] = await Promise.all([
        this.prisma.clientProfile.findUnique({
          select: { userId: true },
          where: { code },
        }),
        this.prisma.record.findFirst({
          select: { id: true },
          where: { clientCode: BigInt(code) },
        }),
        isOldUserCode(this.prisma, code),
      ]);

      if (!profile && !record && !oldCode) {
        return code;
      }
    }

    throw new ConflictException("no free client codes left");
  }
}
