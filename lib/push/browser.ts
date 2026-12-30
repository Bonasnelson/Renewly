// What this browser can do, told apart from what it answers when asked.
export type DeviceState = "ios" | "unsupported" | "blocked" | "ready";

const isIPhone = (userAgent: string) => /iPhone|iPod/.test(userAgent);
// An iPad calls itself a Mac; only the touch screen tells them apart.
const isIPad = (userAgent: string, touchPoints: number) => /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);

export function deviceState(browser: {
  userAgent: string;
  touchPoints: number;
  /** Opened from the home screen. */
  standalone: boolean;
  supported: boolean;
  permission: string | undefined;
}): DeviceState {
  // Asked first: an iPhone browser offers no push at all until Renewly is installed.
  if (!browser.standalone && (isIPhone(browser.userAgent) || isIPad(browser.userAgent, browser.touchPoints))) return "ios";
  if (!browser.supported) return "unsupported";
  return browser.permission === "denied" ? "blocked" : "ready";
}

// First match wins: most browsers also name Chrome and Safari.
const browsers: [RegExp, string][] = [
  [/Edg/, "Edge"],
  [/Firefox|FxiOS/, "Firefox"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const systems: [RegExp, string][] = [
  [/iPhone|iPod/, "iPhone"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/CrOS/, "ChromeOS"],
  [/Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

/** A name for the list of devices, at most 60 characters, the same in both languages. */
export function deviceName(userAgent: string, touchPoints: number): string {
  const browser = browsers.find(([sign]) => sign.test(userAgent))?.[1] ?? "Browser";
  const system = isIPad(userAgent, touchPoints) ? "iPad" : systems.find(([sign]) => sign.test(userAgent))?.[1];
  return system ? `${browser}, ${system}` : browser;
}

export const keyBytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));

/** This browser's own subscription, when it has one. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    return (await registration?.pushManager?.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

/** Signing out: this browser stops receiving, and says which address to forget. */
export async function leavePush(): Promise<string | undefined> {
  const subscription = await currentSubscription();
  await subscription?.unsubscribe().catch(() => false);
  return subscription?.endpoint;
}
