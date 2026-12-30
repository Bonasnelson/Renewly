"use client";

import { button } from "./item-styles";

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className={`${button} print:hidden`} onClick={() => window.print()}>
      {label}
    </button>
  );
}
