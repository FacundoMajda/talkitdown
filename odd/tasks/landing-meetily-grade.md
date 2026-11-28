# Feature: landing-meetily-grade

**Objective**: Rebuild the talkitdown landing as a premium Next.js + shadcn/ui site (`apps/website`), reaching section parity with meetily.ai, keeping tid's identity: 100% offline, CPU-only, Zero data collected.
**Branch**: feat/landing-meetily-grade (from main)
**Delivery strategy**: ask-on-risk (default). New isolated app → single site PR is natural; local work-unit commits meanwhile.
**Test runner**: `npm --prefix apps/website run build` (type + route check); visual review via dev server.

## Specs

- **S1 — Full visual redesign** (user: "tenemos que mejorar la landing de tid esta muy fea"). The current landing is ugly; the new one must be visually premium: modern dark theme, refined typography, motion, consistent spacing, polished components everywhere.
- **S2 — Rich component set** (user: "quiero usar muchos compooentnees hermosos"). shadcn/ui components used liberally and well: button, card, badge, tabs, accordion, table, switch, separator, sheet (mobile nav), avatar, tooltip, sonner; plus custom marquee/counters/animated-demo pieces.
- **S3 — Stack: Next.js + shadcn** (user: "usandop nextjs shadcn"). App lives in `apps/website` as a standalone Next.js App Router project with Tailwind + shadcn/ui, TypeScript.
- **S4 — Core claims front and center** (user: "100% offline · CPU-only · Zero data collected"). These three claims are the product identity: visible in hero, navbar-adjacent badges, and repeated in privacy section + FAQ + footer.
- **S5 — Meetily parity** (user: "quiero mejorar y tener todo lo que tiene meetily https://meetily.ai/es"). Adopt Meetily's landing structure adapted to tid: announcement bar, sticky navbar with GitHub badge, hero with product demo + trust badges, social stats + testimonial marquee, "works with" strip, why-us grid, feature cards, use cases, comparison table, pricing with monthly/yearly toggle, FAQ accordion, blog teaser, rich multi-column footer. Not copied: Meetily's Spain-market/GDPR-vendor sections, countdown promo, Discord/community widgets (tid has none of those yet).
- **S6 — Preserve existing copy where it works** (user's pasted landing). Keep: "Your voice, both ways", hero demo copy ("Listening... hey marcus, checking in on t|"), How it works 01-03, the four use cases, comparison table rows (talkitdown vs Cloud services vs DIY open-source), pricing tiers and exact prices ($0 / $5.99 EA 150 slots / $7.99 Pro / $15.99 Teams / Enterprise contact), FAQ questions, closing mantra "Said. It appears. / Heard. It's kept. / Yours. Only yours.", footer contact hello@talkitdown.dev.

## Tasks

- T1 (S3, inline): scaffold `apps/website` — create-next-app (TS, Tailwind, App Router, src dir) + shadcn init + component set.
- T2 (S1+S4+S5, inline): design tokens & shell — theme (dark-first), fonts, announcement bar, sticky navbar with GitHub badge, footer (multi-column).
- T3 (S2+S5, inline): hero — headline, CTAs, trust badges, live dictation demo (typing simulation + mic state) and Dictate/Transcribe tabs.
- T4 (S5, inline): social proof — animated stats (stars/downloads/users), testimonial marquee, "works with" app strip.
- T5 (S5+S6, inline): how-it-works (01-03) + features grid + use cases (4 cards, exact copy).
- T6 (S5+S6, inline): comparison table (shadcn Table, exact rows) + privacy manifesto section (Said/Heard/Yours + offline/CPU/zero-data cards).
- T7 (S5+S6, inline): pricing with monthly/yearly toggle (exact tiers+prices) + FAQ accordion (exact questions).
- T8 (S5, inline): blog teaser + final CTA + polish pass (responsive, a11y, metadata, favicon).
- T9 (S1+S3, inline): verification — `next build` green, dev-server visual pass, lint clean.

## Log

- L1 (2026-11-28) — user request verbatim: "tenemos que mejorar la landing de tid esta muy fea quiero usar muchos compooentnees hermosos para mejorar 100% offline · CPU-only · Zero data collected" + "usandop nextjs shadcn" + "quiero mejorar y tener todo lo que tiene meetily https://meetily.ai/es traba autonomo" + "usando nextjs shadcn".
- L2 (2026-11-28) — Standing instruction (prior feature, still standing): "trabaja autonomo no me pidas nada". Proceed without asking.
- L3 (2026-11-28) — Discovery: the live landing's source is NOT in this repo (only Electron shell index.html exists; no website folder). Decision: build `apps/website` fresh in this repo as the replacement; deployment target to be decided by user later.
- L4 (2026-11-28) — Meetily /es mapped via webfetch: full section inventory captured (announcement bar, hero+demo tabs, stats, marquee, why-us, 6 feature cards, deploy options, market-specific compliance, blog, FAQ ~20 Q, company section, 5-column footer, 11-language switcher). Meetily research from prior session in Engram obs #1596.
