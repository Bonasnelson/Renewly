"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { deleteReminderSet, saveReminderSet } from "@/app/[locale]/(app)/settings/actions";
import type { NamedSet } from "@/lib/items/items";
import type { SetProblem } from "@/lib/items/store";
import { button, field, tile } from "./item-styles";
import { useOnline } from "./offline";

const summary = "flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 wrap-anywhere";

/** The named reminder sets, in Settings. Null when they could not be read. */
export function ReminderSets({ sets }: { sets: NamedSet[] | null }) {
  const t = useTranslations("settings.sets");
  const rules = useTranslations("settings.rules");
  const custom = useTranslations("settings.custom");
  const locale = useLocale();

  return (
    <section className={`${tile} flex max-w-160 flex-col gap-2`}>
      <h2 className="text-h2">{t("title")}</h2>
      {!sets ? (
        <p role="alert">{t("loadFailed")}</p>
      ) : (
        <>
          <p className="text-muted">{t("intro")}</p>
          {sets.map((set) => (
            <details key={set.id}>
              <summary className={summary}>
                <span className="font-semibold">{set.name}</span>
                <span className="text-muted">{t("days", { days: set.days.join(", ") })}{set.time && `, ${set.time}`}</span>
              </summary>
              <SetForm set={set} />
            </details>
          ))}
          {sets.length < 10 ? (
            <details>
              <summary className={`${summary} font-semibold`}>{t("add")}</summary>
              <SetForm />
            </details>
          ) : (
            <p>{t("full")}</p>
          )}
        </>
      )}
      <Link href={`/${locale}/settings/rules`} className={`${button} self-start`}>{rules("link")}</Link>
      <Link href={`/${locale}/settings/categories`} className={`${button} self-start`}>{custom("link")}</Link>
    </section>
  );
}

function SetForm({ set }: { set?: NamedSet }) {
  const t = useTranslations("settings.sets");
  // Made once for a new set, so a second press saves one set.
  const id = useRef(set?.id);
  const [problem, setProblem] = useState<SetProblem | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, startTransition] = useTransition();
  const online = useOnline();

  const run = (call: () => Promise<SetProblem | null>, after?: () => void) =>
    startTransition(async () => {
      setSaved(false);
      const result = await call().catch(() => "failed" as const);
      setProblem(result);
      if (!result) after?.();
    });

  return (
    <form
      noValidate
      className="flex flex-col gap-3 py-2"
      // Not `action`: React would reset the form, losing what was typed after a refusal.
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        run(
          () => saveReminderSet((id.current ??= crypto.randomUUID()), data),
          () => {
            setSaved(true);
            if (!set) {
              form.reset();
              id.current = undefined;
            }
          },
        );
      }}
    >
      <label className="flex flex-col gap-1">
        {t("name")}
        <input name="name" maxLength={40} autoComplete="off" defaultValue={set?.name} aria-invalid={problem === "name" || problem === "taken" || undefined} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        {t("daysBefore")}
        <input name="days" autoComplete="off" defaultValue={set?.days.join(", ")} aria-invalid={problem === "days" || undefined} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        {t("time")}
        <input name="time" type="time" defaultValue={set?.time ?? ""} className={field} />
      </label>
      <p role="alert" className="font-semibold text-warning empty:hidden">{!busy && problem && t(`errors.${problem}`)}</p>
      <p role="status" className="empty:hidden">{!busy && saved && t("saved")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !online} className={button}>{t("save")}</button>
        {set && (
          <button type="button" disabled={busy || !online} className={`${button} border-warning text-warning`} onClick={() => run(() => deleteReminderSet(set.id))}>
            {t("delete")}
          </button>
        )}
      </div>
    </form>
  );
}
