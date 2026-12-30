# Documents (release 2.0, package G): privacy and security design

Status: approved by the owner on 2026-12-30, with the recommendation on all three decisions below. Spec: `docs/specs/2026-12-30-attachments.md`. Not legal advice. Service facts were read on 2026-12-30 and are checked again before code.

## What the free plan allows
| Fact | Source |
|---|---|
| 1 GB of files, 50 MB per file at most, 5 GB of downloads a month | [pricing](https://supabase.com/pricing), [upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits) |
| Database backups do not contain stored files; a restore brings back their names only | [backups](https://supabase.com/docs/guides/platform/backups) |
| A bucket can limit size and declared type. Whether it reads the real content is not stated | [buckets](https://supabase.com/docs/guides/storage/buckets/creating-buckets) |
| A signed link expires but cannot be withdrawn earlier | [access control](https://supabase.com/docs/guides/storage/security/access-control) |
| File versions are in public alpha and count against the 1 GB | [versioning](https://supabase.com/blog/storage-versioning) |
| Vercel accepts at most 4.5 MB in one request by default | [limits](https://vercel.com/docs/functions/limitations) |

**Consequence:** this is room for attachments, not for a document vault. At 40 MB a person, 1 GB holds 25 people who use all of theirs.

## Proposed first version
A file is attached to an item, downloaded, and deleted. Nothing else.

| Point | Rule |
|---|---|
| Types | PDF, JPEG, PNG. No Office files, HTML, SVG or archives |
| Size | 4 MB a file |
| Number | 10 files a person, so 40 MB at most |
| All users together | New uploads stop at 700 MB stored; the health check reports it |
| Who reads | Only the person who added it. No sharing and no public link |
| Name | Stored under a random id in the person's own folder. The typed name is a plain-text label in the database |
| Not in this version | Folders, tags, preview, versions, missing-document checklists, reading dates from a file |

**Upload.** The server action checks the session, the size and the first bytes of the file (it must really be a PDF, JPEG or PNG). A database function then reserves one of the 10 places, and the file is stored with the person's own session. The storage rule accepts a file only at a reserved path, and never over an existing one. The bucket repeats the size and type limits. Someone who calls the storage address directly with their own sign-in can skip the byte check, but not the number, size or type limits, and can only affect their own files.

**Download.** The server checks the session, records the download, and issues a signed link that lasts 60 seconds and saves the file instead of opening it (`?download`). No preview, so a script inside a PDF never runs on a Renewly page.

**History.** `document_events`: document, action (added, downloaded, deleted), time. Visible to the person, kept 12 months, no internet address or device details. A download made directly with a stolen session would not appear in it.

**Deletion.** Through the Storage API, then the database row; removing only the row is not relied on to remove the file. Deleting an item deletes its files after a dialog that says so. Deleting the account removes the files first, then the account, and stops if a file cannot be removed. A daily job removes files without a row and reservations without a file; it needs the key that bypasses user separation, so it runs inside Supabase, never on Vercel.

**Export.** The data export lists each file's name, type, size and item. Files are downloaded one by one.

**Backups.** Files are not backed up. The upload screen says: "Keep your original. A lost file cannot be brought back." After a restore, rows without a file are shown as missing.

## No malware scanner
There is none on the free plans. Renewly never opens, converts or runs an uploaded file, and only its sender can fetch it, so a harmful file reaches nobody else. The download screen says that files are not scanned. **Sharing a file with another person must not be added without a scanner.**

## What changes for privacy
- Files are far more sensitive than dates. The privacy assessment says today that Renewly collects no files and no identity numbers; it and the privacy policy change before the first upload, and users are told in the app.
- Stored in the Supabase project in Canada. The owner, or an intruder with the owner's accounts, can technically open any file. The policy says so.
- A scan of a passport or licence puts identity numbers in Renewly, which the 1.0 rules exclude. The screen says "Do not add passports, licences or other identity documents", but nothing can enforce it.

## Tests before release
Two users: neither can list, read, overwrite or delete the other's file, or reserve a place for the other. An 11th file, a 4 MB + 1 byte file and a renamed HTML file are refused. A link fails after 60 seconds. After account deletion no file remains.

## Decisions for the owner
1. **Build it at all?** Recommended: yes, in the small form above, after 1.1. The other choice is to leave documents out until there is money for more storage and a scanner; nothing else in 2.0 needs them.
2. **Identity documents:** recommended: ask people not to add them, as above. The other choice, allowing them, needs a new privacy assessment first.
3. **No backup of files:** recommended: accept it and say so on the screen. A backup would need a key able to read every file, kept outside Supabase.

## Not checked
The Storage rules and the reservation have not been tried on a database. Not stated by the pages read: the headers Supabase sends with stored files, and whether a bucket's type limit reads file content. Both are tested before code relies on them.
