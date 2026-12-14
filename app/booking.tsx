import { useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, ArrowRight, BedDouble, CalendarDays, CarFront, Check,
  ChevronDown, Info, MapPin, Plane, PlaneLanding, PlaneTakeoff, Search as Magnifier,
  ShieldCheck, Sparkles, Star, UsersRound } from "lucide-react";
import { cities, products, quote, type Product, type Profile } from "../lib/catalog";
import { displayDate, imageUrl, labels, money, plusDays, postTravel, query, type Kind, type Search } from "./travel";

const icons = { flight: Plane, hotel: BedDouble, cab: CarFront };
const airports: Record<string, string> = { Mumbai: "BOM", Delhi: "DEL", Bengaluru: "BLR", Goa: "GOI", Kochi: "COK",
  Chennai: "MAA", Pune: "PNQ", Jaipur: "JAI", Udaipur: "UDR", Manali: "KUU", Agra: "AGR",
  Hyderabad: "HYD", Kolkata: "CCU", Srinagar: "SXR", Varanasi: "VNS" };

function City({ name, value, onChange, airport }: {
  name: string; value: string; onChange: (s: string) => void; airport?: boolean;
}) {
  const Icon = airport ? name === "From" ? PlaneTakeoff : PlaneLanding : MapPin;
  return <label className="field">
    <Icon/><span>{name}</span>
    <b>{value} {airport && <small>{airports[value]}</small>}</b>
    <select aria-label={name} value={value} onChange={e => onChange(e.target.value)}>
      {cities.map(c => <option key={c}>{c}</option>)}
    </select>
  </label>;
}

function DateField({ label, value, min, change }: {
  label: string; value: string; min: string; change: (date: string) => void;
}) {
  return <label className="field"><CalendarDays/><span>{label}</span><b>{displayDate(value)}</b>
    <input type="date" aria-label={label} value={value} required min={min}
      onChange={e => { if (e.target.value) change(e.target.value); }}/>
  </label>;
}

export function SearchBox({ initial, day }: { initial: Search; day: string }) {
  const [s, set] = useState(initial);
  const [error, setError] = useState("");
  const { kind, from, city, date, end, people } = s;
  const hotel = kind === "hotel", cab = kind === "cab";
  function update(changes: Partial<Search>) {
    set({ ...s, ...changes });
    setError("");
  }
  function submit() {
    if (kind === "flight" && from === city) return setError("Choose a different arrival city.");
    if (date < day || (hotel && end <= date)) return setError("Please check your travel dates.");
    location.hash = "search?" + query(s);
  }
  return <form className="searchBox panel" onSubmit={e => { e.preventDefault(); submit(); }}>
    <div className="serviceTabs">
      {(Object.keys(icons) as Kind[]).map(k => {
        const Icon = icons[k];
        return <button key={k} type="button" aria-pressed={k === kind}
          onClick={() => update({ kind: k, people: Math.min(people, k === "flight" ? 9 : 4) })}><Icon/>{labels[k]}</button>;
      })}
    </div>
    <div className="fields">
      {kind === "flight" && <>
        <City name="From" value={from} airport onChange={v => update({ from: v })}/>
        <button type="button" className="swap" aria-label="Swap cities" onClick={() => update({ from: city, city: from })}><ArrowLeftRight/></button>
      </>}
      <City name={hotel ? "Destination" : cab ? "Airport city" : "To"} value={city} airport={!hotel}
        onChange={v => update({ city: v })}/>
      {cab && <div className="field static"><MapPin/><span>Route</span><b>Airport to centre</b></div>}
      <DateField label={hotel ? "Check-in" : cab ? "Pickup date" : "Departure"} min={day} value={date}
        change={v => update({ date: v, end: end > v ? end : plusDays(v, 2) })}/>
      {hotel && <DateField label="Check-out" min={plusDays(date, 1)} value={end} change={v => update({ end: v })}/>}
      <label className="field">
        <UsersRound/><span>{hotel ? "Guests" : "Travellers"}</span>
        <b>{people} {people === 1 ? "Adult" : "Adults"} <ChevronDown/></b>
        <select aria-label={hotel ? "Guests" : "Travellers"} value={people} onChange={e => update({ people: Number(e.target.value) })}>
          {Array.from({ length: kind === "flight" ? 9 : 4 }, (_, i) => <option key={i} value={i+1}>{i+1} {i ? "Adults" : "Adult"}</option>)}
        </select>
      </label>
      <button className="cta searchButton"><Magnifier/>Search</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function route(s: Search) {
  return s.kind === "hotel" ? "Stays in " + s.city : s.kind === "cab" ? s.city + " airport to city centre" : s.from + " to " + s.city;
}
function servicePhoto(item: Product) {
  return imageUrl(item.features.includes("Pool") ? "pool" : "suite");
}

export function Results({ search }: { search: Search }) {
  const [sort, setSort] = useState("price");
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(8);
  const { kind, city, date, end, people } = search;
  const hotel = kind === "hotel";
  const choices = kind === "flight" ? ["Nonstop", "1 stop", "Meal included"] :
    kind === "cab" ? ["City sedan", "Premium SUV", "Electric sedan"] : ["Breakfast", "Pool", "Spa"];
  const Icon = icons[kind];
  const list = products.filter(p => p.kind === kind && (!p.city || p.city === city) &&
    (filter === "all" || filter === p.name || p.features.includes(filter)))
    .sort((a,b) => sort === "rating" ? b.rating - a.rating : sort === "time" ? a.time.localeCompare(b.time) : a.price - b.price);
  return <section className="container results">
    <div className="sectionTitle">
      <div><h1>{route(search)}</h1><p>{list.length} options · {displayDate(date)}{hotel && " – " + displayDate(end)}</p></div>
      <div className="filters">
        <select aria-label="Filter results" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All {labels[kind].toLowerCase()}</option>
          {choices.map(c => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Sort results" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="price">Lowest price</option><option value="rating">Best rated</option>
          {!hotel && <option value="time">Earliest first</option>}
        </select>
      </div>
    </div>
    {!list.length && <div className="panel empty"><p>No results match these filters.</p><button onClick={() => setFilter("all")}>Reset filters</button></div>}
    {list.slice(0,limit).map(p => <article className="panel result" key={p.id}>
      {hotel ? <div className="thumbnail" style={{ backgroundImage: servicePhoto(p) }}/> : <span className="service"><Icon/></span>}
      <div className="product">
        <h3>{p.name} <small className="rating"><Star/>{p.rating.toFixed(1)}</small></h3>
        <p>{p.description}</p>
        <div className="features">{p.features.map(f => <span key={f}>{f}</span>)}</div>
      </div>
      {!hotel && <div className="time"><strong>{p.time}</strong><small>{p.duration}</small></div>}
      <div className="price">
        <strong>{money(quote(p, people, date, end, false))}</strong>
        <small>{hotel ? money(p.price) + " / night" : kind === "cab" ? "Per car" : "Total fare"}</small>
      </div>
      <a href={"#checkout/" + p.id + "?" + query(search)} className="cta">Select <ArrowRight/></a>
    </article>)}
    {list.length > limit && <button className="secondary more" onClick={() => setLimit(limit + 8)}>Show more <ChevronDown/></button>}
  </section>;
}

export function Checkout({ item, search, profile, ask, reload }: {
  item: Product; search: Search; profile: Profile; ask: () => void; reload: () => Promise<void>;
}) {
  const [traveller, setTraveller] = useState(profile.name);
  const [payment, setPayment] = useState("charged");
  const [deluxe, setDeluxe] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef("");
  const { kind, from, city, date, end, people } = search;
  const hotel = kind === "hotel";
  const total = quote(item, people, date, end, deluxe);
  const Icon = icons[kind];
  async function confirm() {
    if (busy || !traveller.trim()) return;
    setError("");
    setBusy(true);
    request.current ||= crypto.randomUUID();
    try {
      const result = await postTravel({ action: "book", productId: item.id, date, people, traveller, payment, deluxe,
        city, from: hotel ? "" : kind === "cab" ? city + " airport" : from, end: hotel ? end : "", requestId: request.current });
      await reload();
      location.replace("#trips/" + result.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Booking failed. Please retry.");
      setBusy(false);
    }
  }
  return <section className="container page">
    <a className="back" href={"#search?" + query(search)}><ArrowLeft/>Back to results</a>
    <h1>Review your booking</h1>
    <form className="split" onSubmit={e => {e.preventDefault(); confirm();}}>
      <div className="panel content">
        {hotel && <div className="hotelCover" style={{ backgroundImage: servicePhoto(item) }}/>}
        <h2><Icon/>{item.name}</h2>
        <p>{route(search)} · {displayDate(date)} {hotel && "– " + displayDate(end)}</p>
        <p>{hotel ? "Check-in " : ""}{item.time} IST · {item.duration} · {people} {people === 1 ? "adult" : "adults"}</p>
        <div className="features">{item.features.map(f => <span key={f}><Check/>{f}</span>)}</div>
        <button type="button" className="textButton" onClick={ask}><Sparkles/>Ask about this {kind}</button>
        <hr/>
        {hotel && <label>Room type<select value={deluxe ? "deluxe" : "standard"} onChange={e => setDeluxe(e.target.value === "deluxe")}>
          <option value="standard">Standard room</option><option value="deluxe">Deluxe room (+30%)</option>
        </select></label>}
        <label>Lead traveller<input list="travellers" required maxLength={80} value={traveller} onChange={e => setTraveller(e.target.value)}/></label>
        <datalist id="travellers">{[profile.name, ...profile.travellers].map(name => <option key={name}>{name}</option>)}</datalist>
        <div className="features">{[profile.name, ...profile.travellers].map(name =>
          <button type="button" key={name} aria-pressed={traveller === name} onClick={() => setTraveller(name)}>{name}</button>)}</div>
      </div>
      <aside className="panel content">
        <h2>Price summary</h2>
        <div className="spread"><span>{hotel ? (Date.parse(end)-Date.parse(date))/86400000 + " night(s)" :
          kind === "cab" ? "Private transfer" : people + " × " + money(item.price)}</span>{money(total)}</div>
        <div className="spread total"><b>Total (INR)</b><b>{money(total)}</b></div>
        <label>Simulated payment<select value={payment} onChange={e => setPayment(e.target.value)}>
          <option value="charged">Successful</option><option value="pending">Pending</option><option value="failed">Failed</option>
        </select></label>
        <p className="note"><Info/>Demo checkout. No money will be charged.</p>
        {error && <p role="alert">{error}</p>}
        <button className="cta wide" disabled={busy || !traveller.trim()}><ShieldCheck/>{busy ? "Saving…" : "Confirm booking"}</button>
      </aside>
    </form>
  </section>;
}
