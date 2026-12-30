"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState, useRef } from "react";
import { changeItem } from "@/app/[locale]/(app)/items/actions";
import { button, primary } from "./item-styles";

type Props = { locale: string; id: string; version: number; name: string; archived: boolean };

export function ItemActions({ locale, id, version, name, archived }: Props) {
  const t = useTranslations("items");
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, run, busy] = useActionState(
    async (_: string | null, action: "archive_item" | "restore_item" | "delete_item") => {
      try {
        return await changeItem(locale, action, id, version);
      } catch (error) {
        unstable_rethrow(error); // redirects
        return "failed";
      }
    },
    null,
  );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Link href={`/${locale}/items/${id}/edit`} className={primary}>
          {t("edit")}
        </Link>
        <form action={run.bind(null, archived ? "restore_item" : "archive_item")}>
          <button type="submit" disabled={busy} className={button}>
            {t(archived ? "restore" : "archive")}
          </button>
        </form>
        <button type="button" disabled={busy} className={`${button} border-warning text-warning`} onClick={() => dialog.current?.showModal()}>
          {t("delete")}
        </button>
      </div>
      <p role="alert" className="font-semibold text-warning empty:hidden">
        {!busy && problem && t(`errors.${problem}`)}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby="delete-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
      >
        <h2 id="delete-title" className="text-h2 wrap-anywhere">
          {t("deleteTitle", { name })}
        </h2>
        <p className="mt-2">{t("deleteBody")}</p>
        <form action={run.bind(null, "delete_item")} onSubmit={() => dialog.current?.close()} className="mt-5 flex justify-end gap-2">
          <button type="button" className={button} onClick={() => dialog.current?.close()}>
            {t("keep")}
          </button>
          <button type="submit" className={`${button} border-warning text-warning`}>
            {t("delete")}
          </button>
        </form>
      </dialog>
    </>
  );
}
