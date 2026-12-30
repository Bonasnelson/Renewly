import { expect, test, vi } from "vitest";
import { confirms, deleteEverything, reminderDays, saveProfile, signOutAll, signOutHere, zoneOptions, type SettingsClient } from "@/lib/settings/settings";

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
  const all = {
    language: "fr",
    timezone: "America/Halifax",
    theme: "dark",
    currency: "USD",
    reminder_time: "07:30",
    reminder_days_documents: "90, 180",
    reminder_days_long: "30,7",
    reminder_days_short: "",
    ...values,
  };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  return data;
};

test("a signed-in user's choices go to save_profile", async () => {
  const client = fake();
  expect(await saveProfile(client, form())).toBe("saved");
  expect(client.rpc).toHaveBeenCalledWith("save_profile", {
    language: "fr",
    timezone: "America/Halifax",
    theme: "dark",
    currency: "USD",
    reminder_time: "07:30",
    reminder_days_documents: [180, 90],
    reminder_days_long: [30, 7],
    reminder_days_short: [],
  });
});

test.each(["0", "3651", "7, 7", "1.5", "-1", "a week", "1,2,3,4,5,6,7,8,9,10,11"])(
  "%j is not a list of days before",
  (text) => expect(reminderDays(text)).toBeNull(),
);

test("a list of days that cannot be saved names its field and saves nothing", async () => {
  const client = fake();
  expect(await saveProfile(client, form({ reminder_days_long: "30, soon" }))).toBe("days-long");
  expect(client.rpc).not.toHaveBeenCalled();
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
  ["currency", "XXX"],
  ["reminder_time", "25:00"],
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

test("sign out everywhere removes every device, then ends every session", async () => {
  const client = fake();
  expect(await signOutAll(client)).toBe(true);
  expect(client.rpc).toHaveBeenCalledWith("sign_out_everywhere");
  expect(client.auth.signOut).toHaveBeenCalledWith({ scope: "global" });
});

test("sessions stay when the devices could not be removed", async () => {
  const client = fake({ rpcError: {} });
  expect(await signOutAll(client)).toBe(false);
  expect(client.auth.signOut).not.toHaveBeenCalled();
});

test("other sessions that may still be open are reported, even if this one is gone", async () => {
  expect(await signOutAll(fake({ signOutError: {} }))).toBe(false);
});

test("the typed word confirms in any case, and nothing else does", () => {
  expect(confirms(" delete ", "DELETE")).toBe(true);
  expect(confirms("Supprimer", "SUPPRIMER")).toBe(true);
  expect(confirms("delet", "DELETE")).toBe(false);
  expect(confirms("", "DELETE")).toBe(false);
  expect(confirms(undefined, "DELETE")).toBe(false);
});

test("deleting the account removes it, then drops this device's session", async () => {
  const client = fake();
  expect(await deleteEverything(client)).toBe(true);
  expect(client.rpc).toHaveBeenCalledWith("delete_account");
  expect(client.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

test("a failed deletion keeps the session", async () => {
  const client = fake({ rpcError: {} });
  expect(await deleteEverything(client)).toBe(false);
  expect(client.auth.signOut).not.toHaveBeenCalled();
});

test("a saved time zone outside the list stays selectable, so Save does not change it", () => {
  expect(zoneOptions("Europe/Paris")).toContain("Europe/Paris");
  expect(zoneOptions("America/Toronto")).toHaveLength(zoneOptions("Europe/Paris").length - 1);
});
