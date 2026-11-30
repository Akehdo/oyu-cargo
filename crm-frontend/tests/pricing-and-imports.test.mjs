import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { deflateRawSync } from "node:zlib";
import React from "react";
import renderer from "react-test-renderer";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  esbuild: { jsx: "automatic" },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false },
  plugins: [{
    name: "test-auth",
    enforce: "pre",
    resolveId(id) { return id.endsWith("/auth/context/AuthContext") ? "\0test-auth" : null; },
    load(id) { return id === "\0test-auth" ? "export const useAuth = () => globalThis.testAuth" : null; },
  }],
});
const load = (path) => server.ssrLoadModule("/src/" + path);
const { calculateTotalPrice, totalPriceToUnitPrice } = await load("features/records/lib/recordForm.ts");
const { useRecordsDashboard } = await load("features/records/hooks/useRecordsDashboard.ts");
const { extractTrackNumbers, readSpreadsheet, SpreadsheetError } = await load("shared/utils/spreadsheet.ts");
const { act } = renderer;
const results = { items: [], meta: { page: 1, total: 0, total_pages: 0, limit: 20 } };
let tree;

function storage() {
  const values = new Map();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
}
beforeEach(() => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage() });
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: storage() });
  globalThis.requestAnimationFrame = () => 1;
  globalThis.window = { confirm: () => true };
});
afterEach(() => { if (tree) act(() => tree.unmount()); tree = null; });
after(() => server.close());

async function mountHook(hook, api) {
  globalThis.testAuth = { api, tokens: null };
  let current;
  function View() { current = hook(); return null; }
  await act(async () => { tree = renderer.create(React.createElement(View)); });
  return () => current;
}

/** A minimal .xlsx: XML parts in a zip, deflated and stored entries mixed. */
function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const nameBytes = Buffer.from(name);
    const deflate = !name.includes("_rels");
    const body = deflate ? deflateRawSync(data) : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(deflate ? 8 : 0, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    central.push(entry, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  const bytes = Buffer.concat([...locals, directory, end]);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
}

const sheet = (rows) => `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;

function workbook(sheets) {
  return zip({
    "[Content_Types].xml": "<Types/>",
    "xl/workbook.xml": `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${
      sheets.map((_, i) => `<sheet name="Лист${i + 1}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")
    }</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")
    }</Relationships>`,
    "xl/sharedStrings.xml": `<sst><si><t>№</t></si><si><t>Трек номер</t></si><si><r><t>YT88</t></r><r><t xml:space="preserve">0012345</t></r></si><si><t>Вес &amp; кг</t></si><si><t>итого</t></si></sst>`,
    ...Object.fromEntries(sheets.map((rows, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(rows)])),
  });
}

test("issuance totals are whole tenge and the price per kg is restored from them", () => {
  assert.equal(calculateTotalPrice("1,37", "2150"), 2946); // 2945.5
  assert.equal(calculateTotalPrice("0.15", "2150"), 323); // 322.5, not 322.4999
  assert.equal(calculateTotalPrice("1.2", "2150", 50), 2630);
  assert.equal(totalPriceToUnitPrice(2946, 1.37, 0), "2150");
  assert.equal(totalPriceToUnitPrice(2630, 1.2, 50), "2150");
});

test("the issuance form uses the price per kg and package prices from the settings", async () => {
  const writes = [];
  const dashboard = await mountHook(useRecordsDashboard, async (path, options) => {
    if (path === "/settings/pricing") {
      return { unit_price: 2300, packages: { large: 70, medium: 60, small: 0 } };
    }
    if (options?.method === "POST") {
      writes.push(options.body);
      return { id: "new", ...options.body };
    }
    return results;
  });
  await act(async () => {});

  assert.equal(dashboard().createDraft.price, "2300");
  assert.deepEqual(dashboard().packageOptions.map((option) => option.label), [
    "Без пакета", "Большой — 70", "Средний — 60", "Маленький — 0",
  ]);

  act(() => dashboard().changeCreateDraft({
    clientCode: "10001", trackNumbers: "A1", weight: "1.37", price: "2150",
    packageType: "large", payments: { cash: "2000", card: "", kaspiQR: "1015.5" },
  }));
  await act(() => dashboard().createRecord());

  // 1.37 × 2150 + 70 = 3015.5 → 3016; the payment with tiyn is rounded too.
  assert.equal(dashboard().error, "");
  assert.equal(writes[0].price, 3016);
  assert.deepEqual(writes[0].payments, [
    { amount: 1016, payment_type: "kaspiQR" },
    { amount: 2000, payment_type: "cash" },
  ]);
  assert.equal(dashboard().createDraft.price, "2300");
});

test("a forgotten old default 1950 in an empty form follows the settings", async () => {
  localStorage.setItem("crm.records.createDraft", JSON.stringify({
    clientCode: "", trackNumbers: "", weight: "", price: "1950", packageType: "none",
    payments: { cash: "", card: "", kaspiQR: "" },
  }));
  const dashboard = await mountHook(useRecordsDashboard, async (path) =>
    path === "/settings/pricing" ? { unit_price: 2150, packages: { large: 50, medium: 40, small: 30 } } : results);
  await act(async () => {});
  assert.equal(dashboard().createDraft.price, "2150");
});

test("tracks are read from the track column of an .xlsx file", async () => {
  const sheets = await readSpreadsheet(workbook([
    `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>3</v></c></row>
     <row r="2"><c r="A2"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2"><v>1.5</v></c></row>
     <row r="3"><c r="A3"><v>2</v></c><c r="B3"><v>7.73123456789012E+14</v></c></row>
     <row r="4"><c r="A4"><v>3</v></c><c r="B4" t="inlineStr"><is><t> jt3012345678, ыа1234567 </t></is></c></row>
     <row r="5"><c r="B5" t="s"><v>4</v></c></row>
     <row r="6"><c r="B6" t="s"><v>2</v></c></row>`,
    `<row r="1"><c r="A1"><v>12345678</v></c></row>`,
  ]));

  assert.equal(sheets.length, 2);
  assert.deepEqual(sheets[0][0], ["№", "Трек номер", "Вес & кг"]);
  assert.deepEqual(extractTrackNumbers(sheets), {
    tracks: ["YT880012345", "773123456789012", "JT3012345678", "SF1234567"],
    skipped: 1,
  });
});

test("without a header the column with the most tracks is used; CSV and .xls", async () => {
  const csv = new TextEncoder().encode("Клиент;Посылка\n10001;\"YT111222333\"\n10002;yt444555666\n").buffer;
  assert.deepEqual(extractTrackNumbers(await readSpreadsheet(csv)).tracks, ["YT111222333", "YT444555666"]);

  const plain = new TextEncoder().encode("JT100200300\r\nJT100200301\r\n").buffer;
  assert.deepEqual(extractTrackNumbers(await readSpreadsheet(plain)).tracks, ["JT100200300", "JT100200301"]);

  const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).buffer;
  await assert.rejects(readSpreadsheet(xls), (error) => error instanceof SpreadsheetError && /\.xlsx/.test(error.message));
});
