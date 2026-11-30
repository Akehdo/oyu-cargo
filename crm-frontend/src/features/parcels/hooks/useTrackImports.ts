import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/context/AuthContext";
import { readableError } from "../../../shared/utils/errors";
import { readTrackFile, SpreadsheetError } from "../../../shared/utils/spreadsheet";
import {
  applyTrackImportStatusRequest,
  createTrackImportRequest,
  deleteTrackImportRequest,
  describeStatusResult,
  getTrackImportRequest,
  listTrackImportsRequest,
  TrackImport,
} from "../trackImportsApi";
import { ListMeta, ParcelStatus, parcelStatusLabels } from "../types";

/** The API accepts up to 2000 tracks per request. */
export const MAX_IMPORT_TRACKS = 2000;

export type ParsedTrackFile = {
  fileName: string;
  tracks: string[];
  skipped: number;
};

/** "" = only save the list without changing statuses. */
export type ImportStatusChoice = ParcelStatus | "";

export function useTrackImports() {
  const { api } = useAuth();
  const [file, setFile] = useState<ParsedTrackFile | null>(null);
  const [uploadStatus, setUploadStatus] = useState<ImportStatusChoice>("shipped");
  const [imports, setImports] = useState<TrackImport[]>([]);
  const [meta, setMeta] = useState<ListMeta>({ page: 1, limit: 10, total: 0, total_pages: 0 });
  const [page, setPage] = useState(1);
  const [rowStatus, setRowStatus] = useState<Record<string, ParcelStatus>>({});
  const [openTracks, setOpenTracks] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadImports = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await listTrackImportsRequest(api, page);
      setImports(payload.items ?? []);
      setMeta(payload.meta ?? { page, limit: 10, total: 0, total_pages: 0 });
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [api, page]);

  useEffect(() => {
    void loadImports();
  }, [loadImports]);

  const start = (key: string) => {
    setBusy(key);
    setError("");
    setNotice("");
  };

  const chooseFile = async (selected: File | null) => {
    setFile(null);
    if (!selected) return;
    start("parse");
    try {
      const { skipped, tracks } = await readTrackFile(selected);
      if (tracks.length === 0) {
        setError("В файле не найдены трек-номера. Проверьте, что в нём есть колонка с треками.");
      } else if (tracks.length > MAX_IMPORT_TRACKS) {
        setError(
          `В файле ${tracks.length} треков, за раз можно не больше ${MAX_IMPORT_TRACKS}. Разделите файл на части.`,
        );
      } else {
        setFile({ fileName: selected.name, skipped, tracks });
      }
    } catch (err) {
      setError(
        err instanceof SpreadsheetError
          ? err.message
          : "Не удалось прочитать файл. Сохраните его как .xlsx или .csv и попробуйте снова.",
      );
    } finally {
      setBusy("");
    }
  };

  const upload = async () => {
    if (!file) return;
    start("upload");
    try {
      const response = await createTrackImportRequest(api, {
        file_name: file.fileName,
        track_numbers: file.tracks,
        ...(uploadStatus && { status: uploadStatus }),
      });
      setFile(null);
      setNotice(
        [
          `Файл «${response.item.file_name}» сохранён: ${response.item.track_count} треков.`,
          response.result && response.item.status
            ? `Статус «${parcelStatusLabels[response.item.status]}». ${describeStatusResult(response.result)}.`
            : "Статус не меняли — его можно применить из списка.",
        ].join(" "),
      );
      if (page === 1) {
        await loadImports();
      } else {
        setPage(1);
      }
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy("");
    }
  };

  const statusFor = (item: TrackImport): ParcelStatus =>
    rowStatus[item.id] ?? nextStatus(item.status);

  const applyStatus = async (item: TrackImport) => {
    const status = statusFor(item);
    const question = `Поменять статус ${item.track_count} треков из «${item.file_name}» на «${parcelStatusLabels[status]}»?`;
    if (!window.confirm(question)) return;
    start(`apply:${item.id}`);
    try {
      const response = await applyTrackImportStatusRequest(api, item.id, status);
      setNotice(
        `«${response.item.file_name}» → ${parcelStatusLabels[status]}. ${
          response.result ? describeStatusResult(response.result) : ""
        }`.trim(),
      );
      setRowStatus(({ [item.id]: _applied, ...rest }) => rest);
      await loadImports();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy("");
    }
  };

  const remove = async (item: TrackImport) => {
    if (!window.confirm(`Удалить «${item.file_name}» из списка? Статусы посылок не изменятся.`)) {
      return;
    }
    start(`delete:${item.id}`);
    try {
      await deleteTrackImportRequest(api, item.id);
      setNotice(`Файл «${item.file_name}» удалён из списка.`);
      if (imports.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await loadImports();
      }
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy("");
    }
  };

  const toggleTracks = async (item: TrackImport) => {
    if (openTracks[item.id]) {
      setOpenTracks(({ [item.id]: _closed, ...rest }) => rest);
      return;
    }
    start(`tracks:${item.id}`);
    try {
      const full = await getTrackImportRequest(api, item.id);
      setOpenTracks((current) => ({ ...current, [item.id]: full.track_numbers ?? [] }));
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy("");
    }
  };

  return {
    applyStatus,
    busy,
    chooseFile,
    clearFile: () => setFile(null),
    error,
    file,
    imports,
    loading,
    meta,
    notice,
    openTracks,
    page,
    remove,
    setPage,
    setRowStatus: (id: string, status: ParcelStatus) =>
      setRowStatus((current) => ({ ...current, [id]: status })),
    setUploadStatus,
    statusFor,
    toggleTracks,
    upload,
    uploadStatus,
  };
}

/** Suggest the step after the last applied one. */
function nextStatus(status: ParcelStatus | null): ParcelStatus {
  const order: ParcelStatus[] = ["added", "shipped", "almaty", "koksh"];
  if (!status) return "shipped";
  const index = order.indexOf(status);
  return index >= 0 && index < order.length - 1 ? order[index + 1] : status;
}
