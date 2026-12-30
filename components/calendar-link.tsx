"use client";

import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { createFeedLink, removeFeedLink } from "@/app/[locale]/(app)/settings/feed-actions";
import { button, field, primary, tile } from "./item-styles";

type Props = {
  /** When the current link was made, or null without one. */
  madeAt: string | null;
  loadFailed: boolean;
  timezone: string;
};

/** The private calendar link, in Settings. */
export function CalendarLink({ madeAt, loadFailed, timezone }: Props) {
  const t = useTranslations("settings.calendar");
  const format = useFormatter();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // The address just made: the only time it can be shown.
  const [address, setAddress] = useState<string | null>(null);
  const [asked, setAsked] = useState<"replace" | "remove">("replace");
  const [message, setMessage] = useState<"copied" | "copyFailed" | "removed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const linked = address !== null || madeAt !== null;

  async function make() {
    setBusy(true);
    setMessage(null);
    const secret = await createFeedLink().catch(() => null);
    if (secret) setAddress(`${location.origin}/feed/${secret}.ics`);
    else setMessage("failed");
    setBusy(false);
    if (secret) router.refresh();
  }

  async function remove() {
    setBusy(true);
    setMessage(null);
    const removed = await removeFeedLink().catch(() => false);
    if (removed) setAddress(null);
    setMessage(removed ? "removed" : "failed");
    setBusy(false);
    if (removed) router.refresh();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address!);
      setMessage("copied");
    } catch {
      input.current?.select();
      setMessage("copyFailed");
    }
  }

  const ask = (what: "replace" | "remove") => {
    setAsked(what);
    dialog.current?.showModal();
  };

  return (
    <section className={`${tile} flex max-w-160 flex-col gap-3`}>
      <h2 className="text-h2">{t("title")}</h2>
      {loadFailed ? (
        <p role="alert">{t("loadFailed")}</p>
      ) : (
        <>
          <p>{t("intro")}</p>
          <p className="text-small text-muted">{t("slow")}</p>
          {address ? (
            <>
              <label className="flex flex-col gap-1">
                {t("address")}
                <input ref={input} readOnly value={address} className={field} aria-describedby="feed-once" />
              </label>
              <p id="feed-once" className="font-semibold">{t("once")}</p>
              <button type="button" className={`${primary} self-start`} onClick={() => void copy()}>
                {t("copy")}
              </button>
            </>
          ) : (
            madeAt && <p>{t("made", { date: format.dateTime(new Date(madeAt), { dateStyle: "medium", timeZone: timezone }) })}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {linked ? (
              <>
                <button type="button" disabled={busy} className={button} onClick={() => ask("replace")}>
                  {t("replace")}
                </button>
                <button type="button" disabled={busy} className={`${button} border-warning text-warning`} onClick={() => ask("remove")}>
                  {t("remove")}
                </button>
              </>
            ) : (
              <button type="button" disabled={busy} className={button} onClick={() => void make()}>
                {busy ? t("working") : t("make")}
              </button>
            )}
          </div>
          <p role="status" className="empty:hidden">{message && message !== "failed" && t(message)}</p>
          <p role="alert" className="font-semibold text-warning empty:hidden">{message === "failed" && t(message)}</p>
          <dialog
            ref={dialog}
            aria-labelledby="feed-title"
            className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
          >
            <h2 id="feed-title" className="text-h2">{t(`${asked}Title`)}</h2>
            <p className="mt-2">{t("stops")}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={button} onClick={() => dialog.current?.close()}>
                {t("back")}
              </button>
              <button
                type="button"
                className={`${button} border-warning text-warning`}
                onClick={() => {
                  dialog.current?.close();
                  void (asked === "replace" ? make() : remove());
                }}
              >
                {t(asked)}
              </button>
            </div>
          </dialog>
        </>
      )}
    </section>
  );
}
