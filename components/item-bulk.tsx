"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { bulkChange, type BulkState } from "@/app/[locale]/(app)/items/bulk-actions";
import { bulkActions, type BulkAction } from "@/lib/items/bulk";
import { categories, type NamedSet } from "@/lib/items/items";
import { button, field, primary } from "./item-styles";
import { Select } from "./item-select";
import { useOnline } from "./offline";

type Row = { id: string; version: number; name: string; link: ReactNode };

const box = "size-5 accent-accent";

/** The rows with a tick box each, and the bar that changes the ticked ones together. */
export function BulkList({ locale, rows, sets }: { locale: string; rows: Row[]; sets: NamedSet[] }) {
  const t = useTranslations("bulk");
  const categoryNames = useTranslations("items.categories");
  const online = useOnline();
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set<string>());
  const [action, setAction] = useState<BulkAction>("category");
  const [set, setSet] = useState<NamedSet>();
  const [days, setDays] = useState("");
  const [state, setState] = useState<BulkState>();
  const [busy, startTransition] = useTransition();
  // A row that has gone is no longer counted or sent.
  const chosen = rows.filter((row) => picked.has(row.id));
  const count = chosen.length;
  const asks = action === "delete" || action === "archive";

  const pick = (ids: string[], on: boolean) => {
    setState(undefined);
    setPicked((before) => {
      const after = new Set(before);
      for (const id of ids) {
        if (on) after.add(id);
        else after.delete(id);
      }
      return after;
    });
  };

  const send = () => {
    const data = new FormData(form.current!);
    for (const row of chosen) data.append("item", `${row.id}:${row.version}`);
    setState(undefined);
    startTransition(async () => {
      try {
        const result = await bulkChange(locale, data);
        setState(result);
        if ("changed" in result) setPicked(new Set<string>());
      } catch (error) {
        unstable_rethrow(error); // redirects
        setState({ problem: "failed" });
      }
    });
  };

  // Not a form action: that would clear the fields after a refusal.
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !online || !count) return;
    if (asks) dialog.current?.showModal();
    else send();
  };

  return (
    <form ref={form} onSubmit={submit}>
      {rows.length > 0 && (
        <label className="mt-2 flex min-h-11 items-center gap-2">
          <span className="flex size-11 items-center justify-center">
            <input type="checkbox" checked={count === rows.length} onChange={(event) => pick(rows.map((row) => row.id), event.target.checked)} className={box} />
          </span>
          {t("selectAll")}
        </label>
      )}
      <ul>
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2 border-t border-border">
            <label className="flex size-11 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                checked={picked.has(row.id)}
                onChange={(event) => pick([row.id], event.target.checked)}
                aria-label={t("select", { name: row.name })}
                className={box}
              />
            </label>
            {row.link}
          </li>
        ))}
      </ul>

      {/* Above the bottom menu on a phone. */}
      <div className={count || state ? "sticky bottom-18 z-10 mt-3 flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 shadow-lg min-[701px]:bottom-4" : undefined}>
        <p role="status" className="empty:hidden">{!busy && state && "changed" in state && t("done", { count: state.changed })}</p>
        <p role="alert" className="font-semibold text-warning empty:hidden">
          {!busy && state && "problem" in state && `${t("nothing")} ${t(`errors.${state.problem}`)}`}
        </p>
        {count > 0 && (
          <>
            <p className="font-semibold">{t("selected", { count })}</p>
            <div className="flex flex-wrap items-end gap-2">
              <Select label={t("action")} value={action} onChange={(event) => (setState(undefined), setAction(event.target.value as BulkAction))} name="action">
                {bulkActions.map((value) => (
                  <option key={value} value={value}>{t(`actions.${value}`)}</option>
                ))}
              </Select>
              {action === "category" && (
                <Select label={t("category")} name="category">
                  {categories.map((value) => (
                    <option key={value} value={value}>{categoryNames(value)}</option>
                  ))}
                </Select>
              )}
              {action === "move_dates" && (
                <label className="flex w-40 flex-col gap-1">
                  {t("days")}
                  <input type="number" name="days" required min={-3650} max={3650} step={1} aria-describedby="bulk-hint" className={field} />
                </label>
              )}
              {action === "reminders" && (
                <>
                  {sets.length > 0 && (
                    <Select
                      label={t("set")}
                      value={set?.id ?? ""}
                      onChange={(event) => {
                        const next = sets.find((one) => one.id === event.target.value);
                        setSet(next);
                        if (next) setDays(next.days.join(", "));
                      }}
                    >
                      <option value="">{t("typed")}</option>
                      {sets.map((one) => (
                        <option key={one.id} value={one.id}>{one.name}</option>
                      ))}
                    </Select>
                  )}
                  <label className="flex w-48 flex-col gap-1">
                    {t("reminderDays")}
                    <input
                      name="reminder_days"
                      required
                      value={days}
                      onChange={(event) => (setSet(undefined), setDays(event.target.value))}
                      aria-describedby="bulk-hint"
                      className={field}
                    />
                  </label>
                  <input type="hidden" name="time" value={set?.time ?? ""} />
                </>
              )}
              <button type="submit" disabled={busy || !online} className={asks ? `${button} border-warning text-warning` : primary}>
                {t("apply")}
              </button>
            </div>
            {(action === "move_dates" || action === "reminders") && (
              <p id="bulk-hint" className="text-small text-muted">{t(action === "move_dates" ? "daysHint" : "reminderDaysHint")}</p>
            )}
          </>
        )}
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="bulk-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
      >
        {asks && (
          <>
            <h2 id="bulk-title" className="text-h2">{t(`${action}Title`, { count })}</h2>
            <p className="mt-2">{t(`${action}Body`)}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={button} onClick={() => dialog.current?.close()}>{t("keep")}</button>
              <button
                type="button"
                disabled={!online}
                className={`${button} border-warning text-warning`}
                onClick={() => {
                  dialog.current?.close();
                  send();
                }}
              >
                {t(`actions.${action}`)}
              </button>
            </div>
          </>
        )}
      </dialog>
    </form>
  );
}
