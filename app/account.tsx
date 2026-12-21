"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowLeft, Check, ChevronRight, CircleCheck, Clock, CreditCard, Info, Plus, Sparkles, X } from "lucide-react";
import { today, type Profile, type Trip } from "../lib/catalog";
import { displayDate, money, photos, postTravel, useTravel } from "./travel";

function destination(t: Trip) {
  return t.kind === "hotel" ? t.city : t.kind === "cab" ? t.city + " airport pickup" : t.from + " → " + t.city;
}
function Status({ value }: { value: string }) {
  return <span className={"statusTag " + value}>{value}</span>;
}

export function History({ trips, payments }: { trips: Trip[]; payments: boolean }) {
  const [filter, setFilter] = useState("All");
  const filters = payments ? ["All", "Charged", "Pending", "Failed", "Refunded"] : ["All", "Upcoming", "Completed", "Cancelled"];
  const day = today();
  const list = trips.filter(t => {
    if (filter === "All") return true;
    if (payments) return t.payment === filter.toLowerCase();
    if (filter === "Cancelled") return t.status === "cancelled";
    if (t.status === "cancelled") return false;
    const past = t.end < day || t.status === "completed";
    return filter === "Completed" ? past : !past;
  });
  return <section className="container page">
    <h1>{payments ? "Payments" : "My trips"}</h1>
    <div className="filters chips">{filters.map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
    {!list.length && <div className="empty panel"><p>No matching records.</p><a className="cta" href="#explore">Explore trips</a></div>}
    {list.map(t => <a className="panel result record" key={t.id} href={(payments ? "#payments/" : "#trips/") + t.id}>
      {payments ? <span className="service"><CreditCard/></span> :
        <Image className="thumbnail" src={"/travel/" + (photos[t.city] || "room") + ".jpg"} alt="" width={720} height={360} sizes="116px"/>}
      <div className="product"><small>{t.id} · {displayDate(t.date)}</small><h3>{destination(t)}</h3><p>{t.name}</p></div>
      <Status value={payments ? t.payment : t.status}/>
      <strong>{money(t.amount)}</strong>
      <ChevronRight/>
    </a>)}
  </section>;
}

export function Reservation({ trip: t, payments, ask, download }: { download: boolean; trip: Trip; payments: boolean; ask: () => void }) {
  const confirmed = t.status === "confirmed";
  const Icon = confirmed ? CircleCheck : t.status === "pending" ? Clock : Info;
  return <section className="container page">
    <a className="back" href={payments ? "#payments" : "#trips"}><ArrowLeft/>{payments ? "Payments" : "My trips"}</a>
    <h1>{payments ? "Payment details" : "Booking " + t.status}</h1>
    <div className="split">
      <div className="panel content">
        <Image className="hotelCover" src={"/travel/" + (photos[t.city] || "room") + ".jpg"} alt="" width={720} height={360} sizes="(max-width: 760px) 92vw, 50vw"/>
        <div className="spread"><h2>{destination(t)}</h2><Status value={t.status}/></div>
        <p>{t.name} · {t.id}</p>
        <hr/>
        <div className="spread"><span>Travel date</span><b>{displayDate(t.date)}{t.kind === "hotel" && " – " + displayDate(t.end)}</b></div>
        <div className="spread"><span>{t.kind === "flight" ? "Departure" : t.kind === "hotel" ? "Check-in" : "Pickup"}</span><b>{t.time} IST</b></div>
        <div className="spread"><span>Lead traveller</span><b>{t.traveller} · {t.people} {t.people === 1 ? "adult" : "adults"}</b></div>
        <button className="textButton" onClick={ask}><Sparkles/>Ask about this booking</button>
      </div>
      <aside className="panel content">
        <h2>Payment summary</h2>
        <div className="spread"><span>Booking ID</span><b>{t.id}</b></div>
        <div className="spread"><span>Payment</span><Status value={t.payment}/></div>
        <div className="spread"><span>Refund</span><b>{t.refund}</b></div>
        <div className="spread total"><b>Total (INR)</b><b>{money(t.amount)}</b></div>
        <p className="note"><Icon/>This is a simulated reservation.</p>
        {payments && download && <a href={"/api/travel?receipt=" + t.id} className="textButton">Download receipt</a>}
        <a href={payments ? "#trips/" + t.id : "#payments/" + t.id} className="cta wide">{payments ? "View trip" : "View payment"}</a>
      </aside>
    </div>
  </section>;
}

export function Account({ profile, reload }: { profile: Profile; reload: () => Promise<void> }) {
  const [form, setForm] = useState(profile);
  const [result, setResult] = useState("");
  const [saving, setSaving] = useState(false);
  function update(values: Partial<Profile>) {
    setResult("");
    setForm({ ...form, ...values });
  }
  async function save() {
    setSaving(true);
    try {
      await postTravel({ action: "profile", profile: form });
      await reload();
      setResult("Profile saved");
    } catch { setResult("Please check your details and retry."); }
    finally { setSaving(false); }
  }
  return <section className="container page">
    <h1>My profile</h1>
    <form onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="split">
        <div className="panel content">
          <h2><span className="portrait"/>Personal details</h2>
          <p>Use fictional information in this demo.</p>
          <label>Full name<input required maxLength={80} value={form.name} onChange={e => update({ name: e.target.value })}/></label>
          <label>Email<input required maxLength={254} type="email" value={form.email} onChange={e => update({ email: e.target.value })}/></label>
          <label>Phone<input required minLength={7} maxLength={22} type="tel" value={form.phone} onChange={e => update({ phone: e.target.value })}/></label>
        </div>
        <div className="panel content">
          <h2>Saved travellers</h2>
          <p>Choose a saved name at checkout.</p>
          {form.travellers.map((value,i) => <div className="traveller" key={i}>
            <input required aria-label={"Traveller " + (i+1)} maxLength={80} placeholder="Full name" value={value}
              onChange={e => update({ travellers: form.travellers.map((t,j) => j === i ? e.target.value : t) })}/>
            <button type="button" aria-label={"Remove traveller " + (i+1)}
              onClick={() => update({ travellers: form.travellers.filter((_,j) => j !== i) })}><X/></button>
          </div>)}
          {form.travellers.length < 12 && <button type="button" className="textButton"
            onClick={() => update({ travellers: [...form.travellers, ""] })}><Plus/>Add traveller</button>}
        </div>
      </div>
      <div className="saveRow"><button className="cta" disabled={saving}><Check/>Save changes</button><span role="status">{result}</span></div>
    </form>
  </section>;
}

export function Ledger() {
  const { data, error, load } = useTravel(true);
  const [term, setTerm] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(id: string, payment: string) {
    setBusy(true);
    try {
      await postTravel({ action: "status", id, payment }, true);
      await load();
      setNotice(id + " updated");
    } catch { setNotice("Could not update booking. Please retry."); }
    finally { setBusy(false); }
  }
  return <div className="ledger wrap">
    <h2>Simulated bookings</h2>
    <p>Changing a payment also updates the reservation and the assistant’s next lookup.</p>
    <div className="adminTools">
      <input type="search" aria-label="Search bookings" placeholder="Booking ID, traveller or city" value={term} onChange={e => setTerm(e.target.value)}/>
      <button onClick={load}>Refresh</button>
      <span role="status">{error ? "Unable to refresh" : notice}</span>
    </div>
    {data?.adminTrips.filter(t => [t.id,t.traveller,t.city].join(" ").toLowerCase().includes(term.toLowerCase())).map(t =>
      <article key={t.id}>
        <strong>{t.id}</strong><span>{t.traveller}</span><span>{t.name}</span><span>{t.status}</span>
        <b>{money(t.amount)}</b>
        <select aria-label={"Payment for " + t.id} value={t.payment} disabled={busy} onChange={e => change(t.id, e.target.value)}>
          {["charged","pending","failed","refunded"].map(s => <option key={s}>{s}</option>)}
        </select>
      </article>)}
  </div>;
}
