# WayPoint

WayPoint has a Next.js portal, a Spring Boot travel API and a support assistant. The multi-user app uses PostgreSQL. A separate offline simulator uses SQLite. Both use fictional inventory and simulated INR payments. Keep the local configurations on localhost and use fictional details only.

See the [project requirements and task checklist](PROJECT_REQUIREMENTS.md) for completed work, the multi-user pilot and later releases.

[Explore](PROJECT_REQUIREMENTS.md#phase-e5--explore-and-shared-controls) supports 30 destinations, six collections, airport-code search and [30 inventory-backed offers](#phase-e7-verification). See the [interactive guide](docs/UI_UX_GUIDE.html#pickers), [PDF guide](docs/UI_UX_GUIDE.pdf) and [walkthrough and load measurements](#phase-e5-verification).

## Run with the Java backend

From the project root, start the local stack with Docker Compose.

```sh
docker compose -f compose.yaml -f compose.java.yaml up --build --wait
```

Open [WayPoint](http://127.0.0.1:3000) and choose **Continue with test provider**. Search for a trip, confirm a simulated booking and select **Ask about this booking**. The assistant works offline by default. For individual accounts and the staff queue, follow [Multi-user setup](#multi-user-setup).

Compose runs the existing migrations before starting Java 25 and Spring Boot 4.2. Next.js sends same-origin requests to the private API and Spring checks the session again. PostgreSQL stores the shared tables in `public`. Flyway manages checkout fingerprints and its own history in `waypoint`.

Stop with `docker compose -f compose.yaml -f compose.java.yaml down`. To roll back, then run `docker compose up --build --wait`. Both use the same persistent database volume. An unavailable API returns an error so a failed write is never automatically replayed through another service.

### Run the services directly

Follow the host setup below through `npm run db -- migrate`. With JDK 25 and Maven installed, run the API in a separate terminal.

```sh
SERVER_ADDRESS=127.0.0.1 PGPASSWORD=waypoint WAYPOINT_DOCS=true mvn -f backend/pom.xml spring-boot:run
```

The defaults use `jdbc:postgresql://127.0.0.1:5433/waypoint`, role `waypoint` and port 8080. Java reads `JDBC_DATABASE_URL`, `PGUSER`, `PGPASSWORD` and `PORT` from its process environment. Check [health](http://127.0.0.1:8080/actuator/health). The optional `WAYPOINT_DOCS` flag enables the [OpenAPI contract](http://127.0.0.1:8080/v3/api-docs) and [Swagger UI](http://127.0.0.1:8080/swagger-ui/index.html).

Set `WAYPOINT_API_URL=http://127.0.0.1:8080` in the frontend's `.env.local` and run `npm run dev`. Remove that variable and restart Next.js to return to the original account handlers.

### Optional AI inference

Set `AGENT_MODE=groq` and `GROQ_API_KEY` in a private `.env` for Compose or `.env.local` for host development. Restart the frontend. The TypeScript agent uses `openai/gpt-oss-20b` for routine work and `openai/gpt-oss-120b` for classification with multiple issues. Override these with `GROQ_MODEL` and `GROQ_COMPLEX_MODEL`. Verify available models and free quotas on your account before enabling it.

The classifier can send customer text and recent issue context to the provider. Use fictional details only. The optional wording step receives no verified booking facts. The server inserts verified facts itself. Provider errors and rejected output fall back to local rules and templates.

## Multi-user setup

Run `docker compose up --build --wait` and open [WayPoint](http://127.0.0.1:3000). Compose starts PostgreSQL on loopback port 5433, applies [versioned migrations](migrations/001_accounts.sql) and checks [application health](http://127.0.0.1:3000/api/health). Use the exact origin above for cookies and POST requests. Stop with `docker compose down`. The database volume survives a restart.

- Choose **Continue with test provider** for a single shared fictional identity. For separate accounts use **Create account**, open the [local test inbox](http://127.0.0.1:8025), select the newest message for your address and click **Verify your WayPoint email**. Return to the login page and sign in. Docker uses Mailpit by default. Verification and password reset emails stay on this computer. Anyone with access to this shared local inbox can read its links. Use fictional accounts only.
- Already registered? Choose **Resend verification email** on the login page. Signing in with the correct password also sends a fresh link if your address is unverified.
- After verifying the email, sign in. **Forgot password?** issues a single-use link valid for 30 minutes. Password reset invalidates existing sessions. Sessions expire after 24 hours. Use the footer to sign out or explicitly link a provider account with a matching email.
- Register and verify a separate staff account. Run `docker compose run --rm migrate npm run db -- staff agent@example.test agent support` with its email. Use `admin` for all teams or `revoke` to remove access. Teams are `support`, `payments`, `hotel`, `transport` and `safety`. Open [the staff queue](http://127.0.0.1:3000/admin) in a separate browser profile. A traveller can use **Speak to a person** to create a support case.
- Login, signup, verification resend and recovery allow eight attempts per email per minute for each operation. Chat creation and sends share 40 requests per account per minute. Checkout allows 15. A rejection returns HTTP 429 and a retry interval. Application request logs and the PostgreSQL `audit` table share the `X-Request-ID` correlation value.

For host development, run `docker compose up -d --wait db` and `npm ci` with Node.js 24. Copy [.env.example](.env.example) to `.env.local`, uncomment the five local account settings, then run `npm run db -- migrate` and `npm run dev`. The outbox is now `data/mail.jsonl`. Set `DATABASE_URL` to an isolated local test database for these optional commands.

| Command | Effect |
|---|---|
| `npm run db -- fixtures` | Load the demo catalogue, bookings and one chat per scenario into a freshly migrated test store |
| `npm run db -- import /path/to/copy.sqlite` | Read a consistent SQLite backup in read-only mode and copy records in one transaction. Use a fresh destination separate from fixtures. Repeat only with the same source. |
| `npm run db -- generate` | Add 1,000 fictional account records without login credentials |
| `npm run test:pg` | Exercise migration, sessions, authorization, stream revocation, rate limits, audit and a short benchmark in a disposable PostgreSQL schema |
| `npm run test:java` | Build and test the API with JDK 25 and Maven, then repeat the PostgreSQL checks against Spring. Use a loopback database URL without query parameters and a local role with permission to create a temporary database. |
| `npm run test:portal` | After `npx playwright install chromium`, run the browser journeys against a disposable local stack with the test provider. The script saves fictional bookings and opens a ticket. |

### Deliver to real inboxes

Configure a sender approved by your email provider. In Docker Compose put the SMTP settings from [.env.example](.env.example) into a private `.env` beside `compose.yaml`. For host development use `.env.local`. Use an SMTP password or provider app password. Keep secrets out of source control and chat. Use port 587 with STARTTLS or 465 with implicit TLS. Alternatively, set only `MAIL_ENDPOINT` and `MAIL_TOKEN` for an existing HTTPS relay.

Run `docker compose up -d --wait --no-deps app` to apply updated environment settings or restart the host process. SMTP takes priority over the relay. A configured mail provider takes priority over the local inbox. Request a fresh link after switching. Messages already captured locally stay local. With the default origin, open the emailed link on the computer running WayPoint.

**Deployment settings.** The Compose credentials and test identity are local only. For an account deployment use the application image, run the migration command from the build stage and set `WAYPOINT_ENV=pilot`, `DATABASE_URL`, `BETTER_AUTH_URL` (HTTPS origin, no trailing slash), a fresh random `BETTER_AUTH_SECRET` of at least 32 characters and either SMTP or an HTTPS relay. The HTTPS relay accepts a bearer-authenticated JSON POST with `to`, `subject` and `url`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to enable Google with callback `/api/auth/callback/google`. Leave `WAYPOINT_DEMO` and `TEST_PROVIDER` unset. Use a single app instance until Phase H.

## Phase E verification

On 16 December 2026 the 142 regression tests, type check, lint, production build and PostgreSQL [integration checks](scripts/check-phase-e.ts) passed. Compose reported healthy app and database containers. A mobile Chromium check covered registration, verification, chat, handoff, sign-out, saved places, account switching and staff-page restrictions. A staff browser test verified provisioning, claim, reply and loss of access on live role revocation. Live Google and email delivery require external credentials.

A copy of the workspace database produced identical counts on two imports. It contained 10 profiles, 51 bookings, 8 chats, 1 memory record, 34 messages, 20 runs, 4 tickets, 1 checkout and 4 policies. The automated check interrupted a separate import during message insertion, verified rollback and retried. It also ran the scenario and account generators twice.

The initial benchmark used Node 24.12.0 and PostgreSQL 16.15 on a local Unix socket. Ten verified clients each alternated ten account reads and ten offline baggage-policy turns without pauses. Measurements cover route handlers, session checks and SQL. They exclude network, browser, SSE and external model latency.

| Operation | Requests | Median | p95 | Errors |
|---|---:|---:|---:|---:|
| Account read | 100 | 6.3 ms | 14.4 ms | 0 |
| Chat turn | 100 | 26.0 ms | 33.9 ms | 0 |

The run took 335 ms. All 100 turns finished with answers. The pool reached ten connections with up to three requests waiting. Measure pool contention and chat query counts again under the Phase L workload before claiming pilot capacity.

## Phase E.5 verification

On 17 December 2026, lint, type checking, the production build, 152 Vitest tests and the PostgreSQL integration checks passed.

- **UX01–UX03** Chromium walkthroughs at 320, 390, 768, 1024 and 1440 px covered city-first and service-first searches, keyboard navigation, touch emulation, reduced motion, 200% page zoom and blocked images. The primary button contrast is 5.51:1, the focus ring 7.14:1 on white and status labels at least 5.68:1. [Search tests](tests/explore.test.ts) cover all 15 cities and codes, dates, endpoints and party limits.
- **UX04–UX05** Verified three filtered offers, separate save and open actions, and saved-place isolation across two accounts in one browser. Hotel date edits, flight filters and airport transfers retained totals on return from review. Simulated bookings opened trip-specific help. A lost checkout response reused the request ID on retry. [Booking tests](tests/travel.test.ts) verify one reservation per request.

**UX06** Local production simulator in Chromium, five fresh contexts and one warm revisit per viewport. Measured compressed bodies through network idle plus 800 ms before scrolling, with 4 Mbps down, 1 Mbps up, 100 ms latency and 4× CPU slowdown. LCP and CLS are cold medians.

| Explore viewport | Before | After | Budget | LCP before → after | CLS after | Warm bytes / LCP |
|---|---:|---:|---:|---:|---:|---:|
| 390 × 844 at 2× | 2.79 MiB | 377 KiB | 600 KiB | 6.18 → 0.53 s | 0 | 5.3 KiB / 0.28 s |
| 1440 × 900 at 1× | 2.79 MiB | 471 KiB | 850 KiB | 6.18 → 1.36 s | 0.004 | 5.3 KiB / 0.28 s |

Nine JPEGs became one eager banner, three responsive thumbnails and the avatar. Images used 178 KiB mobile and 273 KiB desktop. Both loaded 161 KiB JS, 5 KiB CSS, 28 KiB font and 5 KiB HTML and account data. Chat loads on demand.

**Phase L** Repeat on the hosted origin with realistic trip histories and collect field LCP, INP and CLS. Two mobile thumbnails exceeded the suggested 45 KiB each. Explore still fetches the account and trips together. Check image quality and the cost of that response as histories grow.

## Phase E.6 verification

On 21 December 2026, 159 Vitest tests, two JUnit tests, type checking, lint, production builds, both PostgreSQL suites and [Chromium journeys](scripts/check-portal.ts) passed locally.

- **JVM01–JVM03** The [Spring service](backend/src/main/java/com/waypoint) started against migrated data. [Integration checks](scripts/java-test.ts) covered restart, health, session expiry, verification, authorization and the seven OpenAPI paths. Both services explicitly use the shared `public` tables. Repeating the migration after Flyway started created no duplicate account or booking tables.
- **JVM04–JVM06** Verified account data, receipt access, checkout pricing, concurrent retries, conflicting inputs, transaction rollback and API outage handling. Chromium booked a hotel at 390 px, a flight at 1440 px and a cab at 320 px. It verified prices after reload, payment answers and sign-out. Dropping the first successful cab response and retrying returned the same booking ID. All three journeys also passed after switching back to the original handlers with the same data.
- **JVM07–JVM08** Mocked Groq tests covered model selection, malformed output, rate limits and unverified wording. Spring serves booking facts and the customer and staff views used for live updates. TypeScript still handles Better Auth, agent orchestration, handoff writes, queue actions and SSE delivery. [Isolation tests](scripts/check-phase-e.ts) checked ticket visibility, revoked access and bot access after handoff. The browser confirmed an open support ticket.
- **JVM09** The [workflow](.github/workflows/verify.yml) covers both APIs and the containerized browser test. The [hosted CI run](https://github.com/Cephasgokula/WayPoint/actions/runs/50745056439) passed.
- **JVM10** The temporary staging build ran on a GitHub runner with loopback-only ports and fictional data. Spring started in 2.953 seconds. After the journeys the API used 173.9 MiB and Next.js used 190.3 MiB. The Java-backed suite recorded p95 of 43.7 ms for reads and 52.8 ms for offline turns. Staff handoff and stream revocation passed. Compose shut down at the end of the job. There is no permanent staging URL. The local Spring startup log reported 4.275 seconds. After the walkthrough Docker reported 169.3 MiB for the API under a 512 MiB limit and 152.4 MiB for Next.js. These are point samples. The local Java-backed integration run recorded p95 of 34.4 ms for 100 account reads and 66.1 ms for 100 offline chat turns, with zero errors. Repeat on the selected long-running host before sizing a deployment.

Two live Groq calls from the local test process returned HTTP 200. The routine booking classification took 925 ms on GPT-OSS 20B and the two-issue request took 784 ms on 120B. Both responses reported request and token limit headers of 100 and 8,000 respectively. Quotas can vary by account. To repeat with a private key in the process environment, run `node --import tsx scripts/check-groq.ts`. CI uses mocks.

## Phase E.7 verification

- **CAT01** The [fictional catalogue](lib/catalog.ts) contains 30 cities, 500 daily flight departures, 150 properties and 100 airport transfers. The first 40 flights and 15 rides remain available across routes. Other departures and transfers are destination-specific. The simulator has 10 fictional profiles and [50 support scenarios](lib/scenarios.ts). The hosted migration seeds inventory only. PostgreSQL checks compare every row after a repeat migration and verify that no demo identity was inserted.
- **CAT02** Explore groups destinations by interest. Each of the 30 offers gets its starting price from matching results. Review and the assistant use the same property descriptions, amenities and vehicle capacities. The 18 local images matched their [credited sources](public/travel/credits.md) in a scaled pixel comparison. Cities without photos use airport codes.
- **Verification** The browser suite covers 320, 390, 768, 1024 and 1440 px, blocked images, reduced motion, keyboard at 200% zoom and touch, empty suggestions, account loading and retry, save controls, checkout recovery, support and sign-out. Five cold Chromium loads per viewport at 4 Mbps down, 1 Mbps up, 100 ms latency and 4× CPU slowdown measured 385 KiB mobile and 480 KiB desktop. Median LCP was 0.64 s and 1.25 s respectively. Median CLS was 0 and 0.005. Both warm revisits transferred 7 KiB.

## Offline simulator

The simulator uses one mock traveller and an unauthenticated admin lab. Leave the PostgreSQL settings unset.

Use Node.js 24 with built-in SQLite. From the project folder run

```sh
npm ci
npm run dev
```

Open [the travel portal](http://127.0.0.1:3000) and [the admin lab](http://127.0.0.1:3000/admin) in separate tabs. To use the production build, run `npm run build` then `WAYPOINT_DEMO=1 npm start` instead of the dev server.

## Demo

1. Search for a flight, hotel or airport cab. Select an option and try **Ask Waypoint** before checkout. Pick a simulated payment result and confirm.
2. Open the reservation in **My trips**. Ask about the payment. Reload and ask a follow-up. **Payments** shows receipts and refunds. Use the profile menu to save traveller names.
3. In **Admin lab → Bookings**, find the same ID and change the payment state. Ask about the payment again. The portal and assistant read the same SQLite records.
4. In the portal chat choose **Speak to a person**. In **Agent lab**, select the conversation by its latest message and inspect the trace. Open **Support queue**, claim, reply, resolve, reopen and return to the bot. The bot stays silent until that last step.
5. To test a standalone scenario, reset the lab chat, choose a fixture and run it. For **Missing booking ID**, send `BK1002`. The 8-second and 31-second fixtures demonstrate wait and timeout handling.

## Reset and settings

**New chat** in the portal and **Reset chat** in the lab start fresh conversations while preserving tickets. To reset all demo data, stop the server, move the `data` directory aside, clear this site's browser storage and restart. The database is seeded automatically.

Optional settings are in [.env.example](.env.example). Copy it to `.env.local` to change timers or the SQLite path. Host development supports [Groq](#optional-ai-inference) or `AGENT_MODE=openai` with a server key. Costs stay unknown until both token rates are configured. Default offline mode uses local rules, local [photos](public/travel/credits.md) and templates.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

Tests use temporary databases, fake clocks and mocked model calls. See the [travel tasks](TRAVEL_REQUIREMENTS.md), [agent requirements](AGENT_REQUIREMENTS.md) and [typed tool registry](lib/tools.ts).
