"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render(box: HTMLElement, options: Record<string, string>): string;
      reset(id: string): void;
      remove(id: string): void;
    };
  }
}

/**
 * The bot check. It puts its answer in the form as cf-turnstile-response. An answer works once, so
 * the box starts again after each reply from the server.
 */
export function Turnstile({ siteKey, locale, reply }: { siteKey: string; locale: string; reply: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);

  useEffect(() => {
    if (widget.current) window.turnstile?.reset(widget.current);
  }, [reply]);
  useEffect(
    () => () => {
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
    },
    [],
  );

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => {
          if (!box.current || widget.current) return;
          widget.current = window.turnstile?.render(box.current, { sitekey: siteKey, theme: "dark", size: "flexible", language: locale });
        }}
      />
      <div ref={box} className="turnstile" />
    </>
  );
}
