"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { saveCards } from "@/app/[locale]/(app)/dashboard/actions";
import { cards, type Card } from "@/lib/dashboard/cards";
import { button, tile } from "./item-styles";
import { useOnline } from "./offline";

/** Which cards the dashboard shows, and their order. */
export function DashboardCards({ shown }: { shown: Card[] }) {
  const t = useTranslations("dashboard.cards");
  // Shown cards first, in their order; the hidden ones after them.
  const [order, setOrder] = useState<Card[]>(() => [...shown, ...cards.filter((card) => !shown.includes(card))]);
  const [on, setOn] = useState(() => new Set(shown));
  const [failed, setFailed] = useState(false);
  const [busy, startTransition] = useTransition();
  const online = useOnline();

  const move = (from: number, by: number) => {
    const next = [...order];
    [next[from], next[from + by]] = [next[from + by], next[from]];
    setOrder(next);
  };
  const save = (chosen: Card[] | null) =>
    startTransition(async () => {
      const done = await saveCards(chosen).catch(() => false);
      setFailed(!done);
      if (done && !chosen) {
        setOrder([...cards]);
        setOn(new Set(cards));
      }
    });
  const small = `${button} min-w-11 px-3 text-small`;

  return (
    <details className={`${tile} mt-4`}>
      <summary className="min-h-11 cursor-pointer py-2.5 font-semibold">{t("choose")}</summary>
      <ul className="max-w-160">
        {order.map((card, index) => (
          <li key={card} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-1">
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={on.has(card)}
                onChange={(event) => {
                  const next = new Set(on);
                  if (event.target.checked) next.add(card);
                  else next.delete(card);
                  setOn(next);
                }}
                className="size-5 accent-accent"
              />
              {t(card)}
            </label>
            <span className="flex gap-2">
              <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("up", { card: t(card) })} className={small}>↑</button>
              <button type="button" disabled={index === order.length - 1} onClick={() => move(index, 1)} aria-label={t("down", { card: t(card) })} className={small}>↓</button>
            </span>
          </li>
        ))}
      </ul>
      <p role="alert" className="font-semibold text-warning empty:hidden">{!busy && failed && t("failed")}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy || !online} onClick={() => save(order.filter((card) => on.has(card)))} className={button}>{t("save")}</button>
        <button type="button" disabled={busy || !online} onClick={() => save(null)} className={button}>{t("reset")}</button>
      </div>
    </details>
  );
}
