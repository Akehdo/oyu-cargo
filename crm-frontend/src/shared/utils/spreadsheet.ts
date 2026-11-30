import { fixTrackKeyboardLayout } from "./trackNumbers";

/** Rows of cell texts, one array per sheet. */
export type SpreadsheetSheets = string[][][];

export type ExtractedTracks = {
  tracks: string[];
  /** Non-empty cells of the track column that do not look like a track. */
  skipped: number;
};

export class SpreadsheetError extends Error {}

const ZIP_MAGIC = [0x50, 0x4b];
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];

/**
 * Reads .xlsx (Excel 2007+) and CSV/TXT exports without external libraries.
 * Old binary .xls is not supported: Excel can re-save it as .xlsx.
 */
export async function readSpreadsheet(data: ArrayBuffer): Promise<SpreadsheetSheets> {
  const bytes = new Uint8Array(data);
  if (startsWith(bytes, ZIP_MAGIC)) {
    return readXlsx(bytes);
  }
  if (startsWith(bytes, OLE_MAGIC)) {
    throw new SpreadsheetError(
      "Старый формат .xls не поддерживается. Откройте файл в Excel и сохраните как .xlsx.",
    );
  }
  return [parseDelimited(decodeText(bytes))];
}

const HEADER_PATTERN = /трек|track|tracking|快递|单号|运单/i;
const HEADER_ROWS = 15;

/** Under a track header a track is 5+ letters, digits or dashes with a digit. */
const HEADER_TRACK_LENGTH = 5;
/** Without a header, shorter values (client codes, weights) are not tracks. */
const GUESSED_TRACK_LENGTH = 8;

export function looksLikeTrack(value: string, minLength = HEADER_TRACK_LENGTH): boolean {
  return (
    value.length >= minLength &&
    /^[A-Z0-9][A-Z0-9-]*$/.test(value) &&
    value.length <= 100 &&
    /\d/.test(value)
  );
}

function normalizeCell(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((part) => fixTrackKeyboardLayout(part.trim()).toUpperCase())
    .filter(Boolean);
}

type SheetTracks = ExtractedTracks & { hasHeader: boolean };

function sheetTracks(rows: string[][]): SheetTracks {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const countIn = (column: number, fromRow: number, minLength: number) => {
    let count = 0;
    for (let index = fromRow; index < rows.length; index += 1) {
      count += normalizeCell(rows[index][column] ?? "").filter((value) =>
        looksLikeTrack(value, minLength),
      ).length;
    }
    return count;
  };

  // A header such as "Трек-номер" or "Tracking No." names the column.
  let best: { column: number; fromRow: number; count: number; minLength: number } | null =
    null;
  for (let rowIndex = 0; rowIndex < Math.min(rows.length, HEADER_ROWS); rowIndex += 1) {
    for (let column = 0; column < rows[rowIndex].length; column += 1) {
      const cell = rows[rowIndex][column] ?? "";
      if (!HEADER_PATTERN.test(cell) || normalizeCell(cell).some((value) => looksLikeTrack(value))) {
        continue;
      }
      const count = countIn(column, rowIndex + 1, HEADER_TRACK_LENGTH);
      if (count > 0 && (!best || count > best.count)) {
        best = { column, fromRow: rowIndex + 1, count, minLength: HEADER_TRACK_LENGTH };
      }
    }
  }
  const hasHeader = best !== null;

  // Without a header, take the column with the most track-like values.
  if (!best) {
    for (let column = 0; column < width; column += 1) {
      const count = countIn(column, 0, GUESSED_TRACK_LENGTH);
      if (count > 0 && (!best || count > best.count)) {
        best = { column, fromRow: 0, count, minLength: GUESSED_TRACK_LENGTH };
      }
    }
  }
  if (!best) {
    return { hasHeader, skipped: 0, tracks: [] };
  }

  const { column, fromRow, minLength } = best;
  const tracks: string[] = [];
  let skipped = 0;
  for (let index = fromRow; index < rows.length; index += 1) {
    for (const value of normalizeCell(rows[index][column] ?? "")) {
      if (looksLikeTrack(value, minLength)) {
        tracks.push(value);
      } else {
        skipped += 1;
      }
    }
  }
  return { hasHeader, skipped, tracks };
}

/** Finds the track column on each sheet; sheets with a track header win. */
export function extractTrackNumbers(sheets: SpreadsheetSheets): ExtractedTracks {
  const results = sheets.map(sheetTracks).filter((sheet) => sheet.tracks.length > 0);
  const withHeader = results.filter((sheet) => sheet.hasHeader);
  const chosen = withHeader.length > 0 ? withHeader : results.slice(0, 1);

  const seen = new Set<string>();
  const tracks: string[] = [];
  let skipped = 0;
  for (const sheet of chosen) {
    skipped += sheet.skipped;
    for (const track of sheet.tracks) {
      if (!seen.has(track)) {
        seen.add(track);
        tracks.push(track);
      }
    }
  }
  return { skipped, tracks };
}

export async function readTrackFile(file: Blob): Promise<ExtractedTracks> {
  return extractTrackNumbers(await readSpreadsheet(await file.arrayBuffer()));
}

// --- CSV / TXT ---------------------------------------------------------------

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel on Windows saves CSV in the ANSI code page.
    return new TextDecoder("windows-1251").decode(bytes);
  }
}

export function parseDelimited(text: string): string[][] {
  const content = text.replace(/^﻿/, "");
  const firstLine = content.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", "\t", ","].reduce((current, candidate) =>
    firstLine.split(candidate).length > firstLine.split(current).length ? candidate : current,
  );

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell === "") {
      quoted = true;
    } else if (character === delimiter) {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && content[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// --- XLSX (a zip of XML files) -------------------------------------------------

type ZipEntry = { method: number; offset: number; size: number };

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((value, index) => bytes[index] === value);
}

function readZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65_557); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      end = index;
      break;
    }
  }
  if (end < 0) {
    throw new SpreadsheetError("Файл повреждён или это не Excel (.xlsx).");
  }

  const entries = new Map<string, ZipEntry>();
  const names = new TextDecoder();
  let position = view.getUint32(end + 16, true);
  const count = view.getUint16(end + 10, true);
  for (let item = 0; item < count; item += 1) {
    if (view.getUint32(position, true) !== 0x02014b50) break;
    const method = view.getUint16(position + 10, true);
    const size = view.getUint32(position + 20, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const local = view.getUint32(position + 42, true);
    const name = names.decode(bytes.subarray(position + 46, position + 46 + nameLength));
    const dataOffset =
      local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries.set(name, { method, offset: dataOffset, size });
    position += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function readZipText(
  bytes: Uint8Array,
  entries: Map<string, ZipEntry>,
  name: string,
): Promise<string | null> {
  const entry = entries.get(name);
  if (!entry) return null;
  const raw = bytes.slice(entry.offset, entry.offset + entry.size);
  let content: Uint8Array;
  if (entry.method === 0) {
    content = raw;
  } else if (entry.method === 8) {
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    content = new Uint8Array(await new Response(stream).arrayBuffer());
  } else {
    throw new SpreadsheetError("Не удалось прочитать файл Excel: неизвестное сжатие.");
  }
  return new TextDecoder().decode(content);
}

function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_match, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[lower] ?? "";
  });
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return match ? decodeXml(match[1]) : null;
}

/** Text of rich-text runs, without phonetic hints. */
function xmlText(xml: string): string {
  const content = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let text = "";
  for (const match of content.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
    text += decodeXml(match[1]);
  }
  return text;
}

function columnIndex(reference: string | null, fallback: number): number {
  const letters = reference?.match(/^[A-Z]+/)?.[0];
  if (!letters) return fallback;
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

/** Long numbers come as 7.73123456789012E+14; show them as digits. */
function numberText(value: string): string {
  if (/^-?\d+(\.\d+)?[eE][+-]?\d+$/.test(value)) {
    const number = Number(value);
    if (Number.isInteger(number) && Math.abs(number) < 1e21) {
      return BigInt(number).toString();
    }
  }
  return value;
}

function parseSheet(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = [];
    for (const cellMatch of (rowMatch[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = cellMatch[1];
      const body = cellMatch[2] ?? "";
      const type = attribute(tag, "t");
      const value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let text = "";
      if (type === "s" && value !== undefined) {
        text = sharedStrings[Number(value)] ?? "";
      } else if (type === "inlineStr") {
        text = xmlText(body);
      } else if (value !== undefined) {
        text = type === "str" || type === "e" ? decodeXml(value) : numberText(decodeXml(value));
      }
      row[columnIndex(attribute(tag, "r"), row.length)] = text.trim();
    }
    rows.push(Array.from(row, (cell) => cell ?? ""));
  }
  return rows;
}

async function readXlsx(bytes: Uint8Array): Promise<SpreadsheetSheets> {
  const entries = readZipEntries(bytes);
  const sharedXml = await readZipText(bytes, entries, "xl/sharedStrings.xml");
  const sharedStrings = sharedXml
    ? Array.from(sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\s*\/>/g), (match) =>
        xmlText(match[1] ?? ""),
      )
    : [];

  const sheetPaths = await worksheetPaths(bytes, entries);
  if (sheetPaths.length === 0) {
    throw new SpreadsheetError("В файле Excel нет листов.");
  }
  const sheets: SpreadsheetSheets = [];
  for (const path of sheetPaths) {
    const xml = await readZipText(bytes, entries, path);
    if (xml) sheets.push(parseSheet(xml, sharedStrings));
  }
  return sheets;
}

/** Sheets in workbook order, falling back to the worksheet files. */
async function worksheetPaths(
  bytes: Uint8Array,
  entries: Map<string, ZipEntry>,
): Promise<string[]> {
  const workbook = await readZipText(bytes, entries, "xl/workbook.xml");
  const relations = await readZipText(bytes, entries, "xl/_rels/workbook.xml.rels");
  const targets = new Map<string, string>();
  for (const match of relations?.matchAll(/<Relationship\b[^>]*>/g) ?? []) {
    const id = attribute(match[0], "Id");
    const target = attribute(match[0], "Target");
    if (id && target) {
      targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    }
  }

  const ordered: string[] = [];
  for (const match of workbook?.matchAll(/<sheet\b[^>]*>/g) ?? []) {
    const id = /\s[\w]+:id="([^"]*)"/.exec(match[0])?.[1];
    const path = id ? targets.get(id) : undefined;
    if (path && entries.has(path)) ordered.push(path);
  }
  if (ordered.length > 0) return ordered;

  return [...entries.keys()]
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((left, right) => Number(left.match(/\d+/g)?.pop()) - Number(right.match(/\d+/g)?.pop()));
}
