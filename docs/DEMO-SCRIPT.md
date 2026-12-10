# Demo script (about 5 minutes)

## Before you start

1. Docker Desktop running, then `pnpm db:start`, `pnpm db:reset`, `pnpm db:seed`, `pnpm dev`.
2. The password for every login is `SEED_DEFAULT_PASSWORD` from `.env.local`.
3. Open the local mail inbox (Mailpit) in a second tab: <http://127.0.0.1:54324>. Every email the app sends
   locally lands there.
4. Use two browser windows (or one normal and one private window) so you can be signed in as two people.

Logins are listed in [DEMO.md](DEMO.md). The companies are invented. Prices are placeholders.

## 1. Platform owner (40 s)

Sign in at `/login` as `super@platform.test`.

- **Overview:** monthly recurring revenue, company growth chart, trials, payments due, suspended companies,
  and "needs attention".
- **Companies:** open **PhoneDoc Mobile Repair**. Point out the low voice balance warning, and that the page
  shows counts only: the platform owner never sees a ticket, customer name or phone.

## 2. Onboarding a new company (40 s)

Still as the owner: **New company**. Pick a business type, the **Voice** plan and a staff band, and give the
first admin's email. The temporary password is shown once.

Sign in as that admin in the second window. Change the password when asked. Home shows **Get set up**: open
it. The checklist ticks itself as you go: business details, logo, colour (the app takes the new colour at
once), label size, staff, first ticket.

## 3. Intake with two items (40 s)

Go to `/w/laptops` and sign in as `frontdesk@laptops.test` (Gulf Laptop Care).

**New ticket:** type a phone number (an existing customer's earlier tickets show up), give the customer an
email address, add **two items** with accessories, have the customer sign, and save.

In Mailpit, the "we have your item" email has arrived with the customer's tracking link.

## 4. QR labels (30 s)

On the ticket: **Print labels** → **Download PDF**. One label per item at exactly 50 × 50 mm, "Item 1 of 2" and
"Item 2 of 2". Change the size or copies on the same page to show the choice at print time.

Optional: sign in as `admin@autocare.test` and open **Admin → Label sizes** to show Falcon Auto's
100 × 75 mm car label in the live designer.

## 5. Workflow (40 s)

Sign in as `technician1@laptops.test`. Open **Scan** and scan the sticker with the webcam, or type the
sticker address into the scan box (a USB scanner types it for you on any page).

Record the inspection, then the estimate: parts and labour lines, the 5% VAT is worked out for you.

As `manager@laptops.test`, open **Tickets → Board** to show every ticket by step, the "Awaiting parts" marker,
and moving a card.

## 6. The customer approves (30 s)

Open the tracking link from the Mailpit email (or **Copy link** on the ticket). The page carries the
company's logo and colour, a timeline, the notes meant for the customer, and the estimate. Press
**Approve**. Back on the ticket, the approval is recorded and the ticket has moved on. The customer can also
ask for a call back.

## 7. Repair, testing and handover (40 s)

As the technician: record the repair and a passed test. As front desk: at handover, scan both stickers
(or tick each item) in the checklist. The ticket cannot be closed until every item is ticked. Close it and
print the **handover note**.

## 8. Reports (20 s)

As `manager@laptops.test`: **Reports**. Received and finished per period, turnaround, revenue, open tickets
by step, technician workload and voice calls. **Download → CSV**.

On a Basic company (for example `admin@coolfix.test`) the downloads show a locked note instead.

## 9. Plans and billing (30 s)

As `admin@laptops.test`: **Admin → Billing** shows the plan (Premium, 4 to 7 staff), AI use this month
against what is included (300 chats, 100 voice minutes), the AI credits with the three packs, and invoices.
**Admin → Users** shows 5 of 7 staff; once 7 people are active, adding another is refused and the message
says to ask for a bigger plan.

As the platform owner, open Gulf Laptop Care and use **Change plan** to move it to a bigger staff band. Adding the person now works.

## 10. Voice-ready (40 s)

Sign in as `admin@mobile.test` (PhoneDoc). **Admin → Voice**: languages, greeting and hours; make an API key
(shown once). In **Simulate a call**, run a 6-minute call in Arabic. The call is logged. Premium includes
100 voice minutes a month (see **Admin → Billing**, "AI use this month"); minutes past them are taken from
the AI credits at AED 1.00, and when both are used up voice switches itself off and the agent API answers
"not allowed" until the company buys credits.

## 11. The customer talks to the assistant (60 s)

Needs `GEMINI_API_KEY` in `.env.local` and Chrome with a microphone. Open a `laptops` (Gulf Laptop Care) ticket,
copy its customer link from the tracking panel and open it in a private window. Click **Talk to our
assistant**, pick Hindi or Arabic, allow the microphone and ask "when will my laptop be ready?". Ask for a
callback, then hang up. As `admin@laptops.test`: the call is in **Admin → Voice** (channel web, charged by the
minute) and the callback is on **Callbacks**. Then show **Chat with our assistant** in English. The same two
links are in the status emails.

The assistant only knows what the customer link shows (steps, public notes, estimate, due date); ask it for
internal notes or another ticket to show it refuses.

## If something goes wrong

- **No email in Mailpit:** the dev server must be restarted after `pnpm db:env` to pick up the mail settings.
- **"Too many requests" on a tag page:** wait a minute (the tag page is rate-limited).
- **The data looks used:** `pnpm db:reset && pnpm db:seed` gives a clean start in about a minute.
