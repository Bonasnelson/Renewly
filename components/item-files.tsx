"use client";

import { unstable_rethrow } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { deleteDocument, uploadDocument } from "@/app/[locale]/(app)/items/document-actions";
import { ACCEPT, MAX_BYTES, MAX_FILES } from "@/lib/documents/file";
import type { Document } from "@/lib/documents/store";
import { button, field } from "./item-styles";

type Props = { locale: string; itemId: string; used: number; files: Document[] };

/** The files attached to one item. */
export function ItemFiles({ locale, itemId, used, files }: Props) {
  const t = useTranslations("items.files");
  const format = useFormatter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<Document | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();

  /** A redirect passes through; anything else that goes wrong is said on the page. */
  const run = (work: () => Promise<string | null>) =>
    start(async () => {
      setProblem(null);
      try {
        setProblem(await work());
      } catch (error) {
        unstable_rethrow(error);
        setProblem("failed");
      }
    });

  const size = (bytes: number) =>
    bytes < 1024 * 1024
      ? format.number(Math.max(1, Math.round(bytes / 1024)), { style: "unit", unit: "kilobyte" })
      : format.number(bytes / 1024 / 1024, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });

  return (
    <section aria-labelledby="files-title" className="flex flex-col gap-3">
      <h2 id="files-title" className="text-h2">{t("title")}</h2>
      {files.length === 0 && <p className="text-muted">{t("none")}</p>}
      <ul className="flex flex-col gap-3">
        {files.map((file) => (
          <li key={file.id} className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 wrap-anywhere">
              {file.name}
              <span className="block text-small text-muted">
                {size(file.size)}, {format.dateTime(new Date(file.created_at), { dateStyle: "medium" })}
              </span>
            </p>
            <span className="flex gap-2">
              {/* A plain link: the answer is a file, not a page. */}
              <a href={`/${locale}/items/${itemId}/files/${file.id}`} download className={button} aria-label={t("downloadName", { name: file.name })}>
                {t("download")}
              </a>
              <button
                type="button"
                disabled={busy}
                className={button}
                aria-label={t("deleteName", { name: file.name })}
                onClick={() => {
                  setChosen(file);
                  dialog.current?.showModal();
                }}
              >
                {t("delete")}
              </button>
            </span>
          </li>
        ))}
      </ul>

      {used < MAX_FILES ? (
        <form
          className="flex flex-col items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const file = data.get("file");
            if (!(file instanceof File) || !file.name) return setProblem("none");
            // Refused here: a larger body would not reach the action at all.
            if (file.size > MAX_BYTES) return setProblem("too-large");
            run(async () => {
              const refused = await uploadDocument(locale, itemId, data);
              if (!refused) form.reset();
              return refused;
            });
          }}
        >
          <label className="flex w-full flex-col gap-1">
            {t("choose")}
            <input type="file" name="file" accept={ACCEPT} className={`${field} py-2`} />
          </label>
          <p className="text-small text-muted">{t("warnings")}</p>
          <button type="submit" disabled={busy} className={button}>
            {busy ? t("working") : t("attach")}
          </button>
        </form>
      ) : (
        <p className="text-muted">{t("problems.full")}</p>
      )}
      <p className="text-small text-muted">{t("used", { used, limit: MAX_FILES })}</p>
      <p role="alert" className="font-semibold text-warning empty:hidden">
        {!busy && problem && t(`problems.${problem}`)}
      </p>

      <dialog
        ref={dialog}
        aria-labelledby="file-delete-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
      >
        <h2 id="file-delete-title" className="text-h2 wrap-anywhere">{t("deleteTitle", { name: chosen?.name ?? "" })}</h2>
        <p className="mt-2">{t("deleteBody")}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={button} onClick={() => dialog.current?.close()}>{t("keep")}</button>
          <button
            type="button"
            className={`${button} border-warning text-warning`}
            onClick={() => {
              dialog.current?.close();
              if (chosen) run(() => deleteDocument(locale, chosen.id));
            }}
          >
            {t("delete")}
          </button>
        </div>
      </dialog>
    </section>
  );
}
