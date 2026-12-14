# Waypoint travel app and Phase D

## Overview

A traveller can discover, book and track a trip, then ask the assistant about the same records. A tester can reproduce failed payments and support handoffs without contacting a supplier. This extends [the agent specification](PROJECT_REQUIREMENTS.md). The local demo uses one signed-in traveller, INR and fictional inventory. Admin access is for local testing only.

## Implementation tasks and acceptance criteria

Each task includes a check to run before marking it complete.

- [x] 1. Shared catalogue and services. The app shall use SQLite, the existing customer identity and common booking records. Given a fresh database, when seeded twice, then at least 10 customers, 15 cities, 40 flights, 30 hotels, 15 drivers and 50 bookings exist without duplicates.
- [x] 2. Home and navigation. When a traveller opens Explore, the app shall show featured destinations, offers and search. Given desktop and mobile widths, when browsing cards or switching sections, then controls work without horizontal page overflow.
- [x] 3. Search. When the traveller enters a route, dates and party size, the app shall offer filterable and sortable flights, hotels or airport transfers. Given a valid search, when selecting an option, then the details include pricing, features and relevant room or schedule choices.
- [x] 4. Checkout. When a traveller confirms a booking, the server shall verify the input, calculate the INR total and persist the simulated payment and booking atomically. Given a retried request, when submitted twice with one ID, then exactly one reservation exists.
- [x] 5. Account. While signed in, the traveller shall see their own trips, receipts, refunds and saved travellers. Given a completed checkout or profile edit, when the page reloads, then the new information remains visible.
- [x] 6. Phase D. When a customer asks a follow-up, the assistant shall use the current page, selected offer or verified booking and persisted issue context. Where OpenAI is enabled, the assistant shall ground generated text in verified facts and fall back to templates on errors. Given a selected trip, when asking a follow-up after reload, then the assistant uses the same trip without requesting its ID again. Foreign IDs shall reveal no private data.
- [x] 7. Admin. When a tester changes a payment state, the app shall update shared records. When support takes over, the bot shall remain silent until explicitly returned. Given a portal conversation, when opened in the lab, then the tester can inspect traces and manage the queue. Existing scenarios shall remain available.
- [x] 8. Release checks. The project shall pass Vitest including the original 105 tests, type checking, lint and a production build. Given a production server, when exercising booking, profile, assistant and admin workflows in Chromium, then saved changes survive refresh. Document commands and demo boundaries.

## Operating constraints

Reuse the existing Next.js, TypeScript, SQLite, Zod and Vitest stack. Use local photos, no live payments, no real card information and no external requests in default customer workflows. The server shall bind reads and writes to the demo identity, validate inputs and keep API keys server-side. The assistant shall retain the 5-second wait and 30-second transfer defaults. The initial destination grid shall load at most six photos at a time.

## Error handling

| Condition | Expected behaviour |
| --- | --- |
| Invalid route, date, party or passenger | Explain the correction and prevent checkout |
| Filters exclude all options | Offer a reset |
| Failed or pending payment | Show the recorded state without promising confirmation |
| Network or storage failure | Keep form data and offer a retry |
| Unknown or foreign booking | Return the same safe response for both |
| Unavailable model or supplier | Use offline templates or hand off under the existing support rules |
