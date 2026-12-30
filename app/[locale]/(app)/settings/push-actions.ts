"use server";

import { addDevice, type AddResult, type NewDevice } from "@/lib/push/devices";
import { createClient } from "@/lib/supabase/server";

// Arguments come from the browser. Rights are the database's: each call works on the user's own rows only.
async function call(name: string, values?: Record<string, unknown>): Promise<boolean> {
  const client = await createClient();
  return Boolean(client) && !(await client!.rpc(name, values)).error;
}

export async function addPushDevice(device: NewDevice): Promise<AddResult> {
  const client = await createClient();
  return client ? addDevice(client, device) : { problem: "failed" };
}

export async function removePushDevice(id: string): Promise<boolean> {
  return call("remove_push_device", { p_id: String(id) });
}

export async function testPushDevice(id: string): Promise<boolean> {
  return call("send_test_message", { p_device_id: String(id) });
}

export async function declinePushOffer(): Promise<boolean> {
  return call("decline_push_offer");
}
