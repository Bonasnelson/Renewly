// The account calls of the stand-in. Who may read or delete what is checked by the database's own tests.

/** The shape export_data() returns, from the items the stand-in holds. */
function exportData(user) {
  const items = user.items ?? [];
  return {
    exported_at: new Date().toISOString(),
    email: user.email,
    profile: user.profile,
    items: items.map((item) => ({
      ...Object.fromEntries(Object.entries(item).filter(([key]) => !["due_date", "reminders", "events", "ended", "archived"].includes(key))),
      ended_at: item.ended ? new Date().toISOString() : null,
      archived_at: item.archived ? new Date().toISOString() : null,
    })),
    occurrences: items.map((item) => ({
      item_id: item.id,
      due_date: item.due_date,
      outcome: item.ended ? "cancelled" : null,
      resolved_on: null,
      cost: null,
      currency: null,
    })),
  };
}

export function answerAccount(user, method, path, forget) {
  if (user && path === "/rest/v1/rpc/export_data") return [200, exportData(user)];
  if (user && path === "/rest/v1/rpc/note_export") return [200, null];
  if (user && path === "/rest/v1/rpc/sign_out_everywhere") {
    user.devices = [];
    return [204];
  }
  if (user && path === "/rest/v1/rpc/delete_account") {
    forget(user);
    return [204];
  }
  if (user && path === "/rest/v1/rpc/finish_onboarding") return [204];
  return undefined;
}
