"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { deleteStep, saveStep, tickStep } from "@/app/[locale]/(app)/settings/rules/actions";
import type { Checklist, RuleProblem } from "@/lib/items/rules";
import { button, field } from "./item-styles";
import { useOnline } from "./offline";

/** Steps of an item, ticked off again for each due date. */
export function ItemChecklist({ itemId, list }: { itemId: string; list: Checklist }) {
  const t = useTranslations("items.checklist");
  const format = useFormatter();
  const online = useOnline();
  // Made once for a new step, so a second press saves one step.
  const id = useRef<string>(undefined);
  const [problem, setProblem] = useState<RuleProblem | null>(null);
  const [busy, startTransition] = useTransition();
  const off = busy || !online;

  const run = (call: () => Promise<RuleProblem | null>, after?: () => void) =>
    startTransition(async () => {
      const result = await call().catch(() => "failed" as const);
      setProblem(result);
      if (!result) after?.();
    });

  return (
    <div>
      <h2 className="text-h2">{t("title")}</h2>
      {list.occurrence && list.steps.length > 0 && (
        <p className="text-muted">{t("for", { date: format.dateTime(new Date(list.occurrence.due_date), { dateStyle: "medium", timeZone: "UTC" }) })}</p>
      )}
      <ul aria-label={t("title")}>
        {list.steps.map((step) => (
          <li key={step.id} className="flex items-center justify-between gap-2 border-t border-border py-1">
            <label className="flex min-h-11 items-center gap-3 wrap-anywhere">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-accent"
                checked={step.done}
                disabled={off || !list.occurrence}
                onChange={(event) => {
                  const done = event.target.checked;
                  run(() => tickStep(step.id, list.occurrence!.id, done));
                }}
              />
              {step.name}
            </label>
            <button type="button" disabled={off} className={button} aria-label={t("removeNamed", { name: step.name })} onClick={() => run(() => deleteStep(step.id))}>
              {t("remove")}
            </button>
          </li>
        ))}
      </ul>
      {list.steps.length < 20 && (
        <form
          noValidate
          className="mt-2 flex flex-wrap items-end gap-2"
          // Not `action`: React would reset the form, losing what was typed after a refusal.
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            run(
              () => saveStep((id.current ??= crypto.randomUUID()), itemId, data),
              () => {
                form.reset();
                id.current = undefined;
              },
            );
          }}
        >
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            {t("new")}
            <input name="name" maxLength={120} autoComplete="off" aria-invalid={problem === "name" || undefined} className={field} />
          </label>
          <button type="submit" disabled={off} className={button}>{t("add")}</button>
        </form>
      )}
      <p role="alert" className="mt-2 font-semibold text-warning empty:hidden">{!busy && problem && t(`errors.${problem as "failed"}`)}</p>
    </div>
  );
}
