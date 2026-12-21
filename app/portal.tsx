"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SessionControls } from "./login/form";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Compass, CreditCard, FlaskConical, Heart,
  Luggage, Sparkles, UserRound } from "lucide-react";
import { cities, products, serves } from "../lib/catalog";
import { Account, History, Reservation } from "./account";
import { City } from "./city";
import { Checkout, Results, SearchBox, Services } from "./booking";
import { airports, availableOffers, collections, money, offerSearch, photos, query, readSearch, type Search, useTravel } from "./travel";

const sections = [
  { id: "explore", label: "Explore", icon: Compass },
  { id: "trips", label: "My trips", icon: Luggage },
  { id: "saved", label: "Saved", icon: Heart },
  { id: "payments", label: "Payments", icon: CreditCard },
];
const Assistant = dynamic(() => import("./assistant").then(m => m.Assistant));

function Header({ active, name, staff, user }: { active: string; name: string } & AccountProps) {
  return <header className="topbar">
    <div className="container navrow">
      <a href="#explore" className="brand">
        <svg viewBox="0 0 40 40" width="39" height="39" aria-hidden="true">
          <path d="M1 16 38 2 23 39l-6-16Z" fill="#00766c"/>
          <path d="m17 23 21-21-25 19 3 12Z" fill="#102d3c"/>
          <path d="m16 33 6-6-5-4Z" fill="#ffcf56"/>
          <path d="M17 23 38 2 14 21Z" fill="white"/>
        </svg>
        Waypoint
      </a>
      <nav aria-label="Main">{sections.map(({ id, label, icon: Icon }) =>
        <a key={id} href={"#" + id} aria-current={active === id ? "page" : undefined}><Icon/>{label}</a>)}</nav>
      {staff && <Link className="labLink" prefetch={false} href="/admin"><FlaskConical/>{user ? "Support" : "Admin lab"}</Link>}
      <a className="profileLink" href="#profile" aria-label="My profile">
        <span className="portrait"/>{name && <strong>{name.split(" ")[0]}</strong>}<ChevronDown/>
      </a>
    </div>
  </header>;
}

function Hero({ search, chosen }: { search: Search; chosen: boolean }) {
  const city = chosen ? search.city : "";
  return <section className="container explore">
    <div className="hero">
      <Image src="/travel/peaks.jpg" fill alt="" sizes="(max-width: 1350px) 92vw, 1240px"
        loading="eager" fetchPriority="high"/>
      <b>Discover India</b>
      <h1>{chosen ? "Explore " + city : "Where will you go next?"}</h1>
      <City explore name="City or airport code" value={city}
        onChange={city => { location.hash = "explore?city=" + city; }}/>
    </div>
    <div className="shortcuts panel">
      {chosen && <p tabIndex={-1} role="status">Choose a service for {city}</p>}
      <Services choose={kind => { location.hash = "plan?" + query({ ...search, kind }); }}/>
    </div>
  </section>;
}

function subscribeSaved(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function Arrows({ label, count, start, move }: { label: string; count: number; start: number; move: (index: number) => void }) {
  return <div className="arrows">
    <button aria-label={"Previous " + label} onClick={() => move((start + count - 3) % count)}><ChevronLeft/></button>
    <button aria-label={"Next " + label} onClick={() => move((start + 3) % count)}><ChevronRight/></button>
  </div>;
}

function Discover({ search, savedOnly, user }: { user?: string; search: Search; savedOnly: boolean }) {
  const [start, setStart] = useState(0);
  const [offset, setOffset] = useState(0);
  const [theme, setTheme] = useState("Popular");
  const places = collections[theme];
  const key = "waypoint.saved" + (user ? "." + user : "");
  const stored = useSyncExternalStore(subscribeSaved, () => localStorage.getItem(key) || "", () => "");
  const saved = cities.filter(city => stored.split(",").includes(city));
  function toggle(city: string) {
    const next = saved.includes(city) ? saved.filter(c => c !== city) : [...saved, city];
    localStorage.setItem(key, next.join(","));
    window.dispatchEvent(new Event("storage"));
  }
  const list = savedOnly ? saved : Array.from({ length: 3 }, (_, i) => places[(i + start) % places.length]);
  const offers = savedOnly ? [] : availableOffers.slice(offset, offset + 3);
  return <section className="container discover">
    {offers.length > 0 && <>
      <div className="sectionTitle">
        <h2>Travel offers</h2>
        {availableOffers.length > 3 && <Arrows label="offers" count={availableOffers.length} start={offset} move={setOffset}/>}
      </div>
      <div className="offers" aria-live="polite">{offers.map(({ heading, city, kind, note, filter, price }) =>
        <a href={"#search?" + query(offerSearch(search, { city, kind, filter }))} key={heading} className="offer">
          <div><h3>{heading}</h3><span>{note} · From {money(price)}</span></div><ArrowUpRight/>
        </a>)}</div>
    </>}
    <div className="sectionTitle">
      <h2>{savedOnly ? "Saved destinations" : "Explore destinations"}</h2>
      {!savedOnly && <Arrows label="destinations" count={places.length} start={start} move={setStart}/>}
    </div>
    {!savedOnly && <div className="filters chips themes" role="group" aria-label="Destination collections">
      {Object.keys(collections).map(name => <button key={name} aria-pressed={theme === name}
        onClick={() => { setTheme(name); setStart(0); }}>{name}</button>)}
    </div>}
    {!list.length && <div className="panel empty">
      <Heart/><h3>Save your favourite places</h3><p>Tap the heart on any destination to keep it here.</p>
      <a className="cta" href="#explore">Explore destinations</a>
    </div>}
    <div key={theme + start} className="destinations" aria-live="polite">
      {list.map(city => <article key={city} className="destination">
        <a href={"#explore?city=" + city}>
          {photos[city] ? <Image src={"/travel/" + photos[city] + ".jpg"} alt="" fill sizes="(max-width: 760px) 75vw, (max-width: 1350px) 30vw, 400px"/> :
            <span className="airportCode">{airports[city]}</span>}
          <h3>{city}</h3><ArrowRight/>
        </a>
        <button aria-label={(saved.includes(city) ? "Unsave " : "Save ") + city} aria-pressed={saved.includes(city)}
          onClick={() => toggle(city)}><Heart/></button>
      </article>)}
    </div>
  </section>;
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

type AccountProps = { user?: string; staff: boolean; provider?: string };

export default function Portal({ day, user, staff, provider }: { day: string } & AccountProps) {
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => "");
  const [path, params = ""] = hash.slice(1).split("?");
  const [view, id] = path.split("/");
  const { data, load, error } = useTravel();
  const [chat, showChat] = useState(false);
  const opener = useRef<Element | null>(null);
  const search = readSearch(params, day);
  // Refining the list should leave focus and scroll on the active control.
  const pageKey = view === "search" ? query({ ...search, filter: "", sort: "" }) : hash;
  const product = view === "checkout" ? products.find(p => p.id === id && p.kind === search.kind &&
    serves(p, search.city)) : undefined;
  const trip = view === "trips" || view === "payments" ? data?.trips.find(t => t.id === id) : undefined;
  const active = ["trips", "payments", "saved", "profile"].includes(view) ? view : "explore";
  const page = product ? "Checkout" : view === "search" || view === "plan" ? "Search" : view === "profile" ? "Profile" :
    sections.find(s => s.id === active)!.label;
  useEffect(() => {
    if (new URLSearchParams(location.search).has("chat")) location.replace("/admin" + location.search);
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>(".shortcuts p, .edit summary")?.focus({ preventScroll: true });
  }, [pageKey]);

  function ask() {
    opener.current = document.activeElement;
    showChat(true);
  }
  function closeChat() {
    showChat(false);
    requestAnimationFrame(() => {
      const target = opener.current;
      if (target instanceof HTMLButtonElement && target.isConnected) target.focus();
      else document.querySelector<HTMLButtonElement>(".ask")?.focus();
    });
  }
  function content() {
    if (view === "plan") return <section className="container page">
      <a className="back" href="#explore"><ArrowLeft/>Explore</a>
      <h1>Plan your trip</h1>
      <SearchBox initial={search} day={day}/>
    </section>;
    if (view === "search") return <Results search={search} day={day}/>;
    if (view === "saved") return <Discover user={user} search={search} savedOnly/>;
    if (active === "explore" && view !== "checkout") return <>
      <Hero search={search} chosen={new URLSearchParams(params).has("city")}/>
      <Discover user={user} search={search} savedOnly={false}/>
    </>;
    if (!data) return error ? null : <div className="container page" role="status">Loading your account…</div>;
    if (view === "checkout") return product ?
      <Checkout simulator={!user} item={product} search={search} profile={data.profile} reload={load} ask={ask}/> :
      <div className="container page panel empty"><h2>Offer not available</h2><a className="cta" href={"#search?" + query(search)}>See available options</a></div>;
    if (view === "profile") return <Account profile={data.profile} reload={load}/>;
    if (trip) return <Reservation download={!!user} trip={trip} payments={view === "payments"} ask={ask}/>;
    return <History trips={data.trips} payments={view === "payments"}/>;
  }
  return <div className="portal">
    <Header staff={staff} user={user} active={active} name={data?.profile.name ?? (user ? "" : "Aarav")}/>
    <main key={pageKey}>
      {error && <div className="container warning" role="alert">Unable to refresh your account. <button onClick={load}>Retry</button></div>}
      {content()}
    </main>
    <footer className="container foot"><span>Waypoint · Travel simulation</span>
      {user && <SessionControls user={user} provider={provider}/>}
      <a href="#profile"><UserRound/>My profile</a>{staff && <Link prefetch={false} href="/admin">{user ? "Support" : "Admin lab"}</Link>}
    </footer>
    {chat ? <Assistant user={user} page={page} bookingId={trip?.id} offerId={product?.id} close={closeChat}/> :
      <button className="ask" aria-label="Help · Ask Waypoint" onClick={ask}><Sparkles/><span>Ask Waypoint</span></button>}
  </div>;
}
