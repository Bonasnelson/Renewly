"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef } from "react";
import { signOutEverywhere } from "@/app/[locale]/(app)/settings/actions";
import { forgetCopy } from "@/lib/offline/copy";
import { leavePush } from "@/lib/push/browser";
import { button } from "./item-styles";

export function SignOutEverywhere({ locale }: { locale: string }) {
  const t = useTranslations("settings.everywhere");
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, leave, leaving] = useActionState(async () => {
    try {
      forgetCopy();
      await leavePush();
      return await signOutEverywhere(locale);
    } catch (error) {
      unstable_rethrow(error); // redirects
      return "failed" as const;
    }
  }, null);

  return (
    <div className="mt-2 flex flex-col gap-2">
      <button type="button" disabled={leaving} className={`${button} self-start border-control`} onClick={() => dialog.current?.showModal()}>
        {leaving ? t("working") : t("open")}
      </button>
      <p role="alert" className="font-semibold text-warning empty:hidden">
        {!leaving && result === "failed" && t("failed")}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby="everywhere-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
      >
        <h2 id="everywhere-title" className="text-h2">{t("title")}</h2>
        <p className="mt-2">{t("text")}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={button} onClick={() => dialog.current?.close()}>
            {t("back")}
          </button>
          <button
            type="button"
            className={`${button} border-warning text-warning`}
            onClick={() => {
              dialog.current?.close();
              startTransition(leave);
            }}
          >
            {t("open")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
