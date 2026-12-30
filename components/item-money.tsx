"use client";

import { unstable_rethrow } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { deletePayment, savePayment, type PaymentState } from "@/app/[locale]/(app)/items/actions";
import { priceHistory, type Money } from "@/lib/items/money";
import { Select } from "./item-select";
import { button, dateField, field, primary } from "./item-styles";
import { useOnline } from "./offline";

type Props = { locale: string; itemId: string; cost: number | null; money: Money; today: string };

/** Each change of price, and what the user says was paid for a due date. */
export function ItemMoney({ locale, itemId, cost, money, today }: Props) {
  const t = useTranslations("items");
  const format = useFormatter();
  const online = useOnline();
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLDetailsElement>(null);

  const [result, run, busy] = useActionState(async (_: PaymentState | null, data: FormData | string): Promise<PaymentState> => {
    try {
      return await (typeof data === "string" ? deletePayment(locale, data) : savePayment(locale, itemId, data));
    } catch (error) {
      unstable_rethrow(error); // the sign-in redirect
      return { problem: "failed" };
    }
  }, null);

  useEffect(() => {
    if (!result || result.problem) return;
    form.current?.reset();
    box.current?.removeAttribute("open");
  }, [result]);

  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const amount = (value: number, currency: string) => format.number(value, { style: "currency", currency });
  const prices = priceHistory(money.prices);
  const due = new Map(money.dates.map((each) => [each.id, each.due_date]));
  const paid = [...money.payments].sort((a, b) => b.paid_on.localeCompare(a.paid_on));
  const wrong = !busy && result?.problem;

  return (
    <div>
      <h2 className="text-h2">{t("money.title")}</h2>
      {prices.length > 1 && (
        <ol aria-label={t("money.prices")}>
          {prices.map((each) => (
            <li key={each.id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border py-2">
              <span>{day(each.changed_on)}</span>
              <span className="tabular-nums">
                {each.cost === null ? t("history.noCost") : amount(each.cost, each.currency)}
                {each.percent !== null && ` (${format.number(each.percent / 100, { style: "percent", signDisplay: "exceptZero" })})`}
              </span>
            </li>
          ))}
        </ol>
      )}
      {paid.length > 0 && (
        <ul aria-label={t("money.payments")}>
          {paid.map((each) => (
            <li key={each.occurrence_id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border py-2">
              <span>
                {t("money.row", { amount: amount(each.amount, each.currency), paid: day(each.paid_on), due: day(due.get(each.occurrence_id) ?? each.paid_on) })}
              </span>
              <button type="button" disabled={busy || !online} className={button} onClick={() => startTransition(() => run(each.occurrence_id))}>
                {t("money.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {money.dates.length > 0 && (
        <details ref={box} className="mt-2">
          <summary className={`${button} cursor-pointer list-none`}>{t("money.record")}</summary>
          <form
            ref={form}
            noValidate
            className="mt-3 flex flex-col gap-3"
            // Not `action`: React would reset the form, losing what was typed after a refusal.
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              startTransition(() => run(data));
            }}
          >
            <Select label={t("money.for")} name="occurrence" defaultValue={money.dates[0].id}>
              {money.dates.map((each) => (
                <option key={each.id} value={each.id}>{day(each.due_date)}</option>
              ))}
            </Select>
            <label className="flex flex-col gap-1">
              {t("money.amount")}
              <input name="amount" inputMode="decimal" autoComplete="off" defaultValue={cost ?? ""} aria-invalid={wrong === "amount" || undefined} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              {t("money.paidOn")}
              <input type="date" name="paid_on" min="1900-01-01" max={today} defaultValue={today} aria-invalid={wrong === "date" || undefined} className={dateField} />
            </label>
            <button type="submit" disabled={busy || !online} className={`${primary} self-start`}>
              {busy ? t("saving") : t("money.save")}
            </button>
          </form>
        </details>
      )}
      <p role="alert" className="mt-2 font-semibold text-warning empty:hidden">
        {wrong && (wrong === "amount" ? t("money.wrongAmount") : wrong === "date" ? t("money.wrongDate") : t(`errors.${wrong as "failed"}`))}
      </p>
    </div>
  );
}
