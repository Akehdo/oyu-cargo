import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileSpreadsheet,
  ListOrdered,
  Loader2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PanelHeader } from "../../../shared/components/PanelHeader";
import { formatDate } from "../../../shared/utils/date";
import { useTrackImports } from "../hooks/useTrackImports";
import type { ImportStatusChoice } from "../hooks/useTrackImports";
import { ParcelStatus, parcelStatuses } from "../types";
import { ParcelMessages } from "./ParcelMessages";
import { StatusBadge } from "./StatusBadge";

const PREVIEW_TRACKS = 5;

export function TrackImportsSection(): JSX.Element {
  const imports = useTrackImports();
  const { file } = imports;

  return (
    <>
      <section className="panel tools-panel track-import-upload">
        <PanelHeader icon={<FileSpreadsheet size={18} />} title="Загрузить треки из Excel" />
        <label className="file-picker">
          <input
            accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            disabled={imports.busy === "parse" || imports.busy === "upload"}
            type="file"
            onChange={(event) => {
              void imports.chooseFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
          {imports.busy === "parse" ? (
            <Loader2 className="spin" size={18} />
          ) : (
            <Upload size={18} />
          )}
          <span>{file ? "Выбрать другой файл" : "Выберите файл .xlsx или .csv"}</span>
        </label>

        {file && (
          <div className="track-import-preview">
            <div className="track-import-file">
              <strong>{file.fileName}</strong>
              <button
                className="icon-button"
                title="Убрать файл"
                type="button"
                onClick={imports.clearFile}
              >
                <X size={16} />
              </button>
            </div>
            <p className="report-note">
              Найдено треков: {file.tracks.length}
              {file.skipped > 0 && ` · не похожи на трек и пропущены: ${file.skipped}`}
            </p>
            <code className="track-import-sample">
              {file.tracks.slice(0, PREVIEW_TRACKS).join("\n")}
              {file.tracks.length > PREVIEW_TRACKS &&
                `\n… ещё ${file.tracks.length - PREVIEW_TRACKS}`}
            </code>
            <label>
              Статус после загрузки
              <select
                value={imports.uploadStatus}
                onChange={(event) =>
                  imports.setUploadStatus(event.target.value as ImportStatusChoice)
                }
              >
                <option value="">Только сохранить список</option>
                {parcelStatuses.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary-button"
              disabled={imports.busy === "upload"}
              type="button"
              onClick={() => void imports.upload()}
            >
              {imports.busy === "upload" ? (
                <Loader2 className="spin" size={18} />
              ) : (
                <Check size={18} />
              )}
              Загрузить
            </button>
          </div>
        )}
      </section>

      <ParcelMessages error={imports.error} notice={imports.notice} />

      <section className="panel list-panel">
        <div className="list-head">
          <div className="panel-title">
            <ListOrdered size={18} />
            <h2>Загруженные файлы</h2>
            <span>{imports.meta.total}</span>
          </div>
        </div>

        {imports.loading && imports.imports.length === 0 ? (
          <div className="table-state">
            <Loader2 className="spin" size={22} />
            Загружаем
          </div>
        ) : imports.imports.length === 0 ? (
          <div className="table-state">
            Файлов пока нет. Загрузите Excel — и меняйте статус всего списка отсюда.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="track-imports-table">
              <thead>
                <tr>
                  <th>Файл</th>
                  <th>Треков</th>
                  <th>Статус</th>
                  <th>Изменён</th>
                  <th>Загружен</th>
                  <th>Новый статус</th>
                  <th className="actions-cell" />
                </tr>
              </thead>
              <tbody>
                {imports.imports.map((item) => {
                  const tracks = imports.openTracks[item.id];
                  const applying = imports.busy === `apply:${item.id}`;
                  return [
                    <tr key={item.id}>
                      <td className="track-import-name" title={item.file_name}>
                        {item.file_name}
                      </td>
                      <td>{item.track_count}</td>
                      <td>
                        {item.status ? <StatusBadge status={item.status} /> : "Не меняли"}
                      </td>
                      <td>{item.status_applied_at ? formatDate(item.status_applied_at) : "—"}</td>
                      <td>{formatDate(item.created_at)}</td>
                      <td>
                        <div className="track-import-apply">
                          <select
                            aria-label={`Новый статус для ${item.file_name}`}
                            value={imports.statusFor(item)}
                            onChange={(event) =>
                              imports.setRowStatus(item.id, event.target.value as ParcelStatus)
                            }
                          >
                            {parcelStatuses.map((status) => (
                              <option key={status.value} value={status.value}>
                                {status.label}
                              </option>
                            ))}
                          </select>
                          <button
                            className="secondary-button"
                            disabled={Boolean(imports.busy)}
                            type="button"
                            onClick={() => void imports.applyStatus(item)}
                          >
                            {applying ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                            Применить
                          </button>
                        </div>
                      </td>
                      <td className="actions-cell">
                        <div className="track-import-actions">
                          <button
                            className="ghost-button"
                            disabled={imports.busy === `tracks:${item.id}`}
                            type="button"
                            onClick={() => void imports.toggleTracks(item)}
                          >
                            {tracks ? "Скрыть" : "Треки"}
                          </button>
                          <button
                            className="icon-button"
                            disabled={Boolean(imports.busy)}
                            title="Удалить из списка"
                            type="button"
                            onClick={() => void imports.remove(item)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>,
                    tracks && (
                      <tr className="track-import-tracks" key={`${item.id}-tracks`}>
                        <td colSpan={7}>
                          <textarea readOnly rows={Math.min(10, tracks.length + 1)} value={tracks.join("\n")} />
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button
            className="icon-button"
            disabled={imports.page <= 1}
            title="Назад"
            type="button"
            onClick={() => imports.setPage(Math.max(1, imports.page - 1))}
          >
            <ArrowLeft size={18} />
          </button>
          <span>
            {imports.meta.page} / {Math.max(imports.meta.total_pages, 1)}
          </span>
          <button
            className="icon-button"
            disabled={imports.meta.total_pages === 0 || imports.page >= imports.meta.total_pages}
            title="Вперед"
            type="button"
            onClick={() => imports.setPage(imports.page + 1)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
      </section>
    </>
  );
}
