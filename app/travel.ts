import { useCallback, useEffect, useState } from "react";
import { cities, products, serves, type Product, type TravelData } from "../lib/catalog";

export const money = (amount: number) => "₹" + amount.toLocaleString("en-IN");
export const plusDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
export const displayDate = (date: string) => new Date(date).toLocaleDateString("en-GB",
  { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export type Kind = Product["kind"];
export type Search = {
  kind: Kind; from: string; city: string; date: string; end: string; people: number;
  filter: string; sort: string;
};
export const labels = { flight: "Flights", hotel: "Hotels", cab: "Airport cabs" };
export const limits = { flight: 9, hotel: 4, cab: 4 };
export const filters = {
  flight: ["Nonstop", "1 stop", "Meal included"],
  cab: ["City sedan", "Premium SUV", "Electric sedan"],
  hotel: ["Breakfast", "Pool", "Spa"],
};
export const airports: Record<string, string> = {
  Mumbai: "BOM", Delhi: "DEL", Bengaluru: "BLR", Goa: "GOI", Kochi: "COK",
  Chennai: "MAA", Pune: "PNQ", Jaipur: "JAI", Udaipur: "UDR", Manali: "KUU", Agra: "AGR",
  Hyderabad: "HYD", Kolkata: "CCU", Srinagar: "SXR", Varanasi: "VNS",
  Ahmedabad: "AMD", Amritsar: "ATQ", Bhopal: "BHO", Coimbatore: "CJB", Guwahati: "GAU",
  Indore: "IDR", Jodhpur: "JDH", Lucknow: "LKO", Madurai: "IXM", Nagpur: "NAG",
  Patna: "PAT", Raipur: "RPR", Ranchi: "IXR", Surat: "STV", Visakhapatnam: "VTZ",
};

export function matchCities(text: string) {
  const term = text.trim().toLowerCase();
  const exact = cities.find(city => city.toLowerCase() === term || airports[city].toLowerCase() === term);
  if (exact) return [exact];
  return cities.filter(city => city.toLowerCase().includes(term) || airports[city].toLowerCase().includes(term));
}

export function matches({ kind, city, filter }: Pick<Search, "kind" | "city" | "filter">) {
  return products.filter(p => p.kind === kind && serves(p, city) &&
    (!filter || filter === p.name || p.features.includes(filter)));
}

const promotions = [
  { kind: "hotel", filter: "Breakfast", note: "Breakfast included" },
  { kind: "flight", filter: "Nonstop", note: "Nonstop flights" },
  { kind: "cab", filter: "City sedan", note: "Private city sedan" },
  { kind: "hotel", filter: "Spa", note: "Spa stays" },
  { kind: "flight", filter: "Meal included", note: "Meal included" },
  { kind: "cab", filter: "Electric sedan", note: "Electric sedan" },
] as const;

const featured = ["Jaipur", "Goa", "Kochi"];
export const availableOffers = [...featured, ...cities.filter(c => !featured.includes(c))].flatMap((city, i) => {
  const offer = { city, ...promotions[i % promotions.length] };
  const { kind, filter } = offer;
  const items = matches(offer);
  if (!filters[kind].includes(filter) || !items.length) return [];
  const heading = kind === "hotel" ? "Stay in " + city : kind === "flight" ? "Fly to " + city : city + " airport rides";
  return [{ ...offer, heading, price: Math.min(...items.map(item => item.price)) }];
});

export function offerSearch(search: Search, { city, kind, filter }: Pick<Search, "city" | "kind" | "filter">): Search {
  const from = city !== search.from ? search.from : city === "Mumbai" ? "Delhi" : "Mumbai";
  return { ...search, from, city, kind, filter, people: Math.min(search.people, limits[kind]), sort: "price" };
}

export const query = (value: Search) => new URLSearchParams({ ...value, people: String(value.people) }).toString();

function isDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && plusDays(s, 0) === s;
}

export function readSearch(params: string, day: string): Search {
  const values = new URLSearchParams(params);
  const service = values.get("kind");
  const kind = service === "hotel" || service === "cab" ? service : "flight";
  const city = values.get("city") || "";
  const from = values.get("from") || "";
  const validDate = (s: string | null) => s && isDate(s) && s >= day ? s : "";
  const date = validDate(values.get("date")) || plusDays(day, 14);
  const end = validDate(values.get("end"));
  const people = Number(values.get("people"));
  const filter = values.get("filter") || "";
  const sort = values.get("sort");
  return {
    kind, city: cities.includes(city) ? city : "Goa",
    from: cities.includes(from) && from !== city ? from : city === "Mumbai" ? "Delhi" : "Mumbai",
    date, end: end > date ? end : plusDays(date, 2),
    people: Number.isInteger(people) && people >= 1 && people <= limits[kind] ? people : 1,
    filter: filters[kind].includes(filter) ? filter : "",
    sort: sort === "rating" || (kind !== "hotel" && sort === "time") ? sort : "price",
  };
}

export function searchError(s: Search, day: string) {
  if (s.kind === "flight" && s.from === s.city) return { field: "city", message: "Choose a different arrival city." };
  if (!isDate(s.date) || s.date < day) return { field: "date", message: "Choose today or a later date." };
  if (s.kind === "hotel" && (!isDate(s.end) || s.end <= s.date)) return { field: "end", message: "Choose a date after check-in." };
}

export const photos: Record<string, string> = { Goa: "goa", Jaipur: "jaipur", Srinagar: "srinagar", Kochi: "kerala",
  Agra: "agra", Manali: "manali", Mumbai: "mumbai", Delhi: "delhi", Bengaluru: "bengaluru" };

export const collections: Record<string, string[]> = {
  Popular: Object.keys(photos),
  Heritage: ["Jaipur", "Agra", "Jodhpur", "Udaipur", "Madurai", "Amritsar"],
  Waterfront: ["Goa", "Kochi", "Visakhapatnam", "Chennai", "Varanasi", "Patna"],
  Nature: ["Manali", "Srinagar", "Guwahati", "Ranchi", "Bhopal", "Coimbatore"],
  Food: ["Hyderabad", "Lucknow", "Indore", "Kolkata", "Ahmedabad", "Surat"],
  "City breaks": ["Mumbai", "Delhi", "Bengaluru", "Pune", "Nagpur", "Raipur"],
};

export async function postTravel(body: object, admin = false) {
  const response = await fetch("/api/travel" + (admin ? "?admin=1" : ""), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  // Let other portal and admin tabs refresh their own authorised views.
  localStorage.setItem("waypoint.changed", crypto.randomUUID());
  return result;
}

export function useTravel(admin = false) {
  const [data, setData] = useState<TravelData>();
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/travel" + (admin ? "?admin=1" : ""));
      if (res.status === 401) return location.replace("/login");
      if (!res.ok) throw new Error();
      setData(await res.json());
      setError(false);
    } catch { setError(true); }
  }, [admin]);
  useEffect(() => {
    void Promise.resolve().then(load);
    const onUpdate = (e: StorageEvent) => { if (e.key === "waypoint.changed") load(); };
    window.addEventListener("storage", onUpdate);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener("storage", onUpdate);
      window.removeEventListener("focus", load);
    };
  }, [load]);
  return { data, error, load };
}
