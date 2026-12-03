import type { ApiRequestOptions } from "../../shared/api/http";

type ApiClient = <TResponse = unknown>(
  path: string,
  options?: ApiRequestOptions,
) => Promise<TResponse>;

export type OldUserRow = {
  row: number;
  first_name: string;
  last_name: string;
  phone: string;
  code: number;
  city?: string;
};

export type ParsedOldUsers = {
  rows: OldUserRow[];
  skipped: Array<{ row: number; reason: string }>;
};

export type OldUser = {
  id: string;
  code: number | null;
  phone: string;
  first_name: string;
  last_name: string;
  city: string | null;
  registered_at: string | null;
  client_code: number | null;
};

export type OldUsersStatus = "pending" | "registered" | "all";

export type ListOldUsersResponse = {
  items?: OldUser[];
  meta?: { page: number; limit: number; total: number; total_pages: number };
  stats?: { total: number; registered: number; pending: number };
};

export type ImportOldUsersResult = {
  created: number;
  updated: number;
  skipped: Array<{ row: number; reason: string }>;
  registered: number;
};

/** The API accepts up to 500 rows per request (64 KB body limit). */
export const IMPORT_CHUNK = 400;

/** +7XXXXXXXXXX or null; tolerates spaces, dashes and invisible marks from Excel. */
export function normalizeOldPhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  const match = /^(?:7|8)?(7\d{9})$/.exec(digits);
  return match ? `+7${match[1]}` : null;
}

const HEADERS: Array<[keyof Omit<OldUserRow, "row">, RegExp]> = [
  ["first_name", /^(имя|name|first)/i],
  ["last_name", /^(фамилия|surname|last)/i],
  ["phone", /телефон|phone|номер|whatsapp/i],
  ["code", /код|code/i],
  ["city", /город|city/i],
];

type Columns = Partial<Record<keyof Omit<OldUserRow, "row">, number>>;

function columnsFromHeader(header: string[]): Columns | null {
  const columns: Columns = {};
  header.forEach((cell, index) => {
    const field = HEADERS.find(([key, pattern]) => columns[key] === undefined && pattern.test(cell.trim()));
    if (field) columns[field[0]] = index;
  });
  return columns.phone !== undefined && (columns.first_name !== undefined || columns.last_name !== undefined)
    ? columns
    : null;
}

/** Without a header: the phone column, the 5-digit code column, then text columns
 * in order — first name, last name, city (as in the old base export). */
function guessColumns(rows: string[][]): Columns {
  const sample = rows.slice(0, 100);
  const width = Math.max(0, ...sample.map((row) => row.length));
  const share = (column: number, test: (value: string) => boolean) =>
    sample.filter((row) => test(row[column] ?? "")).length;

  const best = (test: (value: string) => boolean, exclude: number[]) => {
    let found = -1;
    let most = 0;
    for (let column = 0; column < width; column += 1) {
      const count = exclude.includes(column) ? 0 : share(column, test);
      if (count > most) {
        most = count;
        found = column;
      }
    }
    return found;
  };
  const phone = best((value) => Boolean(normalizeOldPhone(value)), []);
  const code = best((value) => /^\d{5}$/.test(value.trim()), [phone]);
  const text: number[] = [];
  for (let column = 0; column < width; column += 1) {
    if (column === phone || column === code) continue;
    const filled = share(column, (v) => v.trim() !== "");
    const letters = share(column, (v) => /\p{L}/u.test(v));
    if (filled > 0 && letters * 2 >= filled) text.push(column);
  }

  return {
    ...(phone >= 0 && { phone }),
    ...(code >= 0 && { code }),
    ...(text[0] !== undefined && { first_name: text[0] }),
    ...(text[1] !== undefined && { last_name: text[1] }),
    ...(text[2] !== undefined && { city: text[2] }),
  };
}

/** Rows of the first sheet → clients to upload, plus rows that cannot be used. */
export function parseOldUsers(sheet: string[][]): ParsedOldUsers {
  const header = sheet[0] ? columnsFromHeader(sheet[0]) : null;
  const columns = header ?? guessColumns(sheet);
  const result: ParsedOldUsers = { rows: [], skipped: [] };
  if (columns.phone === undefined) {
    return result;
  }

  const cell = (row: string[], column: number | undefined) =>
    column === undefined ? "" : (row[column] ?? "").replace(/[‎‏‪-‮]/g, "").trim();

  sheet.forEach((row, index) => {
    const rowNumber = index + 1;
    if ((header && index === 0) || row.every((value) => !value.trim())) return;
    const skip = (reason: string) => result.skipped.push({ row: rowNumber, reason });

    const phoneText = cell(row, columns.phone);
    const firstName = cell(row, columns.first_name).slice(0, 100);
    const lastName = cell(row, columns.last_name).slice(0, 100);
    const codeText = cell(row, columns.code);
    const city = cell(row, columns.city).slice(0, 100);

    if (!normalizeOldPhone(phoneText)) return skip("неверный номер телефона");
    if (!firstName && !lastName) return skip("нет имени");
    if (!codeText) return skip("нет кода");
    if (!/^\d{5}$/.test(codeText)) return skip(`код «${codeText.slice(0, 20)}» — не 5 цифр`);

    result.rows.push({
      row: rowNumber,
      first_name: firstName,
      last_name: lastName,
      phone: phoneText.replace(/[^\d+]/g, ""),
      code: Number(codeText),
      ...(city && { city }),
    });
  });
  return result;
}

export function listOldUsersRequest(
  api: ApiClient,
  { page, q, status }: { page: number; q: string; status: OldUsersStatus },
): Promise<ListOldUsersResponse> {
  const params = new URLSearchParams({ limit: "20", page: String(page), status });
  if (q.trim()) params.set("q", q.trim());
  return api<ListOldUsersResponse>(`/old-users?${params.toString()}`);
}

/** Uploads in chunks; the server upserts by phone, so a retry is safe. */
export async function importOldUsersRequest(
  api: ApiClient,
  rows: OldUserRow[],
): Promise<ImportOldUsersResult> {
  const total: ImportOldUsersResult = { created: 0, registered: 0, skipped: [], updated: 0 };
  for (let start = 0; start < rows.length; start += IMPORT_CHUNK) {
    const part = await api<ImportOldUsersResult>("/old-users/import", {
      method: "POST",
      body: { rows: rows.slice(start, start + IMPORT_CHUNK) },
    });
    total.created += part.created;
    total.updated += part.updated;
    total.registered += part.registered;
    total.skipped.push(...part.skipped);
  }
  return total;
}

export const defaultInviteText =
  "Здравствуйте, {имя}! Это OYU Cargo. Теперь посылки можно отслеживать в личном кабинете " +
  "и в Telegram: https://oyu-cargo.online/ — зарегистрируйтесь по этому номеру, и ваш код {код} сохранится.";

/** wa.me link with the invitation; {имя} and {код} are filled for the client. */
export function whatsappInviteLink(user: OldUser, template: string): string | null {
  const phone = normalizeOldPhone(user.phone);
  if (!phone) return null;
  const text = template
    .replace(/\{имя\}/g, user.first_name || user.last_name)
    .replace(/\{код\}/g, user.code ? String(user.code) : "");
  return `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(text)}`;
}
