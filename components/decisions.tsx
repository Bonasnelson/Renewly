"use client";

import { useState } from "react";
import type { Item } from "@/lib/items/store";
import { ItemOutcomes } from "./item-outcomes";

export type Decision = { item: Item; suggested: string | null; pending: number; summary: React.ReactNode };

/** A row stays mounted after its item is handled, so that its Undo bar stays too. */
export function Decisions({ locale, rows }: { locale: string; rows: Decision[] }) {
  const [held, setHeld] = useState({ rows, all: rows });
  if (held.rows !== rows) {
    setHeld({ rows, all: [...rows, ...held.all.filter((old) => !rows.some((row) => row.item.id === old.item.id))] });
  }
  return (
    <ul>
      {held.all.map((old) => {
        const row = rows.find((each) => each.item.id === old.item.id);
        return (
          <li key={old.item.id} className={row ? "flex flex-col gap-2 border-t border-border py-3 first:border-t-0" : ""}>
            {row?.summary}
            <ItemOutcomes
              locale={locale}
              item={row?.item ?? { ...old.item, state: "ended" }}
              suggested={(row ?? old).suggested}
              pending={(row ?? old).pending}
            />
          </li>
        );
      })}
    </ul>
  );
}
