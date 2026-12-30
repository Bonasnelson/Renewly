import Link from "next/link";

export type Bar = { key: string; label: string; value: number; text: string; href?: string };

/** Plain-markup bars with every value written. `columns` stands them up on wide screens, for months. */
export function Bars({ bars, columns }: { bars: Bar[]; columns?: boolean }) {
  const most = Math.max(...bars.map((bar) => bar.value), 0);
  return (
    <ul className={columns ? "min-[1100px]:grid min-[1100px]:auto-cols-fr min-[1100px]:grid-flow-col min-[1100px]:items-end min-[1100px]:gap-1" : ""}>
      {bars.map((bar) => {
        const share = { "--share": most ? bar.value / most : 0 } as React.CSSProperties;
        const body = (
          <>
            <span className={`text-small ${columns ? "min-[1100px]:min-h-[2lh]" : ""}`}>{bar.label}</span>
            <span aria-hidden className={`block h-3 ${columns ? "min-[1100px]:flex min-[1100px]:h-32 min-[1100px]:w-full min-[1100px]:items-end" : ""}`}>
              <span
                style={share}
                className={`block h-full w-[calc(var(--share)*100%)] rounded-sm bg-accent ${columns ? "min-[1100px]:h-[calc(var(--share)*100%)] min-[1100px]:w-full" : ""}`}
              />
            </span>
            <span className="text-right text-small tabular-nums">{bar.text}</span>
          </>
        );
        const row = `grid min-h-11 grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,1.2fr)] items-center gap-2 ${
          columns ? "min-[1100px]:flex min-[1100px]:flex-col-reverse min-[1100px]:items-center min-[1100px]:gap-1 min-[1100px]:text-center" : ""
        }`;
        return (
          <li key={bar.key}>
            {bar.href ? <Link href={bar.href} className={`${row} hover:bg-background`}>{body}</Link> : <div className={row}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}
