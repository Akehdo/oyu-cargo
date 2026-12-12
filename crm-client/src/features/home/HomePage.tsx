import { Clock, Package, Truck } from "lucide-react";
import { useEffect } from "react";
import { tariffs } from "../../config/content";
import type { ClientMe } from "../../shared/api/types";
import { CopyButton } from "../../shared/components/CopyButton";
import { ErrorState, Spinner } from "../../shared/components/States";
import { formatMoney, formatNumber, formatWeight } from "../../shared/utils/format";
import { useMe } from "../me/MeContext";
import { TelegramPromo } from "../telegram/TelegramCard";

export function HomePage(): JSX.Element {
  const { me, loading, error, reload } = useMe();

  // Stats change while the user works with tracks: refresh on every visit.
  useEffect(() => {
    void reload();
  }, [reload]);

  if (!me) {
    return loading ? (
      <Spinner />
    ) : (
      <ErrorState message={error || "Не удалось загрузить профиль"} onRetry={reload} />
    );
  }

  return (
    <div className="page home-page">
      <section className="hero-card code-card">
        <span className="hero-label">Ваш личный код</span>
        <strong className="code-value">{me.code}</strong>
        <span className="hero-name">{me.name}</span>
        <CopyButton
          text={String(me.code)}
          label="Скопировать код"
          className="on-brand"
        />
      </section>

      <TelegramPromo />
      <StatsCard me={me} />
      <TariffsCard />
    </div>
  );
}

function StatsCard({ me }: { me: ClientMe }): JSX.Element {
  const { stats } = me;
  const tiles = [
    { label: "Всего треков", value: formatNumber(stats.tracks_total) },
    { label: "В пути / на складе", value: formatNumber(stats.tracks_active) },
    { label: "Выдано треков", value: formatNumber(stats.tracks_issued) },
    { label: "Получено веса", value: formatWeight(stats.issued_weight_kg) },
    { label: "Выдач", value: formatNumber(stats.issuances_count) },
  ];

  return (
    <section className="card">
      <div className="card-title">
        <span className="card-icon">
          <Package size={20} />
        </span>
        <h2>Статистика</h2>
      </div>
      <div className="stats-grid">
        {tiles.map((tile) => (
          <div className="stat-tile" key={tile.label}>
            <strong>{tile.value}</strong>
            <span>{tile.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function TariffsCard(): JSX.Element {
  return (
    <section className="card tariffs-card">
      <div className="card-title">
        <span className="card-icon">
          <Truck size={20} />
        </span>
        <h2>Тарифы</h2>
      </div>

      <div className="tariff-delivery">
        <Clock size={18} />
        <span>
          Срок доставки: <strong>{tariffs.deliveryTime}</strong>
        </span>
      </div>

      <div className="tariff-group">
      <h3 className="subheading">Цена за кг (по весу выдачи)</h3>
      <ul className="price-list">
        {tariffs.tiers.map((tier) => (
          <li key={tier.label}>
            <span>{tier.label}</span>
            <strong>{formatMoney(tier.pricePerKg, tariffs.currency)}/кг</strong>
          </li>
        ))}
      </ul>

      {tariffs.cashDiscountPerKg > 0 ? (
        <p className="tariff-discount">
          При оплате наличными — скидка{" "}
          <strong>{formatMoney(tariffs.cashDiscountPerKg, tariffs.currency)}</strong>{" "}
          с каждого кг
        </p>
      ) : null}
      </div>

      <div className="tariff-group">
      <h3 className="subheading">Упаковка</h3>
      <ul className="price-list">
        {tariffs.packages.map((item) => (
          <li key={item.label}>
            <span>{item.label}</span>
            <strong>{formatMoney(item.price, tariffs.currency)}</strong>
          </li>
        ))}
      </ul>

      {tariffs.notes.map((note) => (
        <p className="muted small" key={note}>
          {note}
        </p>
      ))}
      </div>
    </section>
  );
}
