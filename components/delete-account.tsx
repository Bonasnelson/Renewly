"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef, useState } from "react";
import { deleteAccount } from "@/app/[locale]/(app)/settings/actions";
import { forgetCopy } from "@/lib/offline/copy";
import { leavePush } from "@/lib/push/browser";
import { confirms } from "@/lib/settings/settings";
import { button, field, tile } from "./item-styles";

/** Account deletion: the export is offered, then a typed word removes everything. */
export function DeleteAccount({ locale }: { locale: string }) {
  const t = useTranslations("settings.leave");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(false);
  const [failed, remove, removing] = useActionState(async (_: boolean, typed: string) => {
    try {
      forgetCopy();
      await leavePush();
      await deleteAccount(locale, typed);
      return true;
    } catch (error) {
      unstable_rethrow(error); // redirects
      return true;
    }
  }, false);

  return (
    <section className={`${tile} flex max-w-160 flex-col items-start gap-3`}>
      <h2 className="text-h2">{t("title")}</h2>
      <p>{t("intro")}</p>
      <button type="button" className={`${button} border-warning text-warning`} onClick={() => dialog.current?.showModal()}>
        {t("open")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="leave-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
      >
        <h2 id="leave-title" className="text-h2">{t("question")}</h2>
        <p className="mt-2">{t("text")}</p>
        <a href={`/${locale}/settings/export/renewly.json`} download className={`${button} mt-3 border-control`}>
          {t("export")}
        </a>
        <form
          className="mt-4 flex flex-col gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const typed = input.current?.value ?? "";
            const confirmed = confirms(typed, t("word"));
            setWrong(!confirmed);
            if (confirmed) startTransition(() => remove(typed));
            else input.current?.focus();
          }}
        >
          <label className="flex flex-col gap-1">
            {t("type", { word: t("word") })}
            <input ref={input} autoComplete="off" autoCapitalize="characters" aria-invalid={wrong || undefined} className={field} />
          </label>
          <p role="alert" className="font-semibold text-warning empty:hidden">
            {wrong ? t("wrong", { word: t("word") }) : !removing && failed && t("failed")}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={button} disabled={removing} onClick={() => dialog.current?.close()}>
              {t("back")}
            </button>
            <button type="submit" disabled={removing} className={`${button} border-warning text-warning`}>
              {removing ? t("working") : t("open")}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
