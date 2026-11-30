import { defaultPricing } from "../settings/pricing";

export type PaymentType = "kaspiQR" | "card" | "cash";
export type PaymentFilter = PaymentType | "all";
export type PaymentDraft = Record<PaymentType, string>;
export type PackageType = "none" | "large" | "medium" | "small";

export type RecordPayment = {
  amount: number;
  payment_type: PaymentType;
};

export type CreateRecordDraft = {
  clientCode: string;
  trackNumbers: string;
  weight: string;
  price: string;
  packageType: PackageType;
  payments: PaymentDraft;
};

export type UpdateRecordDraft = Omit<CreateRecordDraft, "packageType"> & {
  id: string;
  packageType: PackageType | "";
  original?: RecordEntity;
};

export type RecordEntity = {
  id: string;
  client_code: number;
  track_numbers: string[];
  weight: number;
  price: number;
  package_type: PackageType;
  payment_type: PaymentType;
  payments: RecordPayment[];
  created_at: string;
  updated_at: string;
};

export type ListMeta = {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
};

export type ListRecordsResponse = {
  items?: RecordEntity[];
  meta?: ListMeta;
};

export type DailyTrackNumbersResponse = {
  date: string;
  track_numbers: string[];
};

export type CreateRecordPayload = {
  confirm_track_reassignment?: boolean;
  client_code: number;
  track_numbers: string[];
  weight: number;
  price: number;
  package_type: PackageType;
  payment_type?: PaymentType;
  payments: RecordPayment[];
};

export type UpdateRecordPayload = Partial<CreateRecordPayload> & {
  expected_updated_at: string;
};

export const paymentTypeLabels: Record<PaymentType, string> = {
  kaspiQR: "Kaspi QR",
  card: "Карта",
  cash: "Наличные",
};

export const paymentTypes = Object.entries(paymentTypeLabels).map(
  ([value, label]) => ({
    value: value as PaymentType,
    label,
  }),
);

/** Package prices come from the CRM settings (Настройки). */
export { packageNames as packageTypeLabels } from "../settings/pricing";

export type PackagePrices = Record<PackageType, number>;
export type PackageOption = { value: PackageType; label: string };

export const initialPaymentDraft: PaymentDraft = {
  kaspiQR: "",
  card: "",
  cash: "",
};

export const initialRecordDraft: CreateRecordDraft = {
  clientCode: "",
  trackNumbers: "",
  weight: "",
  price: String(defaultPricing.unit_price),
  packageType: "none",
  payments: initialPaymentDraft,
};

export const initialUpdateRecordDraft: UpdateRecordDraft = {
  id: "",
  clientCode: "",
  trackNumbers: "",
  weight: "",
  price: "",
  packageType: "",
  payments: initialPaymentDraft,
};
