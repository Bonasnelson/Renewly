# Privacy impact assessment: Renewly 1.0

Status: approved at Gate 4, 2026-12-29. Written because Renewly is designed as if Quebec's private-sector privacy law applies (decision 9). Not legal advice. Reviewed again before launch and whenever new data or a new service is added.

**Person responsible:** to be named by the owner in phase 1, before the first privacy page goes online, with a title and contact address published in the privacy policy.

## What is collected and why
| Data | Why | Required |
|---|---|---|
| Name, email and account number from Google | Recognize the account | Yes |
| Picture address, sent by Google with them | Nothing: not used; removed if the sign-in service lets us | No |
| Internet address and browser, in the logs of Supabase and Vercel | Security and faults, kept for the short time each service sets | Yes |
| Items, dates, categories | The service itself | Yes |
| Costs, descriptions, notes | Totals and context | No |
| Actions on items | History, share handled on time | Yes |
| Language, timezone, preferences | Reminders at the right hour | Yes |
| Push address and name of a device | Reminders outside the app | No |
| Attached files (PDF, JPEG, PNG) with their names, and when they were added, downloaded and deleted | Keep a proof with its date. Added with attachments, release 2.0 | No |
| Random number of a deleted account, for 60 days | Delete it again if a backup is restored | Yes |

Not collected: identity numbers, location, contacts, advertising or tracking data. Attached files are not read, but one can show anything, including an identity number; the screen asks people not to add identity documents. Items can still reveal private matters, such as a health insurance or an immigration document, so everything is treated as sensitive.

## Where it goes
| Service | Receives | Place |
|---|---|---|
| Supabase | All data | Stored in Canada; US company |
| Vercel | Data in transit | Montreal functions; US company, global network |
| Google | Sign-in only, never items | Outside Quebec |
| Push services (Google, Apple, Mozilla, Microsoft) | Encrypted message, device address | Outside Quebec |
| GitHub | Encrypted backups, without the key; a database login used to make them; random numbers of deleted accounts | Outside Quebec |
| The user's calendar app | Item names and dates, if they create the link | Their choice |

The law asks for a written agreement for transfers. Before launch: read and file the data processing terms of Supabase, Vercel and GitHub, and check that the free plans are covered.

## Risks and answers
| Risk | Answer | Left over |
|---|---|---|
| One user sees another's data | Separation enforced by the database, tested on every change | Low |
| Owner or intruder reads the database | Few accesses, two-step sign-in on every service account, no bypass key on the site | Medium: the owner can technically read items; the policy says so |
| Calendar link shared by mistake | Names and dates only; replaceable at once. The host's logs keep the address for one hour | Low |
| GitHub account taken over | Its database login could read data: two-step sign-in, read-only login, changed at once if in doubt | Medium |
| Item names on a locked screen | Hidden unless the user chooses to show them on that device | Low |
| Someone else uses the device after sign-out | Signing out removes the device's push address | Low |
| Identity numbers typed in notes | Hint beside the field | Medium |
| Identity document attached | Asked not to, on the upload screen. Nothing can enforce it | Medium |
| Owner or intruder opens an attached file | Same protection as the database; the policy says they can | Medium |
| Harmful file attached | No scanner: never opened or converted, only its sender can fetch it, saved and not displayed, the screen says it is not scanned | Low |
| Attached file lost | No backup of files; the screen says to keep the original | Medium |
| File name kept in a log: a download link carries it to Supabase | The link lasts one minute; the log is kept for the time Supabase sets | Low |
| Backups keep deleted data | Encrypted, gone within 30 days, stated in the policy. A restore deletes those accounts again | Low |
| Google account lost | No access and no export: we cannot prove who is asking. Stated in the policy, with advice to export | Medium |

## People's rights
- **See and take:** export in Settings. **Correct:** edit. **Delete:** Settings, at once.
- **Default settings** are the most private: push off, item names hidden in messages, no calendar link.
- **Consent:** short notice at sign-in with a link to the policy; push and the calendar link each have their own yes.
- **Before launch,** only invited people can create an account.
- **Age:** 14 and over, stated at sign-in. Quebec's rule for younger children is to be confirmed with the legal question.
- **Unused accounts:** kept until deleted. A retention limit needs a way to warn people first, which means email; to revisit then.

## If something goes wrong
1. Stop the access; keep the evidence.
2. Record it in a private register: what, when, whose data, risk, action.
3. If there is a risk of serious injury, notify the regulator and the people affected promptly. Without email sending, notices go in the app and from the contact address by hand.

## Before launch
- [ ] Person responsible and contact address published (a first version of the policy page is needed in phase 1, for Google)
- [ ] Answer on whether the law applies
- [ ] Service agreements read and filed
- [ ] Policy in English and French matches this document
