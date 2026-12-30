import { describe, expect, it } from "vitest";
import { sameSecret, send, type Delivery, type PushRequest } from "@/supabase/functions/send-push/send";

const delivery: Delivery = {
  delivery_id: "d1",
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: "key",
  auth_secret: "secret",
  language: "en",
  kind: "reminder",
  item_id: "item-1",
  item_name: null,
  tag: "tag-1",
};

async function run(change: Partial<Delivery> = {}, answer: number | Error = 201) {
  let payload = "";
  const posted: [string, RequestInit][] = [];
  const result = await send(
    { ...delivery, ...change },
    (row, text): PushRequest => {
      payload = text;
      return { method: "POST", headers: { TTL: "60" }, body: null };
    },
    async (url, init) => {
      posted.push([url, init]);
      if (answer instanceof Error) throw answer;
      return { status: answer };
    },
  );
  return { result, posted, payload: payload ? JSON.parse(payload) : null };
}

describe("sending one push message", () => {
  it("says nothing about the item unless its name was handed over", async () => {
    const { result, payload, posted } = await run();
    expect(result).toBe("sent");
    expect(payload).toEqual({ title: "Renewly", body: "A date needs your attention", url: "/en/items/item-1", tag: "tag-1" });
    expect(posted[0][1].redirect).toBe("manual");
    expect(posted[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it.each(["reminder", "due_today", "overdue"] as const)("uses the same words for a %s without a name", async (kind) => {
    expect((await run({ kind })).payload.body).toBe("A date needs your attention");
    expect((await run({ kind, language: "fr" })).payload.body).toBe("Une date demande votre attention");
  });

  it("uses the user's language and the name", async () => {
    const { payload } = await run({ language: "fr", kind: "overdue", item_name: "Bail" });
    expect(payload.body).toBe("Bail est en retard");
    expect(payload.url).toBe("/fr/items/item-1");
  });

  it("sends a test message that opens Settings", async () => {
    const { payload } = await run({ kind: "test", item_id: null });
    expect(payload.url).toBe("/en/settings");
    expect(payload.body).toBe("Test message. Notifications work.");
  });

  it.each([
    "http://fcm.googleapis.com/x",
    "https://fcm.googleapis.com.example.com/x",
    "https://fcm.googleapis.com@example.com/x",
    "https://example.com/fcm.googleapis.com",
    "https://169.254.169.254/latest",
    "https://fcm.googleapis.com:8443/x",
    "not an address",
  ])("never calls %s", async (endpoint) => {
    const { result, posted } = await run({ endpoint });
    expect(result).toBe("gone");
    expect(posted).toEqual([]);
  });

  it.each([
    "https://web.push.apple.com/QA",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://wns2-ch1p.notify.windows.com/w/?token=x",
  ])("calls %s", async (endpoint) => {
    expect((await run({ endpoint })).posted.length).toBe(1);
  });

  it.each([
    [200, "sent"],
    [404, "gone"],
    [410, "gone"],
    [301, "retry"],
    [429, "retry"],
    [500, "retry"],
  ] as const)("answer %i means %s", async (status, expected) => {
    expect((await run({}, status)).result).toBe(expected);
  });

  it("tries again after a network failure", async () => {
    expect((await run({}, new Error("timeout"))).result).toBe("retry");
  });
});

describe("the function's secret", () => {
  it("accepts only the exact value, and nothing while unset", async () => {
    expect(await sameSecret("abc", "abc")).toBe(true);
    expect(await sameSecret("abd", "abc")).toBe(false);
    expect(await sameSecret(null, "abc")).toBe(false);
    expect(await sameSecret("", "")).toBe(false);
    expect(await sameSecret("abc", undefined)).toBe(false);
  });
});
