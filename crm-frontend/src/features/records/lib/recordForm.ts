import { useRef } from "react";
import type { KeyboardEventHandler, RefCallback } from "react";
import { parseDecimalInput } from "../../../shared/utils/number";

export function calculateTotalPrice(
  weightValue: string,
  unitPriceValue: string,
  packagePrice = 0,
): number | null {
  if (!weightValue.trim() || !unitPriceValue.trim()) {
    return null;
  }

  const weight = parseDecimalInput(weightValue);
  const unitPrice = parseDecimalInput(unitPriceValue);
  if (
    !Number.isFinite(weight) ||
    weight <= 0 ||
    !Number.isFinite(unitPrice) ||
    unitPrice <= 0 ||
    !Number.isFinite(packagePrice) ||
    packagePrice < 0
  ) {
    return null;
  }

  return roundMoney(weight * unitPrice + packagePrice);
}

/** Issuance totals and payments are whole tenge: 2945.5 -> 2946. Rounding to
 * cents first keeps float noise (322.4999999) from rounding the wrong way. */
export function roundMoney(value: number): number {
  return Math.round(Math.round(value * 100) / 100);
}

export function formatRecordPrice(value: number | null): string {
  if (value === null) {
    return "—";
  }

  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
}

type EnterNavigationProps<TElement extends HTMLElement> = {
  ref: RefCallback<TElement>;
  onKeyDown: KeyboardEventHandler<TElement>;
};

export function useEnterNavigation() {
  const fieldsRef = useRef<Array<HTMLElement | null>>([]);

  return function bindEnterNavigation<TElement extends HTMLElement>(
    index: number,
  ): EnterNavigationProps<TElement> {
    return {
      ref: (element) => {
        fieldsRef.current[index] = element;
      },
      onKeyDown: (event) => {
        if (
          event.currentTarget instanceof HTMLTextAreaElement ||
          (event.key !== "Enter" && event.code !== "NumpadEnter") ||
          event.nativeEvent.isComposing ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        ) {
          return;
        }

        const direction = event.shiftKey ? -1 : 1;
        const nextField = fieldsRef.current[index + direction];
        if (!nextField || nextField.hasAttribute("disabled")) {
          return;
        }

        event.preventDefault();
        nextField.focus();

        if (nextField instanceof HTMLInputElement) {
          nextField.select();
        }
      },
    };
  };
}

export function totalPriceToUnitPrice(
  totalPrice: number,
  weight: number,
  packagePrice = 0,
): string {
  if (
    !Number.isFinite(weight) ||
    weight <= 0 ||
    !Number.isFinite(packagePrice) ||
    packagePrice < 0 ||
    totalPrice <= packagePrice
  ) {
    return String(totalPrice);
  }

  const exact = (totalPrice - packagePrice) / weight;
  // Totals are rounded, so prefer the round price that gives the same total.
  for (const step of [50, 1]) {
    const candidate = Math.round(exact / step) * step;
    if (
      candidate > 0 &&
      roundMoney(weight * candidate + packagePrice) === totalPrice
    ) {
      return String(candidate);
    }
  }

  return String(Number(exact.toFixed(6)));
}
