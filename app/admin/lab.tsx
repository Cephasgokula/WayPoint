"use client";

import { ArrowUpRight, Bot, ChevronDown, CircleDollarSign, FlaskConical, Headset, Inbox, Layers, Luggage,
  MessageSquareText, Navigation, Plane, Play, RotateCcw, SendHorizontal, Wifi, WifiOff } from "lucide-react";
import "./lab.css";
import Link from "next/link";
import { Ledger } from "../account";
import { useEffect, useRef, useState } from "react";
import { scenarios, type Scenario } from "../../lib/scenarios";
import type { Snapshot } from "../../lib/session";
import { Journey } from "../journey";
import { Queue } from "../queue";
import { AgentTrace } from "../trace";

async function post(data: object) {
  const response = await fetch("/api/lab", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data) });
  if (!response.ok) throw new Error("Could not save");
  return response.json();
}

const starters = [
  { icon: Plane, text: "What’s my flight status for BK1002?" },
  { icon: CircleDollarSign, text: "Where is my refund for BK1002?" },
  { icon: Luggage, text: "What’s the baggage policy?" },
];

export default function Home() {
  const [ledger, setLedger] = useState(false);
  const [state, setState] = useState<Snapshot>();
  const [online, setOnline] = useState(false);
  const [draft, setDraft] = useState("");
  const [queue, setQueue] = useState(false);
  const [error, setError] = useState("");
  const [selected, select] = useState(0);
  const [changing, setChanging] = useState(false);
  const connection = useRef<EventSource | null>(null);
  const history = useRef<HTMLDivElement>(null);
  const scene = state?.chat.scenario ?? "charge";
  const latest = state?.runs[0];
  const busy = latest?.outcome === "running";
  const owner = state?.chat.owner ?? "BOT";
  const count = state?.tickets.filter(t => t.status === "open").length ?? 0;
  const customerText = state?.messages.findLast(m => m.role === "customer")?.body;

  function connect(id: string) {
    connection.current?.close();
    const stream = new EventSource("/api/lab?chat=" + encodeURIComponent(id));
    connection.current = stream;
    stream.onmessage = event => {
      const snapshot: Snapshot = JSON.parse(event.data);
      localStorage.setItem("waypoint.chat", snapshot.chat.id);
      setState(snapshot);
      setOnline(true);
      setChanging(false);
    };
    stream.onerror = () => {
      setOnline(false);
      if (stream.readyState === EventSource.CLOSED) {
        setChanging(false);
        setError("Chat unavailable. Reset chat to start again.");
      }
    };
    window.history.replaceState(null, "", "/admin?chat=" + encodeURIComponent(id));
    setQueue(false);
    select(0);
    setDraft("");
    setError("");
  }
  async function reset(scenario: Scenario) {
    setChanging(true);
    try { connect((await post({ action: "new", scenario })).id); }
    catch { setChanging(false); setError("Could not start a chat. Please retry."); }
  }

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("chat") || localStorage.getItem("waypoint.chat");
    let disposed = false;
    const initial = id ? Promise.resolve({ id }) : post({ action: "new", scenario: "charge" });
    initial.then(data => { if (!disposed) connect(data.id); })
      .catch(() => setError("Could not start a chat. Please retry."));
    return () => { disposed = true; connection.current?.close(); };
  }, []);
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [state?.messages.length, state?.chat.id, busy, error]);

  async function send(message: string) {
    if (!state || !message.trim() || changing) return;
    setDraft("");
    setError("");
    select(0);
    try { await post({ action: "send", chatId: state.chat.id, message, requestId: crypto.randomUUID() }); }
    catch {
      setDraft(message);
      setError("Could not send. Please retry when the current turn finishes.");
    }
  }

  return <div className="lab">
    <nav>
      <div className="wrap bar">
        <span className="logo"><Navigation fill="currentColor"/></span><b className="brand">Waypoint</b>
        <Link href="/" className="subtitle">Explore</Link>
        <span className="pill simulation"><FlaskConical/>Simulation</span>
        <span className="mode right">{state && state.mode !== "offline" ? <><Wifi/>{state.mode === "groq" ? "Groq" : "OpenAI"} mode</> : <><WifiOff/>Offline mode</>}</span>
        <button aria-label="Support queue" className="queue" onClick={() => setQueue(true)}><Inbox/><span>Support queue</span><b>{count}</b></button>
      </div>
    </nav>
    <div className="wrap adminTools">
      <button className={!ledger ? "primary" : ""} onClick={() => setLedger(false)}>Agent lab</button>
      <button className={ledger ? "primary" : ""} onClick={() => setLedger(true)}>Bookings</button>
      {!ledger && <select aria-label="Monitor chat" value={state?.chat.id || ""} onChange={e => connect(e.target.value)}>
        <option value={state?.chat.id || ""}>Current chat</option>
        {state?.chats?.filter(c => c.id !== state.chat.id).map(c => <option key={c.id} value={c.id}>{c.preview || c.id.slice(0,8)}</option>)}
      </select>}
    </div>
    {ledger ? <Ledger/> : <main className="wrap">
      <div className="toolbar">
        <label htmlFor="scenario"><Layers/>Scenario</label>
        <div className="select">
          <select id="scenario" value={scene} disabled={changing} onChange={e => reset(e.target.value as Scenario)}>
            {Object.entries(scenarios).map(([id, [label]]) => <option value={id} key={id}>{label}</option>)}
          </select><ChevronDown/>
        </div>
        <button className="primary run" disabled={!online || busy || changing} onClick={() => send(scenarios[scene][1])}>
          <Play size={14} fill="currentColor"/>Run scenario
        </button>
        <button className="right reset" disabled={changing} onClick={() => reset(scene)}><RotateCcw/>Reset chat</button>
      </div>
      <div className="workspace">
        <section className="card chat">
          <header><MessageSquareText/><h2>Customer chat</h2>
            <span className={"right pill status " + (online ? owner : "")}><i/>
              {!online ? "Connecting" : owner === "BOT" ? "Bot active" : owner === "QUEUE" ? "In queue" : "Human support"}
            </span>
          </header>
          <div className="history" ref={history} role="log" aria-label="Customer messages">
            {!state?.messages.length ? <div className="welcome">
              <Journey/>
              <h1>How can I help with your trip?</h1>
              <p>Run a scenario or try a sample question.</p>
              <div className="starters">{starters.map(({ icon: Icon, text }) =>
                <button key={text} disabled={!online || changing} onClick={() => send(text)}><Icon/>{text}<ArrowUpRight className="right"/></button>)}</div>
            </div> : <>
              {state.messages.map(m => <div key={m.id} className={"line " + m.role}>
                {m.role !== "customer" && <span className="avatar">{m.role === "bot" ? <Bot/> : <Headset/>}</span>}
                <div><small>{m.role === "customer" ? "You" : m.role === "bot" ? "Waypoint" : "Support"} · {new Date(m.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>
                  <div className="bubble">{m.body}</div></div>
              </div>)}
              {busy && <span className="typing"><Bot/> Checking your request…</span>}
            </>}
          </div>
          {error && <p role="alert">{error}</p>}
          {latest?.outcome === "error" && <div role="alert">{latest.trace.decision}
            <button onClick={() => send(customerText ?? "")}>Retry</button></div>}
          <form className="composer" onSubmit={e => { e.preventDefault(); send(draft); }}>
            <input aria-label="Customer message" value={draft} onChange={e => setDraft(e.target.value)}
              maxLength={1000} placeholder={owner === "BOT" ? "Type a message…" : "Message support…"}/>
            <button className="primary" aria-label="Send message" disabled={!online || changing || !draft.trim()}><SendHorizontal/></button>
          </form>
        </section>
        <AgentTrace runs={state?.runs ?? []} selected={selected} select={select}/>
      </div>
    </main>}
    {queue && <Queue tickets={state?.tickets ?? []} close={() => setQueue(false)} openChat={connect}
      operate={(t, operation, message) => post({ action: "operate", chatId: t.chat, ticketId: t.id,
        operation, message, requestId: crypto.randomUUID() })}/>}
  </div>;
}
