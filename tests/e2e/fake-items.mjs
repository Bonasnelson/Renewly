// The item calls of the stand-in: enough for the screens. Limits, history and dates are the database's own tests.
const day = 86_400_000;

function row(item) {
  const today = new Date().toISOString().slice(0, 10);
  const days = (Date.parse(item.due_date) - Date.parse(today)) / day;
  const state = item.archived ? "archived" : "active";
  const status = item.archived ? null : days < 0 ? "overdue" : days <= 30 ? "due_soon" : "upcoming";
  return { ...item, state, status };
}

const fields = (body) =>
  Object.fromEntries(
    ["name", "category", "due_type", "due_date", "description", "notes", "cost", "currency", "recurrence_unit", "recurrence_interval", "auto_renew"].map(
      (name) => [name, body[`p_${name}`]],
    ),
  );

const reminders = (body) =>
  body.p_reminders.map((reminder) => ({
    source: reminder.date ? "chosen" : "rule",
    days_before: reminder.days_before,
    remind_on: reminder.date ?? new Date(Date.parse(body.p_due_date) - reminder.days_before * day).toISOString().slice(0, 10),
    remind_at: `${reminder.time ?? "09:00"}:00`,
  }));

/** Undefined when the call is not about items. */
export function answerItems(user, method, path, body, query) {
  if (!user || !path.startsWith("/rest/v1/")) return;
  const items = (user.items ??= []);
  const equals = (name) => query.get(name)?.replace(/^eq\./, "");
  const name = path.slice("/rest/v1/".length);

  if (name === "rpc/renew_due_items") return [200, 0];
  if (name === "item_list") {
    let found = items.map(row);
    for (const column of ["id", "state", "status", "category", "due_type"]) {
      if (query.has(column)) found = found.filter((item) => item[column] === equals(column));
    }
    const like = query.get("name")?.match(/^ilike\.%(.*)%$/)?.[1].replace(/\\(.)/g, "$1").toLowerCase();
    if (like) found = found.filter((item) => item.name.toLowerCase().includes(like));
    found.sort((a, b) => a.due_date.localeCompare(b.due_date));
    const from = Number(query.get("offset") ?? 0);
    const page = found.slice(from, from + Number(query.get("limit") ?? found.length));
    const range = page.length ? `${from}-${from + page.length - 1}` : "*";
    return [200, page, { "content-range": `${range}/${found.length}` }];
  }

  const mine = items.find((item) => item.id === (body.p_id ?? equals("item_id") ?? equals("occurrence_id")));
  if (name === "reminder_rules") return [200, (mine?.reminders ?? []).filter((reminder) => reminder.source === "rule")];
  // One open date per item, under the item's own id.
  if (name === "occurrences") return [200, mine ? [{ id: mine.id }] : []];
  if (name === "reminders") return [200, mine?.reminders ?? []];

  if (method !== "POST") return;
  if (name === "rpc/add_item") {
    // The same id again adds nothing, as in the database.
    if (!mine) items.push({ id: body.p_id, version: 1, ...fields(body), reminders: reminders(body) });
    return [204];
  }
  if (!["rpc/edit_item", "rpc/archive_item", "rpc/restore_item", "rpc/delete_item"].includes(name)) return;
  if (!mine) return [400, { code: "P0002", message: "gone" }];
  if (mine.version !== body.p_version) return [400, { code: "RN001", message: "changed" }];
  mine.version += 1;
  if (name === "rpc/edit_item") Object.assign(mine, fields(body), { reminders: reminders(body) });
  if (name === "rpc/archive_item") mine.archived = true;
  if (name === "rpc/restore_item") mine.archived = false;
  if (name === "rpc/delete_item") items.splice(items.indexOf(mine), 1);
  return [204];
}
