// The copy the user asked to keep on this device. public/offline.js reads the same key.
const key = "renewly-offline";
const changed = "renewly-offline";

export type OfflineItem = { name: string; due_date: string; cost: number | null; currency: string };

/** When the copy was saved, or null without one. */
export function savedAt(): string | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null")?.savedAt ?? null;
  } catch {
    return null;
  }
}

export function onCopyChange(notify: () => void) {
  window.addEventListener(changed, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", notify);
  };
}

/** Throws when the browser refuses to store it. */
export function writeCopy(items: OfflineItem[]) {
  localStorage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), items }));
  window.dispatchEvent(new Event(changed));
}

export function forgetCopy() {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage is refused, so nothing was ever stored.
  }
  window.dispatchEvent(new Event(changed));
}
