import { useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowLeftRight, ArrowRight, BedDouble, CarFront, Check,
  ChevronDown, Info, MapPin, Minus, Plane, Plus, Search as Magnifier, ShieldCheck, Sparkles, Star } from "lucide-react";
import { quote, type Product, type Profile } from "../lib/catalog";
import { City } from "./city";
import { displayDate, filters, labels, limits, matches, money, plusDays, postTravel, query, searchError,
  type Kind, type Search } from "./travel";

const icons = { flight: Plane, hotel: BedDouble, cab: CarFront };

export function Services({ selected, choose }: { selected?: Kind; choose: (kind: Kind) => void }) {
  return <div className="serviceTabs" role="group" aria-label="Choose a service">
    {(Object.keys(icons) as Kind[]).map(k => {
      const Icon = icons[k];
      return <button key={k} type="button" aria-pressed={selected && selected === k}
        onClick={() => choose(k)}><Icon/>{labels[k]}</button>;
    })}
  </div>;
}

export function SearchBox({ initial, day }: { initial: Search; day: string }) {
  const [s, set] = useState(initial);
  const [error, setError] = useState<ReturnType<typeof searchError>>();
  const { kind, from, city, date, people } = s;
  const hotel = kind === "hotel", cab = kind === "cab";
  function update(changes: Partial<Search>) {
    set({ ...s, ...changes });
    setError(undefined);
  }
  function dateField(field: "date" | "end", label: string, min: string) {
    const invalid = error?.field === field;
    return <label className="field">{label}
      <input type="date" value={s[field]} required min={min} aria-invalid={invalid}
        aria-describedby={invalid ? "search-error" : undefined} onChange={e => update({ [field]: e.target.value })}/>
    </label>;
  }
  return <form className="searchBox panel" noValidate onSubmit={e => {
    e.preventDefault();
    const problem = searchError(s, day);
    if (problem) {
      setError(problem);
      const form = e.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
    } else {
      const details = e.currentTarget.closest("details");
      if (details) {
        details.open = false;
        details.querySelector("summary")?.focus();
      }
      location.hash = "search?" + query(s);
    }
  }}>
    <Services selected={kind} choose={k => {
      if (kind !== k) update({ kind: k, people: Math.min(people, limits[k]), filter: "", sort: "price" });
    }}/>
    <div className="fields">
      {kind === "flight" && <>
        <City name="From" value={from} onChange={v => update({ from: v })}/>
        <button type="button" className="swap" aria-label="Swap cities" onClick={() => update({ from: city, city: from })}><ArrowLeftRight/></button>
      </>}
      <City name={hotel ? "Destination" : cab ? "Airport city" : "To"} value={city} invalid={error?.field === "city"}
        onChange={v => update({ city: v })}/>
      {cab && <div className="field"><MapPin/><span>Route</span><b>Airport to centre</b></div>}
      {dateField("date", hotel ? "Check-in" : cab ? "Pickup date" : "Departure", day)}
      {hotel && dateField("end", "Check-out", date ? plusDays(date, 1) : day)}
      <div className="field party" role="group" aria-label={hotel ? "Guests" : "Travellers"}>
        <span>{hotel ? "Guests" : "Travellers"} · 1–{limits[kind]} per {kind === "hotel" ? "room" : kind}</span>
        <button type="button" aria-label="Remove one adult" disabled={people === 1} onClick={() => update({ people: people-1 })}><Minus/></button>
        <output>{adults(people)}</output>
        <button type="button" aria-label="Add one adult" disabled={people === limits[kind]} onClick={() => update({ people: people+1 })}><Plus/></button>
      </div>
      <button className="cta searchButton"><Magnifier/>Search</button>
    </div>
    {error && <p id="search-error" role="alert">{error.message}</p>}
  </form>;
}

function adults(count: number) {
  return count + (count === 1 ? " adult" : " adults");
}

function route(s: Search) {
  return s.kind === "hotel" ? "Stays in " + s.city : s.kind === "cab" ? s.city + " airport to city centre" : s.from + " to " + s.city;
}
function hotelPhoto(item: Product) {
  return "/travel/" + (item.photo ?? (item.features.includes("Pool") ? "pool" : "suite")) + ".jpg";
}

function basis(item: Product, { people, date, end }: Search, deluxe = false) {
  if (item.kind === "cab") return "Per car";
  if (item.kind === "flight") return adults(people) + " × " + money(item.price);
  const nights = (Date.parse(end) - Date.parse(date)) / 86400000;
  return nights + (nights === 1 ? " night" : " nights") + " × " + money(item.price) + (deluxe ? " + 30%" : "");
}

export function Results({ search, day }: { search: Search; day: string }) {
  const [limit, setLimit] = useState(8);
  const { kind, date, end, people, filter, sort } = search;
  const hotel = kind === "hotel";
  const Icon = icons[kind];
  const list = matches(search).sort((a,b) => sort === "rating" ? b.rating - a.rating :
    sort === "time" ? a.time.localeCompare(b.time) : a.price - b.price);
  function refine(name: "filter" | "sort", value: string) {
    const params = new URLSearchParams(location.hash.split("?")[1]);
    params.set(name, value);
    setLimit(8);
    location.replace("#search?" + params);
  }
  return <section className="container page results">
    <h1>{route(search)}</h1>
    <details className="edit panel">
      <summary>{labels[kind]} · {displayDate(date)}{hotel && " – " + displayDate(end)} · {adults(people)}
        <b>Edit search <ChevronDown/></b></summary>
      <SearchBox key={filter + sort} initial={search} day={day}/>
    </details>
    <div className="sectionTitle">
      <div className="filters chips" role="group" aria-label="Filter results">
        {["", ...filters[kind]].map(f => <button key={f} aria-pressed={filter === f}
          onClick={() => refine("filter", f)}>{filter === f && <Check/>}{f || "All"}</button>)}
      </div>
      <div className="filters">
        <span role="status">{list.length} options</span>
        <select aria-label="Sort results" value={sort} onChange={e => refine("sort", e.target.value)}>
          <option value="price">Lowest price</option><option value="rating">Best rated</option>
          {!hotel && <option value="time">Earliest first</option>}
        </select>
      </div>
    </div>
    {!list.length && <div className="panel empty"><p>No matching trips</p><button className="textButton" onClick={() => refine("filter", "")}>Reset filters</button></div>}
    {list.slice(0,limit).map(p => <article className="panel result" key={p.id}>
      {hotel ? <Image className="thumbnail" src={hotelPhoto(p)} alt="" width={320} height={220}
        sizes="(max-width: 760px) 90vw, 135px"/> : <span className="service"><Icon/></span>}
      <div className="product">
        <h3>{p.name} <small className="rating"><Star/>{p.rating.toFixed(1)}</small></h3>
        <p>{p.description}</p>
        <div className="features">{p.features.map(f => <span key={f}>{f}</span>)}</div>
      </div>
      {!hotel && <div className="time"><strong>{p.time} IST</strong><small>{p.duration}</small></div>}
      <div className="price">
        <strong>{money(quote(p, people, date, end, false))}</strong>
        <small>{basis(p, search)}</small>
      </div>
      <a href={"#checkout/" + p.id + "?" + query(search)} className="cta">Review <ArrowRight/></a>
    </article>)}
    {list.length > limit && <button className="secondary more" onClick={() => setLimit(limit + 8)}>Show more <ChevronDown/></button>}
  </section>;
}

export function Checkout({ item, search, profile, ask, reload, simulator }: { simulator: boolean;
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
        {hotel && <Image className="hotelCover" src={hotelPhoto(item)} width={720} height={360} sizes="(max-width: 760px) 92vw, 50vw" alt=""/>}
        <h2><Icon/>{item.name}</h2>
        <p>{item.description}</p>
        <p>{route(search)} · {displayDate(date)} {hotel && "– " + displayDate(end)}</p>
        <p>{hotel ? "Check-in " : kind === "cab" ? "Pickup " : "Departure "}{item.time} IST · {item.duration} · {adults(people)}</p>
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
        <div className="spread"><span>{basis(item, search, deluxe)}</span>{money(total)}</div>
        <div className="spread total"><b>Total (INR)</b><b>{money(total)}</b></div>
        {simulator && <label>Simulated payment<select value={payment} onChange={e => setPayment(e.target.value)}>
          <option value="charged">Successful</option><option value="pending">Pending</option><option value="failed">Failed</option>
        </select></label>}
        <p className="note"><Info/>Demo checkout. No money will be charged.</p>
        {error && <p role="alert">{error}</p>}
        <button className="cta wide" disabled={busy || !traveller.trim()}><ShieldCheck/>{busy ? "Saving…" : "Confirm booking"}</button>
      </aside>
    </form>
  </section>;
}
