"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { checkImport, saveImport, type ImportProblem, type Report } from "@/app/[locale]/(app)/items/import/actions";
import { maxBytes } from "@/lib/import/items";
import { button, field, primary, tile } from "./item-styles";

export function ItemImport({ locale }: { locale: string }) {
  const t = useTranslations("import");
  const format = useFormatter();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [ticked, setTicked] = useState<number[]>([]);
  const [problem, setProblem] = useState<ImportProblem | "choose" | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const result = useRef<HTMLHeadingElement>(null);

  // The answer is announced by moving to it.
  useEffect(() => result.current?.focus(), [report, saved]);

  const form = (more?: string) => {
    const data = new FormData();
    data.set("file", file!);
    if (more) data.set("chosen", more);
    return data;
  };

  const check = () => {
    setProblem(null);
    if (!file) return setProblem("choose");
    // A larger file would be refused by the server before it could say why.
    if (file.size > maxBytes) return setProblem("size");
    start(async () => {
      try {
        const answer = await checkImport(locale, form());
        if ("error" in answer) return setProblem(answer.error);
        setTicked([]);
        setReport(answer);
      } catch (error) {
        unstable_rethrow(error); // redirects
        setProblem("failed");
      }
    });
  };

  const chosen = report
    ? [...report.ready, ...report.duplicates.filter((row) => ticked.includes(row.line))].map(({ line, id }) => ({ line, id }))
    : [];

  const save = () => {
    setProblem(null);
    start(async () => {
      try {
        const answer = await saveImport(locale, form(JSON.stringify(chosen)));
        if ("error" in answer) return setProblem(answer.error);
        setReport(null);
        setSaved(answer.saved);
      } catch (error) {
        unstable_rethrow(error);
        setProblem("failed");
      }
    });
  };

  const message = problem && (
    <p role="alert" className="mt-2 text-warning">{t(`errors.${problem}`)}</p>
  );

  if (saved !== null) {
    return (
      <section className={`${tile} flex flex-col items-start gap-3`}>
        <h2 ref={result} tabIndex={-1} role="status" className="text-h2">{t("saved", { count: saved })}</h2>
        <Link href={`/${locale}/items`} className={primary}>{t("seeItems")}</Link>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        noValidate
        className={tile}
        onSubmit={(event) => {
          event.preventDefault();
          check();
        }}
      >
        <label className="flex flex-col gap-1">
          {t("file")}
          <input
            type="file"
            accept=".csv,.ics,text/csv,text/calendar"
            disabled={busy}
            aria-invalid={problem && !report ? true : undefined}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setReport(null);
              setProblem(null);
            }}
            className={`${field} py-2`}
          />
        </label>
        <p className="mt-1 text-small text-muted">{t("calendarHint")}</p>
        {!report && message}
        {/* After a check, saving is the one primary action. */}
        <button type="submit" disabled={busy} className={`${report ? button : primary} mt-3`}>
          {busy && !report ? t("checking") : t("check")}
        </button>
      </form>

      {report && (
        <section className={tile}>
          <h2 ref={result} tabIndex={-1} className="text-h2">{t("ready", { count: report.ready.length })}</h2>

          {!!report.past && <p className="mt-2 text-muted">{t("past", { count: report.past })}</p>}

          {report.refused.length > 0 && (
            <>
              <h3 className="mt-3 font-semibold text-warning">{t("refused", { count: report.refused.length })}</h3>
              <ul>
                {report.refused.map((row) => (
                  <li key={row.line} className="border-t border-border py-2 wrap-anywhere first:mt-1">
                    {t(row.name === undefined ? "line" : "entry", {
                      line: row.line,
                      name: row.name ?? "",
                      reasons: row.errors.map((error) => t(`reasons.${error}`)).join("; "),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}

          {report.duplicates.length > 0 && (
            <fieldset className="mt-3" disabled={busy}>
              <legend className="font-semibold">{t("duplicates")}</legend>
              <p className="text-small text-muted">{t("duplicatesHint")}</p>
              {report.duplicates.map((row) => (
                <label key={row.line} className="flex min-h-11 items-center gap-3 border-t border-border py-2 wrap-anywhere">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-accent"
                    checked={ticked.includes(row.line)}
                    onChange={(event) =>
                      setTicked(event.target.checked ? [...ticked, row.line] : ticked.filter((line) => line !== row.line))
                    }
                  />
                  {t(report.past === undefined ? "duplicate" : "duplicateEntry", {
                    line: row.line,
                    name: row.name,
                    date: format.dateTime(new Date(row.dueDate), { dateStyle: "medium", timeZone: "UTC" }),
                  })}
                </label>
              ))}
            </fieldset>
          )}

          {message}
          <button type="button" onClick={save} disabled={busy || !chosen.length} className={`${primary} mt-3`}>
            {busy ? t("saving") : t("save", { count: chosen.length })}
          </button>
        </section>
      )}
    </div>
  );
}
