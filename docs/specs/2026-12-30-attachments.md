# Attachments (release 2.0, package G)

Status: approved by the owner on 2026-12-30: the small version, identity documents discouraged on screen, no backup of files. Design, limits and privacy rules: `docs/architecture/documents-design.md`. This file is the contract between the database and the screens; change it before changing either side.

## Contract

Bucket `documents`: private, 4,194,304 bytes a file, types `application/pdf`, `image/jpeg`, `image/png`. Object name: `<user id>/<document id>`.

Table `documents`, read by its owner only and written only through functions: `id`, `user_id`, `item_id`, `name` (1 to 120 characters), `type`, `size`, `created_at`, `stored_at` (null until the file is there). Screens list rows where `stored_at` is set. Deleting an item removes its rows. A trigger logs `deleted` for every stored row that goes, except with the account.

Table `document_events`, read by its owner only, kept 12 months: `id`, `user_id`, `document_id` (no foreign key), `name`, `action` (`added`, `downloaded`, `deleted`), `at`.

| Function | Who | What it does | Errors |
|---|---|---|---|
| `reserve_document(p_item_id uuid, p_name text, p_type text, p_size integer) returns uuid` | signed in | Reserves one of 10 places; a stored file waiting for the sweep still takes one | `P0002` not your item, `22023` bad name, type or size, `RN015` already 10 files, `RN016` all storage in use (700 MB) |
| `document_stored(p_id uuid)` | signed in | Sets `stored_at` once the object exists; logs `added` | `P0002` |
| `delete_document(p_id uuid)` | signed in | Removes the row. The caller removes the object first | `P0002` |
| `note_document_download(p_id uuid)` | signed in | Logs `downloaded` | `P0002` |
| `sweep_documents() returns table (path text)` | service key | Drops reservations older than a day that were never marked stored, with an object or without; returns objects with no row | |
| `storage_full() returns boolean` | anyone | True at 700 MB stored | |

Storage rules: insert only at the path of the caller's own reservation, no update, read and delete only in the caller's own folder. `export_data()` adds `documents` (name, type, size, item_id, created_at) and `document_events`.

## Behaviour

- **Upload** (server action): session, size, first bytes and name are checked with `lib/documents/file.ts`, then reserve, upload with the person's session (no upsert), `document_stored`. A failed upload removes the reservation.
- **Download** (route handler): `note_document_download`, then a redirect to a signed link of 60 seconds with `download` set to the file's name.
- **Delete:** remove the object through the Storage API, then `delete_document`. Deleting an item with files says so first, deletes the item, then removes the objects, so a refused deletion loses nothing.
- **Delete account:** remove every file first; if one cannot be removed, stop and say so.
- **Sweep:** `send-push` accepts `{"sweep": true}` with the same secret, removes what `sweep_documents()` returns through the Storage API. A daily job calls it, with the address and secret already in the vault.
- **Before the migration is applied:** the attachments section is not shown, and nothing else breaks.
- **Words on screen** (EN and FR): do not add passports, licences or other identity documents; files are not scanned for viruses; keep your original, a lost file cannot be brought back.
- The privacy page says what is stored, where, who can technically open it and that files are not backed up, before the first upload is possible.

## Acceptance criteria

- [ ] Two users: neither can list, read, overwrite or delete the other's file, or reserve a place for the other.
- [ ] An 11th file, a file of 4 MB plus 1 byte and a renamed HTML file are refused.
- [ ] The download link lasts 60 seconds and saves the file instead of opening it.
- [ ] After account deletion no file and no row remains.
- [ ] The export lists every file's name, type, size and item.

## Before the owner switches it on

Run the new migration, redeploy `send-push`, then check on the live project: the headers Supabase sends with a stored file, that the bucket refuses a file over 4 MB and a wrong type, and that the signed link stops after 60 seconds.
