"use client";

// The two what-if tools of the savings screen. They only do arithmetic in the browser.
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Select } from "@/components/item-select";
import { field, tile } from "@/components/item-styles";
import { parseCost } from "@/lib/items/items";
import { compare, simulate, type Change, type Price, type Priced } from "@/lib/savings/savings";

type Cycle = "month" | "year";
type Draft = { price: string; unit: Cycle };

/** The typed price, or nothing while the field is empty or not an amount. */
function read(draft: Draft): Price | null {
  const price = parseCost(draft.price);
  return typeof price === "number" ? { price, unit: draft.unit, interval: 1 } : null;
}

function PriceFields({ label, draft, onChange }: { label: string; draft: Draft; onChange: (draft: Draft) => void }) {
  const t = useTranslations("savings.simulator");
  const bad = parseCost(draft.price) === undefined;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1">
        {label}
        <input inputMode="decimal" value={draft.price} aria-invalid={bad} onChange={(event) => onChange({ ...draft, price: event.target.value })} className={`${field} max-w-36`} />
      </label>
      <Select label={t("billed")} value={draft.unit} onChange={(event) => onChange({ ...draft, unit: event.target.value as Cycle })}>
        <option value="month">{t("month")}</option>
        <option value="year">{t("year")}</option>
      </Select>
      {bad && <p className="w-full text-small text-warning">{t("badPrice")}</p>}
    </div>
  );
}

export function Simulator({ items }: { items: (Priced & { name: string })[] }) {
  const t = useTranslations("savings.simulator");
  const format = useFormatter();
  const [choices, setChoices] = useState<Record<string, Draft & { what: "stop" | "change" }>>({});
  const changes: Record<string, Change> = {};
  for (const [id, choice] of Object.entries(choices)) {
    const change = choice.what === "stop" ? ({ stop: true } as const) : read(choice);
    if (change) changes[id] = change;
  }
  const money = (amount: number, currency: string) => format.number(amount, { style: "currency", currency });
  const yearly = new Map(items.map((item) => [item.id, simulate([item], {})[0]]));
  const rows = items.filter((item) => yearly.get(item.id));
  const left = items.length - rows.length;

  return (
    <section aria-labelledby="simulator" className={tile}>
      <h2 id="simulator" className="text-title font-semibold">{t("title")}</h2>
      <p className="mt-1 text-muted">{rows.length ? t("about") : t("empty")}</p>
      {left > 0 && <p className="text-small text-muted">{t("unknown", { count: left })}</p>}
      <ul className="mt-3 flex flex-col">
        {rows.map((item) => {
          const choice = choices[item.id];
          const set = (next: typeof choice | null) =>
            setChoices((all) => {
              const rest = { ...all };
              if (next) rest[item.id] = next;
              else delete rest[item.id];
              return rest;
            });
          return (
            <li key={item.id} className="flex flex-wrap items-end gap-3 border-t border-border py-3">
              <div className="w-full max-w-90">
                <Select
                  label={t("row", { name: item.name, amount: money(yearly.get(item.id)!.now, item.currency) })}
                  value={choice?.what ?? "keep"}
                  onChange={(event) => {
                    const what = event.target.value;
                    set(what === "keep" ? null : { ...(choice ?? { price: "", unit: "month" }), what: what as "stop" | "change" });
                  }}
                >
                  <option value="keep">{t("keep")}</option>
                  <option value="stop">{t("stop")}</option>
                  <option value="change">{t("change")}</option>
                </Select>
              </div>
              {choice?.what === "change" && <PriceFields label={t("price")} draft={choice} onChange={(draft) => set({ ...draft, what: "change" })} />}
            </li>
          );
        })}
      </ul>
      <div aria-live="polite">
        {simulate(items, changes).map(({ currency, now, after }) => {
          const difference = Math.round((now - after) * 100) / 100;
          return (
            <dl key={currency} className="mt-3 border-t border-border pt-3">
              <dt className="font-semibold">{t("totals", { currency })}</dt>
              <dd className="flex justify-between gap-3"><span>{t("now")}</span><span className="tabular-nums">{money(now, currency)}</span></dd>
              <dd className="flex justify-between gap-3"><span>{t("after")}</span><span className="tabular-nums">{money(after, currency)}</span></dd>
              <dd className="text-right font-semibold">
                {difference === 0 ? t("same") : t(difference > 0 ? "saved" : "extra", { amount: money(Math.abs(difference), currency) })}
              </dd>
            </dl>
          );
        })}
      </div>
    </section>
  );
}

export function PlanCompare({ currency }: { currency: string }) {
  const t = useTranslations("savings.compare");
  const format = useFormatter();
  const [a, setA] = useState<Draft>({ price: "", unit: "month" });
  const [b, setB] = useState<Draft>({ price: "", unit: "year" });
  const [first, second] = [read(a), read(b)];
  const result = first && second ? compare(first, second) : null;
  const money = (amount: number) => format.number(amount, { style: "currency", currency });

  return (
    <section aria-labelledby="compare" className={tile}>
      <h2 id="compare" className="text-title font-semibold">{t("title")}</h2>
      <p className="mt-1 text-muted">{t("about")}</p>
      <div className="mt-3 grid gap-4 min-[1100px]:grid-cols-2">
        {([["planA", a, setA], ["planB", b, setB]] as const).map(([plan, draft, set]) => (
          <fieldset key={plan} className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">{t(plan)}</legend>
            <PriceFields label={t("price")} draft={draft} onChange={set} />
          </fieldset>
        ))}
      </div>
      <div aria-live="polite">
        {result && (
          <div className="mt-3 border-t border-border pt-3">
            <p>{t("result", { plan: t("planA"), amount: money(result.a) })}</p>
            <p>{t("result", { plan: t("planB"), amount: money(result.b) })}</p>
            <p className="font-semibold">
              {result.difference === 0 ? t("same") : t("cheaper", { plan: t(result.difference > 0 ? "planB" : "planA"), amount: money(Math.abs(result.difference)) })}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
