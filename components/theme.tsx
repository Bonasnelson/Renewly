"use client";

import { useLayoutEffect } from "react";

/** The saved theme, for the signed-in pages only. */
export function Theme({ theme }: { theme: "light" | "dark" }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => void delete document.documentElement.dataset.theme;
  }, [theme]);

  // The style is in the server's HTML, so the first paint already has the right colours.
  return <style>{`:root{color-scheme:${theme}}`}</style>;
}
