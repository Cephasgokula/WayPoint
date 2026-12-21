"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Ticket } from "../../lib/session";
import { Queue } from "../queue";
import { SessionControls } from "../login/form";
import "./lab.css";

export default function Desk({ user }: { user: string }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [open, show] = useState(true);
  useEffect(() => {
    const stream = new EventSource("/api/lab?view=queue");
    stream.onmessage = e => setTickets(JSON.parse(e.data).tickets);
    stream.onerror = () => {
      setTickets([]);
      if (stream.readyState === EventSource.CLOSED) location.replace("/");
    };
    return () => stream.close();
  }, []);
  return <div className="lab">
    <nav><div className="wrap bar"><Link href="/">Waypoint</Link>
      <button className="primary" onClick={() => show(true)}>Support queue</button>
      <SessionControls user={user}/>
    </div></nav>
    {open && <Queue tickets={tickets} close={() => show(false)}
      operate={async (ticket, operation, message) => {
        const res = await fetch("/api/lab", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "operate", ticketId: ticket.id, chatId: ticket.chat, operation,
            message, requestId: crypto.randomUUID() }) });
        if (!res.ok) throw new Error();
      }}/>}
  </div>;
}
