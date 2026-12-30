import type { SupabaseClient } from "@supabase/supabase-js";

export type Device = {
  id: string;
  endpoint: string;
  name: string;
  show_names: boolean;
  last_success_at: string | null;
};

export type NewDevice = { endpoint: string; p256dh: string; auth: string; name: string; showNames: boolean };

export type AddResult = { id: string } | { problem: "full" | "refused" | "failed" };

/** The columns are named: the keys of a device are not readable. */
export async function readDevices(client: SupabaseClient): Promise<Device[]> {
  const { data, error } = await client
    .from("push_devices")
    .select("id, endpoint, name, show_names, last_success_at")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data as Device[];
}

const problems: Record<string, "full" | "refused"> = { RN009: "full", "22023": "refused", "23514": "refused" };

/** The database checks the values; here only that the browser sent text. */
export async function addDevice(client: SupabaseClient, device: NewDevice): Promise<AddResult> {
  const { endpoint, p256dh, auth, name, showNames } = device;
  if (![endpoint, p256dh, auth, name].every((value) => typeof value === "string")) return { problem: "refused" };
  const { data, error } = await client.rpc("add_push_device", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_name: name,
    p_show_names: showNames === true,
  });
  return error ? { problem: problems[error.code] ?? "failed" } : { id: data as string };
}

/** True until a device is on or the user has said not now. An error means no: the offer can wait. */
export async function offerPush(client: SupabaseClient): Promise<boolean> {
  const [profile, devices] = await Promise.all([
    client.from("profiles").select("push_declined_at").maybeSingle(),
    client.from("push_devices").select("id").limit(1),
  ]);
  if (profile.error || devices.error || !profile.data) return false;
  return !profile.data.push_declined_at && devices.data.length === 0;
}
