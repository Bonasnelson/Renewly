# After 1.0: releases 1.1 and 2.0

Status: order approved by the lead on 2026-12-30, after the owner asked to build both releases without stopping. Features are those of `implementation-roadmap.md`. Each package gets a short spec in `docs/specs/` before its code. Pushes, new services, keys and live changes still need the owner.

## Order
1. Finish 1.0: phases 2 to 6.
2. 1.1: contract end and cancellation dates, trials and the new states; expense forecast; CSV import; bulk changes; reminder templates, grouped notices and day view; offline reading.
3. 2.0, what needs no new service: price history and payment records; savings simulator and billing comparison; readiness score, risk levels and same-day conflicts; custom categories and fields; reports on screen and printed to PDF by the browser; login history and audit log; rules for reminders.
4. 2.0, documents: attachments, vault, folders, preview, versions. Starts only after a separate privacy and security design.

## Held: cannot be done at $0 without a domain, or not yet checked
| Feature | Why | What would unblock it |
|---|---|---|
| Reminder emails, digests, emailed reports | Sending needs a domain (decision in the roadmap) | The owner buys a domain |
| Mail scanning (Gmail, Outlook) | Reading mail needs a provider review that may cost money. Not checked | Research, then the owner decides |
| AI reading of documents | Reading services usually cost money, and documents would leave our hosting. Not checked | Research, then the owner decides |
| Malware scanning of uploads | No free server to run a scanner. Not checked | Research before attachments open to others |
| Google and Outlook calendar connections | Needs app review by each provider. Not checked | Research; the private calendar feed covers reading |
| Exchange rates, provider price comparison | Need a free, permitted data source. Not checked | Research |

## What only people can do
Real phones, live accounts, SQL on the live database, keys, a private backup repository, and the two weeks of use by invited people before launch.
