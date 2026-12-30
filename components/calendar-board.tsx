"use client";

import FullCalendar, { useCalendarController } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import frLocale from "@fullcalendar/react/locales/fr";
import themePlugin from "@fullcalendar/react/themes/monarch";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/monarch/theme.css";
import "@fullcalendar/react/themes/monarch/palettes/purple.css";
import "./calendar.css";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { moveReminder } from "@/app/[locale]/(app)/calendar/actions";
import { toEvents, type PlanEntry } from "@/lib/calendar/entries";
import { categories } from "@/lib/items/items";
import { Mark } from "./date-mark";
import { button, dateField, field, primary, tile } from "./item-styles";

type Props = { entries: PlanEntry[]; today: string; from: string; to: string };

const narrow = () => matchMedia("(max-width: 700px)").matches;
const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest" });

const views = ["dayGridMonth", "dayGridWeek", "listDay", "listMonth"] as const;
const refusals = ["gone", "state", "reminderPast", "reminderLate", "rate"];

const showModal = (dialog: HTMLDialogElement | null) => {
  if (dialog && !dialog.open) dialog.showModal();
};

type Spot = { id: string; x: number; y: number };

const find = (id: string) => document.querySelector<HTMLElement>(`[data-slide="${CSS.escape(id)}"]`);

/** Where a reminder is drawn now, measured on the page so that scrolling does not count. */
function spotOf(id: string): Spot | null {
  const box = find(id)?.getBoundingClientRect();
  return box ? { id, x: box.x + scrollX, y: box.y + scrollY } : null;
}

/** Slides a redrawn reminder from where it was. A copy travels: the calendar's cells would cut it off. */
function slide(from: Spot) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // The calendar places its entries a frame after it is given them.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const element = find(from.id);
      if (!element) return;
      const box = element.getBoundingClientRect();
      const x = from.x - box.x - scrollX;
      const y = from.y - box.y - scrollY;
      if (!x && !y) return;
      const copy = element.cloneNode(true) as HTMLElement;
      copy.setAttribute("aria-hidden", "true");
      Object.assign(copy.style, {
        position: "fixed",
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.width}px`,
        pointerEvents: "none",
        zIndex: "20",
      });
      document.body.append(copy);
      element.style.visibility = "hidden";
      copy
        .animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], {
          duration: 260,
          easing: "cubic-bezier(.2,.8,.2,1)",
        })
        .finished.finally(() => {
          copy.remove();
          element.style.visibility = "";
        });
    }),
  );
}

export function CalendarBoard({ entries, today, from, to }: Props) {
  const locale = useLocale();
  const t = useTranslations("calendar");
  const items = useTranslations("items");
  const controller = useCalendarController();
  const [firstView] = useState(() => (narrow() ? "listMonth" : "dayGridMonth"));
  const [category, setCategory] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [chosen, setChosen] = useState<PlanEntry | null>(null);
  const [message, setMessage] = useState<{ text: string; undo?: { id: string; date: string } } | null>(null);
  const events = useMemo(() => toEvents(entries, category), [entries, category]);
  // A reminder moved by date or by undo slides once the calendar has its new day.
  const leaving = useRef<Spot | null>(null);
  useEffect(() => {
    if (leaving.current) slide(leaving.current);
    leaving.current = null;
  }, [events]);
  // The message leaves after 10 seconds, but not while it is pointed at or has the focus.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!message || held) return;
    const timer = setTimeout(() => setMessage(null), 10_000);
    return () => clearTimeout(timer);
  }, [message, held]);

  const long = (date: string) =>
    new Intl.DateTimeFormat(`${locale}-CA`, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));

  /** `previous` offers the way back. A dragged reminder is already on its new day. */
  async function move(id: string, date: string, previous?: string, dragged = false) {
    setMessage(null);
    leaving.current = dragged ? null : spotOf(id);
    // A removed button sends no blur, so the hold ends here.
    setHeld(false);
    const problem = await moveReminder(locale, id, date).catch(() => "failed" as const);
    if (problem) setMessage({ text: t(`problems.${refusals.includes(problem) ? problem : "failed"}`) });
    else setMessage({ text: t("moved", { date: long(date) }), undo: previous ? { id, date: previous } : undefined });
    return !problem;
  }

  const onDay = day ? events.filter((event) => event.start === day) : [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className={button} aria-label={t("previous")} onClick={() => controller.prev()}>
          ‹
        </button>
        <button type="button" className={button} onClick={() => controller.today()}>
          {t("today")}
        </button>
        <button type="button" className={button} aria-label={t("next")} onClick={() => controller.next()}>
          ›
        </button>
        <h2 className="mx-2 text-h2" aria-live="polite">
          {controller.view?.title}
        </h2>
        <div role="group" aria-label={t("view")} className="flex flex-wrap gap-2">
          {views.map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={controller.view?.type === view}
              className={`${button} aria-pressed:border-text aria-pressed:bg-text aria-pressed:text-background`}
              onClick={() => controller.changeView(view)}
            >
              {t(`views.${view}`)}
            </button>
          ))}
        </div>
        <div className="w-full min-[701px]:w-56">
          <select
            aria-label={t("category")}
            className={field}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">{items("allCategories")}</option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {items(`categories.${value}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <ul className="mb-3 flex flex-wrap gap-4 text-small text-muted">
        {(["due", "reminder", "expected", "contract_end"] as const).map((kind) => (
          <li key={kind} className="flex items-center gap-1.5">
            <Mark kind={kind} />
            {t(`kinds.${kind}`)}
          </li>
        ))}
      </ul>

      <div className="rounded-lg bg-surface p-2 min-[701px]:p-4">
        <FullCalendar
          controller={controller}
          plugins={[themePlugin, dayGridPlugin, listPlugin, interactionPlugin]}
          initialView={firstView}
          initialDate={today}
          validRange={{ start: from, end: to }}
          locale={locale === "fr" ? frLocale : "en"}
          height="auto"
          dayMaxEvents={3}
          eventInteractive
          eventDurationEditable={false}
          events={events}
          noEventsContent={t("empty")}
          eventContent={(info) => {
            const entry = info.event.extendedProps.entry as PlanEntry;
            // A phone has no room for names in a grid: the marks stay, the names are under it.
            const compact = info.view.type.startsWith("dayGrid") ? "max-[700px]:sr-only" : "";
            return (
              <span className="flex min-w-0 items-center gap-1 text-small" data-slide={entry.reminder_id ?? undefined}>
                <Mark kind={entry.kind} />
                <span className="sr-only">{t(`kinds.${entry.kind}`)}: </span>
                <span className={`truncate ${compact}`}>{entry.name}</span>
                {entry.kept && <span className={`text-muted ${compact}`}>{t("keptWord")}</span>}
                {(entry.kind === "expected" || entry.kind === "contract_end") && (
                  <span aria-hidden className={`text-muted ${compact}`}>
                    {t(entry.kind === "expected" ? "expectedWord" : "contractWord")}
                  </span>
                )}
              </span>
            );
          }}
          eventClick={(info) => {
            const entry = info.event.extendedProps.entry as PlanEntry;
            // On a phone the whole day is the button, its marks included.
            if (info.view.type.startsWith("dayGrid") && narrow()) setDay(entry.on_date);
            else setChosen(entry);
          }}
          dateClick={(info) => setDay(info.dateStr)}
          eventDrop={async (info) => {
            const entry = info.event.extendedProps.entry as PlanEntry;
            const id = entry.reminder_id!;
            if (await move(id, info.event.startStr, entry.on_date, true)) return;
            const dropped = spotOf(id);
            info.revert();
            if (dropped) slide(dropped);
          }}
        />
      </div>

      {day && controller.view?.type.startsWith("dayGrid") && (
        <section key={day} ref={reveal} className={`${tile} mt-4 scroll-mb-24`}>
          <h2 className="text-h2">{long(day)}</h2>
          {onDay.length === 0 && <p className="mt-2 text-muted">{t("nothing")}</p>}
          <ul className="mt-2 flex flex-col gap-2">
            {onDay.map(({ id, extendedProps: { entry } }) => (
              <li key={id}>
                <button type="button" className={`${button} gap-2`} onClick={() => setChosen(entry)}>
                  <Mark kind={entry.kind} />
                  <span className="sr-only">{t(`kinds.${entry.kind}`)}: </span>
                  {entry.name}
                  {entry.kept && <span className="text-muted">{t("keptWord")}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chosen && (
        <dialog
          ref={showModal}
          onClose={() => setChosen(null)}
          aria-labelledby="calendar-entry"
          className="m-auto w-[min(92vw,420px)] rounded-lg bg-surface p-5 text-text shadow-xl backdrop:bg-black/50"
        >
          <h2 id="calendar-entry" className="text-h2 break-words">
            {chosen.name}
          </h2>
          <p className="mt-1 text-muted">
            {t(`kinds.${chosen.kind}`)}, {long(chosen.on_date)}
            {chosen.kept && `, ${t("keptWord")}`}
          </p>
          {chosen.kind === "reminder" && (
            <form
              className="mt-4"
              onSubmit={async (event) => {
                event.preventDefault();
                const dialog = event.currentTarget.closest("dialog");
                const date = String(new FormData(event.currentTarget).get("date"));
                dialog?.close();
                if (date !== chosen.on_date) await move(chosen.reminder_id!, date, chosen.on_date);
              }}
            >
              <label className="block">
                {t("newDate")}
                <input
                  name="date"
                  type="date"
                  required
                  min={today}
                  max={to}
                  defaultValue={chosen.on_date}
                  className={`${dateField} mt-1`}
                />
              </label>
              <button className={`${primary} mt-3`}>{t("move")}</button>
            </form>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-3">
            <form method="dialog">
              <button className={button}>{t("back")}</button>
            </form>
            <Link href={`/${locale}/items/${chosen.item_id}`} className={button}>
              {t("openItem")}
            </Link>
          </div>
        </dialog>
      )}

      {/* Always there, so that a screen reader hears what is put in it. */}
      <div
        role="status"
        className="fixed inset-x-3 bottom-20 z-20 mx-auto max-w-md min-[701px]:bottom-4"
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        {message && (
          <p className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3 shadow-xl">
            {message.text}
            {message.undo && (
              <button type="button" className={button} onClick={() => move(message.undo!.id, message.undo!.date)}>
                {t("undo")}
              </button>
            )}
          </p>
        )}
      </div>
    </>
  );
}
