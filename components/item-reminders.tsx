"use client";

import { unstable_rethrow } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { changeReminder, type ReminderState } from "@/app/[locale]/(app)/items/actions";
import type { Item, SavedReminder } from "@/lib/items/store";
import { button, dateField, field, primary } from "./item-styles";

type Props = {
  locale: string;
  item: Item;
  reminders: SavedReminder[];
  /** Today in the user's timezone. */
  today: string;
};

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** The reminders of the open date, with Snooze and Move. The due date never changes here. */
export function ItemReminders({ locale, item, reminders, today }: Props) {
  const t = useTranslations("items");
  const format = useFormatter();
  // "snooze", or the reminder being moved.
  const [open, setOpen] = useState<"snooze" | SavedReminder | null>(null);
  const [choice, setChoice] = useState("1");
  const [date, setDate] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, run, busy] = useActionState(async (_: ReminderState | null, data: FormData): Promise<ReminderState> => {
    try {
      return await changeReminder(locale, item.id, data);
    } catch (error) {
      unstable_rethrow(error); // the sign-in redirect
      return { problem: "failed" };
    }
  }, null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  useEffect(() => {
    if (result && !result.problem) dialog.current?.close();
  }, [result]);

  const show = (value: "snooze" | SavedReminder) => {
    setChoice("1");
    setDate(value === "snooze" ? "" : value.remind_on);
    setOpen(value);
  };
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const chosen = open === "snooze" && choice !== "date" ? addDays(today, Number(choice)) : date;
  const late = !item.auto_renew && item.status !== "overdue" && chosen > item.due_date;
  const moved = open !== "snooze" ? open : null;
  const radio = "flex min-h-11 items-center gap-3";
  const problem = !busy && result?.problem;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h2">{t("reminders")}</h2>
        <button type="button" className={button} onClick={() => show("snooze")}>{t("snooze.action")}</button>
      </div>
      {reminders.length === 0 && <p className="text-muted">{t("noReminders")}</p>}
      <ul>
        {reminders.map((reminder) => (
          <li key={reminder.id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border py-1">
            <span className="flex items-center gap-3">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
              {day(reminder.remind_on)}, {reminder.remind_at.slice(0, 5)}
              {reminder.source === "snooze" && <span className="text-muted">{t("snooze.tag")}</span>}
            </span>
            {reminder.status !== "stopped" && (
              <button type="button" className={button} onClick={() => show(reminder)} aria-label={t("move.label", { date: day(reminder.remind_on) })}>
                {t("move.action")}
              </button>
            )}
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        aria-labelledby="reminder-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
        onClose={() => setOpen(null)}
      >
        {open && (
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              startTransition(() => run(data));
            }}
          >
            <h2 id="reminder-title" className="text-h2 wrap-anywhere">
              {t(moved ? "move.title" : "snooze.title", { name: item.name })}
            </h2>
            <input type="hidden" name="reminder" value={moved?.id ?? ""} />
            {!moved && (
              <fieldset>
                <legend className="sr-only">{t("snooze.when")}</legend>
                {(["1", "3", "7", "date"] as const).map((value) => (
                  <label key={value} className={radio}>
                    <input type="radio" name="when" value={value} checked={choice === value} onChange={() => setChoice(value)} className="size-5 accent-accent" />
                    {t(`snooze.options.${value}`)}
                  </label>
                ))}
              </fieldset>
            )}
            {(moved || choice === "date") && (
              <label className="flex flex-col gap-1">
                {t("snooze.date")}
                <input type="date" name="date" min={today} max="2199-12-31" value={date} onChange={(event) => setDate(event.target.value)} aria-invalid={Boolean(result?.problem) || undefined} className={dateField} />
              </label>
            )}
            {(moved || choice === "date") && (
              <label className="flex flex-col gap-1">
                {t("optional", { label: t("snooze.time") })}
                <input type="time" name="time" defaultValue={moved?.remind_at.slice(0, 5)} className={field} />
              </label>
            )}
            {!moved && choice !== "date" && <input type="hidden" name="date" value={chosen} />}
            {moved?.source === "rule" && !late && (
              <fieldset>
                <legend className="sr-only">{t("move.scope")}</legend>
                <label className={radio}>
                  <input type="radio" name="scope" value="one" defaultChecked className="size-5 accent-accent" />
                  {t("move.one")}
                </label>
                <label className={radio}>
                  <input type="radio" name="scope" value="all" className="size-5 accent-accent" />
                  {t("move.all")}
                </label>
              </fieldset>
            )}
            {late && <p className="text-warning">{t("snooze.afterDue", { date: day(item.due_date) })}</p>}
            <p role="alert" className="font-semibold text-warning empty:hidden">
              {problem && t(`errors.${problem}`)}
            </p>
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <button type="button" className={button} onClick={() => dialog.current?.close()}>{t("dialogBack")}</button>
              <button type="submit" disabled={busy} className={primary}>{busy ? t("saving") : t("save")}</button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
