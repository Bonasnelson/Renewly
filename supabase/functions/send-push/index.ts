// Sends the queued push messages. The database job calls it; nothing else may.
import webpush from "npm:web-push@4.0.0";
import { sameSecret, send, type Delivery } from "./send.ts";

Deno.serve(async (request) => {
  const given = request.headers.get("x-send-push-secret");
  if (request.method !== "POST" || !(await sameSecret(given, Deno.env.get("SEND_PUSH_SECRET")))) {
    return new Response(null, { status: 401 });
  }

  // The new secret keys, or the older service key where a project has none. Only the older one
  // is a token that may also go in Authorization.
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  const key: string = secretKeys ? JSON.parse(secretKeys).default : Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth: Record<string, string> = key.startsWith("sb_") ? {} : { Authorization: `Bearer ${key}` };
  const rpc = async (name: string, body: unknown) => {
    const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: key, ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };

  const vapidDetails = {
    subject: Deno.env.get("VAPID_SUBJECT")!,
    publicKey: Deno.env.get("VAPID_PUBLIC_KEY")!,
    privateKey: Deno.env.get("VAPID_PRIVATE_KEY")!,
  };
  const build = (delivery: Delivery, payload: string) =>
    webpush.generateRequestDetails(
      { endpoint: delivery.endpoint, keys: { p256dh: delivery.p256dh, auth: delivery.auth_secret } },
      payload,
      { vapidDetails, TTL: 86_400 },
    );

  const deliveries: Delivery[] = await rpc("claim_push_deliveries", { p_limit: 50 });
  await Promise.all(
    deliveries.map(async (delivery) => {
      const result = await send(delivery, build, fetch);
      await rpc("record_push_delivery", { p_id: delivery.delivery_id, p_result: result });
    }),
  );
  return Response.json({ handled: deliveries.length });
});
