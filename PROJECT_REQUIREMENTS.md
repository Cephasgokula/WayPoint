# WayPoint project requirements

**21 December 2026 · Phases E.6 and E.7 implemented · temporary staging verified**

WayPoint lets travellers find and book flights, hotels and airport transfers, track payments and get help from an assistant or a person. The current migration separates the Next.js frontend from the Java backend while preserving account isolation and the offline simulator.

**Phase E is implemented.** See the [account setup](README.md#multi-user-setup) and [verification baseline](README.md#phase-e-verification). Keep the simulator on localhost.

The [Explore redesign](#phase-e5--explore-and-shared-controls) uses the existing catalogue. See the [visual guide](docs/UI_UX_GUIDE.pdf), [interactive controls](docs/UI_UX_GUIDE.html#pickers) and [UX01–UX06 verification](README.md#phase-e5-verification).

## Delivery plan

The plan groups 113 tasks into 9 completed demo tasks, 77 pilot tasks and 27 later tasks. Live transactions, new product features and enterprise work have separate release decisions.

| Milestone | Scope | Completion evidence |
|---|---|---|
| [Local demo](#local-demo) | A–D · implemented | Existing fixtures, runnable workflows and regression tests |
| [Multi-user foundation](#phase-e--accounts-and-data) | E · implemented | Two customers and a staff member complete the isolation test |
| [Explore and shared controls](#phase-e5--explore-and-shared-controls) | E.5 · implemented | Mobile and desktop walkthroughs pass with the existing inventory and measured loading budgets |
| [Java backend migration](#phase-e6--java-backend-migration) | E.6 · verified | Existing customer and support workflows pass against a separate Java service |
| [Catalogue and discovery](#phase-e7--catalogue-and-discovery) | E.7 · implemented | Populated, searchable inventory and verified offers across devices |
| [Booking and payments](#phase-f--booking-engine) | F–G · pilot | Concurrent checkout and sandbox reconciliation pass |
| [Service and support](#phase-h--background-work-and-live-updates) | H–J · pilot | Reliable delivery, assisted changes and staff workflows pass |
| [Pilot release](#phase-k--operations-and-release-engineering) | K–L · pilot | Staging load, recovery and release gates pass |
| [Live transactions](#live-transactions) | Separate launch decision | Supplier and payment readiness demonstrated |
| [Product expansion](#product-expansion) | M–P · proposed | Each feature passes its own acceptance checks |
| [Business platform](#business-platform) | Q–R · conditional | Tenant isolation and operational readiness demonstrated |

Each checkbox has a stable task ID. A checked task describes delivered scope. An open task describes planned work. Record the change and verification evidence against the ID before checking it off. Keep each ID stable if the order changes. Start the testing and operations work in K alongside E and repeat it through release.

### Pilot scope and roles

The proposed pilot serves one travel business. Use fictional Indian travel inventory, INR pricing and simulated or sandbox payments. Label these throughout checkout, receipts and chat. The pilot does not issue real tickets, move money or contact live suppliers. Keep the offline demo available without third-party keys.

| Role | May do | Must stay out of reach |
|---|---|---|
| Traveller | Search, manage own trips and profile, confirm changes, view own payments and request support | Other accounts, internal notes, traces and staff controls |
| Support agent | View assigned team queues, claim cases, inspect relevant records, reply and propose changes | Unrelated customers, role administration and unapproved financial actions |
| Administrator | Manage access, catalogue, exceptions, policies, reports and assigned approval duties | Unlogged overrides and direct edits that bypass booking or payment rules |
| Assistant | Read verified records through registered tools and submit explicitly approved, eligible requests | Granting permissions, inventing facts or continuing to reply after handoff |
| Demo tester | Run fixtures, simulate delays and change fictional payment states locally | Production accounts, live providers and deployed staff permissions |

### Technical direction

Use separate deployment units for the Next.js and TypeScript frontend and the Java 25 LTS backend. Start with [Spring Boot 4.2](https://docs.spring.io/spring-boot/system-requirements.html), Maven, Spring MVC, Spring Security, Bean Validation and Actuator. Organize the backend by business capability. Keep identity, inventory, booking, payment, support and agent boundaries explicit inside one service. Extract services only when measured demand justifies the cost.

PostgreSQL owns booking and financial state. Use Flyway for Java-owned migrations, Spring Data JPA and Hibernate for new domain entities, and parameterized Spring JDBC for existing SQL contracts and atomic operations. Use PostgreSQL-backed jobs and server-sent events. Evaluate Razorpay in sandbox mode and pgvector for knowledge retrieval. Retain Better Auth as the session issuer during the transition. Keep Zod and Vitest for TypeScript, JUnit and PostgreSQL integration tests for Java, and Playwright for browser journeys.

Reuse the existing TypeScript agent until its tool, handoff and streaming contracts pass against Java. Evaluate Spring AI at that boundary. Keep inference optional, credentials server-side and provider limits configurable. A model outage must leave verified lookups and human support available.

For a personal demo, evaluate Vercel for Next.js, Render for a single backend instance, Neon for PostgreSQL and Groq for inference. Target zero monthly spend within free quotas. Verify plan eligibility, startup and memory limits, HTTPS mail delivery, stream timeouts and database capacity before staging. Keep the unauthenticated SQLite simulator on localhost. Production requires a separate capacity and operating budget decision.

## Local demo

The [original agent specification](AGENT_REQUIREMENTS.md) and [travel portal requirements](TRAVEL_REQUIREMENTS.md) retain detailed contracts and examples. The following items summarize that scope. The local baseline passed 142 tests across six files on 16 December 2026. This run did not measure concurrent capacity.

- [x] **A01** Seed fictional customers, bookings, payments, refunds, policy records and tickets in SQLite. Reopening the database preserves records without duplicating fixtures.
- [x] **A02** Register typed lookup and handoff tools with permission checks, schemas, examples and failure results. See the [registry](lib/tools.ts) and [contract tests](tests/tools.test.ts).
- [x] **B01** Route single and multiple issues, request missing details once and prioritize emergencies and explicit human requests. Reject unknown and foreign IDs consistently.
- [x] **B02** Send one waiting update at five seconds and transfer unresolved work at 30 seconds by default. Pause while awaiting input and suppress late replies. See the [agent tests](tests/agent.test.ts).
- [x] **C01** Stream the plan before tool execution and show redacted results, timing, decisions and usage in the lab. Restore saved conversations after reload.
- [x] **C02** Support ticket creation, claim, reply, resolution, reopening and explicit return to the bot. Preserve one open ticket per chat and keep the bot silent during human ownership. See the [session tests](tests/session.test.ts) and [stream tests](tests/api.test.ts).
- [x] **D01** Provide destination browsing, filters, sorting, details and checkout for flights, hotels and airport cabs. Recalculate prices server-side and deduplicate retried checkouts.
- [x] **D02** Show saved travellers, trips, receipts and refunds. Reflect simulator changes in the portal and assistant. See the [travel tests](tests/travel.test.ts).
- [x] **D03** Carry selected offers, verified bookings and issue context across follow-ups. Support offline replies and optional model wording with verified facts and fallback. See the [context tests](tests/phase-d.test.ts).

## Phase E — Accounts and data

**Builds on A–D.** The offline [chat session](lib/session.ts) assumes customer `C1001`. The [travel route](app/api/travel/route.ts) uses a query parameter for admin mode. The [lab route](app/api/lab/route.ts) lets the client choose a stream view. Account mode requires a verified session and checks access on the server.

- [x] **E01** Add Docker Compose for local PostgreSQL, an application image, health checks and documented environment settings. A clean checkout starts with the example configuration and no live credentials.
- [x] **E02** Define versioned migrations for users, sessions, roles, profiles, travellers, inventory, bookings, payments, refunds, conversations, messages, runs, tickets and audit records. Enforce ownership links, unique request IDs in their proper scope and one active run and open ticket per chat.
- [x] **E03** Import a copy of the demo records into a test database. Preserve IDs, amounts, ownership, message order and ticket history. Compare source and destination counts, repeat the import without duplicates and rehearse recovery from an interrupted migration.
- [x] **E04** Create repeatable local fixtures for the [scenario catalogue](lib/scenarios.ts) and a separate generator for 1,000 fictional accounts. Running either twice yields stable counts. Disable fixtures and simulator controls in deployed environments.
- [x] **E05** Implement email registration, verification, sign-in, password recovery, sign-out and session expiry. Test expired and reused recovery links. Add Google sign-in with explicit account linking and a test provider for local runs.
- [x] **E06** Provision staff separately from customer registration. Enforce role and resource checks on pages, APIs, tools, downloads and streams. A query parameter, supplied user ID or changed view cannot grant access.
- [x] **E07** Scope trips, saved travellers, favourites, receipts, chats, tickets and browser state to the signed-in account. Signing out closes streams. Signing in as a second user on the same device reveals none of the previous account’s data.
- [x] **E08** Validate inputs, protect session cookies and state-changing requests, and limit sign-in, chat and checkout traffic per account or client. Verify rejected requests leave state unchanged and return a usable retry message where appropriate.
- [x] **E09** Add structured request logs and an audit history for access changes, staff actions and booking operations. Record actor, time, target, outcome and correlation ID. Check sample logs for secrets and private content.
- [x] **E10** Run the existing regression suite and a first concurrent read and chat benchmark against the new store. Save the workload, latency, errors, database connections and bottlenecks as a baseline for L.

**Exit test.** Alice and Ravi sign in separately. Alice books a flight and asks for help. Ravi cannot read or change her reservation, receipt, chat or ticket, even using its ID. A support agent on the assigned team can claim the case. Revoking that agent’s role ends access, including on an open stream.

## Phase E.5 — Explore and shared controls

Use [Klook’s discovery layout](https://www.klook.com/) as the reference for categories, offers and destinations. Adapt its [hotel search](https://www.klook.com/hotels/) and [transfer search](https://www.klook.com/airport-transfers/) to WayPoint’s supported routes and fictional inventory. Keep the existing account, support and booking contracts. Leave live prices and payment integration to F–G.

- [x] **UX01** Define shared deep teal, navy, white, mint and yellow styles in [travel.css](app/travel.css). Apply them to buttons, form fields, focus indicators and status labels. Check text contrast, keyboard focus and reduced motion. Keep controls opaque over photos.
- [x] **UX02** Rework [Explore](app/portal.tsx) around a single scenic banner, city search and three service shortcuts. Follow with relevant offers and destination cards. Keep My trips, Saved, Payments and Help reachable on phones. Selecting a city opens the service choices with that city filled in.
- [x] **UX03** Reuse [SearchBox](app/booking.tsx) for service-specific fields. Match all 30 cities by name or airport code. Support keyboard selection, cancellation and empty results. Preserve compatible inputs on service changes and explain party limits. Test invalid dates and matching flight endpoints.
- [x] **UX04** Connect offers to the correct service, city and available filters. Hide unsupported promotions and omit the row when empty. Show rating counts and cancellation terms only when sourced. Keep saving a destination separate from opening it. Verify account isolation and Back navigation.
- [x] **UX05** Carry the new controls through results, booking review, trips and support. Show the INR total and its basis before confirmation. Preserve simulation labels and error recovery. Verify that help opens with the selected trip and that checkout retries still deduplicate.
- [x] **UX06** Test both entry paths at 320, 390, 768, 1024 and 1440 px, including keyboard, touch, 200% zoom and images blocked. Resize the hero and destination thumbnails. Measure five cold loads against the guide’s 600 KiB mobile and 850 KiB desktop Explore targets. Record the baseline, changes and remaining gaps for Phase L.

**Exit test.** Start with a destination, choose a hotel and edit the dates. Then start with Flights, find a city by airport code and change the filter. For each path, verify that the chosen details and total survive a return from review. Complete a simulated booking and open its support conversation. Repeat the transfer path for an airport-to-centre ride.

## Phase E.6 — Java backend migration

**Builds on E and E.5.** Keep the working portal and simulator available during the move. Enable the new API in account mode one operation at a time. Use the [current travel API](app/api/travel/route.ts), [agent contracts](AGENT_REQUIREMENTS.md) and [isolation checks](scripts/check-phase-e.ts) as the compatibility baseline.

See [local setup](README.md#run-with-the-java-backend) and [JVM01–JVM10 evidence](README.md#phase-e6-verification). The [hosted run](https://github.com/Cephasgokula/WayPoint/actions/runs/50745056439) used a temporary private Compose network on a GitHub runner. Live model checks ran separately. Continuous hosting remains a release decision.

- [x] **JVM01** Build a standalone Java 25 LTS and Spring Boot 4.2 service with Maven, Spring MVC, validation and Actuator. Expose minimal health information and return usable errors without leaking private data.
- [x] **JVM02** Connect PostgreSQL and Flyway. Preserve existing users, inventory, booking IDs, payments, chat records and migration history. Verify repeat startup against existing data.
- [x] **JVM03** Enforce session validity and ownership in Spring Security. Check verified users, staff roles, expired sessions, sign-out and cross-account access. Keep authentication and role provisioning compatible with E05–E08.
- [x] **JVM04** Serve profiles, saved travellers, trip history and simulated receipt downloads from Java. Compare response shapes, ownership and audit records with the current portal.
- [x] **JVM05** Move simulated checkout to a single PostgreSQL transaction. Validate inventory, route, dates and party size on the server. Verify price calculation, retry deduplication, conflicting input, rollback and support tool visibility.
- [x] **JVM06** Connect the Next.js frontend to the independently running backend. Retain same-origin browser requests, server-side credentials, no-store responses and a rollback switch. Test both modes, including an unavailable backend.
- [x] **JVM07** Add optional Groq inference with GPT-OSS 20B for routine work and GPT-OSS 120B for complex requests. Validate structured output, keep verified facts authoritative and test quota exhaustion, malformed output and offline fallback.
- [x] **JVM08** Integrate support, agent tools and SSE with the Java service. Preserve the five-second waiting update, 30-second handoff, ticket ownership, stream revocation, request deduplication and redaction. Keep staff and simulator controls isolated.
- [x] **JVM09** Publish an OpenAPI contract, containerize the API and run automated contract and PostgreSQL integration tests in CI. Include the Node regression suite and verify clean startup, migration and rollback.
- [x] **JVM10** Deploy a private staging build with fictional data. Measure memory, cold starts, API latency, streaming and model limits. Exercise authentication, checkout, chat and staff handoff before switching traffic or removing legacy handlers.

**Exit test.** Start with a copy of the Phase E database. Book each service from the portal, retry a checkout, download a receipt and open the same trip in support. Repeat the E isolation test, restart the API, then roll back with the same data. Preserve all verified records and prevent duplicate effects.

## Phase E.7 — Catalogue and discovery

See [catalogue and browser evidence](README.md#phase-e7-verification). Daily services repeat across dates. Inventory holds and live availability belong to Phase F.

- [x] **CAT01** Expand the fictional catalogue with repeatable data and verified photo credits. Initial targets are 30 destinations, 500 scheduled departures, 150 hotels, 100 transfers, 20 valid offers, 50 support scenarios and 10 demo accounts. Keep demo identities out of hosted account mode.
- [x] **CAT02** Serve the same catalogue to Explore, search, review and support. Add relevant destination collections and property and vehicle details. Only promote bookable inventory. Repeat UX03–UX06 and check empty, loading and retry states before F adds live availability.

## Phase F — Booking engine

**Builds on E, E.6 and E.7.** A traveller must know the current price, availability and confirmation state before committing.

- [ ] **F01** Model routes, departures, rooms by night, cab time slots and available quantities. Validate date ranges, time zones, party size and passenger details. Reject a hotel stay if any required night is unavailable.
- [ ] **F02** Search and paginate current inventory with filters, sorting and an empty-state reset. Show fare rules, included services, taxes, fees, currency and quote expiry. A changed price requires a fresh review.
- [ ] **F03** Hold inventory atomically with an expiry time. Release expired or abandoned holds once. When two customers request the last unit, at most one holds it and the other sees alternatives.
- [ ] **F04** Store the accepted quote, traveller details and booking history. Scope checkout request IDs to the customer. Retrying identical input returns the original reservation. Reusing a key with different input returns a conflict.
- [ ] **F05** Define allowed transitions for held, pending, confirmed, failed, cancelled and completed bookings. Keep payment and supplier states independent. Reject invalid transitions and show pending confirmation when only payment has succeeded.
- [ ] **F06** Calculate cancellation eligibility, fees and refund amounts from the booked rules. Quote replacement flights, stays or transfers and any fare difference. Recheck availability and preserve the original booking if a change fails before commitment.
- [ ] **F07** Add a customer dashboard with upcoming and past trips, saved travellers, booking history, linked reservations and support entry points. Confirm refresh, empty states, failed requests and retries work on mobile and desktop.

**Exit test.** Race two checkouts against the last seat, retry the winning request, expire an abandoned hold and attempt an unavailable reschedule. Verify inventory totals, reservation history and the customer’s original entitlement after each step.

## Phase G — Payments and refunds

**Depends on E and F.** Keep provider calls behind an interface with separate simulated and sandbox configurations.

- [ ] **G01** Create sandbox payment orders from the server’s accepted quote. Use provider-hosted payment collection. Persist the amount in integer minor units, currency and provider references. Never collect or log raw card details.
- [ ] **G02** Verify incoming provider events, match the order, currency and amount, and deduplicate event IDs. Test delayed, invalid, repeated and out-of-order events. A browser redirect alone cannot mark a payment successful.
- [ ] **G03** Reconcile pending, successful and failed payments against booking and supplier states. A charged but unconfirmed reservation creates one review case and presents both facts to the customer.
- [ ] **G04** Track requested, approved, submitted, processed and failed refunds. Support partial and full refunds. Record the approver and reason where required. Concurrent attempts cannot refund more than the captured balance.
- [ ] **G05** Add downloadable invoices, receipts and refund references with sandbox labels. Validate ownership on every download and match totals across the portal, chat and admin ledger.
- [ ] **G06** Give staff a reconciliation view for missing events, mismatches and stuck refunds. Retrying an uncertain operation checks its existing provider reference before any new submission.

**Exit test.** Replay payment and refund notifications after a worker interruption. Verify one charge record, one intended refund, correct balances and one support case for any unresolved mismatch.

## Phase H — Background work and live updates

**Depends on E.** Develop alongside F and G, then integrate their expiry and reconciliation tasks.

- [ ] **H01** Save pending jobs with the business change that creates them. Run hold expiry, payment reconciliation, refunds and notifications outside the web request. A restart between commit and delivery cannot lose the job.
- [ ] **H02** Give workers bounded retries, increasing delays, duplicate protection and a failed-job queue. Staff can inspect and replay a failed job without repeating a completed effect.
- [ ] **H03** Replace process-wide stream broadcasts with authorized subscriptions by conversation and support team. Send incremental updates and load older history on demand. A message in one chat causes no full-history refresh in unrelated chats.
- [ ] **H04** Restore missed events after reconnect and remove closed subscriptions. Test two application instances, a dropped connection and a rolling restart. Preserve message order, run ownership and handoff deadlines.
- [ ] **H05** Add an in-app notification centre with read status, channel preferences and delivery history. Deduplicate by recipient and event. Test failures with a local delivery provider.
- [ ] **H06** Measure repeated catalogue queries. If caching helps, invalidate changed offers and recheck inventory at checkout. Verify that an unavailable cache cannot authorize a booking or expose private data.

**Exit test.** Start a conversation on one instance, transfer it on another and restart a worker during a refund. Reconnect the customer. Confirm one transcript, one financial effect and no late bot reply.

## Phase I — Assistant actions and knowledge

**Depends on F–H for actions.** Continue handing off unsupported requests. Enable each new action separately after its tests pass. Preserve the original read-only booking behaviour in the offline baseline scenarios.

- [ ] **I01** Extend the typed registry with eligibility, refund quote, alternative search, cancellation, rescheduling and refund submission tools. Document permissions, inputs, outputs, side effects, errors and runnable examples for each.
- [ ] **I02** Present a review card with booking ID, proposed change, fees, net payment or refund, expiry and **Confirm** and **Keep booking** controls. Declining or ignoring it leaves the booking unchanged.
- [ ] **I03** Bind each confirmation to the customer, exact quote, action and booking version. Recheck identity, policy, availability and required staff approval before executing. Expired or changed quotes require new consent. Double submission returns the same result.
- [ ] **I04** Record the approved action and show its reference, status and history in chat and **My trips**. On uncertain completion, reconcile first and transfer unresolved work with verified facts. Never announce a completed refund on submission alone.
- [ ] **I05** Let administrators upload, version, publish and retire policy documents. Show indexing status, failures and retry controls. Retired content disappears from active search.
- [ ] **I06** Retrieve relevant published passages for policy questions and cite document, version and section. Test conflicting, missing and unrelated content. Ask for clarification or hand off when evidence is insufficient. Document text cannot authorize actions.
- [ ] **I07** Store opt-in preferences such as language, budget and room type across conversations. Let customers inspect, change and delete them. Re-read booking and payment facts on each relevant turn.
- [ ] **I08** Version prompts, models and routing rules. Track tokens, cost when rates are known, fallback use and per-user limits. Exercise invalid responses, provider outages and exhausted budgets with deterministic fallback or handoff.
- [ ] **I09** Build a repeatable evaluation suite from labelled scenarios. Compare intents, tool arguments and order, factual claims, citations, ownership and action outcomes across versions. Block release on unauthorized actions, private data exposure or fabricated confirmations.

**Exit test.** Use a fictional ₹8,500 fare with a ₹1,500 cancellation fee. Show a ₹7,000 refund quote, decline once, then approve a fresh quote twice. Verify one cancellation and one ₹7,000 refund request. Show “processed” only after the verified sandbox event.

## Phase J — Customer support and administration

**Depends on E and H.** Use G for financial reports and I for assistant suggestions.

- [ ] **J01** Give travellers searchable conversation history, ticket status, public replies and a way to request a person or submit feedback. Internal notes and tool traces never enter customer responses.
- [ ] **J02** Add team filters, assignment, atomic claims, escalation, configurable response deadlines and overdue alerts. Two simultaneous claims yield one owner. Emergency cases remain first.
- [ ] **J03** Show the assigned agent a transcript, relevant booking and payment facts, pending actions, internal notes and handoff summary. Keep resolution, reopening and return to bot separate. Log each ownership change.
- [ ] **J04** Offer AI summaries and suggested replies for staff review. A draft remains private until an agent sends it. The case remains usable during model outages.
- [ ] **J05** Add admin workflows for users, roles, inventory, bookings, refund approvals, documents and audit search. Record the reason for sensitive changes. Keep simulator state overrides out of deployed workflows.
- [ ] **J06** Report gross payments, refunds, net amounts, ticket backlog, first response time, resolution time, escalations, customer ratings and operator workload. Reconcile a known date range against seeded records.
- [ ] **J07** Show model usage, latency, cost, tool failures, intent accuracy on labelled cases and unresolved questions. Define the reporting window and denominator for each rate. Distinguish missing costs or ratings from zero.

**Exit test.** Route a hotel denial to the urgent queue. Two agents attempt to claim it. The winner sends a reply, adds a private note, resolves, reopens and explicitly returns the chat. Verify the traveller sees only public messages and the report counts one case.

## Phase K — Operations and release engineering

**Starts with E.** Apply these controls to each new module before pilot release.

- [ ] **K01** Add continuous integration for clean install, tests, type checking, lint, production build, database migrations and integration tests. Keep the default suite offline. A failing check blocks promotion.
- [ ] **K02** Automate browser journeys with Playwright for customer, support and admin roles. Cover keyboard navigation, focus, accessible errors, mobile layouts, reload, sign-out and recovery after interrupted checkout or chat.
- [ ] **K03** Separate local, staging and pilot credentials, databases and storage. Manage secrets outside version control. Verify encrypted transport, restricted database access and that client bundles contain no server secrets.
- [ ] **K04** Define retention, export and deletion rules for profiles, chats, files, preferences, model inputs and audit history. Document any records retained and why. Test deletion across active stores, indexes and caches.
- [ ] **K05** Connect logs, metrics, traces and error reporting by request or job ID. Alert on failed checkouts, elevated error rates, stuck queues, slow APIs, missed handoffs, database saturation and unexpected AI spend. Trigger a test alert and verify the response procedure.
- [ ] **K06** Schedule daily database backups. Set recovery time and acceptable data loss targets before the pilot. Restore into an isolated environment and record elapsed time, recovered timestamp, record counts and consistency checks.
- [ ] **K07** Build and deploy the same versioned image through staging and pilot. Validate health checks, stream delivery, graceful shutdown, migration compatibility and rollback. Document deployment, incident response and recovery steps.
- [ ] **K08** Review dependencies, access controls, data handling and external integrations before release. Repeat account and role isolation tests against the deployed build. Record unresolved risks, owners and remediation dates.

## Phase L — Capacity and pilot release

**Depends on E–K.** Treat the following as proposed acceptance targets. Only a recorded test or operating history can establish actual capacity or availability.

| Measure | Proposed target | How to verify |
|---|---|---|
| Account population | 1,000 registered, 100–500 daily active | Seed 1,000 accounts and report actual daily usage separately |
| Peak active sessions | 100 concurrent users, including 50 active chats | Run a two-hour mixed workload with separate sessions |
| API latency | 95th percentile below 500 ms for each ordinary non-AI endpoint at peak | Report by route, separating long-lived streams, model calls and external provider waits |
| Unexpected request failures | Below 1% at peak | Count unexpected errors and timeouts over attempted requests, reporting expected rejections separately |
| Booking and payment correctness | Zero oversells, duplicate effects or cross-account disclosures | Reconcile records after every test, including overload and retries |
| Chat deadlines | One wait at 5 seconds and transfer at 30 seconds by default for unresolved active work | Use controlled slow responses and verify no reply after transfer |
| Availability | 99.9% monthly service objective | Track successful scheduled checks of core journeys over the full month and report outages |
| Recovery | Daily backups and a demonstrated restore | Attach the K06 recovery report |

- [ ] **L01** Create reproducible k6 scenarios with representative searches, account reads, bookings, concurrent chats and support activity. Record hardware, build, data size, pacing, duration and provider configuration.
- [ ] **L02** Run 50 users under normal load, then 100 users for two hours. Include 50 active conversations in the peak run. Use simulated model latency first. Report any budgeted live-provider sample separately.
- [ ] **L03** Race last-unit reservations, confirm the same action twice and replay payments. Restart the app and workers mid-operation. Reconcile inventory, tickets, messages and money after recovery.
- [ ] **L04** Stress test at 500 concurrent users and run a short spike of 1,000 simultaneous users in isolation. Report saturation, rejected traffic and recovery. These tests explore limits beyond the pilot target.
- [ ] **L05** Publish latency, throughput, error rates, CPU, memory, connection usage, queue delays and integrity results. Resolve failed peak targets and rerun. Document the tested capacity and remaining limits.
- [ ] **L06** Roll out to a small pilot group, verify customer and staff journeys, and expand only while the agreed targets hold. Pause rollout on isolation failures, duplicate effects or unreconciled data. Rehearse rollback before expanding.

**Pilot release decision.** Attach passing E–K evidence, the peak-load report, the restore and rollback results, and named owners for support and incidents. Confirm simulation labels are visible and live transactions are disabled. Track monthly availability after launch.

## Live transactions

**Separate from the pilot.** Decide which products, suppliers, regions and payment methods to launch. Repeat relevant F–L checks in each provider’s test environment before enabling real transactions.

- [ ] **LIVE01** Define supplier contracts for availability, price checks, reservation, confirmation, changes and cancellation. Test unavailable inventory, expired quotes, supplier timeouts and recovery using provider references.
- [ ] **LIVE02** Integrate the selected payment provider’s live configuration behind a disabled release switch. Verify settlement reports, refund handling, disputed charges and reconciliation ownership in a launch rehearsal.
- [ ] **LIVE03** Handle partial success across suppliers and payments. If a supplier rejects a paid reservation, show the verified state, stop duplicate submissions and initiate the documented recovery or refund process.
- [ ] **LIVE04** Complete business, privacy, payment and supplier readiness reviews for the chosen market. Publish customer-facing terms, fees, cancellation rules and support contacts. Record the launch decision and who can stop new orders while existing cases are resolved.

## Product expansion

These proposals can be scheduled independently after the pilot. Use simulated providers until the live launch checks pass.

### Phase M — Proactive disruption management

- [ ] **M01** Simulate flight delays, cancellations, late pickups and hotel changes. Match each event to affected trips and ignore duplicate or superseded events.
- [ ] **M02** Detect conflicts across linked reservations using local times and transfer buffers. Find alternatives and explain any cost or timing change.
- [ ] **M03** Notify affected travellers through their chosen channels. Reuse I02–I04 for approval and execution. Route urgent unresolved conflicts to staff with the proposal history.

**Acceptance scenario.** Delay a flight by three hours. The traveller gets one alert about a conflicting cab pickup. Declining leaves the pickup unchanged. Accepting a current alternative changes only the linked cab and updates the itinerary.

### Phase N — Trip planning

- [ ] **N01** Collect destination, dates, origin, party, budget and preferences through chat. Ask for missing constraints and label flexible assumptions.
- [ ] **N02** Build editable, day-by-day itineraries from available flights, hotels, transfers and optional activities. Include taxes, fees and a total. For a ₹25,000 Goa request, stay within budget or explain the shortfall.
- [ ] **N03** Support requests such as “make it cheaper” or “add a pool” while preserving other constraints. Show the price difference and revalidate every selected item before checkout.
- [ ] **N04** Offer one review for the whole itinerary. Track each component separately. If a component fails, show what succeeded, what remains pending and the available recovery choices without duplicate charges.

### Phase O — Languages, voice and messaging

- [ ] **O01** Support English, Tamil and Hindi across chat, confirmations and handoff. Compare the same scenarios in each language for matching IDs, amounts, dates, ownership and urgency.
- [ ] **O02** Add opt-in voice input and spoken replies with visible transcripts, interruption controls and text fallback. A transcription error cannot commit a booking change without explicit confirmation.
- [ ] **O03** Add optional email and messaging integrations. Verify recipient ownership and preferences, suppress duplicate deliveries and keep sensitive details behind sign-in.

### Phase P — Agent evaluation and specialization

- [ ] **P01** Extend I09 with multi-turn, multilingual, disruption and trip-planning cases. Compare quality, latency and cost against the current single assistant using the same inputs.
- [ ] **P02** Trial specialized planning, booking, payment and support agents only where the baseline shows a gap. Preserve one conversation owner, shared authorization and one approval record per action.
- [ ] **P03** Compare model routing and fallback strategies. Record the quality threshold and cost budget before the trial. Roll back configurations that fail critical scenarios or exceed those limits.

## Business platform

Schedule these phases when a second business or measured operating demand justifies them. A tenant is one business with its own staff, customers, policies and data.

### Phase Q — Multi-tenant software as a service

- [ ] **Q01** Onboard two test businesses with separate memberships, roles, staff teams and settings. Migrate the original travel business and verify all historical records have the correct tenant.
- [ ] **Q02** Enforce tenant boundaries across database queries, files, caches, jobs, streams, model memory, search indexes, reports and exports. Repeat the isolation tests using identical customer references in two businesses.
- [ ] **Q03** Provide a business dashboard to configure branding, assistant behaviour, knowledge, tools, escalation rules and channels. Preview and roll back each published configuration independently.
- [ ] **Q04** Expose versioned integration APIs and event notifications with scoped credentials, rotation, quotas, delivery history and retry handling. Demonstrate a second business connecting its own test backend.
- [ ] **Q05** Meter usage by business, implement subscription plans and produce invoices. Replaying usage events cannot inflate a bill. Show each business its own usage and costs.
- [ ] **Q06** Add platform administration, tenant onboarding, suspension, export and removal. Verify a suspended business loses access while other businesses continue operating.

### Phase R — Enterprise operations

- [ ] **R01** Add enterprise single sign-on, staff provisioning and revocation, configurable retention and audit exports. Test revocation during an active session.
- [ ] **R02** Use L05 measurements to identify services that need independent scaling, distributed queues or event-driven processing. Compare cost, latency and failure recovery before and after each change.
- [ ] **R03** Define regional hosting and disaster recovery objectives with each business. Rehearse failover and failback where required, measuring downtime, lost data and duplicate effects.
- [ ] **R04** Repeat peak, endurance and isolation tests at the agreed enterprise workload. Record per-tenant performance, alert routing and the effect of one tenant exhausting its quota.

## Tracking and verification

For each task, record the ID, owner, change link, environment, verification steps and result in the associated issue or pull request. Check the box only when the observable outcome passes. For a failed check, keep the task open and link the defect. Update the relevant requirements and operating instructions when behaviour changes.

| Check | Current command or planned evidence |
|---|---|
| Existing automated scenarios | `npm test` |
| Type safety and lint | `npm run typecheck` and `npm run lint` |
| Production compilation | `npm run build` |
| Local walkthrough | [README demo](README.md#demo) |
| PostgreSQL and API contracts | `npm run test:pg` and `npm run test:java` |
| Browser journeys | `npm run test:portal` against a disposable local stack |
| Planned operational checks | Restore report, rollout rehearsal and capacity report from K and L |

### Decisions to record

| By milestone | Decision |
|---|---|
| E · decided | Better Auth, pg, single-use email reset links and a read-only import into an isolated test database |
| E.5 · implemented | Destination and service entry paths, deep teal actions, solid search surfaces, one photo banner and locally filtered city suggestions |
| E.6 · local implementation | Java 25 LTS, Spring Boot 4.2, Maven, PostgreSQL, separate Next.js frontend and optional Groq inference |
| F–G | Hold duration, fare rules, staff approval thresholds and sandbox gateway |
| H–J | Queue implementation, notification channels, support deadlines, AI budget and evaluation thresholds |
| K–L | Hosting region, retention periods, recovery objectives, operating budget and approved pilot load |
| Live launch | Supplier agreements, payment methods, settlement owner and launch authority |
| Q–R | Business demand, tenant isolation model, billing units and enterprise service commitments |
