import { ArrowLeft, ArrowUpRight, Bot, Check, ChevronRight, Inbox, RotateCcw, Send, UserCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Operation } from "../lib/operator";
import type { Ticket } from "../lib/session";

export function Queue({ tickets, close, operate, openChat }: {
  tickets: Ticket[]; close: () => void; openChat?: (chat: string) => void;
  operate: (ticket: Ticket, op: Operation, message?: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [selected, select] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ticket = tickets.find(t => t.id === selected);
  const open = ticket?.status === "open";
  const human = ticket?.owner === "HUMAN";
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { end.current?.scrollIntoView(); }, [ticket?.id, ticket?.messages.length]);
  async function run(op: Operation) {
    if (!ticket || busy) return;
    setBusy(true);
    setError(false);
    try {
      await operate(ticket, op, op === "reply" ? draft : undefined);
      if (op === "reply") setDraft("");
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} aria-label="Support queue" onCancel={close} onClick={e => {
    if (e.target === e.currentTarget) close();
  }}>
    <div className="drawer">
      <header>
        {ticket ? <button className="icon" aria-label="All tickets" onClick={() => { select(""); setDraft(""); setError(false); }}><ArrowLeft/></button> : <Inbox/>}
        <h2>{ticket ? ticket.id : "Support queue"}</h2>
        <button className="icon right" aria-label="Close queue" onClick={close}><X/></button>
      </header>
      {!ticket ? <div className="tickets">
        {!tickets.length && <div className="emptyQueue"><Inbox size={32}/><h3>No tickets yet</h3><p>Transferred chats will appear here.</p></div>}
        {tickets.map(t => <button className="ticket" key={t.id} onClick={() => select(t.id)}>
          <div><b>{t.id}</b> · {t.team} <span className={t.priority}>{t.priority}</span>
            <h3>{t.reason}</h3><small>{t.status} · {t.owner} · {t.messages.length} messages</small>
          </div><ChevronRight/>
        </button>)}
      </div> : <>
        <div className="handoff">
          <div><b className={ticket.priority}>{ticket.priority}</b> · {ticket.team} · {ticket.status} · {ticket.owner}</div>
          <h3>{ticket.summary.pendingAction}</h3>
          <p>{ticket.issues.join(", ")} {ticket.summary.verifiedIds.join(", ")}</p>
          <details><summary>Checks and facts</summary>
            <p>{ticket.summary.checks.join(", ") || "No checks"}</p>
            <p>{ticket.summary.facts.join(" ") || "No verified facts"}</p>
          </details>
          {openChat && <a href={ticket.summary.transcript} onClick={e => { e.preventDefault(); openChat(ticket.chat); }}>View customer chat <ArrowUpRight size={14}/></a>}
        </div>
        <div className="transcript">
          {ticket.messages.map(m => <p key={m.id}><b>{m.role}</b>{m.body}</p>)}<div ref={end}/>
        </div>
        <div className="controls">
          {error && <p role="alert">Could not save. Please retry.</p>}
          {open && human && <form className="composer" onSubmit={e => { e.preventDefault(); run("reply"); }}>
            <input aria-label="Support reply" placeholder="Reply as support…" maxLength={1000} value={draft} onChange={e => setDraft(e.target.value)}/>
            <button className="primary" disabled={busy || !draft.trim()}><Send/>Reply</button>
          </form>}
          {open && ticket.owner === "QUEUE" && <button className="primary" disabled={busy} onClick={() => run("claim")}><UserCheck/>Claim</button>}
          {human && <>
            <button disabled={busy} onClick={() => run(open ? "resolve" : "reopen")}>{open ? <><Check/>Resolve</> : <><RotateCcw/>Reopen</>}</button>
            <button disabled={busy} onClick={() => run("return")}><Bot/>Return to bot</button>
          </>}
          {ticket.owner === "BOT" && <p>Returned to bot</p>}
        </div>
      </>}
    </div>
  </dialog>;
}
