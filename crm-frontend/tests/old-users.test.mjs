import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false },
});
after(() => server.close());
const { parseOldUsers, whatsappInviteLink } = await server.ssrLoadModule("/src/features/old-users/oldUsers.ts");

test("the old base export without a header: №, имя, фамилия, телефон, код, город", () => {
  const parsed = parseOldUsers([
    ["1", "Админ", "Админ", "87000000001", "Это админ", "Кокшетау"],
    ["2", "Арман", "Тестов", "87015550102", "54321", "Кокшетау"],
    ["3", "Дана", "Пример", "‪87015550103‬", "54322", "Актобе"],
    ["4", "Без", "Кода", "+7 701 000 00 01", "", "Kokshetau"],
    ["5", "Плохой", "Номер", "12345", "33333", "Кокшетау"],
    ["", "", "", "", "", ""],
  ]);

  assert.deepEqual(parsed.rows, [
    { row: 2, first_name: "Арман", last_name: "Тестов", phone: "87015550102", code: 54321, city: "Кокшетау" },
    { row: 3, first_name: "Дана", last_name: "Пример", phone: "87015550103", code: 54322, city: "Актобе" },
    { row: 4, first_name: "Без", last_name: "Кода", phone: "+77010000001", city: "Kokshetau" },
  ]);
  assert.deepEqual(parsed.skipped, [
    { row: 1, reason: "код «Это админ» — не 5 цифр" },
    { row: 5, reason: "неверный номер телефона" },
  ]);
});

test("a file with a header is read by column names in any order", () => {
  const parsed = parseOldUsers([
    ["Телефон", "Фамилия", "Имя", "Код клиента"],
    ["8 701 555 01 02", "Тестов", "Арман", "54321"],
  ]);
  assert.deepEqual(parsed.rows, [
    { row: 2, first_name: "Арман", last_name: "Тестов", phone: "87015550102", code: 54321 },
  ]);
});

test("the WhatsApp invitation is addressed to the client", () => {
  const link = whatsappInviteLink(
    { first_name: "Арман", last_name: "A", phone: "+77015550102", code: 54321 },
    "Здравствуйте, {имя}! Ваш код {код}.",
  );
  assert.equal(link, `https://wa.me/77015550102?text=${encodeURIComponent("Здравствуйте, Арман! Ваш код 54321.")}`);
});
