"use client";

import { usePathname } from "next/navigation";
import { useTranslations, useFormatter } from "next-intl";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { offlineItems } from "@/app/[locale]/(app)/items/actions";
import { forgetCopy, onCopyChange, savedAt, writeCopy } from "@/lib/offline/copy";
import { tile } from "./item-styles";

const onConnectionChange = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

export const useOnline = () => useSyncExternalStore(onConnectionChange, () => navigator.onLine, () => true);

/** The offline line, and the copy kept up to date as screens change. */
export function Offline() {
  const t = useTranslations("common");
  const online = useOnline();
  const pathname = usePathname();

  useEffect(() => {
    if (!online || !savedAt()) return;
    void offlineItems()
      .then((items) => {
        // Turned off, or signed out, while this was on its way.
        if (items && savedAt()) writeCopy(items);
      })
      .catch(() => {});
  }, [online, pathname]);

  return (
    <p role="status" className="mb-3 rounded-md border-[1.5px] border-warning px-3 py-2 font-semibold text-warning empty:hidden">
      {!online && t("offline")}
    </p>
  );
}

/** On the signed-out page: a session that ended leaves no dates behind. */
export function ForgetCopy() {
  useEffect(forgetCopy, []);
  return null;
}

/** The choice in Settings. */
export function KeepCopy() {
  const t = useTranslations("settings.offline");
  const format = useFormatter();
  const online = useOnline();
  const saved = useSyncExternalStore(onCopyChange, savedAt, () => null);
  const [failed, setFailed] = useState(false);
  const [busy, startTransition] = useTransition();

  const keep = () =>
    startTransition(async () => {
      try {
        const items = await offlineItems();
        if (!items) throw new Error("not read");
        writeCopy(items);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    });

  return (
    <section className={`${tile} flex max-w-160 flex-col gap-2`}>
      <h2 className="text-h2">{t("title")}</h2>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={busy || saved !== null}
          disabled={busy || (!online && saved === null)}
          onChange={(event) => (event.target.checked ? keep() : forgetCopy())}
          aria-describedby="offline-hint"
          className="size-5 accent-accent"
        />
        {t("keep")}
      </label>
      <p id="offline-hint" className="text-small text-muted">{t("hint")}</p>
      <p role="status" className="empty:hidden">
        {saved && t("saved", { date: format.dateTime(new Date(saved), { dateStyle: "medium", timeStyle: "short" }) })}
      </p>
      <p role="alert" className="font-semibold text-warning empty:hidden">{!busy && failed && t("failed")}</p>
    </section>
  );
}
