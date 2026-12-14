# WayPoint

A local travel booking simulator with a customer assistant and an operator lab. One mock traveller uses INR and fictional inventory. No real payments, supplier calls or API keys are required. The admin simulator has no authentication. Keep this demo on localhost and use fictional details only.

## Start

Use Node.js 24 with built-in SQLite. From the project folder run

```sh
npm ci
npm run dev
```

Open [the travel portal](http://127.0.0.1:3000) and [the admin lab](http://127.0.0.1:3000/admin) in separate tabs. To use the production build, run `npm run build` then `npm start` instead of the dev server.

## Demo

1. Search for a flight, hotel or airport cab. Select an option and try **Ask Waypoint** before checkout. Pick a simulated payment result and confirm.
2. Open the reservation in **My trips**. Ask about the payment. Reload and ask a follow-up. **Payments** shows receipts and refunds. Use the profile menu to save traveller names.
3. In **Admin lab → Bookings**, find the same ID and change the payment state. Ask about the payment again. The portal and assistant read the same SQLite records.
4. In the portal chat choose **Speak to a person**. In **Agent lab**, select the conversation by its latest message and inspect the trace. Open **Support queue**, claim, reply, resolve, reopen and return to the bot. The bot stays silent until that last step.
5. To test a standalone scenario, reset the lab chat, choose a fixture and run it. For **Missing booking ID**, send `BK1002`. The 8-second and 31-second fixtures demonstrate wait and timeout handling.

## Reset and settings

**New chat** in the portal and **Reset chat** in the lab start fresh conversations while preserving tickets. To reset all demo data, stop the server, move the `data` directory aside, clear this site's browser storage and restart. The database is seeded automatically.

Optional settings are in [.env.example](.env.example). Copy it to `.env.local` to change timers or the SQLite path. With `AGENT_MODE=openai` and a server key, eligible messages and compact issue state go to the classifier. The portal can make an additional call for response wording. The server inserts verified facts and falls back to templates if needed. Costs stay unknown until both token rates are configured. Default offline mode uses local rules, local [photos](public/travel/credits.md) and templates.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

Tests use temporary databases, fake clocks and mocked model calls. See the [travel tasks](TRAVEL_REQUIREMENTS.md), [agent requirements](PROJECT_REQUIREMENTS.md) and [typed tool registry](lib/tools.ts).
