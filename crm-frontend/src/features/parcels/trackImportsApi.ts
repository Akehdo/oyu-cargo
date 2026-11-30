import type { ApiRequestOptions } from "../../shared/api/http";
import type { ListMeta, ParcelStatus } from "./types";

type ApiClient = <TResponse = unknown>(
  path: string,
  options?: ApiRequestOptions,
) => Promise<TResponse>;

/** A spreadsheet of tracks saved on the Operations page. */
export type TrackImport = {
  id: string;
  file_name: string;
  track_count: number;
  /** Last status applied to the whole list; null = only saved. */
  status: ParcelStatus | null;
  status_applied_at: string | null;
  created_at: string;
  updated_at: string;
  track_numbers?: string[];
};

export type TrackImportStatusResult = {
  created: number;
  skipped: string[];
  unchanged: number;
  updated: number;
};

export type TrackImportResponse = {
  item: TrackImport;
  result: TrackImportStatusResult | null;
};

export type ListTrackImportsResponse = {
  items?: TrackImport[];
  meta?: ListMeta;
};

export function listTrackImportsRequest(
  api: ApiClient,
  page: number,
  limit = 10,
): Promise<ListTrackImportsResponse> {
  const params = new URLSearchParams({ limit: String(limit), page: String(page) });
  return api<ListTrackImportsResponse>(`/track-imports?${params.toString()}`);
}

export function getTrackImportRequest(api: ApiClient, id: string): Promise<TrackImport> {
  return api<TrackImport>(`/track-imports/${encodeURIComponent(id)}`);
}

export function createTrackImportRequest(
  api: ApiClient,
  payload: { file_name: string; track_numbers: string[]; status?: ParcelStatus },
): Promise<TrackImportResponse> {
  return api<TrackImportResponse>("/track-imports", { method: "POST", body: payload });
}

export function applyTrackImportStatusRequest(
  api: ApiClient,
  id: string,
  status: ParcelStatus,
): Promise<TrackImportResponse> {
  return api<TrackImportResponse>(`/track-imports/${encodeURIComponent(id)}/status`, {
    method: "PUT",
    body: { status },
  });
}

export function deleteTrackImportRequest(api: ApiClient, id: string): Promise<TrackImport> {
  return api<TrackImport>(`/track-imports/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** "Обновлено: 3, новых: 1, …" for the operator. */
export function describeStatusResult(result: TrackImportStatusResult): string {
  return [
    `Обновлено: ${result.updated}`,
    `новых: ${result.created}`,
    result.unchanged > 0 ? `без изменений: ${result.unchanged}` : "",
    result.skipped.length > 0
      ? `пропущено выданных: ${result.skipped.length} (измените или удалите выдачу)`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
}
