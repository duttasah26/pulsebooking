---
name: Pulse Rooms
description: The front desk register. Hyperlegible type, ink on paper, one green action per screen.
colors:
  canvas: "#f3f2ee"
  surface: "#ffffff"
  surface-2: "#efeee9"
  line: "#e3e1d9"
  grid-line: "#d6d3c9"
  field-line: "#948b80"
  ink: "#261f1c"
  muted: "#6f655c"
  accent: "#1d6b50"
  accent-strong: "#155a43"
  accent-soft: "#e6f0ea"
  accent-ink: "#ffffff"
  danger: "#a3301e"
  danger-soft: "#f8e7e3"
  hold: "#f6ebc8"
  hold-edge: "#a87708"
  hold-ink: "#7a4e05"
  tint: "rgb(38 31 28 / 0.06)"
typography:
  display:
    fontFamily: "Outfit"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.2
  title:
    fontFamily: "Outfit"
    fontSize: "20px"
    fontWeight: 600
  headline:
    fontFamily: "Outfit"
    fontSize: "17px"
    fontWeight: 600
  body:
    fontFamily: "Outfit"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  footnote:
    fontFamily: "Outfit"
    fontSize: "15px"
    fontWeight: 400
  figures:
    fontFamily: "Outfit"
    fontWeight: 600
rounded:
  md: "6px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button:
    backgroundColor: "{colors.tint}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px touch, 40px pointer"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
---

## Overview

A front desk tool, not a showcase. One person, often older, often on a phone, often mid-conversation with a guest. The
thesis is **the register**: ink on paper, every room number, date and count set in hyperlegible figures, one green action
per screen, and every state told in words and shape as well as colour. The thing it is remembered by is its type: one round,
open typeface (Outfit) for every word and every number.

## Colors

Warm neutrals from the brand palette (dimgray, gainsboro, near black) on a paper canvas `#f3f2ee`, white surfaces with
hairline edges. **One accent, ledger green `#1d6b50`** (white on it 6.4:1): the primary action, the chosen tab in the phone
tab bar, check-in. Never decoration. Golden and peru accents were rejected and must not return, except the gold Sign In button (the user's choice, dark text on the logo's gold). A focused field has a dark 2px edge, not a green ring.

- **Ink means "this one is on."** A tool that is on, the chosen filter, the chosen settings tab, the selection bar under the
  calendar and the mode banner are solid ink with white words. Selection inside the colour picker is a
  2px ink ring with a gap.
- **A chosen thing fills with its own colour, brighter** (a room, an open or picked booking, the ends of a stay; a chosen status keeps its plain calendar colour):
  the `chosen` colour from `lib/colors.js`, with dark words in both themes. No darkened fill, no ring, no tick.
- **Straw yellow means on hold, and nothing else**: the hold status, the On Hold tool and its banner, Keep On Hold.
  A dashed edge, so it reads without colour; only the main button that places or saves a hold is solid yellow (`btn-hold-solid`).
- **Brick red means leaving, delete or cancel**; errors sit on `danger-soft` with brick words, no thick border.
- Tools have no colours of their own. Notices that are not errors (possible duplicates, an unsaved change) are white or
  `surface-2`, never yellow.
- Booking, guest and floor colours are muted tints (like coloured index cards) with a firmer edge. They carry meaning on
  the calendar and are never reused for decoration.
- Secondary text is `muted` (5.7:1 on white) and never lighter. Field edges are `field-line` (3.35:1). Two themes: light (the default tokens) and a calmer dark one set under `data-theme="dark"`;
  components use tokens (`bg-surface`, `text-ink`, `bg-bar`, `text-on-ink`), never white or black.

## Typography

**Outfit** for every word and every number, one typeface throughout. Numbers that identify something (room numbers,
dates in the grid, times, counts, the clock) are set tabular so columns line up.

| Style | Size | Weight | Use |
|---|---|---|---|
| display (`t-display`) | 28px | 600 | page titles, the calendar heading |
| title (`t-title`) | 20px | 600 | sheet, panel and section titles |
| headline (`t-headline`) | 17px | 600 | names in lists, card titles, setting names |
| body | 16px | 400 | anything you read or press on a phone |
| footnote (`t-footnote`) | 15px | 400, muted | help under a field or a title |
| group (`t-group`) | 15px | 600, muted | the small heading over a group of rows; never uppercase |

Controls are 16px on touch and 15px with a pointer, weight 500; primary buttons 600. Nothing lighter than 400. 12 to 14px
only inside the dense calendar grid.

## Layout

Phone first. Touch targets are 44px or more; the dense grid is the one exception, and zoom is its remedy. **A phone is
for looking at the calendar**, upright or sideways (the `short:` variant, used more): no tools, no Today card, no zoom
buttons (pinch instead), the days shown inside the View menu, and the page itself never scrolls (it is locked; only the
calendar scrolls inside). Sideways the controls are one line: the heading sits on the Go to button and View is an icon;
under 700px wide the arrows and the clock go too (swipe the line to step the days). Rows may shrink to 16px there. The
booking form always opens as a **bottom sheet** on a phone, never beside the calendar. Lists on a phone wrap rather than
scroll sideways: quick views fold into one View dropdown, the Guests lists are a dropdown, Settings tabs are a slim
column at the left, and long names wrap instead of being cut. On wide screens the booking panel is a card that **lies over the right
side of the calendar**, as tall as the calendar, so opening or closing it never resizes the calendar. The calendar always
leaves a slim column at its right (the width of the folded tab). The room bar sits on the calendar's right edge, which the
open panel covers; fold the panel or use the wheel to scroll the rooms. Nothing scrolls
sideways except the calendar itself.

An upright phone's header is a native app's search bar: on the Calendar and Overview a round search bar with the brand mark
inside it (no logo beside it) and the assistant button; no clock and no theme button (the theme is in Settings, Look and
feel). Filter & Sort on a phone or tablet is a row that opens the filters in a bottom sheet, closed with its X. Occupancy on
an upright phone shows each day's count of rooms taken instead of dots, and the Day strip has no arrows (tap a day or
swipe). The installed app is standalone: the phone keeps its status bar, coloured like the header.

## Elevation & Depth

Flat. Cards are white with a hairline and no shadow. Only things that float over the page get a shadow (sheets,
popovers, toasts, the unsaved change card). The header and the phone tab bar are white at 95% with a light blur.

## Shapes

Corner rule: inner radius = outer radius minus the padding between them, never below 0. Nested cards are flattened, so some tiles are square. No pills and no circles on controls, except the two round dots that stretch a booking bar (dots in the occupancy month are data), and the header search bar on an upright phone, which is round like a native app's (the user's choice).
The notification list and pop-up are the exception at 12px, with 6px rows inset 6px inside (the user's choice).
Status is told by shape too: on hold is dashed and hatched.

## Spacing

Scale: 4, 8, 12, 16, 24, 32, 48, 64 px (tokens `--space-*`). One screen edge margin, `--edge`, on every screen. Tap targets 44px (`h-tap` / `min-h-tap`), the bar height is 56px (`h-bar`). 1px and 2px hairlines are exempt. Gaps inside a group are smaller than gaps between groups. Check with `npm run check:spacing`.

## Components

- **Buttons**: filled, one corner, no outline (except `btn-danger`: a gentle red fill, brick words and a thin brick outline, always, so Delete looks the same everywhere), and never restyled inline: pick one size and one style.
  Sizes (touch / pointer): `btn-sm` 40/32px for chips, quick filters and small actions inside a row or a message; `btn`
  44/36px, the default; `btn-lg` 48px for the actions at the foot of a form, sheet or panel; `btn-block` is `btn-lg` at
  full width; `btn-icon` makes any of them square. Every button in a row shares one size; style, not size, says which
  matters more. Styles: `btn` (a 6% ink tint that deepens on hover and press), `btn-primary` (green, at most one per
  view, never destructive), `btn-quiet` (no fill: Cancel, Back, Clear), `btn-danger` (brick on a brick tint: delete,
  cancel a stay), `btn-hold` (straw with a dashed edge: put on hold, keep on hold), `btn-on` (solid ink: a chosen
  filter, tab or tool), `btn-soft` (green words on a green tint: a helpful second action), `btn-inverse` (on an ink bar). Forms keep 44px and 16px type on every screen.
  **Save** (`components/SaveButton.js`) is off, grey but readable, until something changes, and off again when it is put back.
  On save its word rolls to Saved and a tick draws itself. Nothing shrinks
  or lifts when pressed; the press is shown by colour.
- **Placement**: the way out on the left, the action on the right (Cancel, then Save View; Back, then Next). Paired
  buttons stay side by side, on phones too (Put on Hold and Delete, Cancel and Save, Keep Editing and Discard Changes). An action appears once on a screen:
  with the panel open beside the calendar, the selection bar only counts and lets go, and Put on Hold and Delete live
  at the foot of the panel. A list never fills with green: row actions (Confirm a hold, Restore) are plain `btn-sm`.
  Search comes before Filter & Sort. Switching between a booking's details and its form starts at the top.
- **Labels**: title case, verb first, the same name through the whole flow (Save Changes on bookings and guests, Put
  on Hold everywhere). An ellipsis only when the button opens more choices (Go to…, Custom range…).
- **Icons**: Phosphor only, **bold** by default (its stroke matches the sturdy letters), **fill** for the chosen tab or tool. A
  text button carries no icon unless the icon carries meaning: add (plus), delete (trash), hold (clock), help (question).
  Cancel, Save, Confirm, Back, Retry, Edit and View are words alone. Field labels are words alone. Card titles in the booking
  forms carry a small muted icon, and Check-in and Check-out carry their symbols (green, brick), so stacked cards can be told apart.
- **Segmented control** (`seg` and `seg-item`): a tinted track with the chosen segment raised in white. Used for the main
  navigation, the calendar views, floors, the booking steps and sort direction.
- **Navigation**: Calendar, Bookings, Guests and Overview in the header with words always visible; Settings and Account are
  icon buttons at the far right. On a phone the tab bar is Calendar, Bookings, New Booking (a raised green plus, the main
  action), Guests and Overview; the menu holds the rest.
  The header icons stay still on hover; only their colours change. The places on the left are filled, the icons on the right are outlines; the page you are on (and the bell while its list is open) is green on a pale green.
- **Tools** (left column or toolbar), in three chunks: **Book** (New, On Hold), **Look** (Open, Select, Hand), **Fix**
  (Undo, Redo). Monochrome; the tool that is on is solid ink. New fills green and On Hold fills straw while on, because
  that is what they make. The pointer over the calendar wears the active tool's icon.
- **Mode banner**: On Hold, Select and Hand change what a tap does, so a 56px bar under the calendar says which mode is on
  and how to use it, with **Done**. It is solid ink with white words (On Hold: straw with a dashed edge; New Booking:
  green). The selection bar that replaces it once something is picked is the same height and also ink.
- **Views**: Timeline and Month scroll sideways under the booking panel; Occupancy and Day do not scroll, so they
  make room for the open panel instead of sliding under it. Month bars set the name level at the top and wrap it word
  by word down the bar; text is never turned on its side. Day uses the check-in and check-out symbols (green, brick)
  for Arriving and Leaving, and Free rooms are quiet buttons whose colour lives only in the room's key tag. The line
  under a view's strip only counts; the date or month is already the title. On a phone, counts that would crowd
  (Occupancy's 3/18, the Day strip's +1 and -1) are left to the screen reader label and the line below.
- **Today line**: beside the title, one line of counts (arriving, leaving, staying), each a symbol, a figure and a word.
  No tiles.
- **Lists** (bookings, guests): one white card of rows with hairline dividers. A booking row has two lines. The first:
  a small square in the booking's colour (no side stripe), the name in headline type and the status tag. The second: the
  rooms, the dates (bold, check-in teal and check-out brick), the nights with a moon and the guests with a person, then
  organization and contact when the view shows them. A chevron at the right edge says the row opens; a stay in several
  rooms has a caret in the same fixed slot instead, so the two line up. Rooms are floor coloured chips in figures, the
  same chip as in the booking forms (`components/RoomNumber.js`); a stay in several rooms says "N rooms" and then one
  chip per floor holding that floor's count. The nights and guests stay together when the line wraps. A guest row
  starts with the guest's initials in a tinted square. The search results show bookings the same way.
  **On a phone** a booking row keeps every fact with less noise: the room chip in a fixed 52px column at the left (or "3 rooms",
  which opens them), the name with the status badge at the right edge (Confirmed is only its tick), then one line with the
  dates, and nights and guests as a moon and a person with a number (`Count`). No calendar icon, arrow or colour square; a booking's or guest's own colour is a 10px square after the
  name. A table was tried on PC and turned down.
  The quiet form (`minimal`, used in the Overview panel): name, then the room, dates, nights and guests in small plain
  text, no status tag.
- **Overview page** (its own tab after Guests, full screen width): a greeting with the signed-in name (the part before
  any @) and a bell line of the day's counts; a day picker (today to 7 days back, up to 59 ahead); five figure cards
  (Arrivals, Departures, In the house, Upcoming, On hold), each with a large number in its colour that also chooses the
  list; a Week overview card (past or next 7 days) with arrivals as grey bars and departures as a line with boxed
  numbers, plus occupancy tiles; and a full-height list panel along the right edge with filter pills (arrivals: all, not
  checked in, checked in; departures: all, still in, checked out). A row opens the booking in a sheet on the same page,
  with an arrow button that shows it on the calendar. The same arrow is in the Bookings tab's details.
- **Checked-out bars** on the calendar are faded and crossed by thin, light diagonal lines.
- **Filter panel**: Show is a list where the chosen filter is solid ink; folded sections are plain rows divided by
  hairlines, with an ink count when something inside is on.
- **Cards**: white on the canvas, a hairline edge, 20px inside (24px for settings groups), no shadow. A card holds one
  idea and is never inside another card: anything inside a card is a plain row, a hairline divider or a tinted well
  (the date picker's two ends, a note). A booking reads as two cards: who and where, in the booking's own colour
  (status tag, name, contact, room key tags), then when (check-in, check-out and the nights in one white card). A card
  never holds a single fact on its own; the room sits in the first card, not in a card of its own.
- **Forms**: one card per group of related fields; never a card inside a card. Errors sit at the top of the step on
  `danger-soft` and say what to do. A dropdown only for long lists (times); a handful of choices are buttons.
- **Badges**: quiet. Confirmed is teal words with a tick (a solid green one was tried and was too loud); Checked in is solid green.
- **Toast**: `tone` says what happened, by colour and icon: `done` green with a tick, `hold` yellow with a clock, `info` plain,
  `problem` red. It never covers a button: a bar at the bottom carries `data-toast-avoid`.
- **Edit Booking on a phone**: one sheet at full height that never changes size, four sections (Room and dates, Guests, Status,
  More options) with their values in full, only the middle scrolls, and Cancel and Save share the foot. Closing with changes
  asks in the same place.
- **Sign in**: the hotel on green, and a panel only as tall as its form. Signing in lights the windows, opens the door and goes
  through it into the calendar (under a second; a short fade with reduced motion).
- **Sheet**: white, title in the title style, a tinted square X; rises from the bottom on phones and slides in from the
  right on wider screens; fades only with reduced motion. Focus moves in, stays in, and goes back when it closes.
- **Motion**: sheets, docks and steps arrive with a short rise or fade; nothing loops or shakes (only loading placeholders and the assistant's Thinking text shimmer). The only bounce is the one quick tap answer on an icon (see Motion, loading and pickers).
  Reduced motion keeps only fades.
- **Behaviour** (unchanged by the redesign): booking bars say more the more room they have and never cut a word in half;
  editing draws a dashed ghost bar at the new place; Undo is the tool pane button and Ctrl+Z on the calendar at desktop
  width, a toast elsewhere; keys T, N, Esc and Ctrl+Z; two taps place a hold; a hold is never created twice by accident.

## Motion, loading and pickers

- Motion is short and ease-out (`--ease-out`), with a reduced-motion path for each piece: fades stay, movement goes. Menus and calendars that drop from a button use `.popover-in`. Light and dark switch with one 700ms cross-fade (View Transitions), never part by part.
- A tapped icon (pin, theme, bell) answers with one quick 220ms bounce and nothing else. Haptics only on a switch, a save success, and a hold placed or confirmed. No looping decoration anywhere; spinners and the top progress bar remain.
- Icons answer the pointer with a small movement of the whole icon (`.ico-pop` lifts, `.ico-spin` for the cog, `.ico-sun` and `.ico-moon`, `.ico-turn` for plus, `.ico-right` and `.ico-left` for arrows and carets); every other icon stays still. Wide buttons (`btn-lg`, `btn-block`, full width) only change colour when pressed; small ones dip to 0.97. Cancel and close (X) icons and the number steppers do **not** animate. Cards that lean toward the pointer (the Overview figures) follow it closely and ease back slowly.
- Loading shows **the real layout in placeholders**, not a generic block: `.skeleton` (with the shimmer band), the same sizes as what will load, so nothing moves when the data arrives. On the Overview the whole tab is placeholders. Bookings and Guests match their rows. Quick filters and saved views live in the Filter & Sort panel (a phone's Filter sheet), never in a row above the list; the filters that are on show as chips under the search.
- Dates are picked on the app's own month calendar (`DateRangePicker`, `DateField`), never the browser's date box. Above the calendar a line with a magnifier takes words (`next fri`, `dec 1 to dec 5`); the day is outlined as you type and Enter picks it. The nights of a stay are one pale band between a bright check-in and a bright check-out, with no edge; today is an outline. A field that opens it is a calendar-icon button.
- Choosing from known things (guests, companies) is an inline list under the field with counts, arrow keys and an "Add X as a new ..." row (`GuestPicker`, `CompanyPicker`); never a "Recent" list, and the list never scrolls the form.
- A count of nights or guests is an icon and a number with an x (`Count`), always filled.
- Picking one from a short fixed list is `Select`: a field (or a grey toolbar button) that opens the app's own list, never the system's `<select>`. It opens in the top layer, above or below its button, with a tick on the chosen row and headings when the list is long (times: Night, Morning, Afternoon, Evening). The one system picker left is the custom colour.
- **Nothing waits that need not**: `useApi` keeps the last answers for the visit, so a page opens with what was last seen and refreshes quietly; any write empties them. Delete, restore, confirm hold and company colour show at once through `mutate`, and go back with a message if the server refuses. New bookings and edits wait for the server, because it checks for clashes.
- **Assistant**: fills an upright phone, a 26rem panel elsewhere, opened from the top bar (the calendar's tool pane on a computer), never a floating button. Five things to try when empty; what was asked is a tinted bubble, an answer is plain text with room numbers in their floor colour; a failure gets Try Again. An answer that is a list shows the app's own rows under one sentence (`components/assistant/AnswerPart.js`): bookings, changes, guests, rooms or a month's figures, six rows and Show All, with the note under its row. One booking alone shows all its details and notes. Free rooms per day are a small month, greener when more is free. A question with a few possible answers gets them as buttons. Plain questions (arrivals, leaving, notes, free rooms, nights, quiet days) are answered without the model (`lib/assistantQuick.js`). In a list a tap opens the booking or guest. The server builds them from the lookup (`lib/assistantParts.js`), the model only says where the list goes. A change is a card with what will change and two buttons; the button runs exactly that change.
- **Bookings rows on an upright phone**: the room chip (several rooms: "8 rooms" in the booking's colour), the name on up to two lines, the dates, then nights and guests. Each date group is its own card, 24px apart.
- **Calendar**: the Timeline stays where it was scrolled through other views and pages until the Today button is pressed; opening the app fresh starts a phone on today. Day always opens on today, except for a day picked in Occupancy. Day and Occupancy have one set of arrows (the toolbar's); today is a green fill that takes no space. A booking in several rooms shows everyone and the nights of every room added up.

## Glossary

One word per idea, everywhere in the interface and the docs.

| Word | Means | Never use for |
|---|---|---|
| On Hold (tool) | the tool that puts a room on hold; its banner and button are amber | the status |
| On hold / hold | a room kept for someone, not yet confirmed | the tool or the press gesture |
| Confirm Booking | turn a hold into a real booking | anything else |
| Press and hold | keep a finger or button down (Hold to Delete) | status or tool |
| Open | click or tap a booking to see it | picking several |
| Select | tick bookings with a plain click or tap (no Ctrl) to move, stretch or delete them together | opening one |
| Hand | drag the calendar to move around it | scrolling a list |
| Done | leave a mode and return to Open | closing a sheet (that is Close) |

## Do's and Don'ts

- Do show one clear next step, with a number, when a task has steps.
- Do keep text short: a label, then at most one line of help.
- Don't add a second accent colour, a second radius, a colour per tool, or Lucide icons (Phosphor only).
- Don't put an icon in front of a label that already says what it is.
- Don't animate cancel or close icons, and don't tilt icons; keep icon motion to a lift, a turn or a nudge the way the icon points.
- Don't use dashes in UI text.
- Don't cut a guest's name at its start: a bar that runs off the edge starts its name at the edge you can see.
- Don't open any calendar view without today (or the linked day) in view.
- Don't put controls on top of the calendar. Zoom, tools and Undo live outside it. The only things drawn over it are the
  confirm bar after a first tap, the booking bars' own handles, and the booking panel on wide screens (which never
  resizes the calendar).
- Don't add a colour for decoration. Colour means status, floor, or the one green accent. Booking and guest colours are
  optional and limited to four swatches plus Custom.
