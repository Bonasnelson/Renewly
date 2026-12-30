"use client";

import Script from "next/script";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { startSignIn } from "@/app/auth/actions";

type Props = { clientId: string; locale: string; mode: "popup" | "redirect" };

export function GoogleSignIn({ clientId, locale, mode }: Props) {
  const t = useTranslations("sign-in");
  const button = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const token = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  // A page restored by the Back button holds a used one-time value.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    addEventListener("pageshow", onShow);
    return () => removeEventListener("pageshow", onShow);
  }, []);

  async function start() {
    try {
      const nonce = await startSignIn(locale);
      const google = window.google;
      if (!google || !button.current) return setOffline(true);
      google.accounts.id.initialize({
        client_id: clientId,
        nonce,
        ux_mode: mode,
        login_uri: `${location.origin}/auth/google`,
        callback: ({ credential }) => {
          if (!navigator.onLine) return setOffline(true);
          setBusy(true);
          token.current!.value = credential;
          form.current!.submit();
        },
      });
      google.accounts.id.renderButton(button.current, {
        type: "standard",
        theme: matchMedia("(prefers-color-scheme: dark)").matches ? "filled_black" : "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        logo_alignment: "center",
        width: Math.min(button.current.clientWidth, 400),
        locale,
      });
    } catch {
      setOffline(true);
    }
  }

  return (
    <div className="mt-4">
      <Script
        src={`https://accounts.google.com/gsi/client?hl=${locale}`}
        onReady={() => void start()}
        onError={() => setOffline(true)}
      />
      {offline && (
        <>
          <p role="alert" className="text-small font-semibold text-warning">
            {t("errors.offline")}
          </p>
          <button
            type="button"
            className="mt-3 h-11 rounded-full border-[1.5px] border-control px-5 font-semibold"
            onClick={() => navigator.onLine && location.reload()}
          >
            {t("retry")}
          </button>
        </>
      )}
      {busy && !offline && <p role="status">{t("busy")}</p>}
      <div ref={button} className="min-h-11 w-full" hidden={busy || offline} />
      <form ref={form} method="post" action="/auth/google" hidden>
        <input ref={token} type="hidden" name="credential" />
      </form>
    </div>
  );
}
