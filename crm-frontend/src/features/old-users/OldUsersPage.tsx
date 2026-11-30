import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Search,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/context/AuthContext";
import { MetricCard } from "../../shared/components/MetricCard";
import { PanelHeader } from "../../shared/components/PanelHeader";
import { usePersistedState } from "../../shared/hooks/usePersistedState";
import { formatDate } from "../../shared/utils/date";
import { readableError } from "../../shared/utils/errors";
import { readSpreadsheet, SpreadsheetError } from "../../shared/utils/spreadsheet";
import {
  defaultInviteText,
  importOldUsersRequest,
  listOldUsersRequest,
  ListOldUsersResponse,
  OldUsersStatus,
  parseOldUsers,
  ParsedOldUsers,
  whatsappInviteLink,
} from "./oldUsers";

const statusTabs: Array<{ value: OldUsersStatus; label: string }> = [
  { value: "pending", label: "Ещё не зарегистрировались" },
  { value: "registered", label: "Зарегистрировались" },
  { value: "all", label: "Все" },
];

const emptyList: Required<ListOldUsersResponse> = {
  items: [],
  meta: { page: 1, limit: 20, total: 0, total_pages: 0 },
  stats: { total: 0, registered: 0, pending: 0 },
};

export function OldUsersPage(): JSX.Element {
  const { api } = useAuth();
  const [status, setStatus] = usePersistedState<OldUsersStatus>("crm.oldUsers.status", "pending");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState(emptyList);
  const [loading, setLoading] = useState(false);
  const [file, setFile] = useState<(ParsedOldUsers & { name: string }) | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [template, setTemplate] = usePersistedState("crm.oldUsers.inviteText", defaultInviteText);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await listOldUsersRequest(api, { page, q: search, status });
      setList({
        items: payload.items ?? [],
        meta: payload.meta ?? emptyList.meta,
        stats: payload.stats ?? emptyList.stats,
      });
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [api, page, search, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const chooseFile = async (selected: File | null) => {
    setFile(null);
    setError("");
    setNotice("");
    if (!selected) return;
    setBusy("parse");
    try {
      const [sheet] = await readSpreadsheet(await selected.arrayBuffer());
      const parsed = parseOldUsers(sheet ?? []);
      if (parsed.rows.length === 0) {
        setError("В файле не нашлось клиентов: нужны колонки с именем и телефоном.");
      } else {
        setFile({ ...parsed, name: selected.name });
      }
    } catch (err) {
      setError(err instanceof SpreadsheetError ? err.message : "Не удалось прочитать файл. Сохраните его как .xlsx.");
    } finally {
      setBusy("");
    }
  };

  const upload = async () => {
    if (!file) return;
    setBusy("upload");
    setError("");
    setNotice("");
    try {
      const result = await importOldUsersRequest(api, file.rows);
      const skipped = [...file.skipped, ...result.skipped];
      setNotice(
        [
          `Загружено: новых ${result.created}, обновлено ${result.updated}.`,
          result.registered > 0 ? `Уже зарегистрированы: ${result.registered}.` : "",
          skipped.length > 0
            ? `Пропущено строк: ${skipped.length} (${skipped
                .slice(0, 5)
                .map((item) => `стр. ${item.row}: ${item.reason}`)
                .join("; ")}${skipped.length > 5 ? "; …" : ""}).`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      setFile(null);
      setPage(1);
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy("");
    }
  };

  const changeStatus = (next: OldUsersStatus) => {
    setStatus(next);
    setPage(1);
  };

  return (
    <main className="dashboard">
      <header className="topbar">
        <div>
          <div className="eyebrow">Перенос клиентов в кабинет</div>
          <h1>Старая база</h1>
        </div>
      </header>

      <section className="stats-grid">
        <MetricCard label="Всего в базе" value={list.stats.total} />
        <MetricCard label="Зарегистрировались" value={list.stats.registered} />
        <MetricCard label="Ещё нет" value={list.stats.pending} />
      </section>

      <section className="two-column-grid">
        <div className="panel tools-panel">
          <PanelHeader icon={<FileSpreadsheet size={18} />} title="Загрузить базу из Excel" />
          <label className="file-picker">
            <input
              accept=".xlsx,.csv"
              disabled={Boolean(busy)}
              type="file"
              onChange={(event) => {
                void chooseFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            {busy === "parse" ? <Loader2 className="spin" size={18} /> : <Upload size={18} />}
            <span>{file ? "Выбрать другой файл" : "Файл .xlsx: имя, фамилия, телефон, код, город"}</span>
          </label>
          {file && (
            <div className="track-import-preview">
              <div className="track-import-file">
                <strong>{file.name}</strong>
                <button className="icon-button" title="Убрать файл" type="button" onClick={() => setFile(null)}>
                  <X size={16} />
                </button>
              </div>
              <p className="report-note">
                Клиентов: {file.rows.length}
                {file.skipped.length > 0 && ` · пропустим строк: ${file.skipped.length}`}
              </p>
              <code className="track-import-sample">
                {file.rows
                  .slice(0, 3)
                  .map((row) => `${row.code ?? "без кода"} · ${row.first_name} ${row.last_name} · ${row.phone}`)
                  .join("\n")}
                {file.skipped.length > 0 &&
                  `\n\nПропустим:\n${file.skipped
                    .slice(0, 5)
                    .map((item) => `стр. ${item.row}: ${item.reason}`)
                    .join("\n")}`}
              </code>
              <p className="report-note">
                Повторная загрузка обновляет клиентов по номеру телефона, дублей не будет.
              </p>
              <button className="primary-button" disabled={busy === "upload"} type="button" onClick={() => void upload()}>
                {busy === "upload" ? <Loader2 className="spin" size={18} /> : <Check size={18} />}
                Загрузить
              </button>
            </div>
          )}
        </div>

        <div className="panel tools-panel">
          <PanelHeader icon={<MessageCircle size={18} />} title="Текст приглашения в WhatsApp" />
          <textarea rows={6} value={template} onChange={(event) => setTemplate(event.target.value)} />
          <p className="report-note">
            {"{имя}"} и {"{код}"} подставятся для каждого клиента. Кнопка «Написать» в списке открывает
            WhatsApp с этим текстом.
          </p>
          <button className="secondary-button" type="button" onClick={() => setTemplate(defaultInviteText)}>
            Вернуть текст по умолчанию
          </button>
        </div>
      </section>

      {(error || notice) && <div className={error ? "alert" : "notice"}>{error || notice}</div>}

      <section className="panel list-panel">
        <div className="list-head">
          <div className="panel-title">
            <Users size={18} />
            <h2>Клиенты</h2>
            <span>{list.meta.total}</span>
          </div>
          <form
            className="old-users-search"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setSearch(query);
            }}
          >
            <input
              placeholder="Имя, телефон или код"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button className="icon-button" title="Найти" type="submit">
              <Search size={18} />
            </button>
          </form>
        </div>
        <div className="tabs" role="tablist" aria-label="Регистрация">
          {statusTabs.map((tab) => (
            <button
              className={status === tab.value ? "active" : ""}
              key={tab.value}
              type="button"
              onClick={() => changeStatus(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading && list.items.length === 0 ? (
          <div className="table-state">
            <Loader2 className="spin" size={22} />
            Загружаем
          </div>
        ) : list.items.length === 0 ? (
          <div className="table-state">
            {list.stats.total === 0 ? "База ещё не загружена." : "Никого не нашли."}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Код</th>
                  <th>Клиент</th>
                  <th>Телефон</th>
                  <th>Город</th>
                  <th>Кабинет</th>
                  <th className="actions-cell" />
                </tr>
              </thead>
              <tbody>
                {list.items.map((user) => {
                  const link = user.registered_at ? null : whatsappInviteLink(user, template);
                  return (
                    <tr key={user.id}>
                      <td>{user.code ?? "—"}</td>
                      <td>{`${user.first_name} ${user.last_name}`.trim()}</td>
                      <td>{user.phone}</td>
                      <td>{user.city ?? "—"}</td>
                      <td>
                        {user.registered_at ? (
                          <span className="status-badge status-issued">
                            {formatDate(user.registered_at)}
                            {user.client_code && user.client_code !== user.code
                              ? ` · новый код ${user.client_code}`
                              : ""}
                          </span>
                        ) : (
                          <span className="status-badge">Нет</span>
                        )}
                      </td>
                      <td className="actions-cell">
                        {link && (
                          <a className="secondary-button old-users-invite" href={link} rel="noopener noreferrer" target="_blank">
                            <MessageCircle size={16} />
                            Написать
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <button className="icon-button" disabled={page <= 1} title="Назад" type="button" onClick={() => setPage(Math.max(1, page - 1))}>
            <ArrowLeft size={18} />
          </button>
          <span>
            {list.meta.page} / {Math.max(list.meta.total_pages, 1)}
          </span>
          <button
            className="icon-button"
            disabled={list.meta.total_pages === 0 || page >= list.meta.total_pages}
            title="Вперед"
            type="button"
            onClick={() => setPage(page + 1)}
          >
            <ArrowRight size={18} />
          </button>
        </div>
      </section>
    </main>
  );
}
