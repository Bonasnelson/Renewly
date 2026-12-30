"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { deleteRule, saveRule } from "@/app/[locale]/(app)/settings/rules/actions";
import { categories, dueTypes } from "@/lib/items/items";
import { suggestedRules, type Rule, type RuleProblem, type Run } from "@/lib/items/rules";
import { currencies } from "@/lib/settings/settings";
import { Select } from "./item-select";
import { button, field, primary, tile } from "./item-styles";
import { useOnline } from "./offline";

const section = `${tile} flex max-w-160 flex-col gap-3`;

type Props = { locale: string; rules: Rule[]; runs: Run[]; currency: string };

export function ReminderRules({ locale, rules, runs, currency }: Props) {
  const t = useTranslations("settings.rules");
  const items = useTranslations("items");
  const format = useFormatter();
  const online = useOnline();
  // Made once for a new rule, so a second press saves one rule.
  const id = useRef<string>(undefined);
  const [problem, setProblem] = useState<RuleProblem | null>(null);
  const [busy, startTransition] = useTransition();
  const off = busy || !online;
  const full = rules.length >= 20;

  const run = (call: () => Promise<RuleProblem | null>, after?: () => void) =>
    startTransition(async () => {
      const result = await call().catch(() => "failed" as const);
      setProblem(result);
      if (!result) after?.();
    });
  const add = (data: FormData, after?: () => void) =>
    run(
      () => saveRule((id.current ??= crypto.randomUUID()), data),
      () => {
        id.current = undefined;
        after?.();
      },
    );

  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const sentence = (rule: Omit<Rule, "id">) => {
    const which = [
      rule.category && items(`categories.${rule.category}`),
      rule.due_type && items(`types.${rule.due_type}`),
      rule.cost_over !== null && t("over", { amount: format.number(rule.cost_over, { style: "currency", currency: rule.currency! }) }),
    ].filter(Boolean);
    const when = t("when", { days: rule.days_before });
    return t("sentence", { which: which.join(" · ") || t("every"), when: rule.repeat_daily ? t("repeats", { when }) : when });
  };
  const plain = { due_type: null, cost_over: null, currency: null, repeat_daily: false };
  const offered = suggestedRules.filter(
    (one) => !rules.some((rule) => rule.category === one.category && rule.days_before === one.days_before),
  );

  return (
    <div className="flex flex-col gap-4">
      <section className={section}>
        <h2 className="text-h2">{t("yours")}</h2>
        {rules.length === 0 ? (
          <p className="text-muted">{t("none")}</p>
        ) : (
          <ul aria-label={t("yours")}>
            {rules.map((rule) => (
              <li key={rule.id} className="border-t border-border">
                <details>
                  <summary className="min-h-11 cursor-pointer py-2.5 wrap-anywhere">{sentence(rule)}</summary>
                  <p className="text-muted">{t("removeHint")}</p>
                  <button type="button" disabled={off} className={`${button} my-2 border-warning text-warning`} onClick={() => run(() => deleteRule(rule.id))}>
                    {t("remove")}
                  </button>
                </details>
              </li>
            ))}
          </ul>
        )}
        <p role="alert" className="font-semibold text-warning empty:hidden">{!busy && problem && t(`errors.${problem as "failed"}`)}</p>
      </section>

      {full ? (
        <p>{t("full")}</p>
      ) : (
        <section className={section}>
          <h2 className="text-h2">{t("add")}</h2>
          <p className="text-muted">{t("intro")}</p>
          <form
            noValidate
            className="flex flex-col gap-3"
            // Not `action`: React would reset the form, losing what was typed after a refusal.
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              add(new FormData(form), () => form.reset());
            }}
          >
            <Select label={items("category")} name="category" defaultValue="">
              <option value="">{t("anyCategory")}</option>
              {categories.map((value) => <option key={value} value={value}>{items(`categories.${value}`)}</option>)}
            </Select>
            <Select label={items("dueType")} name="due_type" defaultValue="">
              <option value="">{t("anyType")}</option>
              {dueTypes.map((value) => <option key={value} value={value}>{items(`types.${value}`)}</option>)}
            </Select>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                {t("costOver")}
                <input name="cost_over" inputMode="decimal" autoComplete="off" aria-invalid={problem === "cost" || undefined} className={field} />
              </label>
              <Select label={t("currency")} name="currency" defaultValue={currency}>
                {currencies.map((value) => <option key={value} value={value}>{value}</option>)}
              </Select>
            </div>
            <label className="flex flex-col gap-1">
              {t("daysBefore")}
              <input name="days_before" inputMode="numeric" autoComplete="off" defaultValue={30} aria-invalid={problem === "days" || undefined} className={field} />
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="repeat_daily" className="size-5 accent-accent" />
              {t("repeatDaily")}
            </label>
            <button type="submit" disabled={off} className={`${primary} self-start`}>{t("save")}</button>
          </form>
        </section>
      )}

      {!full && offered.length > 0 && (
        <section className={section}>
          <h2 className="text-h2">{t("suggested")}</h2>
          <div className="flex flex-col items-start gap-2">
            {offered.map((one) => (
              <button
                key={one.category}
                type="button"
                disabled={off}
                className={button}
                onClick={() => {
                  const data = new FormData();
                  data.set("category", one.category);
                  data.set("days_before", String(one.days_before));
                  add(data);
                }}
              >
                {t("addSuggested", { rule: sentence({ ...plain, ...one }) })}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className={section}>
        <h2 className="text-h2">{t("history")}</h2>
        {runs.length === 0 ? (
          <p className="text-muted">{t("noHistory")}</p>
        ) : (
          <ul aria-label={t("history")}>
            {runs.map((each) => (
              <li key={each.id} className="border-t border-border">
                <Link href={`/${locale}/items/${each.item_id}`} className="flex min-h-11 items-center py-1 wrap-anywhere hover:bg-background">
                  {t("ran", { day: day(each.run_on), name: each.name, due: day(each.due_date) })}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
