import { Activity, ChevronDown, Clock3, Coins, Eye, GitBranch, ListOrdered, MessagesSquare, Wrench, Zap } from "lucide-react";
import type { Run } from "../lib/agent";

function time(ms: number) {
  return ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s";
}

export function AgentTrace({ runs, selected, select }: {
  runs: Run[]; selected: number; select: (id: number) => void;
}) {
  const run = runs.find(r => r.id === selected) ?? runs[0];
  const trace = run?.trace;
  const tokens = trace?.usage;
  const cost = tokens?.cost;
  const steps = [
    { icon: ListOrdered, title: "Execution plan", empty: "Waiting for a message", value: trace &&
      <ol>{trace.plan.map((step, i) => <li key={i}>{step}</li>)}</ol> },
    { icon: Wrench, title: "Tool calls", empty: run?.outcome === "running" ? "Checking…" : "No tools called",
      value: trace?.events.length ? trace.events.map((event, i) =>
        <details key={i}>
          <summary><ChevronDown size={14}/><code>{event.tool}</code><small>{time(event.duration)}</small></summary>
          <pre>{JSON.stringify({ args: event.args, result: event.result }, null, 2)}</pre>
        </details>) : null },
    { icon: GitBranch, title: "Decision", empty: "No decision yet", value: trace &&
      <>{trace.decision}{trace.reason && <div className="reason">{trace.reason}</div>}</> },
    { icon: MessagesSquare, title: "Final reply", empty: trace?.decision === "Forwarded silently" ? "Bot silent" : "No reply yet",
      value: trace?.reply },
  ];
  return <section className="card trace">
    <header><Activity /><h2>Agent trace</h2><span className="pill tester"><Eye/>Tester only</span>
      {runs.length > 1 && <select aria-label="Trace history" value={run.id} onChange={e => select(+e.target.value)}>
        {runs.map((r,i) => <option key={r.id} value={r.id}>Turn {runs.length-i}{i === 0 ? " · Latest" : ""}</option>)}
      </select>}
    </header>
    <div className="traceBody" key={run?.id}>
      <div className="fields">
        <div><small>Intent</small><strong>{trace?.intents.join(", ") || "—"}</strong></div>
        <div><small>Priority</small><strong className={trace?.priority}>{trace?.priority ?? "—"}</strong></div>
        <div><small>Missing fields</small><strong>{trace ? trace.missing.join(", ") || "None" : "—"}</strong></div>
      </div>
      <div className="steps">{steps.map(({icon: Icon, title, value, empty}) =>
        <div className={value ? "step filled" : "step"} key={title}>
          <span className="stepIcon"><Icon/></span>
          <div><h3>{title}</h3><div className="stepBody">{value || empty}</div></div>
        </div>)}
      </div>
    </div>
    <footer>
      <span title="Input and output tokens"><Zap/>Tokens <b>{tokens ? tokens.input + " in / " + tokens.output + " out" : "—"}</b></span>
      <span><Coins/>Est. cost <b>{cost == null ? "Unknown" : "$" + cost.toFixed(6)}</b></span>
      <span><Clock3/>Duration <b>{trace ? time(trace.duration) : "—"}</b></span>
    </footer>
  </section>;
}
