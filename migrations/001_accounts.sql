-- Better Auth core tables. Application roles are managed separately.
CREATE TABLE "user" (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL DEFAULT false, image text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE session (
  id text PRIMARY KEY, "userId" text NOT NULL REFERENCES "user" ON DELETE CASCADE,
  token text UNIQUE NOT NULL, "expiresAt" timestamptz NOT NULL, "ipAddress" text, "userAgent" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX session_user_idx ON session("userId");
CREATE TABLE account (
  id text PRIMARY KEY, "userId" text NOT NULL REFERENCES "user" ON DELETE CASCADE,
  "providerId" text NOT NULL, "accountId" text NOT NULL, password text,
  "accessToken" text, "refreshToken" text, "idToken" text, scope text,
  "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("providerId","accountId")
);
CREATE INDEX account_user ON account("userId");
CREATE TABLE verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_lookup ON verification(identifier);
CREATE TABLE staff (
  actor text PRIMARY KEY REFERENCES "user", role text NOT NULL CHECK(role IN ('admin','agent')),
  team text NOT NULL CHECK(team IN ('support','hotel','transport','payments','safety'))
);
CREATE TABLE profiles (
  id text PRIMARY KEY REFERENCES "user", name text NOT NULL, email text NOT NULL, phone text NOT NULL DEFAULT ''
);
CREATE TABLE travellers (
  customer text REFERENCES "user", position int, name text NOT NULL, PRIMARY KEY(customer,position)
);
CREATE TABLE inventory (id text PRIMARY KEY, details jsonb NOT NULL);
CREATE SEQUENCE booking_number START 1000000;
CREATE TABLE bookings (
  id text PRIMARY KEY DEFAULT ('BK'||nextval('booking_number')), customer text NOT NULL REFERENCES "user",
  product text REFERENCES inventory, details text NOT NULL, seq bigint GENERATED ALWAYS AS IDENTITY,
  UNIQUE(customer,id)
);
CREATE INDEX customer_bookings ON bookings(customer,seq);
CREATE TABLE checkouts (
  customer text, request text, booking text NOT NULL, PRIMARY KEY(customer,request),
  FOREIGN KEY(customer,booking) REFERENCES bookings(customer,id)
);
CREATE TABLE payments (
  booking text PRIMARY KEY REFERENCES bookings, amount integer NOT NULL CHECK(amount>=0),
  currency text NOT NULL, status text NOT NULL, balance integer NOT NULL
);
CREATE TABLE refunds (booking text PRIMARY KEY REFERENCES payments, state text NOT NULL, date date);
CREATE TABLE chats (
  id text PRIMARY KEY, customer text NOT NULL REFERENCES "user", scenario text NOT NULL DEFAULT 'fast',
  owner text NOT NULL DEFAULT 'BOT' CHECK(owner IN ('BOT','QUEUE','HUMAN')),
  issues text NOT NULL DEFAULT '[]', UNIQUE(id,customer)
);
CREATE TABLE chat_memory (chat text PRIMARY KEY REFERENCES chats, state text NOT NULL);
CREATE TABLE messages (
  id serial PRIMARY KEY, chat text NOT NULL REFERENCES chats, requestId text,
  role text NOT NULL, body text NOT NULL, time bigint NOT NULL, UNIQUE(chat,requestId)
);
CREATE INDEX chat_messages ON messages(chat,id);
CREATE TABLE runs (
  id serial PRIMARY KEY, chat text NOT NULL REFERENCES chats, requestId text NOT NULL,
  started bigint NOT NULL, outcome text NOT NULL, trace text NOT NULL, UNIQUE(chat,requestId)
);
CREATE UNIQUE INDEX active_run ON runs(chat) WHERE outcome='running';
CREATE SEQUENCE ticket_number START 1000000;
CREATE TABLE tickets (
  id text PRIMARY KEY, chat text, customer text NOT NULL REFERENCES "user",
  status text NOT NULL DEFAULT 'open', publicUpdate text NOT NULL, issues text NOT NULL,
  priority text NOT NULL, team text NOT NULL, summary text NOT NULL, reason text, updated bigint NOT NULL,
  assignee text REFERENCES "user", rowid bigint GENERATED ALWAYS AS IDENTITY,
  FOREIGN KEY(chat,customer) REFERENCES chats(id,customer)
);
CREATE UNIQUE INDEX open_ticket ON tickets(chat) WHERE status='open';
CREATE INDEX team_tickets ON tickets(team,updated);
CREATE TABLE policies (id text PRIMARY KEY, keyword text NOT NULL, policy text NOT NULL);
CREATE TABLE audit (
  id bigserial PRIMARY KEY, time timestamptz NOT NULL DEFAULT now(), actor text NOT NULL,
  action text NOT NULL, target text NOT NULL, outcome text NOT NULL, correlation uuid NOT NULL
);
CREATE TABLE rate_limits (key text PRIMARY KEY, until_time timestamptz NOT NULL, hits integer NOT NULL);

-- Reassemble the tool contract without duplicating ledger fields on the booking.
CREATE VIEW booking_records AS
 SELECT b.id,b.customer,b.seq,(b.details::jsonb || jsonb_build_object(
   'payment',to_jsonb(p)-'booking','refund',jsonb_strip_nulls(to_jsonb(r)-'booking')
 ))::text AS details
 FROM bookings b JOIN payments p ON p.booking=b.id JOIN refunds r ON r.booking=b.id;

INSERT INTO policies VALUES
 ('POL01','baggage','One cabin bag up to 7 kg is included.'),
 ('POL02','refund','Approved refunds typically take 5–7 business days.'),
 ('POL03','cancellation','Cancellation fees depend on the fare and departure date.'),
 ('POL04','check-in','Hotel check-in starts at 14:00 local time.');
