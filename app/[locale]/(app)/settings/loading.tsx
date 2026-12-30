import { useTranslations } from "next-intl";

/** The final layout in grey lines, shown only if loading passes 300 ms. */
export default function Loading() {
  const t = useTranslations("settings");

  return (
    <div role="status" aria-label={t("loading")} className="transition-opacity delay-300 starting:opacity-0">
      <div className="mb-5 h-8 w-40 rounded-sm bg-border" />
      <div className="flex max-w-160 flex-col gap-4 rounded-lg bg-surface p-4 min-[701px]:p-5">
        {[0, 1, 2].map((row) => (
          <div key={row} className="h-11 rounded-md bg-border" />
        ))}
        <div className="h-11 w-24 rounded-full bg-border" />
      </div>
    </div>
  );
}
