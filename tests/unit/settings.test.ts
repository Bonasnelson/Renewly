import { expect, test, vi } from "vitest";
import { saveProfile, signOutHere, zoneOptions, type SettingsClient } from "@/lib/settings/settings";

function fake({
  user = { id: "user-a" } as object | null,
  userError = null as { status?: number } | null,
  rpcError = null as { code?: string } | null,
  signOutError = null as object | null,
  sessionLeft = null as object | null,
} = {}) {
  return {
    auth: {
      getUser: vi.fn(async () => ({ data: { user }, error: userError })),
      signOut: vi.fn(async () => ({ error: signOutError })),
      getSession: vi.fn(async () => ({ data: { session: sessionLeft } })),
    },
    rpc: vi.fn(async () => ({ error: rpcError })),
  } satisfies SettingsClient;
}

const form = (values: Record<string, string> = {}) => {
  const data = new FormData();
  const all = { language: "fr", timezone: "America/Halifax", theme: "dark", ...values };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  return data;
};

test("a signed-in user's three choices go to save_profile", async () => {
  const client = fake();
  expect(await saveProfile(client, form())).toBe("saved");
  expect(client.rpc).toHaveBeenCalledWith("save_profile", {
    language: "fr",
    timezone: "America/Halifax",
    theme: "dark",
  });
});

test("without a signed-in user nothing is saved", async () => {
  const client = fake({ user: null, userError: { status: 400 } });
  expect(await saveProfile(client, form())).toBe("signed-out");
  expect(client.rpc).not.toHaveBeenCalled();
});

test.each([0, 503])("an auth server that does not answer (%i) is a failed save", async (status) => {
  const client = fake({ user: null, userError: { status } });
  expect(await saveProfile(client, form())).toBe("failed");
});

test.each([
  ["language", "de"],
  ["theme", "blue"],
  ["timezone", ""],
])("a %s outside the choices never reaches the database", async (name, value) => {
  const client = fake();
  expect(await saveProfile(client, form({ [name]: value }))).toBe("failed");
  expect(client.rpc).not.toHaveBeenCalled();
});

test("the database's refusal of a time zone is told apart from other failures", async () => {
  expect(await saveProfile(fake({ rpcError: { code: "22023" } }), form())).toBe("zone");
  expect(await saveProfile(fake({ rpcError: { code: "P0002" } }), form())).toBe("failed");
});

test("a request that throws is a failed save", async () => {
  const client = fake();
  client.rpc.mockRejectedValue(new Error("fetch failed"));
  expect(await saveProfile(client, form())).toBe("failed");
});

test("sign out ends this device's session only", async () => {
  const client = fake();
  expect(await signOutHere(client)).toBe(true);
  expect(client.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

test("a server error still counts when the device has dropped its session", async () => {
  expect(await signOutHere(fake({ signOutError: {} }))).toBe(true);
});

test("a session still on the device is reported", async () => {
  expect(await signOutHere(fake({ signOutError: {}, sessionLeft: {} }))).toBe(false);
});

test("a saved time zone outside the list stays selectable, so Save does not change it", () => {
  expect(zoneOptions("Europe/Paris")).toContain("Europe/Paris");
  expect(zoneOptions("America/Toronto")).toHaveLength(zoneOptions("Europe/Paris").length - 1);
});
