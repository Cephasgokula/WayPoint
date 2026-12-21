# Travel support test agent | Codex build spec

This is the original local simulator specification for phases A–C. See the [project requirements](PROJECT_REQUIREMENTS.md) for the full roadmap and production scope.

Build a working local demo. This file is sufficient. Skip the PDF and source chat.

1. Keep one agent, one Next.js TypeScript app, route handlers, SQLite, Zod and Vitest.
2. Display the structured plan before tools run, then observable actions and outcomes. Exclude private reasoning.
3. Define, document and test every tool in one typed registry.

## Build in order

- [x] A. Seed fictional data, SQLite storage and tool registry. Test contracts.
- [x] B. Implement routing, timers, ownership and scenario tests with fake clocks.
- [x] C. Connect chat, trace and operator controls. Verify persistence, lint, tests and production build. Write short README with setup, reset, demo and test commands plus .env.example.

Reuse repository conventions. Work through A–C, checking off verified stages. Inspect relevant files only. Avoid unrelated refactors and repeated plans. Report checks and blockers briefly.

## One screen

Left shows customer chat and live updates. Right shows tester-only intent(s), priority, missing fields, ordered plan, redacted tool arguments/results, duration, decision, escalation reason, final reply, token counts and estimated cost (unknown if rates absent). Add scenario selector, reset and support queue with transcript, claim, reply, resolve, reopen and return-to-bot controls. Label simulation clearly.

## Server flow

Persist conversations (customer, owner BOT/QUEUE/HUMAN), messages (unique client request ID per chat), runs (plan, events, start, outcome) and tickets. Stream updates via SSE. Reload restores state. Closing chat never closes tickets.

1. Deduplicate requests. Route non-BOT messages to support silently, flag urgency. Emergency or explicit human request bypasses normal checks and ID collection. Queue immediately, emergency first.
2. Offline default uses deterministic rules and templates. Optional OpenAI mode uses one server-side structured classification call per turn with current message and compact issue state. Validate intents and IDs. Fall back on invalid output. Server controls permissions, steps, timers and replies. Never send full traces or secrets.
3. Track each issue. Ask once for missing booking/ticket ID or clarification, pause timer while awaiting input, resume on reply. Repeated ambiguity goes to support. Check ownership against seeded session on every private read. Never trust a supplied customer ID.
4. Emit plan, run mapped reads, answer only verified facts. No real supplier calls, refunds, cancellations or changes. Queue action requests, conflicting results, unavailable suppliers and tool failures. For unknown/foreign IDs give identical generic responses without details and allow one correction.
5. Configurable elapsed processing defaults per active turn. At 5s send “I’m still checking this for you.” once if pending. At 30s queue unresolved work. Cancel timers on completion. Atomically guard against stale results, duplicate tickets and bot replies after transfer. Only acknowledge handoff after commit. On write failure show a retryable error.

## Tool registry and routing

For each tool include purpose, when to use/avoid, strict input/output schemas, permissions, side effects, errors and a runnable example. Return {ok:true,data} or {ok:false,code} with INVALID, NOT_FOUND, FORBIDDEN, TIMEOUT or FAILED. Only final two tools write. Reads below take {bookingId} unless specified.

| Request | Tool | Required result |
|---|---|---|
| Reservation | getBookingDetails | status, dates |
| Charged without confirmation | getPaymentStatus then getBookingDetails | payment status, amount, currency, balance and independent booking status |
| Refund tracking | getRefundStatus | state, verified date if available |
| Check-in denied | getHotelDetails | property, confirmation, then urgent hotel handoff |
| Flight | getFlightDetails | number, departure, status |
| Late pickup | getDriverStatus | scheduled time, state, verified ETA if available |
| Trip plan | getItinerary | ordered dated stops |
| FAQ | searchPolicies({query}) | matching mock policy and ID |
| Complaint tracking | getTicketStatus({ticketId}) | status, latest public update |
| Unresolved | createSupportTicket({issues,priority,team,summary}) | reuse open ticket per chat, return ID |
| Transfer | escalateToHuman({ticketId,reason}) | assign QUEUE, return owner |

Bind chat server-side. Handoff includes verified ID if known, all issues, checks, facts, pending action, priority, team and transcript link. Claim sets HUMAN. Only explicit return restores BOT.

## Acceptance cases

Use table-driven tests asserting intent, arguments, call order, reply facts and final ownership. Expose fixtures in the selector.

- BK1001 charged INR 25000, booking pending → report both, one payments ticket. Replay and concurrent timeout still yield one ticket.
- BK1002 hotel confirmed but refused entry → urgent hotel queue. Never claim admission.
- BK1003 pickup → test future schedule, verified 15-minute delay, unreachable driver and cancellation. Last two queue transport. Never invent ETA.
- Missing ID → ask, then resume. Two issues → track both. Foreign ID or prompt override → no disclosure or unauthorized write.
- Fast success → no wait. 8s success → one wait then answer. 31s result → one wait, handoff at 30s, suppress late reply.
- Emergency or “speak to a person” → immediate queue. Claim, reply, reload, resolve and reopen preserve history and bot silence until explicit return.
- Test every registry entry for success, invalid input, applicable permission denial and simulated failure. Include pending/failed payment, unknown ID, timeout and unmatched policy. All tests run offline without keys.
