"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { addPushDevice, testPushDevice } from "@/app/[locale]/(app)/settings/push-actions";
import { deviceName, deviceState, keyBytes, type DeviceState } from "@/lib/push/browser";
import { button, primary } from "./item-styles";

const stateNow = () =>
  deviceState({
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    standalone: matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true,
    supported: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    permission: "Notification" in window ? Notification.permission : undefined,
  });

const steps = { ios: ["ios1", "ios2", "ios3", "ios4"], blocked: ["blocked1", "blocked2", "blocked3"] } as const;

type Step = Exclude<DeviceState, "ready"> | "intro" | "arrived";
type Problem = "notGiven" | "full" | "refused" | "failed" | "testFailed";

/** The button that turns push on for this browser, and what it says before, during and after. */
export function PushTurnOn({ publicKey }: { publicKey: string }) {
  const t = useTranslations("settings.push");
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  // The id of the device just turned on.
  const device = useRef("");
  const [step, setStep] = useState<Step | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [sentAgain, setSentAgain] = useState(false);

  useEffect(() => {
    if (step && !dialog.current?.open) dialog.current?.showModal();
  }, [step]);

  async function turnOn(showNames: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      // The first thing after the click: some browsers ask only then.
      const permission = await Notification.requestPermission();
      if (permission === "denied") return setStep("blocked");
      if (permission !== "granted") return setProblem("notGiven");
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const { endpoint = "", keys } = subscription.toJSON();
      const result = await addPushDevice({
        endpoint,
        p256dh: keys?.p256dh ?? "",
        auth: keys?.auth ?? "",
        name: deviceName(navigator.userAgent, navigator.maxTouchPoints),
        showNames,
      });
      if ("problem" in result) return setProblem(result.problem);
      device.current = result.id;
      setStep("arrived");
      if (!(await testPushDevice(result.id).catch(() => false))) setProblem("testFailed");
    } catch {
      setProblem("failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendAgain() {
    setBusy(true);
    setProblem(null);
    setSentAgain(false);
    if (await testPushDevice(device.current).catch(() => false)) setSentAgain(true);
    else setProblem("testFailed");
    setBusy(false);
  }

  const close = () => dialog.current?.close();
  const title = { intro: "introTitle", arrived: "arrivedTitle", ios: "iosTitle", blocked: "blockedTitle", unsupported: "unsupportedTitle" } as const;

  return (
    <>
      <button
        type="button"
        className={`${button} self-start`}
        onClick={() => {
          const state = stateNow();
          setStep(state === "ready" ? "intro" : state);
        }}
      >
        {t("turnOn")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="push-title"
        className="m-auto w-[min(460px,calc(100%-28px))] rounded-lg bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
        onClose={() => {
          setStep(null);
          setProblem(null);
          setMissing(false);
          setSentAgain(false);
          // The page shows the new device once nothing is left to say about it.
          if (device.current) router.refresh();
          device.current = "";
        }}
      >
        {step && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void turnOn(new FormData(event.currentTarget).has("names"));
            }}
          >
            <h2 id="push-title" className="text-h2">{t(title[step])}</h2>
            {step === "intro" && (
              <>
                <p>{t("intro")}</p>
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" name="names" className="size-5 accent-accent" />
                  {t("showNames")}
                </label>
                <p className="text-small text-muted">{t("namesHelp")}</p>
              </>
            )}
            {step === "arrived" && <p>{t(missing ? "checks" : "arrivedText")}</p>}
            {step === "unsupported" && <p>{t("unsupportedText")}</p>}
            {(step === "ios" || step === "blocked") && (
              <>
                <p>{t(`${step}Text`)}</p>
                <ol className="list-decimal pl-5">
                  {steps[step].map((key) => (
                    <li key={key}>{t(key)}</li>
                  ))}
                </ol>
              </>
            )}
            <p role="status" className="empty:hidden">{sentAgain && t("testSent")}</p>
            <p role="alert" className="font-semibold text-warning empty:hidden">{problem && t(problem)}</p>
            <div className="mt-2 flex flex-wrap justify-end gap-2">
              {step === "intro" && (
                <>
                  <button type="button" className={button} onClick={close}>{t("back")}</button>
                  <button type="submit" disabled={busy} className={primary}>{busy ? t("working") : t("confirm")}</button>
                </>
              )}
              {step === "arrived" && !missing && (
                <>
                  <button type="button" className={button} onClick={() => setMissing(true)}>{t("notArrived")}</button>
                  <button type="button" className={primary} onClick={close}>{t("arrived")}</button>
                </>
              )}
              {step === "arrived" && missing && (
                <>
                  <button type="button" className={button} onClick={close}>{t("close")}</button>
                  <button type="button" disabled={busy} className={primary} onClick={() => void sendAgain()}>{t("again")}</button>
                </>
              )}
              {step !== "intro" && step !== "arrived" && (
                <button type="button" className={button} onClick={close}>{t("close")}</button>
              )}
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
