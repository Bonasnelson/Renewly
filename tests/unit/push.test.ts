import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "vitest";
import { deviceName, deviceState, keyBytes } from "@/lib/push/browser";
import { addDevice, offerPush } from "@/lib/push/devices";

const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const edge = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0";
const android = "Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0";
const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const browser = { userAgent: edge, touchPoints: 0, standalone: false, supported: true, permission: "default" };

test("an iPhone or iPad not on the home screen is told to add it, though its browser cannot subscribe", () => {
  expect(deviceState({ ...browser, userAgent: iphone, touchPoints: 5, supported: false })).toBe("ios");
  expect(deviceState({ ...browser, userAgent: ipad, touchPoints: 5, supported: false })).toBe("ios");
  expect(deviceState({ ...browser, userAgent: iphone, touchPoints: 5, standalone: true })).toBe("ready");
  // A Mac has no touch screen.
  expect(deviceState({ ...browser, userAgent: ipad })).toBe("ready");
});

test("a browser that cannot receive or has blocked messages is named as such", () => {
  expect(deviceState({ ...browser, supported: false, permission: undefined })).toBe("unsupported");
  expect(deviceState({ ...browser, permission: "denied" })).toBe("blocked");
  expect(deviceState({ ...browser, permission: "granted" })).toBe("ready");
});

test("a device is named after its browser and system", () => {
  expect(deviceName(edge, 0)).toBe("Edge, Windows");
  expect(deviceName(iphone, 5)).toBe("Safari, iPhone");
  expect(deviceName(android, 5)).toBe("Firefox, Android");
  expect(deviceName(ipad, 5)).toBe("Safari, iPad");
  expect(deviceName("", 0)).toBe("Browser");
});

test("the public key becomes the bytes the browser asks for", () => {
  expect([...keyBytes("BPv_-w")]).toEqual([4, 251, 255, 251]);
});

const device = {
  endpoint: "https://fcm.googleapis.com/fcm/send/made-up",
  p256dh: "p".repeat(87),
  auth: "a".repeat(22),
  name: "Edge, Windows",
  showNames: true,
};

const client = (answer: object) => {
  const calls: unknown[][] = [];
  const rpc = async (...call: unknown[]) => (calls.push(call), answer);
  return { calls, client: { rpc } as unknown as SupabaseClient };
};

test("a device is saved with the choice about item names", async () => {
  const saved = client({ data: "device-id", error: null });
  expect(await addDevice(saved.client, device)).toEqual({ id: "device-id" });
  expect(saved.calls).toEqual([
    ["add_push_device", { p_endpoint: device.endpoint, p_p256dh: device.p256dh, p_auth: device.auth, p_name: "Edge, Windows", p_show_names: true }],
  ]);
});

test("a refused device says why", async () => {
  expect(await addDevice(client({ error: { code: "RN009" } }).client, device)).toEqual({ problem: "full" });
  expect(await addDevice(client({ error: { code: "22023" } }).client, device)).toEqual({ problem: "refused" });
  expect(await addDevice(client({ error: { code: "57014" } }).client, device)).toEqual({ problem: "failed" });
});

test("what the browser sends is not trusted to be text", async () => {
  const saved = client({ data: "device-id", error: null });
  expect(await addDevice(saved.client, { ...device, endpoint: {} as string })).toEqual({ problem: "refused" });
  expect(saved.calls).toEqual([]);
});

const account = (declined: string | null, devices: object[], error: object | null = null) => {
  const profile = { maybeSingle: async () => ({ data: { push_declined_at: declined }, error }) };
  const list = { limit: async () => ({ data: devices, error: null }) };
  return { from: (table: string) => ({ select: () => (table === "profiles" ? profile : list) }) } as unknown as SupabaseClient;
};

test("push is offered until a device is on or the user says not now", async () => {
  expect(await offerPush(account(null, []))).toBe(true);
  expect(await offerPush(account("2027-01-01T00:00:00Z", []))).toBe(false);
  expect(await offerPush(account(null, [{ id: "one" }]))).toBe(false);
  expect(await offerPush(account(null, [], {}))).toBe(false);
});
