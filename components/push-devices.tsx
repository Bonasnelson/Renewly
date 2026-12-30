"use client";

import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { removePushDevice, testPushDevice } from "@/app/[locale]/(app)/settings/push-actions";
import { currentSubscription } from "@/lib/push/browser";
import type { Device } from "@/lib/push/devices";
import { button, tile } from "./item-styles";
import { PushTurnOn } from "./push-turn-on";

type Props = {
  publicKey: string;
  /** Null when they could not be read. */
  devices: Device[] | null;
  timezone: string;
};

/** The devices that receive reminders, in Settings. */
export function PushDevices({ publicKey, devices, timezone }: Props) {
  const t = useTranslations("settings.push");
  const format = useFormatter();
  const router = useRouter();
  // This browser's address: undefined until the browser has been asked.
  const [here, setHere] = useState<string | null>();
  const [message, setMessage] = useState<"testSent" | "removed" | "actionFailed" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void currentSubscription().then((subscription) => setHere(subscription?.endpoint ?? null));
  }, [devices]);

  async function act(done: "testSent" | "removed", run: () => Promise<boolean>) {
    setBusy(true);
    setMessage(null);
    const ok = await run().catch(() => false);
    setMessage(ok ? done : "actionFailed");
    setBusy(false);
    if (ok && done === "removed") router.refresh();
  }

  const remove = (device: Device) =>
    act("removed", async () => {
      const removed = await removePushDevice(device.id);
      if (removed && device.endpoint === here) await (await currentSubscription())?.unsubscribe();
      return removed;
    });

  return (
    <section className={`${tile} flex max-w-160 flex-col gap-3`}>
      <h2 className="text-h2">{t("title")}</h2>
      {!devices && <p role="alert">{t("loadFailed")}</p>}
      {devices?.length === 0 && <p>{t("none")}</p>}
      {devices && devices.length > 0 && (
        <ul>
          {devices.map((device) => (
            <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2">
              <div>
                <p className="wrap-anywhere">
                  {device.name}
                  {device.endpoint === here && <span className="text-muted">, {t("thisDevice")}</span>}
                </p>
                <p className="text-small text-muted">
                  {device.last_success_at
                    ? t("lastMessage", { date: format.dateTime(new Date(device.last_success_at), { dateStyle: "medium", timeZone: timezone }) })
                    : t("noMessage")}{" "}
                  {t(device.show_names ? "namesShown" : "namesHidden")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} className={button} aria-label={t("testLabel", { name: device.name })} onClick={() => void act("testSent", () => testPushDevice(device.id))}>
                  {t("test")}
                </button>
                <button type="button" disabled={busy} className={button} aria-label={t("removeLabel", { name: device.name })} onClick={() => void remove(device)}>
                  {t("remove")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="empty:hidden">{message && message !== "actionFailed" && t(message)}</p>
      <p role="alert" className="font-semibold text-warning empty:hidden">{message === "actionFailed" && t(message)}</p>
      {devices && here !== undefined && !devices.some((device) => device.endpoint === here) && <PushTurnOn publicKey={publicKey} />}
    </section>
  );
}
