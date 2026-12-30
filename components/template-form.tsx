"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { addTemplate, type TemplateAnswer } from "@/app/[locale]/(app)/items/actions";
import { templates, type LifeEvent } from "@/lib/items/templates";
import { dateField, primary, tile } from "./item-styles";

/** One life event: tick rows, date them, add them together. */
export function TemplateForm({ locale, event, today }: { locale: string; event: LifeEvent; today: string }) {
  const t = useTranslations("items.templates");
  const importing = useTranslations("import");
  const [answer, setAnswer] = useState<TemplateAnswer | null>(null);
  const [busy, start] = useTransition();
  // Kept for the life of the form, so that a second press adds nothing.
  const ids = useRef<Record<string, string>>({});
  const result = useRef<HTMLHeadingElement>(null);

  // The answer is announced by moving to it.
  useEffect(() => result.current?.focus(), [answer]);

  if (answer && "saved" in answer) {
    return (
      <section className={`${tile} flex flex-col items-start gap-3`}>
        <h2 ref={result} tabIndex={-1} role="status" className="text-h2">{importing("saved", { count: answer.saved })}</h2>
        <Link href={`/${locale}/items`} className={primary}>{importing("seeItems")}</Link>
      </section>
    );
  }

  const wrong = answer?.error === "date" ? answer.keys : [];

  return (
    <form
      noValidate
      className={tile}
      aria-labelledby={`${event}-title`}
      onSubmit={(submit) => {
        // Not a form action: that would empty the fields when something is wrong.
        submit.preventDefault();
        const data = new FormData(submit.currentTarget);
        for (const { key } of templates[event]) data.set(`id_${key}`, (ids.current[key] ??= crypto.randomUUID()));
        setAnswer(null);
        start(async () => {
          try {
            setAnswer(await addTemplate(locale, event, data));
          } catch (error) {
            unstable_rethrow(error); // redirects
            setAnswer({ error: "failed" });
          }
        });
      }}
    >
      <h2 id={`${event}-title`} className="mb-2 text-h2">{t(`events.${event}`)}</h2>
      <ul>
        {templates[event].map((row) => {
          const name = t(`names.${row.key}`);
          const bad = wrong.includes(row.key);
          return (
            <li key={row.key} className="border-t border-border py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <label className="flex min-h-11 min-w-0 flex-1 basis-48 items-center gap-2">
                  <input type="checkbox" name="pick" value={row.key} disabled={busy} className="size-5 shrink-0 accent-accent" />
                  <span>
                    {name}
                    <span className="block text-small text-muted">{t(`rhythm.${"repeat" in row ? row.repeat : "once"}`)}</span>
                  </span>
                </label>
                <div className="w-full min-[701px]:w-48">
                  <input
                    type="date"
                    name={`date_${row.key}`}
                    min={today}
                    max="2199-12-31"
                    aria-label={t("date", { name })}
                    aria-invalid={bad || undefined}
                    aria-describedby={bad ? `${row.key}-error` : undefined}
                    disabled={busy}
                    className={dateField}
                    onChange={(change) => {
                      // A date typed for a row means the row is wanted.
                      const tick = change.currentTarget.closest("li")!.querySelector<HTMLInputElement>("[name=pick]")!;
                      if (change.currentTarget.value) tick.checked = true;
                    }}
                  />
                </div>
              </div>
              {bad && <p id={`${row.key}-error`} className="mt-1 text-small text-warning">{t("wrongDate")}</p>}
            </li>
          );
        })}
      </ul>
      {answer && "error" in answer && (
        <p role="alert" className="mt-2 text-warning">
          {answer.error === "none" ? t("none") : answer.error === "date" ? t("wrongDate") : importing(`errors.${answer.error}`)}
        </p>
      )}
      <button type="submit" disabled={busy} className={`${primary} mt-3`}>
        {busy ? t("adding") : t("add")}
      </button>
    </form>
  );
}
