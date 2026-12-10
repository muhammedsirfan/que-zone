# M35: client-ready look (2026-12-10)

User request: the UI looked unfinished, several pages were phone-width on a computer, the plan list was weak,
and the Cue Zone logo should be used. Everything must be ready to deploy on Vercel. Built in one session.

## Done
- **Brand.** Logo from the user (`docs/brand/cue-zone-logo.png`); `public/brand/` holds the tile (`cue-zone-256.png`),
  the green and white marks (cut from the logo's white strokes) and the Apple icon; `src/app/favicon.ico` and the
  PWA icons are rebuilt from it. `CueMark` / `CueLogo` in `components/app/cue-mark.tsx`. Product name "Cue Zone"
  (was "QUE ZONE"; Q140).
- **Look.** Manrope through `next/font` (self-hosted, CSP `font-src 'self'` unchanged); green-tinted neutrals,
  Cue Zone green `--cue` (also the default `--brand-primary`; a company's own colour still wins), radius 0.75rem,
  `shadow-card` / `shadow-raised`, sentence-case menu groups, white active menu item.
- **Full width.** No more `max-w-xl` page columns: business settings in two-column `FormSection`s, users list +
  sticky add form, fields/steps/service types in two-column grids, voice, reports, callbacks, welcome, scan,
  label sizes, audit, platform pages.
- **Sign-in.** `AuthLayout` (split screen) for `/login`, `/w/[slug]` (company colour and logo), forgot and set password.
- **Billing.** Stat cards (plan, price, staff, credits), usage meters, credit packs, last 8 ledger rows with
  "Show all", invoices, and `PricingCards` (team-size picker, price, checklist, "Your plan").
- **Platform plans.** Live preview of what companies see, then each plan's form and its price bands.
- **Customer tracking page.** Company header, status card in the company colour, two columns on a computer,
  timeline with dots, "Powered by Cue Zone".
- **Front page.** `/` shows a product page with live plans to signed-out visitors (Q141).
- **Bug fixed.** `fillDeep` turned string lists into objects (billing page crashed); unit test added.

## Checks
- typecheck, lint, `pnpm test` (219), `pnpm build`.
- Screenshots (Playwright, production build) at desktop, tablet and phone, light and dark: no console errors,
  no sideways scroll.
- `pnpm test:e2e`: 95 passed, 4 skipped by design, 7 failed on the first run (colour contrast in the sidebar
  and tracking card, and the tracking page showing the phone twice). After the fixes, `a11y`, `platform`, `qr`
  and `settings` re-run: 24 passed. `pnpm test:int` not run (no service or schema change besides the default
  colour constant).
