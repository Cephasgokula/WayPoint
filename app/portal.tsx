"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Compass, CreditCard, FlaskConical, Heart,
  Luggage, MapPin, Sparkles, UserRound } from "lucide-react";
import { products } from "../lib/catalog";
import { Account, History, Reservation } from "./account";
import { Assistant } from "./assistant";
import { Checkout, Results, SearchBox } from "./booking";
import { imageUrl, money, photos, query, readSearch, type Search, useTravel } from "./travel";

const sections = [
  { id: "explore", label: "Explore", icon: Compass },
  { id: "trips", label: "My trips", icon: Luggage },
  { id: "saved", label: "Saved", icon: Heart },
  { id: "payments", label: "Payments", icon: CreditCard },
];
const banners = [
  ["coast", "Palawan, Philippines"], ["peaks", "Mountain escape"], ["kerala", "Kerala, India"],
];
const places = Object.keys(photos);
const offers = [
  { heading: "Stay in Jaipur", image: "room", city: "Jaipur", kind: "hotel", note: "Breakfast included" },
  { heading: "Weekend in Goa", image: "resort", city: "Goa", kind: "flight", note: "Nonstop flights" },
  { heading: "Kochi airport rides", image: "van", city: "Kochi", kind: "cab", note: "Private transfers" },
] as const;

function Header({ active, name }: { active: string; name: string }) {
  return <header className="topbar">
    <div className="container navrow">
      <a href="#explore" className="brand">
        <svg viewBox="0 0 40 40" width="39" height="39" aria-hidden="true">
          <path d="M1 16 38 2 23 39l-6-16Z" fill="#1862f5"/>
          <path d="m17 23 21-21-25 19 3 12Z" fill="#0e359e"/>
          <path d="m16 33 6-6-5-4Z" fill="#79bcff"/>
          <path d="M17 23 38 2 14 21Z" fill="white"/>
        </svg>
        Waypoint
      </a>
      <nav aria-label="Main">{sections.map(({ id, label, icon: Icon }) =>
        <a key={id} href={"#" + id} aria-current={active === id ? "page" : undefined}><Icon/>{label}</a>)}</nav>
      <Link className="labLink" href="/admin"><FlaskConical/>Admin lab</Link>
      <a className="profileLink" href="#profile" aria-label="My profile">
        <span className="portrait"/>{name && <strong>{name.split(" ")[0]}</strong>}<ChevronDown/>
      </a>
    </div>
  </header>;
}

function Hero() {
  const [index, change] = useState(0);
  return <div className="hero" style={{ backgroundImage: imageUrl(banners[index][0]) }}>
    <div className="container heroText">
      <div>
        <h1>Where to next?</h1>
        <p>Find flights, hotels and airport cabs in one place.</p>
      </div>
      <div className="bannerControls">
        <span><MapPin/>{banners[index][1]}</span>
        <button aria-label="Previous landscape" onClick={() => change((index + 2) % 3)}><ChevronLeft/></button>
        <button aria-label="Next landscape" onClick={() => change((index + 1) % 3)}><ChevronRight/></button>
      </div>
    </div>
  </div>;
}

function subscribeSaved(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function Discover({ search, savedOnly }: { search: Search; savedOnly: boolean }) {
  const [start, setStart] = useState(0);
  const stored = useSyncExternalStore(subscribeSaved, () => localStorage.getItem("waypoint.saved") || "", () => "");
  const saved = places.filter(city => stored.split(",").includes(city));
  function toggle(city: string) {
    const next = saved.includes(city) ? saved.filter(c => c !== city) : [...saved, city];
    localStorage.setItem("waypoint.saved", next.join(","));
    window.dispatchEvent(new Event("storage"));
  }
  const list = savedOnly ? saved : Array.from({length: 4}, (_, i) => places[(i + start) % places.length]);
  const href = (city: string, kind: Search["kind"]) => "#search?" + query({
    ...search, city, kind, from: city === search.from ? "Delhi" : search.from,
  });
  const fromPrice = (city: string, kind: Search["kind"]) =>
    money(Math.min(...products.filter(p => p.kind === kind && (!p.city || p.city === city)).map(p => p.price)));

  return <section className="container discover">
    <div className="sectionTitle">
      <h2>{savedOnly ? "Saved destinations" : "Popular destinations"}</h2>
      {!savedOnly && <div className="arrows">
        <button aria-label="Previous destinations" onClick={() => setStart((start + places.length - 1) % places.length)}><ChevronLeft/></button>
        <button aria-label="Next destinations" onClick={() => setStart((start + 1) % places.length)}><ChevronRight/></button>
      </div>}
    </div>
    {!list.length && <div className="panel empty">
      <Heart/><h3>Save your favourite places</h3><p>Tap the heart on any destination to keep it here.</p>
      <a className="cta" href="#explore">Explore destinations</a>
    </div>}
    <div className="destinations">
      {list.map(city => <article key={city} className="destination">
        <a href={href(city, "hotel")}><div className="photo" style={{ backgroundImage: imageUrl(photos[city]) }}/>
          <div><h3>{city}</h3><span>Stays from {fromPrice(city, "hotel")} / night</span></div>
        </a>
        <button aria-label={(saved.includes(city) ? "Unsave " : "Save ") + city} aria-pressed={saved.includes(city)}
          onClick={() => toggle(city)}><Heart/></button>
      </article>)}
    </div>
    {!savedOnly && <>
      <h2>Travel offers</h2>
      <div className="offers">{offers.map(({ heading, city, kind, note, image }) =>
        <a href={href(city, kind)} key={heading} className="panel offer">
          <div style={{ backgroundImage: imageUrl(image) }}/>
          <div><small>{note}</small><h3>{heading}</h3><span>From {fromPrice(city, kind)} <ArrowRight/></span></div>
        </a>)}</div>
    </>}
  </section>;
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export default function Portal({ day }: { day: string }) {
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => "");
  const [path, params = ""] = hash.slice(1).split("?");
  const [view, id] = path.split("/");
  const { data, load, error } = useTravel();
  const [chat, showChat] = useState(false);
  const search = readSearch(params, day);
  const product = view === "checkout" ? products.find(p => p.id === id && p.kind === search.kind &&
    (!p.city || p.city === search.city)) : undefined;
  const trip = view === "trips" || view === "payments" ? data?.trips.find(t => t.id === id) : undefined;
  const active = ["trips", "payments", "saved", "profile"].includes(view) ? view : "explore";
  const page = product ? "Checkout" : view === "search" ? "Search" : view === "profile" ? "Profile" :
    sections.find(s => s.id === active)!.label;
  useEffect(() => {
    if (new URLSearchParams(location.search).has("chat")) location.replace("/admin" + location.search);
    window.scrollTo(0, 0);
  }, [hash]);

  const ask = () => showChat(true);
  function content() {
    if (view === "search") return <>
      <div className="container page"><SearchBox initial={search} day={day}/></div>
      <Results search={search}/>
    </>;
    if (view === "saved") return <Discover search={search} savedOnly/>;
    if (active === "explore" && view !== "checkout") return <>
      <Hero/>
      <div className="container floating"><SearchBox initial={search} day={day}/></div>
      <Discover search={search} savedOnly={false}/>
    </>;
    if (!data) return <div className="container page">Loading your account…</div>;
    if (view === "checkout") return product ?
      <Checkout item={product} search={search} profile={data.profile} reload={load} ask={ask}/> :
      <div className="container page">Offer not available</div>;
    if (view === "profile") return <Account profile={data.profile} reload={load}/>;
    if (trip) return <Reservation trip={trip} payments={view === "payments"} ask={ask}/>;
    return <History trips={data.trips} payments={view === "payments"}/>;
  }
  return <div className="portal">
    <Header active={active} name={data?.profile.name ?? "Aarav"}/>
    <main key={hash}>
      {error && <div className="container warning" role="alert">Unable to refresh your account. <button onClick={load}>Retry</button></div>}
      {content()}
    </main>
    <footer className="container foot"><span>Waypoint · Travel simulation</span>
      <a href="#profile"><UserRound/>My profile</a><Link href="/admin">Admin lab</Link>
    </footer>
    {chat ? <Assistant page={page} bookingId={trip?.id} offerId={product?.id} close={() => showChat(false)}/> :
      <button className="ask" aria-label="Ask Waypoint" onClick={ask}><Sparkles/><span>Ask Waypoint</span></button>}
  </div>;
}
