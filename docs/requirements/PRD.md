# Renewly 1.0 requirements

Status: approved at Gate 4, 2026-12-29. Scope by release: `docs/planning/implementation-roadmap.md`. Flows and date rules: `docs/design/renewly-1.0.md`. How it is built: `docs/architecture/technical-architecture.md`.

## Roles
One role: a signed-in user, who sees and changes only their own data. No admin screen in 1.0.

## Terms
- **Item:** something that expires, renews or bills.
- **Occurrence:** one due date of an item. An active item has exactly one open occurrence.
- **Self-renewing item:** an item with a recurrence that continues unless the user cancels it.
- **Reminder:** a day and time to be told about an occurrence. It is never the due date. It comes from a rule ("30 days before"), a chosen date, or a snooze.
- **Handled:** the user recorded renewed, cancelled or no action needed.
- **Needs a decision:** overdue; or the user has been told about the current due date (reminder or due-date notice) and no snooze is pending.
- **Short rhythm:** a recurrence of less than 60 days.

## Item fields
| Field | Required | Rules |
|---|---|---|
| Name | Yes | 1 to 120 characters |
| Category | Yes | Subscriptions, Insurance, Warranties, Personal documents, Vehicle documents, Memberships, Other |
| Due date | Yes | A date without a time |
| Due date type | Yes | Expiration, renewal or billing |
| Description, notes | No | Up to 300 and 2,000 characters; notes carry a hint not to enter identity numbers |
| Cost, currency | No | "Amount charged on each due date", 0 or more. Left empty means unknown, never 0. Currency defaults to the user's (CAD at first) |
| Recurrence | No | Monthly, annual, or every N days (7 to 365), weeks (1 to 52), months (1 to 60) or years (1 to 20) |
| Automatic renewal | No | Only with a recurrence |

Status (upcoming, due soon, overdue) is calculated from the user's own "today" and never stored.

## Item states
| State | How it starts | Reminders | Shown in | Way back |
|---|---|---|---|---|
| **Active** | Added, restored or reopened | Yes | Everywhere | |
| **Ended** | Cancelled, or no action needed on an item that does not repeat | Stopped | Items with the filter "Ended", history figures | "Correct this" reopens it |
| **Archived** | The user puts an active or ended item aside | Stopped | Items with the filter "Archived" | "Restore" returns it to the state it had |

- Restoring or reopening an active item creates its "days before" reminders again when they are still ahead. If none is ahead, the user is asked to choose a date.
- A self-renewing item restored after its due date returns on its next date still ahead.
- Limits: 500 active items and 2,000 items in all. Restoring and reopening respect them too.

## Actions by type
| Item | Main action | Beside it | Under "More" |
|---|---|---|---|
| Renews by itself | Keep it | Cancelled, Snooze | |
| Renewal | Renewed | Snooze | Cancelled, No action needed |
| Billing | Paid | Snooze | Cancelled, No action needed |
| Expiration | Replaced | Snooze | Cancelled, No action needed |

Keep it, Renewed, Paid and Replaced are all stored as "renewed".

## Features and acceptance criteria

### 1. Sign in
As a visitor, I sign in with Google so that I have no new password.
- Google is the only way in: every other sign-in method is switched off in production, and an automatic check confirms it.
- Until launch, only addresses on the owner's list can create an account. Others see "Renewly is not open yet".
- The sign-in page says the service is for people aged 14 and over and links to the privacy policy.
- First sign-in -> onboarding. Later sign-ins -> dashboard, or the page the link asked for.
- Google closed or refused -> back to the sign-in page with a message and a way to retry.
- Opening a private page signed out -> sign-in, then that page.
- "Sign out" -> this device leaves and stops receiving push.
- "Sign out everywhere" -> push stops on every device at once; other devices must sign in again within one hour.

### 2. Onboarding
As a new user, I set the basics once so that reminders arrive at the right hour.
- Language and timezone are suggested from the browser (`America/Toronto` if unknown); reminder time starts at 9:00, currency at CAD.
- Leaving halfway keeps the defaults and never blocks the app.
- It ends on the form for a first item, which can be skipped.

### 3. Add and manage items
As a user, I record what expires so that I stop keeping it in my head.
- Name, category, due date and its type are enough to save; the type is suggested from the category, and suggested reminders are already ticked and can be unticked.
- The same form edits an item.
- Missing or invalid field -> message beside it; nothing typed is lost.
- Past due date -> warning, then allowed. For a self-renewing item the next date still ahead is suggested instead.
- Double click on Save, or a repeated request -> one item.
- Delete -> confirmation that names the item; its history and reminders go too.
- Archive, restore and end follow "Item states".
- Search by name; filter by category, status, state and due date type; sort by date, name or cost. The filters are part of the page address, so figures can link to a list.
- The 501st active item is refused with an explanation.

### 4. Record what happened
As a user, I record what I did so that the app knows what comes next. Each item shows its actions from "Actions by type".
- **Renewed** (also Keep it, Paid, Replaced): the next due date is suggested from the recurrence and confirmed by the user, with an optional new cost that applies from then on. Without a recurrence, the user picks a new date or ends the item. The old occurrence stays in the history with its own cost.
- **Keep it before the due date:** the coming date stays in the calendar, the feed and amounts due until it passes, marked "kept".
- **Cancelled:** the item ends; pending reminders stop; history stays. The dialog says that Renewly cancels nothing with the provider.
- **No action needed:** the dialog names the date being skipped, how many reminders stop, and when the item returns. An item that does not repeat ends.
- **Several periods late:** the suggested date is the first one still ahead.
- **Self-renewing item not decided:** it is never overdue. The day after the due date, at the user's reminder time, it moves to its next date and shows "Renewed by itself on [date]".
- **Undo** is offered for 10 seconds. **"Correct this"** in the item's history does the same later: it reopens the last closed due date with its cost and its reminders still ahead. It works on the latest action only.
- **Changing the due date:** reminders set as "days before" are created again for the new date, including those already sent for the old one. Chosen dates stay, and the user is told. If no reminder is left, the user is asked to choose one.
- **Month ends:** an item due on the 31st falls on the last day of shorter months and returns to the 31st. Only choosing another date changes that day.
- History lists creation, changes of date or cost, outcomes, corrections and moved reminders, newest first.

### 5. Reminders
As a user, I choose when to be told so that I have time to act.

| Item | Suggested, days before | "Due soon" from |
|---|---|---|
| Personal documents, unless short rhythm | 180, 90, 30 | 180 days |
| Other yearly, long-interval and one-time items | 30, 14, 7, 1 | 30 days |
| Short rhythm | 3, 1 | 7 days |
| Short rhythm that renews by itself | 3 | 7 days |

- The first three sets can be changed in Settings; the last one uses the earliest reminder of the short-rhythm set.
- Up to 10 pending reminders per item, each as days before or a chosen date, with a time. Sent reminders and snoozes do not count.
- A reminder must be in the future: today is allowed only if its time is still ahead. A suggested one that has passed is skipped, and the form says so.
- "Days before" reminders are created again for each new occurrence; chosen dates are not.
- Snooze -> one new reminder: tomorrow, in 3 days, in a week or a chosen date. A new snooze replaces the pending one. The due date does not change.
- Only pending reminders can be moved. Moving a "days before" reminder asks: this one, or all future ones. "This one" becomes a chosen date and no longer follows the due date. "All future ones" is not offered past the due date.
- **Past the due date:** a self-renewing item refuses a reminder or snooze after its due date and says why. For any other item not yet overdue, the user is warned first.

### 6. Notifications
As a user, I am told once, on the day I chose.
- Each due reminder creates exactly one entry in the notification centre, even when the job runs twice.
- One notice on the due date, and one the day after if nothing was recorded. A changed due date gets its own notices.
- Self-renewing items get no day-after notice; those with a short rhythm get no due-date notice either.
- After an outage: self-renewing items move on first, then each open occurrence gets only its most current notice.
- Handled, ended, archived or deleted before the time -> nothing is sent.
- Each entry shows when it was sent. Unread badge; opening marks it read; "mark all as read".
- Each notification opens its item with the actions ready.

### 7. Browser push
As a user, I am told even when Renewly is closed.
- **Offer:** after the first reminder is saved, never on first load, with what will happen before the browser asks. "Not now" -> not offered again, still available in Settings.
- **iPhone, not installed yet:** steps to add Renewly to the home screen, then to open it from there.
- **Blocked in the browser:** Renewly says so and shows where to allow it; it cannot ask again by itself.
- **Switched on:** a test message is sent and the user confirms it arrived. "It did not arrive" -> what to check, and try again.
- **Devices:** Settings lists each device with its last successful message and a way to remove it. At most 10.
- **No device receiving push:** Settings and the dashboard say so in one line, with a button to turn it on.
- The message never shows cost or notes. It shows the item name only if the user ticked "Show item names on this device"; otherwise "A date needs your attention".
- A failed send is retried up to 5 times over 6 hours; a dead device is removed.

### 8. Calendar
As a user, I see dates in context and move reminders to suit my week.
- Month, week and agenda, and a "Today" button. Phone opens on agenda.
- Due dates, reminders and expected dates look different without relying on colour. Due dates cannot be dragged.
- **Expected dates:** the future repeats of an item, up to 24 months ahead, marked "expected". They cannot be moved and have no reminders yet.
- Dragging saves, confirms and offers Undo. Failed save -> back to the old date with a message.
- The same result through a date picker, which works by keyboard, screen reader and touch.
- Phone month: choosing a day lists its entries under the month; a reminder is moved by opening it.
- A day with more than 3 entries shows "+2 more", which lists them all.
- Filter by category; choosing an entry opens the item.

### 9. Calendar feed and file
As a user, I see my due dates in my own calendar.
- The link is absent, active, or replaced. It is shown once when created. Adding it to a second calendar later means creating a new link, and Settings say so.
- Replaced or switched off -> the old link stops at the next request.
- It holds due dates and pending reminders with item names and the address of the item, without costs or notes. Expected dates are left out.
- Settings explain that calendar apps may take a day to refresh, so it does not replace reminders.
- A single item can be downloaded as a calendar file.

### 10. Dashboard
As a user, I know in one look what needs a decision.
- Order: what needs a decision, overdue first, with actions on the spot; what comes next, with name, category, due date, days left, cost and status; costs and distribution.
- More than 4 decisions -> the first 4 and "See all".
- Figures: active items, due soon, overdue, pending reminders, yearly recurring cost, share handled on time.
- Charts: due in 0 to 7, 8 to 30, 31 to 60, 61 to 90 days and later; recurring cost by month with amounts written; items by category. Recent activity.
- Choosing a figure or bar opens the matching list, with the same count. Figures match the records right after a change.
- No items -> the first step, not zeros.

### 11. Analytics
As a user, I see my year ahead and whether I keep up.
- **Share handled on time**, the same calculation everywhere:
  - counted: due dates in the period that have passed, or are today and handled, placed in the month of the due date;
  - on time: handled on or before the due date, on the user's own calendar;
  - not on time: handled later, or still open and overdue;
  - left out: items added after their due date, and self-renewing dates nobody decided on, whose number is shown beside the figure.
- **Now:** active items, items needing a decision, overdue, due in 7, 30 and 90 days, pending reminders, items that renew by themselves, one-time dates.
- **Worth fixing**, near the top: overdue items, items with no reminder left, repeating items with no cost. Each opens the item.
- **How you kept up:** share by month and by category; how early or late dates are handled; the last reminder before each on-time action, or none; what was decided. This group carries its own look-back filter: past 30 days, 90 days or 12 months.
- **Ahead:** every date of the next 12 months on one grid, with a count per month.
- **Money:** recurring cost by month, year and category; largest costs; amounts due in 30 and 90 days; the part that renews by itself; yearly cost stopped by cancelling.
- **Periods:** "next 12 months" is the 12 whole months after this one; "past 12 months" is this month and the 11 before it. Nothing depends on the calendar year.
- Category and due date type apply to every figure. Figures open the matching list.
- Amounts due include one-time costs and leave out overdue items. Recurring totals leave out one-time costs. Items with an unknown cost are left out and their number is shown.
- One currency at a time: a selector appears when the user has more than one. Nothing is converted.
- Yearly cost: monthly 12 times; every N months 12 / N; every N years 1 / N; every N days or weeks 365 / days.
- Nothing came due yet -> "not enough history", not 0%.

### 12. Settings, export, leaving
As a user, I stay in control of my data.
- Shows the account's email. Language, timezone, currency, reminder time, the three default reminder sets, push devices, theme (light, dark, system), calendar link, sign out, sign out everywhere.
- Changing the timezone moves pending reminders to the same local hour.
- Export: everything as JSON, items and occurrences as CSV that is safe to open in a spreadsheet.
- Delete account: export offered, a word typed to confirm, everything removed at once; backups expire within 30 days, as the page says.
- Privacy policy in both languages, reachable without signing in.
- Access depends on the user's Google account. The policy says that Renewly cannot restore access if that account is lost.

## Main acceptance test
1. Create a subscription renewing on February 20 with a reminder on February 10.
2. In the calendar, drag the reminder to February 15.
3. After a reload, the reminder is on February 15 and the renewal date is still February 20.
4. Nothing is delivered for February 10; exactly one notification is delivered for February 15.

## Quality targets
Starting targets, not based on data; measured before launch.

| Area | Target |
|---|---|
| Reminder delay | 99% in the notification centre within 10 minutes of the chosen time |
| Duplicates | None in the notification centre; at most one visible per device |
| Speed | Main content within 2.5 seconds on a mid-range phone on 4G; a save confirmed within 1 second |
| Availability | 99% a month, as an aim: free plans give no guarantee |
| Data loss | At most 24 hours, or 48 if one nightly backup failed; restored within one day |
| Accessibility | WCAG 2.2 AA |
| Languages | Every text in English and French, dates and amounts in local format |
| Browsers | Last two versions of Chrome, Edge, Firefox and Safari; iOS 16.4 or later for push |

## Tests
| Kind | Covers | When |
|---|---|---|
| Unit | Recurrence, month ends (January 31, February 28, March 31), leap day, custom intervals, timezone and daylight-saving changes, status, totals, form validation | Every change |
| Database | A user cannot read, change or link to another user's data, while their own access works; the list of functions each role may call; limits; reminders past the due date; a changed due date; correcting an action; the delivery job run twice, late, and during a change | Every change |
| End to end | Main acceptance test, also with the date picker and a failed save; add, renew, undo, correct, archive and restore, export, delete; revoked feed link; both languages | Every change |
| Accessibility | Automatic check on each screen; keyboard and screen reader by hand | Each phase |
| Screens | Phone, tablet and desktop; both themes | Each phase |
| Real devices | Sign-in and push on iPhone and Android; the feed in Google, Apple and Outlook | Phases 1, 3 and 4 |
| Speed | Main screens with 500 items and 5,000 reminders | Phases 3 and 5 |
| Restore | Backup into an empty database, then sign in and see the items and their history | End of phase 2, before launch, then every 3 months |
| User acceptance | 3 to 5 likely users fill in the prototype's add form | Before phase 1 |
| | The owner after each phase; 3 to 5 invited users | Each phase; phase 6 |

Tests set "now" themselves, so that dates, delays and daylight-saving changes can be repeated.

## Constraints
$0 a month, no domain, no payments, ads or donations (decisions 2, 7 and 8).
