import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { LoadFailed } from "@/components/item-load-failed";
import { Select } from "@/components/item-select";
import { button, tile } from "@/components/item-styles";
import { PrintButton } from "@/components/print-button";
import { todayIn } from "@/lib/items/items";
import { readProfile } from "@/lib/items/store";
import { parseReport, reportKinds, reportRows, reportYears, totals, type ReportData } from "@/lib/reports/reports";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("reports.title")} - ${t("common.appName")}` };
}

export default async function ReportsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("reports");
  const format = await getFormatter();

  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  if (!client || !user) redirect(`/${locale}`);
  // Self-renewing items move on first, as on the other screens.
  await client.rpc("renew_due_items");
  const [profile, exported] = await Promise.all([readProfile(client).catch(() => null), client.rpc("export_data")]);
  if (!profile || exported.error) return <LoadFailed href={`/${locale}/analytics/reports`} />;

  const data = exported.data as ReportData;
  const today = todayIn(profile.timezone);
  const { kind, year, compare } = parseReport(await searchParams, today);
  const years = [...new Set([year, ...reportYears(data, today)])].sort((a, b) => b - a);
  const rows = reportRows(data, kind, year, today);
  const columns = [{ year, rows }, ...(compare ? [{ year: compare, rows: reportRows(data, kind, compare, today) }] : [])];
  const currencies = [...new Set(columns.flatMap((column) => totals(column.rows).map((sum) => sum.currency)))].sort();
  const money = (amount: number, currency: string) => format.number(amount, { style: "currency", currency });

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">
          {t("title")}
          <span className="hidden print:inline">{`: ${t(`kinds.${kind}`)}, ${year}`}</span>
        </h1>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href={`/${locale}/analytics`} className={button}>{t("back")}</Link>
          <PrintButton label={t("print")} />
        </div>
      </div>

      {/* The key makes the fields follow the address. */}
      <form key={`${kind} ${year} ${compare}`} action={`/${locale}/analytics/reports`} className="mb-4 flex flex-wrap items-end gap-2 print:hidden">
        <Select label={t("report")} name="report" defaultValue={kind}>
          {reportKinds.map((value) => (
            <option key={value} value={value}>{t(`kinds.${value}`)}</option>
          ))}
        </Select>
        <Select label={t("year")} name="year" defaultValue={year}>
          {years.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </Select>
        <Select label={t("compare")} name="compare" defaultValue={compare ?? ""}>
          <option value="">{t("none")}</option>
          {years.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </Select>
        <button type="submit" className={button}>{t("show")}</button>
      </form>

      <section className={tile}>
        <p className="text-muted">{t(`about.${kind}`)}</p>
        <table className="mt-3 text-left">
          <thead>
            <tr>
              <td />
              {columns.map((column) => (
                <th key={column.year} scope="col" className="py-1 pl-6 text-right">{column.year}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-border">
              <th scope="row" className="py-1 font-normal">{t("entries")}</th>
              {columns.map((column) => (
                <td key={column.year} className="py-1 pl-6 text-right">{column.rows.length}</td>
              ))}
            </tr>
            {currencies.map((currency) => (
              <tr key={currency} className="border-t border-border">
                <th scope="row" className="py-1 font-normal">{t("total", { currency })}</th>
                {columns.map((column) => (
                  <td key={column.year} className="py-1 pl-6 text-right font-semibold">
                    {money(totals(column.rows).find((sum) => sum.currency === currency)?.amount ?? 0, currency)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {rows.length === 0 && <p className="mt-4">{t("empty", { year: String(year) })}</p>}
        <ul className="mt-4">
          {rows.map((row) => (
            <li key={row.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t border-border py-2">
              <span className="wrap-anywhere">
                <Link href={`/${locale}/items/${row.itemId}`} className="underline">{row.name}</Link>
                <span className="block text-small text-muted">
                  {format.dateTime(new Date(row.date), { dateStyle: "medium", timeZone: "UTC" })}
                  {row.note && `, ${t(`notes.${row.note}`).toLowerCase()}`}
                </span>
              </span>
              <span className="text-right font-semibold">
                {row.amount !== null && money(row.amount, row.currency)}
                {row.from !== undefined && <span className="block text-small font-normal text-muted">{t("was", { price: money(row.from, row.currency) })}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
