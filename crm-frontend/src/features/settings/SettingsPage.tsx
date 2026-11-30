import { Loader2, Package, Save, Scale } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { useAuth } from "../auth/context/AuthContext";
import { PanelHeader } from "../../shared/components/PanelHeader";
import { readableError } from "../../shared/utils/errors";
import { parseDecimalInput } from "../../shared/utils/number";
import {
  defaultPricing,
  getPricingRequest,
  packageNames,
  PricingSettings,
  SizedPackageType,
  sizedPackageTypes,
  updatePricingRequest,
} from "./pricing";

type PricingDraft = {
  unit_price: string;
  packages: Record<SizedPackageType, string>;
};

function toDraft(pricing: PricingSettings): PricingDraft {
  return {
    unit_price: String(pricing.unit_price),
    packages: {
      large: String(pricing.packages.large),
      medium: String(pricing.packages.medium),
      small: String(pricing.packages.small),
    },
  };
}

/** Whole tenge only; null when the value is not a valid price. */
function parsePrice(value: string, min: number): number | null {
  const parsed = parseDecimalInput(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= 1_000_000
    ? parsed
    : null;
}

export function SettingsPage(): JSX.Element {
  const { api } = useAuth();
  const [draft, setDraft] = useState<PricingDraft>(() => toDraft(defaultPricing));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    getPricingRequest(api)
      .then((pricing) => active && setDraft(toDraft(pricing)))
      .catch((err) => active && setError(readableError(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [api]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const unitPrice = parsePrice(draft.unit_price, 1);
    const packages = Object.fromEntries(
      sizedPackageTypes.map((type) => [type, parsePrice(draft.packages[type], 0)]),
    ) as Record<SizedPackageType, number | null>;

    if (unitPrice === null) {
      setError("Цена за кг — целое число больше нуля.");
      return;
    }
    if (Object.values(packages).some((price) => price === null)) {
      setError("Цена пакета — целое число, 0 или больше.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await updatePricingRequest(api, {
        unit_price: unitPrice,
        packages: packages as Record<SizedPackageType, number>,
      });
      setDraft(toDraft(saved));
      setNotice("Настройки сохранены. Новые записи будут считаться по этим ценам.");
    } catch (err) {
      setError(readableError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="dashboard">
      <header className="topbar">
        <div>
          <div className="eyebrow">Цены для новых записей</div>
          <h1>Настройки</h1>
        </div>
      </header>

      <form className="settings-form" onSubmit={save}>
        <section className="two-column-grid">
          <div className="panel tools-panel">
            <PanelHeader icon={<Scale size={18} />} title="Цена за кг" />
            <label>
              Подставляется в новую запись, тг
              <input
                disabled={loading}
                inputMode="numeric"
                type="text"
                value={draft.unit_price}
                onChange={(event) =>
                  setDraft({ ...draft, unit_price: event.target.value })
                }
              />
            </label>
            <p className="report-note">
              В самой записи цену по-прежнему можно поменять вручную.
            </p>
          </div>

          <div className="panel tools-panel">
            <PanelHeader icon={<Package size={18} />} title="Пакеты" />
            <div className="settings-grid">
              {sizedPackageTypes.map((type) => (
                <label key={type}>
                  {packageNames[type]}, тг
                  <input
                    disabled={loading}
                    inputMode="numeric"
                    type="text"
                    value={draft.packages[type]}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        packages: { ...draft.packages, [type]: event.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="report-note">
              Цена пакета добавляется к итоговой цене записи.
            </p>
          </div>
        </section>

        <div className="settings-actions">
          <button className="primary-button" disabled={loading || saving} type="submit">
            {saving ? <Loader2 className="spin" size={18} /> : <Save size={18} />}
            Сохранить
          </button>
        </div>
      </form>

      {(error || notice) && (
        <div className={error ? "alert" : "notice"}>{error || notice}</div>
      )}
    </main>
  );
}
