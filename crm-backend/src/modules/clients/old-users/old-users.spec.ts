import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ClientAccountsService, CLIENT_TERMS_VERSION } from "../client-accounts.service";
import { maskCode, normalizeImportedPhone } from "./old-users";
import { OldUsersService } from "./old-users.service";

type OldRow = {
  id: string;
  code: number | null;
  phone: string;
  registeredUserId: string | null;
};

/** In-memory stand-in for the tables signup touches. */
function setup(oldUsers: OldRow[], profileCodes: number[] = []) {
  const created: Array<{ code: number; codeSource: string; phone: string }> = [];
  const oldUserFind = async ({ where }: { where: { phone?: string; code?: number } }) =>
    oldUsers.find((row) =>
      where.phone !== undefined ? row.phone === where.phone : row.code === where.code,
    ) ?? null;
  const tx = {
    oldUser: {
      updateMany: async ({ data, where }: { data: { registeredUserId: string }; where: { id: string } }) => {
        const row = oldUsers.find((item) => item.id === where.id && !item.registeredUserId);
        if (row) row.registeredUserId = data.registeredUserId;
        return { count: row ? 1 : 0 };
      },
    },
    recordTrack: { findMany: async () => [] },
    user: {
      create: async ({ data }: { data: { phone: string; clientProfile: { create: { code: number; codeSource: string } } } }) => {
        created.push({ phone: data.phone, ...data.clientProfile.create });
        return { id: `user-${created.length}`, role: "user", sessionVersion: 0 };
      },
    },
  };
  const prisma = {
    $queryRaw: async () => [],
    $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx),
    clientProfile: {
      findUnique: async ({ where }: { where: { code: number } }) =>
        profileCodes.includes(where.code) ? { userId: "someone" } : null,
    },
    oldUser: { findUnique: oldUserFind },
    record: { findFirst: async () => null },
    user: { findUnique: async () => null },
  };
  const auth = { issueTokens: async () => ({ access_token: "a", refresh_token: "r" }) };
  const config = { get: () => undefined };
  const service = new ClientAccountsService(prisma as never, auth as never, config as never);
  return { created, oldUsers, service };
}

const form = {
  accept_terms: true,
  email: "client@example.com",
  name: "Арман",
  password: "secret1",
  terms_version: CLIENT_TERMS_VERSION,
};

describe("old client base at signup", () => {
  it("normalizes pasted phones and masks the code", () => {
    assert.equal(normalizeImportedPhone("‪87015550102‬"), "+77015550102");
    assert.equal(normalizeImportedPhone("8 (701) 555-01-02"), "+77015550102");
    assert.equal(normalizeImportedPhone("Это админ"), null);
    assert.equal(maskCode(54321), "54•••");
  });

  it("finds the old code by phone and lets the client keep it", async () => {
    const { created, oldUsers, service } = setup([
      { code: 54321, id: "old-1", phone: "+77015550102", registeredUserId: null },
    ]);

    assert.deepEqual(await service.lookup("8 701 555 01 02"), {
      old_code: { hint: "54•••" },
      registered: false,
    });

    const result = await service.register({ ...form, keep_old_code: true, phone: "87015550102" });
    assert.equal(result.client_code, 54321);
    assert.equal(created[0].codeSource, "existing");
    assert.equal(oldUsers[0].registeredUserId, "user-1");
    assert.deepEqual(await service.lookup("87015550102"), { old_code: null, registered: false });
  });

  it("gives a new code on request, never one from the old base, and still marks the client", async () => {
    const { created, oldUsers, service } = setup([
      { code: 54321, id: "old-1", phone: "+77015550102", registeredUserId: null },
    ]);

    const result = await service.register({ ...form, keep_old_code: false, phone: "+77015550102" });
    assert.notEqual(result.client_code, 54321);
    assert.equal(created[0].codeSource, "generated");
    assert.equal(oldUsers[0].registeredUserId, "user-1");
  });

  it("refuses an old code typed with somebody else's phone", async () => {
    const { created, service } = setup([
      { code: 54321, id: "old-1", phone: "+77015550102", registeredUserId: null },
    ]);

    await assert.rejects(
      service.register({ ...form, existing_code: 54321, phone: "+77011234567" }),
      /принадлежит другому клиенту/,
    );
    await assert.rejects(
      service.register({ ...form, keep_old_code: true, phone: "+77011234567" }),
      /не найден/,
    );
    assert.equal(created.length, 0);
  });
});

describe("OldUsersService.import", () => {
  it("upserts by phone, reports bad rows and marks clients who already signed up", async () => {
    const rows = new Map<string, Record<string, unknown>>([
      ["+77015550104", { code: 54323, id: "old-x", phone: "+77015550104" }],
    ]);
    const writes: string[] = [];
    const tx = {
      $executeRaw: async () => 1,
      oldUser: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          writes.push(`create ${data.phone} ${data.code}`);
          rows.set(String(data.phone), data);
        },
        findUnique: async ({ where }: { where: { phone?: string; code?: number } }) =>
          [...rows.values()].find((row) =>
            where.phone !== undefined ? row.phone === where.phone : row.code === where.code,
          ) ?? null,
        update: async ({ data }: { data: Record<string, unknown> }) => {
          writes.push(`update ${data.code}`);
        },
      },
    };
    const service = new OldUsersService({
      $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx),
    } as never);

    const result = await service.import([
      { city: "Кокшетау", code: 54321, first_name: "Арман", last_name: "Тестов", phone: "87015550102", row: 2 },
      { city: "Кокшетау", code: 54323, first_name: "Гульнар", last_name: "Образцова", phone: "87015550104", row: 4 },
      { code: 54321, first_name: "Дубль", last_name: "", phone: "87010000000", row: 5 },
      { first_name: "Без", last_name: "Кода", phone: "87010000001", row: 6 },
      { first_name: "Нет", last_name: "Номера", phone: "123", row: 7 },
    ]);

    assert.deepEqual(writes, [
      "create +77015550102 54321",
      "update 54323",
      "create +77010000001 null",
    ]);
    assert.deepEqual(result, {
      created: 2,
      registered: 1,
      skipped: [
        { reason: "код 54321 повторяется в файле", row: 5 },
        { reason: "неверный номер телефона", row: 7 },
      ],
      updated: 1,
    });
  });
});
