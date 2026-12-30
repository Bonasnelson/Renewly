// What a push message says and what the push service's answer means. No Deno here, so that the
// unit tests can run it.

export type Delivery = {
  delivery_id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  language: string;
  kind: "reminder" | "due_today" | "overdue" | "test";
  item_id: string | null;
  /** Null unless the user chose to show names on this device. */
  item_name: string | null;
  tag: string;
};
export type PushRequest = { method: string; headers: Record<string, string>; body: BodyInit | null };
export type Result = "sent" | "gone" | "retry";

// The same list as private.is_push_endpoint in the database, checked again here.
const pushHosts =
  /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

function allowed(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && pushHosts.test(url.hostname);
  } catch {
    return false;
  }
}

// Without a name, every message says the same, so that it gives nothing away on a locked screen.
const hidden = { en: "A date needs your attention", fr: "Une date demande votre attention" };

const texts = {
  en: {
    many: (count: number) => `${count} reminders need your attention`,
    reminder: (name: string | null) => (name ? `Reminder: ${name}` : hidden.en),
    due_today: (name: string | null) => (name ? `${name} is due today` : hidden.en),
    overdue: (name: string | null) => (name ? `${name} is overdue` : hidden.en),
    test: () => "Test message. Notifications work.",
  },
  fr: {
    many: (count: number) => `${count} rappels demandent votre attention`,
    reminder: (name: string | null) => (name ? `Rappel : ${name}` : hidden.fr),
    due_today: (name: string | null) =>
      name ? `${name} arrive à échéance aujourd’hui` : hidden.fr,
    overdue: (name: string | null) => (name ? `${name} est en retard` : hidden.fr),
    test: () => "Message d’essai. Les notifications fonctionnent.",
  },
};

export async function send(
  delivery: Delivery,
  build: (delivery: Delivery, payload: string) => PushRequest,
  post: (url: string, init: RequestInit) => Promise<{ status: number }>,
  /** More than one: the message says how many and opens the notification centre. */
  count = 1,
): Promise<Result> {
  // Such a device can never be sent to, so it is removed like a dead one.
  if (!allowed(delivery.endpoint)) return "gone";
  const language = delivery.language === "fr" ? "fr" : "en";
  const payload = JSON.stringify({
    title: "Renewly",
    body: count > 1 ? texts[language].many(count) : texts[language][delivery.kind](delivery.item_name),
    url:
      count > 1
        ? `/${language}/notifications`
        : delivery.item_id
          ? `/${language}/items/${delivery.item_id}`
          : `/${language}/settings`,
    tag: delivery.tag,
  });
  try {
    const { status } = await post(delivery.endpoint, {
      ...build(delivery, payload),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    if (status >= 200 && status < 300) return "sent";
    return status === 404 || status === 410 ? "gone" : "retry";
  } catch {
    return "retry";
  }
}

/** One push for each device, however many of its reminders are due in this run. Each delivery is
 * still recorded on its own. A test message is never grouped. */
export async function sendAll(
  deliveries: Delivery[],
  build: (delivery: Delivery, payload: string) => PushRequest,
  post: (url: string, init: RequestInit) => Promise<{ status: number }>,
  record: (deliveryId: string, result: Result) => Promise<unknown>,
) {
  const groups = new Map<string, Delivery[]>();
  for (const delivery of deliveries) {
    const key = delivery.kind === "test" ? delivery.delivery_id : delivery.endpoint;
    groups.set(key, [...(groups.get(key) ?? []), delivery]);
  }
  await Promise.all(
    [...groups.values()].map(async (group) => {
      const result = await send(group[0], build, post, group.length);
      await Promise.all(group.map((delivery) => record(delivery.delivery_id, result)));
    }),
  );
}

/** Compares digests, so that the time taken says nothing about the secret. */
export async function sameSecret(given: string | null, secret: string | undefined) {
  if (!given || !secret) return false;
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(given), digest(secret)]);
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}
