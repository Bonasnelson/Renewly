# Files on an item

Spec: `docs/specs/2026-12-30-attachments.md`.

## Audit
The item panel stacks reminders, money, checklist and history, each a heading with rows and one short form. Files are one more block of the same kind.

## References
The panel's own checklist block and the import screen's file field. No new tokens.

## Problem and task
Keep the receipt or contract next to the date it belongs to, and get it back.

## Structure
Between Checklist and History: heading, the files, the upload form, the count.

## Flows
- Attach: choose, Attach file. A refusal is said under the form and the choice stays.
- Download: the link saves the file under its name.
- Delete: confirm in a dialog. Deleting an item or the account removes its files first, and the dialog says so.

## Wireframe
```
Files
name.pdf                    [Download] [Delete]
12 kB, Dec 30, 2026
PDF, JPEG or PNG, up to 4 MB
[ Choose file                                  ]
Do not add identity documents. Not scanned. Keep your original.
[Attach file]
1 of 10 files used in your account.
```

## States
- Before the database has the tables: no block at all.
- Empty: "No file is attached."
- Working: buttons disabled, "Working…".
- Refused: no file chosen, empty, over 4 MB, wrong type, account full, no room left, item gone, too many changes, failed.
- Ten files in the account: the form gives way to the reason.

## Motion
None.

## Decisions
- The count is for the account, because the limit is.
- The size is checked before sending: a larger body would not reach the server action.
- The browser's own file field: it works with a keyboard and a screen reader as it is.

## After the build
Checked at 1440 and 390 px with an automated accessibility scan. Not checked: Safari, Firefox, a real phone, the live storage.
