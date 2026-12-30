"use client";

import { unstable_rethrow } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { recordOutcome, type OutcomeState } from "@/app/[locale]/(app)/items/actions";
import type { Item, Outcome } from "@/lib/items/store";
import { button, dateField, field, primary } from "./item-styles";
import { useOnline } from "./offline";

const dialogStyle = "m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50";

function useOutcome(locale: string, id: string) {
  return useActionState(
    async (_: OutcomeState | null, [outcome, version, data]: [Outcome, number, FormData?]): Promise<OutcomeState> => {
      try {
        return await recordOutcome(locale, id, version, outcome, data);
      } catch (error) {
        unstable_rethrow(error); // the sign-in redirect
        return { outcome, problem: "failed" };
      }
    },
    null,
  );
}

type Props = {
  locale: string;
  item: Item;
  /** The next date the database suggests for a repeating item. */
  suggested: string | null;
  /** How many reminders are still to be sent for the open date. */
  pending: number;
  /** Today for the user. The item's panel gives it, and also offers pause, resume and the like. */
  today?: string;
};

/** The actions that move an item on, pause it, cancel it or reopen it, and the Undo bar. */
export function ItemOutcomes({ locale, item, suggested, pending, today }: Props) {
  const t = useTranslations("items");
  const format = useFormatter();
  const [result, run, busy] = useOutcome(locale, item.id);
  const online = useOnline();
  const [open, setOpen] = useState<"renewed" | "cancelled" | "no_action" | "resume" | "reactivate" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  // Kept open after a refusal, so what was typed stays.
  useEffect(() => {
    if (result && !result.problem) dialog.current?.close();
  }, [result]);

  const main = item.auto_renew ? "keep" : item.due_type === "renewal" ? "renewed" : item.due_type === "billing" ? "paid" : "replaced";
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "long", timeZone: "UTC" });
  const cancelling = Boolean(item.cancel_requested_at);
  const cancelLabel = t(cancelling ? "states.confirmCancel" : "outcomes.cancelled");
  const reopening = open === "resume" || open === "reactivate";
  const title =
    open === "renewed"
      ? t(`outcomes.${main}`)
      : open === "cancelled"
        ? cancelLabel
        : reopening
          ? t(`states.${open}`)
          : open && t(`outcomes.${open}`);
  const direct = (outcome: Outcome) => (
    <button type="button" disabled={busy || !online} className={button} onClick={() => startTransition(() => run([outcome, item.version]))}>
      {t(`states.${outcome as "pause" | "pending" | "withdraw"}`)}
    </button>
  );
  const dayAfter = new Date(Date.parse(item.due_date) + 86_400_000).toISOString().slice(0, 10);
  const problem = !busy && result?.problem;

  return (
    <>
      {item.state === "active" && (
        <div className="flex flex-wrap items-start gap-2">
          <button type="button" className={primary} onClick={() => setOpen("renewed")}>
            {t(`outcomes.${main}`)}
          </button>
          {item.auto_renew || cancelling ? (
            <button type="button" className={button} onClick={() => setOpen("cancelled")}>
              {cancelLabel}
            </button>
          ) : (
            <details className="group">
              <summary className={`${button} cursor-pointer list-none`}>{t("outcomes.more")}</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={button} onClick={() => setOpen("cancelled")}>
                  {t("outcomes.cancelled")}
                </button>
                <button type="button" className={button} onClick={() => setOpen("no_action")}>
                  {t("outcomes.no_action")}
                </button>
              </div>
            </details>
          )}
          {today && !cancelling && (
            <>
              {direct("pause")}
              {direct("pending")}
            </>
          )}
          {today && cancelling && direct("withdraw")}
        </div>
      )}
      {today && item.state === "paused" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={() => setOpen("resume")}>{t("states.resume")}</button>
          <button type="button" className={button} onClick={() => setOpen("cancelled")}>{cancelLabel}</button>
        </div>
      )}
      {today && item.state === "ended" && (
        <button type="button" className={`${button} self-start`} onClick={() => setOpen("reactivate")}>{t("states.reactivate")}</button>
      )}

      <dialog ref={dialog} aria-labelledby="outcome-title" className={dialogStyle} onClose={() => setOpen(null)}>
        {open && (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              startTransition(() => run([open, item.version, data]));
            }}
          >
            <h2 id="outcome-title" className="text-h2 wrap-anywhere">
              {title}: {item.name}
            </h2>
            {open === "renewed" && (
              <div className="mt-3 flex flex-col gap-3">
                <label className="flex flex-col gap-1">
                  {t("outcomes.nextDate")}
                  <input type="date" name="next_date" min={dayAfter} max="2199-12-31" defaultValue={suggested ?? ""} aria-invalid={result?.problem === "nextDate" || undefined} className={dateField} />
                </label>
                <label className="flex flex-col gap-1">
                  {t("optional", { label: t("outcomes.newCost", { currency: item.currency }) })}
                  <input name="cost" inputMode="decimal" autoComplete="off" aria-invalid={result?.problem === "cost" || undefined} className={field} />
                </label>
                {!item.recurrence_unit && <p className="text-muted">{t("outcomes.endInstead")}</p>}
              </div>
            )}
            {reopening && (
              <div className="mt-3 flex flex-col gap-3">
                <p>{t(`states.${open}Body`)}</p>
                <label className="flex flex-col gap-1">
                  {t("outcomes.nextDate")}
                  <input type="date" name="next_date" max="2199-12-31" defaultValue={today && item.due_date >= today && open === "resume" ? item.due_date : ""} aria-invalid={result?.problem === "nextDate" || undefined} className={dateField} />
                </label>
              </div>
            )}
            {open === "cancelled" && <p className="mt-2">{t("outcomes.cancelledBody")}</p>}
            {open === "no_action" && (
              <p className="mt-2">
                {t("outcomes.skipBody", { date: date(item.due_date), count: pending })}{" "}
                {suggested ? t("outcomes.returns", { date: date(suggested) }) : t("outcomes.ends")}
              </p>
            )}
            <p role="alert" className="mt-2 font-semibold text-warning empty:hidden">
              {problem && (problem === "nextDate" ? t(reopening ? "errors.due_date" : "outcomes.chooseLater") : problem === "cost" ? t("errors.cost") : t(`errors.${problem}`))}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={button} onClick={() => dialog.current?.close()}>
                {t("dialogBack")}
              </button>
              <button type="submit" disabled={busy || !online} className={primary}>
                {busy ? t("saving") : t("outcomes.confirm")}
              </button>
            </div>
          </form>
        )}
      </dialog>

      {result?.version !== undefined && (result.outcome === "renewed" || result.outcome === "cancelled" || result.outcome === "no_action") && (
        <UndoBar key={result.version} message={t(`outcomes.done.${result.outcome}`)} busy={busy || !online} undo={() => startTransition(() => run(["correct", result.version!]))} />
      )}
      {!open && problem && ["correct", "pause", "pending", "withdraw"].includes(result!.outcome) && (
        <p role="alert" className="font-semibold text-warning">
          {t(`errors.${problem as "failed"}`)}
        </p>
      )}
    </>
  );
}

/** Ten seconds, not counted while the bar is focused or under the pointer. */
function UndoBar({ message, busy, undo }: { message: string; busy: boolean; undo: () => void }) {
  const t = useTranslations("items");
  const [shown, setShown] = useState(true);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => setShown(false), 10_000);
    return () => clearTimeout(timer);
  }, [held]);

  if (!shown) return null;
  return (
    <div
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="fixed inset-x-3 bottom-18 z-20 mx-auto flex max-w-115 items-center justify-between gap-3 rounded-lg border border-border bg-surface py-2 pr-2 pl-4 shadow-lg min-[701px]:bottom-4"
    >
      {message}
      <button type="button" disabled={busy} className={button} onClick={undo}>
        {t("outcomes.undo")}
      </button>
    </div>
  );
}

/** "Correct this" on the latest outcome in the history. */
export function CorrectButton({ locale, id, version }: { locale: string; id: string; version: number }) {
  const t = useTranslations("items");
  const [result, run, busy] = useOutcome(locale, id);
  const online = useOnline();
  return (
    <>
      <button type="button" disabled={busy || !online} className={button} onClick={() => startTransition(() => run(["correct", version]))}>
        {t("outcomes.correct")}
      </button>
      <span role="alert" className="font-semibold text-warning empty:hidden">
        {!busy && result?.problem && t(`errors.${result.problem as "failed"}`)}
      </span>
    </>
  );
}
