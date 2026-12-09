# M14 Branding, dark mode, demo companies: implementation plan

> Executed natively (executing-plans). Spec: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §6.7, §10 (M14), §12.

**Goal:** companies upload a logo (also their favicon), staff switch light/dark, each company has a branded sign-in at `/w/{slug}`, and the seed builds three more demo companies with 30+ tickets spread over six months.

## Global constraints
- CLAUDE.md golden rules. Strings in `STRINGS`. No `console.*`. Seed data only in `scripts/`.
- Logo: PNG or JPEG only, at most 1 MB, type checked by magic bytes on the server. SVG refused.
- Public bucket `brand-assets`, path `{businessId}/logo-{uuid}.{png|jpg}`.
- Brand colours must pass the existing 4.5:1 check.

## Review focus
1. A file renamed `.png` that is not a PNG → refused with `QZ_LOGO_INVALID`.
2. A business with an old `logoUrl` and no upload → still shows that logo.
3. `/w/{unknown}` → 404, never another company's branding.
4. Dark mode: no white-on-white or unreadable brand text.
5. Seed run twice → second run skips seeded companies.

## Tasks
1. **Logo storage.** Custom migration `brand_assets_bucket`: public bucket, 1 MB, `image/png`, `image/jpeg`. `BrandingSchema.logoPath` (regex above). `services/tenancy/branding.ts`: `detectImageType(bytes): 'png'|'jpg'|null`, `uploadLogo(actor, { bytes, contentType })`, `removeLogo(actor)`, both `business.settings.manage`, audited `business.logo`. `getBranding` returns the public URL for `logoPath` first, else `logoUrl`. Storage gets `uploadPublic(bucket, path, bytes, contentType)` and `publicUrl(bucket, path)`. Unit test `detectImageType`; int test: upload sets the logo, a fake PNG is refused, a technician is refused.
2. **Settings UI.** Logo upload control (preview, replace, remove) on `/admin/settings` via server actions; `experimental.serverActions.bodySizeLimit: '2mb'`.
3. **Favicon.** Staff layout and status page `generateMetadata` → `icons.icon = logoUrl` when set.
4. **Dark mode.** `next-themes` `ThemeProvider` (`attribute="class"`, nonce from the request CSP) in the root layout; `ThemeToggle` (light / dark / system) in the header user menu; check main screens in dark.
5. **Branded sign-in** `/w/[slug]`: `tenancy.getPublicBrandingBySlug(slug)` (withSystem, returns name, logo, colour only) → same `LoginForm` with the company's logo, name and colour; 404 for unknown slugs.
6. **Demo companies.** Split showcase seeding into `scripts/seed-showcase.ts` (generic: spec, team, jobs, branding, label size) and `scripts/seed-data/{laptops,autocare,mobile,coolfix}.ts`. `scripts/seed-backdate.ts`: `backdateTicket(ticketId, start, durationDays)` rescales every timestamp of one ticket (tickets, history, records, notes, photos, audit, events) inside one transaction with user triggers disabled (seed only, Q62). Logos generated once as PNG into `scripts/seed-assets/` and uploaded through `uploadLogo`. Labels: laptops 50×50 (QR 30), autocare 100×75 (QR 50), mobile 40×30 (QR 22). Update `docs/DEMO.md`.
7. **Verify and commit:** typecheck, lint, `pnpm test`, the new int test, `db:reset && db:seed`, look at the screens in light and dark; commit `feat(m14): …`.
