// The item calls of the stand-in: enough for the screens. Limits, history and dates are the database's own tests.
import { randomUUID } from "node:crypto";

const day = 86_400_000;

function row(item) {
  const today = new Date().toISOString().slice(0, 10);
  const days = (Date.parse(item.due_date) - Date.parse(today)) / day;
  const state = item.archived ? "archived" : item.ended ? "ended" : item.paused_at ? "paused" : "active";
  const status = state !== "active" ? null : days < 0 ? "overdue" : days <= 30 ? "due_soon" : "upcoming";
  const cancel_by = item.notice_days == null ? null : new Date(Date.parse(item.due_date) - item.notice_days * day).toISOString().slice(0, 10);
  return { ...item, state, status, cancel_by };
}

const fields = (body) =>
  Object.fromEntries(
    ["name", "category", "due_type", "due_date", "description", "notes", "cost", "currency", "recurrence_unit", "recurrence_interval", "auto_renew"].map(
      (name) => [name, body[`p_${name}`]],
    ),
  );

/** As the database: no terms in the call keep the ones there. A set risk level is stored under its column name. */
const terms = (body) => {
  const { risk, ...rest } = body.p_terms ?? {};
  return risk === undefined ? rest : { ...rest, risk_override: risk };
};

const reminders = (body) =>
  body.p_reminders.map((reminder) => ({
    id: randomUUID(),
    source: reminder.date ? "chosen" : "rule",
    days_before: reminder.days_before,
    remind_on: reminder.date ?? new Date(Date.parse(body.p_due_date) - reminder.days_before * day).toISOString().slice(0, 10),
    remind_at: `${reminder.time ?? "09:00"}:00`,
  }));

const log = (item, type, details) =>
  item.events.push({ id: item.events.length + 1, type, details, at: new Date().toISOString(), corrected_at: null });

/** Undefined when the call is not about items. */
export function answerItems(user, method, path, body, query) {
  if (!user || !path.startsWith("/rest/v1/")) return;
  const items = (user.items ??= []);
  const equals = (name) => query.get(name)?.replace(/^eq\./, "");
  const name = path.slice("/rest/v1/".length);

  if (name === "rpc/renew_due_items") return [200, 0];
  const sets = (user.sets ??= []);
  if (name === "reminder_sets") return [200, [...sets].sort((a, b) => a.name.localeCompare(b.name))];
  if (name === "rpc/save_reminder_set") {
    if (sets.some((set) => set.id !== body.p_id && set.name.toLowerCase() === body.p_name.toLowerCase())) return [409, { code: "23505", message: "taken" }];
    const saved = { id: body.p_id, name: body.p_name, days: body.p_days, remind_at: body.p_time && `${body.p_time}:00` };
    const at = sets.findIndex((set) => set.id === body.p_id);
    sets.splice(at < 0 ? sets.length : at, at < 0 ? 0 : 1, saved);
    return [204];
  }
  if (name === "rpc/delete_reminder_set") {
    const at = sets.findIndex((set) => set.id === body.p_id);
    if (at < 0) return [400, { code: "P0002", message: "gone" }];
    sets.splice(at, 1);
    return [204];
  }
  // A fixed rule of the stand-in, one year on. The real dates are the database's own tests.
  if (name === "rpc/suggest_next_date") return [200, `${Number(body.p_due_date.slice(0, 4)) + 1}${body.p_due_date.slice(4)}`];
  if (name === "item_list") {
    let found = items.map(row);
    for (const column of ["id", "state", "status", "category", "due_type"]) {
      const wanted = query.get(column);
      if (!wanted) continue;
      const list = wanted.startsWith("in.") ? wanted.slice(4, -1).split(",").map((one) => one.replaceAll('"', "")) : [equals(column)];
      found = found.filter((item) => list.includes(item[column]));
    }
    const like = query.get("name")?.match(/^ilike\.%(.*)%$/)?.[1].replace(/\\(.)/g, "$1").toLowerCase();
    if (like) found = found.filter((item) => item.name.toLowerCase().includes(like));
    found.sort((a, b) => a.due_date.localeCompare(b.due_date));
    const from = Number(query.get("offset") ?? 0);
    const page = found.slice(from, from + Number(query.get("limit") ?? found.length));
    const range = page.length ? `${from}-${from + page.length - 1}` : "*";
    return [200, page, { "content-range": `${range}/${found.length}` }];
  }

  // Enough of figures() and kept_up() for the screens; the sums and dates are the database's own tests.
  if (name === "rpc/figures") {
    const today = new Date().toISOString().slice(0, 10);
    const rows = items.map(row).sort((a, b) => a.due_date.localeCompare(b.due_date));
    const yearly = { day: 365, week: 365 / 7, month: 12, year: 1 };
    return [200, {
      today,
      items: rows.map((item) => ({
        id: item.id, name: item.name, category: item.category, due_type: item.due_type, currency: item.currency ?? "CAD",
        cost: item.cost, state: item.state, status: item.status, due_date: item.due_date,
        yearly_cost: item.cost === null || !item.recurrence_unit ? null : (item.cost * yearly[item.recurrence_unit]) / item.recurrence_interval,
        repeats: Boolean(item.recurrence_unit), auto_renew: Boolean(item.auto_renew),
        days_left: (Date.parse(item.due_date) - Date.parse(today)) / day,
        pending_reminders: item.reminders.length, cancelled: false,
      })),
      dates: rows
        .filter((item) => item.state === "active" && item.due_date >= today)
        .map((item) => ({ item_id: item.id, date: item.due_date, cost: item.cost, currency: item.currency ?? "CAD", expected: false, kept: false })),
    }];
  }
  if (name === "rpc/kept_up") return [200, []];
  if (name === "item_events" && !query.has("item_id")) {
    const events = items.flatMap((item) => item.events.map((event) => ({ ...event, item_id: item.id })));
    return [200, events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, Number(query.get("limit") ?? events.length))];
  }

  if (name === "rpc/calendar_entries") {
    const entries = items
      .filter((item) => !item.archived)
      .flatMap((item) => {
        const common = { item_id: item.id, name: item.name, category: item.category };
        return [
          { ...common, kind: "due", on_date: item.due_date, reminder_id: null },
          ...(item.kept ?? []).map((on_date) => ({ ...common, kind: "due", on_date, reminder_id: null, kept: true })),
          ...item.reminders.map((reminder) => ({ ...common, kind: "reminder", on_date: reminder.remind_on, reminder_id: reminder.id })),
        ];
      })
      .filter((entry) => entry.on_date >= body.p_from && entry.on_date <= body.p_to);
    return [200, entries.sort((a, b) => a.on_date.localeCompare(b.on_date))];
  }
  const inbox = (user.notifications ??= []);
  if (name === "notifications") {
    const found = query.has("read_at") ? inbox.filter((entry) => !entry.read_at) : inbox;
    return [200, found, { "content-range": `${found.length ? `0-${found.length - 1}` : "*"}/${found.length}` }];
  }
  if (name === "rpc/mark_notification_read" || name === "rpc/mark_all_notifications_read") {
    for (const entry of inbox) {
      if (name.endsWith("all_notifications_read") || entry.id === body.p_id) entry.read_at = new Date().toISOString();
    }
    return [204];
  }
  if (name === "rpc/snooze_reminder") {
    const snoozed = items.find((item) => item.id === body.p_item_id);
    if (!snoozed) return [400, { code: "P0002", message: "gone" }];
    snoozed.reminders = snoozed.reminders.filter((reminder) => reminder.source !== "snooze");
    snoozed.reminders.push({ id: randomUUID(), status: "pending", source: "snooze", remind_on: body.p_date, remind_at: `${body.p_time ?? "09:00"}:00` });
    return [200, (snoozed.version += 1)];
  }
  if (name === "rpc/move_reminder") {
    const reminder = items.flatMap((item) => item.reminders).find((one) => one.id === body.p_reminder_id);
    if (!reminder) return [400, { code: "P0002", message: "gone" }];
    Object.assign(reminder, { remind_on: body.p_date, source: "chosen" });
    return [204];
  }

  const mine = items.find((item) => item.id === (body.p_id ?? equals("item_id") ?? equals("occurrence_id")));
  if (name === "reminder_rules") return [200, (mine?.reminders ?? []).filter((reminder) => reminder.source === "rule")];
  // One open date per item, under the item's own id.
  if (name === "occurrences") return [200, mine ? [{ id: mine.id, due_date: mine.due_date }] : []];
  if (name === "reminders") return [200, mine?.reminders ?? []];

  if (name === "item_events") return [200, [...(mine?.events ?? [])].reverse()];
  if (method !== "POST") return;
  if (name === "rpc/bulk_change") {
    const picked = body.p_items.map((one) => items.find((item) => item.id === one.id));
    // All or nothing, as in the database.
    if (picked.some((item) => !item)) return [400, { code: "P0002", message: "gone" }];
    if (picked.some((item, at) => item.version !== body.p_items[at].version)) return [400, { code: "RN001", message: "changed" }];
    for (const item of picked) {
      item.version += 1;
      if (body.p_action === "category") item.category = body.p_value;
      if (body.p_action === "reminders") item.reminders = reminders({ p_due_date: item.due_date, p_reminders: body.p_value });
      if (body.p_action === "move_dates") item.due_date = new Date(Date.parse(item.due_date) + body.p_value * day).toISOString().slice(0, 10);
      if (body.p_action === "archive") item.archived = true;
      if (body.p_action === "delete") items.splice(items.indexOf(item), 1);
    }
    return [200, picked.length];
  }
  if (name === "rpc/import_items") {
    // The ids already there add nothing, as in the database.
    const added = body.p_items.filter((entry) => !items.some((item) => item.id === entry.p_id));
    for (const entry of added) items.push({ id: entry.p_id, version: 1, ...fields(entry), currency: entry.p_currency ?? "CAD", reminders: reminders(entry), events: [] });
    return [200, added.length];
  }
  if (name === "rpc/add_item") {
    // The same id again adds nothing, as in the database.
    if (!mine) {
      const added = { id: body.p_id, version: 1, ...fields(body), ...terms(body), reminders: reminders(body), events: [] };
      log(added, "created", { due_date: added.due_date });
      items.push(added);
      // The stand-in has no delivery job: an item named "... (notice)" comes with one entry.
      if (added.name.includes("(notice)")) {
        (user.notifications ??= []).push({ id: randomUUID(), item_id: added.id, kind: "reminder", created_at: new Date().toISOString(), read_at: null });
      }
    }
    return [204];
  }
  if (!["rpc/edit_item", "rpc/archive_item", "rpc/restore_item", "rpc/delete_item", "rpc/renew_item", "rpc/cancel_item", "rpc/correct_last_action", "rpc/pause_item", "rpc/resume_item", "rpc/set_cancel_pending", "rpc/reactivate_item"].includes(name)) return;
  if (!mine) return [400, { code: "P0002", message: "gone" }];
  if (mine.version !== body.p_version) return [400, { code: "RN001", message: "changed" }];
  mine.version += 1;
  if (name === "rpc/edit_item") Object.assign(mine, fields(body), terms(body), { reminders: reminders(body) });
  if (name === "rpc/archive_item") mine.archived = true;
  if (name === "rpc/restore_item") mine.archived = false;
  if (name === "rpc/delete_item") items.splice(items.indexOf(mine), 1);
  if (name === "rpc/renew_item" || name === "rpc/cancel_item") {
    mine.before = { due_date: mine.due_date, ended: mine.ended, kept: mine.kept ?? [] };
    // A self-renewing date kept before it passed stays in the calendar until it does.
    if (name === "rpc/renew_item" && mine.auto_renew && mine.due_date >= new Date().toISOString().slice(0, 10)) {
      mine.kept = [...(mine.kept ?? []), mine.due_date];
    }
    log(mine, name === "rpc/renew_item" ? "renewed" : "cancelled", { due_date: mine.due_date });
    if (name === "rpc/renew_item") Object.assign(mine, { due_date: body.p_next_due_date, cost: body.p_new_cost ?? mine.cost });
    else Object.assign(mine, { ended: true, paused_at: null, cancel_requested_at: null });
  }
  if (name === "rpc/pause_item") {
    mine.paused_at = new Date().toISOString();
    log(mine, "paused", {});
  }
  if (name === "rpc/resume_item") {
    Object.assign(mine, { paused_at: null, due_date: body.p_due_date });
    log(mine, "resumed", {});
  }
  if (name === "rpc/set_cancel_pending") {
    mine.cancel_requested_at = body.p_pending ? new Date().toISOString() : null;
    log(mine, body.p_pending ? "cancel_requested" : "cancel_withdrawn", {});
  }
  if (name === "rpc/reactivate_item") {
    Object.assign(mine, { ended: false, due_date: body.p_due_date });
    log(mine, "reactivated", { due_date: body.p_due_date });
  }
  if (name === "rpc/correct_last_action") {
    const last = mine.events.findLast((event) => ["renewed", "cancelled"].includes(event.type) && !event.corrected_at);
    if (!last) return [400, { code: "RN006", message: "nothing to correct" }];
    last.corrected_at = new Date().toISOString();
    Object.assign(mine, mine.before);
    log(mine, "corrected", { due_date: last.details.due_date });
  }
  return [200, mine.version];
}
