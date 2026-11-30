import {
  Banknote,
  ChartNoAxesCombined,
  PackagePlus,
  ReceiptText,
  Search,
  Settings,
  UserPlus,
  Users,
  Wallet,
  LucideIcon,
} from "lucide-react";

export type WorkspaceModuleKey =
  | "operations"
  | "records"
  | "clients"
  | "expenses"
  | "cash"
  | "reports"
  | "search"
  | "base"
  | "settings";

export type WorkspaceModule = {
  key: WorkspaceModuleKey;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const workspaceModules: WorkspaceModule[] = [
  {
    key: "operations",
    label: "Операции",
    description: "Массовые действия",
    icon: PackagePlus,
  },
  {
    key: "records",
    label: "Записи",
    description: "Создание записей",
    icon: ReceiptText,
  },
  {
    key: "clients",
    label: "Клиенты",
    description: "Код, телефон, карточка",
    icon: Users,
  },
  {
    key: "expenses",
    label: "Расходы",
    description: "Списания и траты",
    icon: Wallet,
  },
  {
    key: "cash",
    label: "Касса",
    description: "Баланс и операции",
    icon: Banknote,
  },
  {
    key: "reports",
    label: "Отчёты",
    description: "Продажи за период",
    icon: ChartNoAxesCombined,
  },
  {
    key: "search",
    label: "Поиск",
    description: "Трек-номер и выборка",
    icon: Search,
  },
  {
    key: "base",
    label: "Старая база",
    description: "Перенос клиентов",
    icon: UserPlus,
  },
  {
    key: "settings",
    label: "Настройки",
    description: "Цена за кг и пакеты",
    icon: Settings,
  },
];

export function isWorkspaceModule(value: string): value is WorkspaceModuleKey {
  return workspaceModules.some((module) => module.key === value);
}
