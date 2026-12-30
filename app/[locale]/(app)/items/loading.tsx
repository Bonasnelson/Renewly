import { useTranslations } from "next-intl";

/** Grey rows, shown only if loading passes 300 ms. */
export default function Loading() {
  const t = useTranslations("items");
  return (
    <div role="status" aria-label={t("loading")} className="transition-opacity delay-300 starting:opacity-0">
      <div className="mb-5 h-8 w-40 rounded-sm bg-border" />
      <div className="flex flex-col gap-3 rounded-lg bg-surface p-4">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="h-11 rounded-sm bg-border" />
        ))}
      </div>
    </div>
  );
}
