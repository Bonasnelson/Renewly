---
name: Renewly
colors:
  primary: "#0B5A3A"
  on-primary: "#FFFFFF"
  background: "#EDF1EE"
  surface: "#FFFFFF"
  text: "#13211A"
  muted: "#53635A"
  border: "#D5DDD7"
  control: "#76877D"
  accent: "#0B5A3A"
  accent-soft: "#BFD3C7"
  success: "#0B5A3A"
  warning: "#A8321F"
  error: "#A8321F"
  dark-background: "#141414"
  dark-surface: "#1F1F1F"
  dark-text: "#F1F4F2"
  dark-muted: "#A6B0AA"
  dark-border: "#363636"
  dark-control: "#7C8781"
  dark-accent: "#58C491"
  dark-accent-soft: "#3C4F45"
  dark-warning: "#FF9C85"
  # Public landing page only. Never inside the app.
  landing-background: "#0B0807"
  landing-surface: "#17110E"
  landing-raised: "#221914"
  landing-text: "#F6EFE9"
  landing-muted: "#B9ABA1"
  landing-control: "#8A7A70"
  landing-accent: "#FF5F14"
  landing-on-accent: "#160600"
  landing-warning: "#FF9C85"
  landing-light: "#FFFFFF"
  landing-light-text: "#121212"
  landing-light-muted: "#3D3631"
  landing-flame-from: "#FF8A3D"
  landing-flame-to: "#E63300"
typography:
  figure: { fontFamily: Familjen Grotesk, fontSize: 36px, fontWeight: 650, lineHeight: 1.1 }
  h1: { fontFamily: Familjen Grotesk, fontSize: 30px, fontWeight: 650, lineHeight: 1.1 }
  lead: { fontFamily: Familjen Grotesk, fontSize: 26px, fontWeight: 650, lineHeight: 1.15 }
  h2: { fontFamily: Familjen Grotesk, fontSize: 18px, fontWeight: 650, lineHeight: 1.3 }
  body-md: { fontFamily: Familjen Grotesk, fontSize: 15px, fontWeight: 400, lineHeight: 1.45 }
  small: { fontFamily: Familjen Grotesk, fontSize: 13px, fontWeight: 400, lineHeight: 1.4 }
  landing-display: { fontFamily: Archivo, fontSize: "clamp(44px, 7vw, 92px)", fontWeight: 900, lineHeight: 1.05 }
  landing-title: { fontFamily: Archivo, fontSize: "clamp(32px, 5vw, 58px)", fontWeight: 800, lineHeight: 1.05 }
  landing-body: { fontFamily: Archivo, fontSize: 16px, fontWeight: 400, lineHeight: 1.55 }
  landing-accent-word: { fontFamily: Instrument Serif, fontStyle: italic, fontSize: 1.14em, fontWeight: 400 }
spacing: { xs: 4px, sm: 8px, compact: 12px, md: 16px, lg: 20px, xl: 28px, 2xl: 48px }
rounded: { mark: 2px, sm: 6px, md: 14px, lg: 18px, full: 22px }
components:
  tile: { backgroundColor: "{colors.surface}", rounded: "{rounded.lg}", padding: "{spacing.lg}" }
  tile-lead: { backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", rounded: "{rounded.lg}" }
  button-primary: { backgroundColor: "{colors.text}", textColor: "{colors.background}", rounded: "{rounded.full}", height: 44px }
  button-on-lead: { backgroundColor: "{colors.on-primary}", textColor: "{colors.primary}", rounded: "{rounded.full}", height: 44px }
  button-secondary: { backgroundColor: transparent, textColor: "{colors.text}", border: "1.5px solid {colors.control}", rounded: "{rounded.full}", height: 44px }
  button-destructive: { backgroundColor: transparent, textColor: "{colors.error}", border: "1.5px solid {colors.error}", rounded: "{rounded.full}", height: 44px }
  field: { backgroundColor: "{colors.surface}", border: "1.5px solid {colors.control}", rounded: "{rounded.md}", height: 44px }
  field-error: { border: "1.5px solid {colors.error}", textColor: "{colors.error}" }
  dialog: { backgroundColor: "{colors.surface}", rounded: "{rounded.lg}", padding: 24px, width: 460px }
  row: { height: 54px, border: "1px solid {colors.border}" }
---
## Overview
Calm, official, exact: the feel of a passport page. Used for a minute at a time on a phone, longer on a desktop when planning. References and dates: `docs/design-research.md`.

**The one memorable thing:** a due date is a fixed solid bar, a reminder is a round mark that can move. The same two marks appear on the dashboard ruler, in the calendar, in lists and in the item panel.

## Colors
- **Green block:** one per page at most, for what needs the user now, never for a statistic. A page where nothing needs the user has none.
- **Accent:** marks, chart lead series, links, focus. Other series use `accent-soft`.
- **Warning:** overdue and failed only, always with a word. Never decoration.
- Dark theme uses neutral greys and `dark-accent`; the green block keeps `primary`.
- Checked: text, muted, accent and warning reach at least 4.5:1 on background and surface in both themes; white on the green block 8.2:1. `accent-soft` is too light to carry meaning alone, so its value is always written.

## Typography
Familjen Grotesk only, for titles and body, served from our own site. Hierarchy comes from size and weight. Sentence case everywhere. Figures use tabular numbers. Only the six sizes above; minimum 13px, also in charts.

## Layout
- Left sidebar of 212px, content across the full window, 12 columns, 16px gap. No top bar.
- Tile size follows importance: decisions and the ruler first, larger than the rest.
- Lists are compact rows with a side panel of 420px on desktop, a full page on phone.
- Below 1100px tiles stack. Below 700px a bottom bar replaces the sidebar, with Add in the middle; Notifications and Settings sit at the top right.
- Leave room for French: labels wrap, buttons grow, nothing has a fixed text width.

## Elevation & Depth
Tiles have no border and no shadow; surface against background separates them. One shadow, for dialogs, the side panel and the message bar.

## Shapes
Tiles and dialogs 18px, fields 14px, buttons 22px, chart bars and calendar days 6px, due-date bar 2px. The security-print rosette appears only on the green block, behind no text on phones.

## Motion & Micro-interaction
- 160ms for hover and press, 260ms for panel and dialogs, 700ms for the first drawing; `cubic-bezier(.2,.8,.2,1)`.
- One entrance per page: chart bars grow and main figures count up once.
- A moved reminder slides to its new day; a failed save slides it back.
- Reduced motion: everything appears in place.

## Components
- shadcn/ui, restyled with these tokens; Lucide icons, always with a label except bell, settings and close, which have accessible names.
- Styled select, date picker and scrollbars, never the browser's look.
- Charts by job: ruler for distance in time, columns for months, one stacked bar for shares, a meter for a rate. A chart part opens the matching list.
- **Buttons:** one primary per tile or dialog, the rest secondary. Destructive is outlined, always in a dialog that names what is lost, never beside the primary without "Back" between them.
- **Item actions:** main action, Snooze, More. Self-renewing items show Cancelled in place of More.
- **Fields:** label above, hint below in muted, error below in warning with the word that says what to do. Focus goes to the first error. Optional fields say so; required ones do not.
- **Dialogs:** title says the action and the item; buttons at the bottom right, "Back" first. Escape and a click on Back close; what was typed is kept after an error.
- **List rows:** name and category, cost, date and distance. Overdue is written, first, in warning.
- **Calendar day:** the day number, then up to 3 marks with names, then "+2 more". Today has a filled number. An expected date is an outlined bar and the word "expected". On phones the day is the button and its entries are listed under the month.
- **Empty:** one sentence and one action. **Loading:** the final layout with grey lines in `border`, no spinner on a page; after 300ms only.
- **One-line notice** (such as push being off): plain tile with text and one secondary button, no icon colour.
- **App icon:** the due-date bar and the round reminder mark, white on `primary`; drawn in phase 1.
- Touch targets 44px; parts of a chart at least 24px.
- Message bar at the bottom: what happened, with Undo for 10 seconds; it pauses while focused or hovered.

## Public landing page
"Bold night", picked by the owner on 2026-12-30 (record: `docs/design/landing.md`). It has its own look; every other screen keeps Passport. The `landing-*` tokens above are its only colours and type.

- **Always dark,** whatever the system setting. A few sections are white for rhythm.
- **Fonts:** Archivo for everything, Instrument Serif italic for one accented phrase in a title. Both served from our own site.
- **Orange:** buttons, the accented phrase and marks. On white, large text and marks only (3:1). Text on orange is `landing-on-accent`.
- **Gradients, glows and large display type** are allowed here.
- **Shapes:** buttons 8px, cards 18px, step panels 28px. Targets 44px or more.
- **Motion:** headline rises, sections and bars follow the scroll (CSS). What loops by itself has a Pause button. With reduced motion or without scripting, everything is in place and still.
- **Honesty:** every claim is true of the app, and made-up data is labelled as an example. No user counts or testimonials.

## Signed-out screens
Sign up, sign in, forgot password, new password and confirm, picked by the owner on 2026-12-30 (direction B, "Due card", record: `docs/design/sign-in-up.md`). They wear the landing page's look and use its `landing-*` tokens.

- **One card** holds the form: 440px wide, radius 24px, a 14px flame stripe on top, shadow `0 30px 60px rgb(0 0 0 / .7)`. It rests tilted -1.5deg and is straight while a field or button in it has focus. From 900px up, two decorative cards with example dates lie behind it.
- **Motion:** the card flips in once (360ms), the side cards are dealt once (600ms), straightening takes 260ms. An error nudges twice (240ms, 6px), a meter mark pops (200ms), the success tick draws (600ms). A spinner (700ms) turns only while waiting.
- **Nothing loops,** so there is no Pause button here. Fields take typing from the first frame. With reduced motion everything is in place and still.

## Do's and Don'ts
- Do put the action next to the warning. Do write the name beside the mark.
- Don't use a second green block, pills as decoration, icon chips on every tile, equal-sized tiles, gradients, glows, or capitals with wide spacing.
- Don't draw a due date or an expected date as movable, or tell the two marks apart by colour alone.
- Where the prototype and these tokens differ, the tokens win. The prototype loads its font from Google; the product must not.
