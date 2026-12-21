import { useEffect, useRef, useState } from "react";
import { MessageSquarePlus, SendHorizontal, Sparkles, X } from "lucide-react";
import type { CustomerSnapshot } from "../lib/session";
import type { TravelContext } from "../lib/context";


async function post(data: object) {
  const response = await fetch("/api/lab", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data) });
  if (response.status === 429) throw new Error("Retry in one minute.");
  if (!response.ok) throw new Error();
  return response.json();
}

export function Assistant({ user, close, page, bookingId, offerId }: TravelContext & { user?: string; close: () => void }) {
  const key = "waypoint.portal.chat" + (user ? "." + user : "");
  const [state, setState] = useState<CustomerSnapshot>();
  const [draft, setDraft] = useState("");
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const owner = state?.chat.owner;
  const suggestions = bookingId ? ["Check this booking", "Check my payment"] :
    offerId ? ["What’s included?"] : ["Show my upcoming trips", "What’s the baggage policy?"];

  useEffect(() => {
    let stream: EventSource | undefined;
    let closed = false;
    async function connect() {
      const id = localStorage.getItem(key) || (await post({ action: "new", scenario: "fast" })).id;
      if (closed) return;
      localStorage.setItem(key, id);
      stream = new EventSource("/api/lab?view=customer&chat=" + encodeURIComponent(id));
      stream.onmessage = e => setState(JSON.parse(e.data));
      stream.onopen = () => setError("");
      stream.onerror = () => setError(stream?.readyState === EventSource.CLOSED ? "Chat unavailable. Start a new chat." : "Reconnecting…");
    }
    connect().catch(() => setError("Unable to connect. Start a new chat to retry."));
    return () => { closed = true; stream?.close(); };
  }, [version, key]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [state?.messages.length, state?.pending]);

  function reset() {
    localStorage.removeItem(key);
    setState(undefined);
    setDraft("");
    setError("");
    setVersion(version + 1);
  }
  async function send(message: string) {
    if (!state || !message.trim()) return;
    setDraft("");
    setError("");
    try {
      await post({ action: "send", message, chatId: state.chat.id, requestId: crypto.randomUUID(),
        context: { page, bookingId, offerId } });
    } catch (e) {
      setError(e instanceof Error && e.message || "Could not send. Please retry in a moment.");
      setDraft(message);
    }
  }
  return <aside className="assistant panel" aria-label="Waypoint assistant" onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <header>
      <span><Sparkles/></span>
      <div><h3>Waypoint assistant</h3>
        <small>{!state ? "Connecting…" : owner === "QUEUE" ? "In support queue" : owner === "HUMAN" ? "Human support" : "Travel support · Simulation"}</small>
      </div>
      <button aria-label="New chat" title="New chat" onClick={reset}><MessageSquarePlus/></button>
      <button autoFocus aria-label="Close assistant" onClick={close}><X/></button>
    </header>
    <div className="messages" ref={log} role="log">
      <p>Hi! I can check your trips, payments and travel options. What can I help with?</p>
      {state?.messages.map(m => <p key={m.id} className={m.role}>{m.role === "support" && <b>Support</b>}{m.body}</p>)}
      {state?.pending && <small>Checking your request…</small>}
      {state?.error && <button className="textButton" onClick={() => send(state.messages.findLast(m => m.role === "customer")?.body ?? "")}>Could not save. Retry</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="chatFoot">
      {state && owner === "BOT" && <div className="suggestions">
        {(state.pending ? [] : suggestions).concat("Speak to a person").map(s => <button key={s} onClick={() => send(s)}>{s}</button>)}
      </div>}
      <form onSubmit={e => { e.preventDefault(); send(draft); }}>
        <input aria-label="Message Waypoint" value={draft} maxLength={1000} onChange={e => setDraft(e.target.value)}
          placeholder={bookingId ? "Ask about " + bookingId + "…" : "Type a message…"}/>
        <button className="cta" aria-label="Send message" disabled={!state || !draft.trim()}><SendHorizontal/></button>
      </form>
    </div>
  </aside>;
}
