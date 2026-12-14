import { useCallback, useEffect, useState } from "react";
import { cities, type Product, type TravelData } from "../lib/catalog";

export const money = (amount: number) => "₹" + amount.toLocaleString("en-IN");
export const plusDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
export const displayDate = (date: string) => new Date(date).toLocaleDateString("en-GB",
  { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export type Kind = Product["kind"];
export type Search = { kind: Kind; from: string; city: string; date: string; end: string; people: number };
export const labels = { flight: "Flights", hotel: "Hotels", cab: "Airport cabs" };
export const query = (value: Search) => new URLSearchParams({ ...value, people: String(value.people) }).toString();

export function readSearch(params: string, day: string): Search {
  const values = new URLSearchParams(params);
  const kind = values.get("kind");
  const city = values.get("city") || "";
  const from = values.get("from") || "";
  const validDate = (s: string | null) => s && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) ? s : "";
  const date = validDate(values.get("date")) || plusDays(day, 14);
  const people = Number(values.get("people"));
  return {
    kind: kind === "hotel" || kind === "cab" ? kind : "flight",
    from: cities.includes(from) ? from : "Mumbai", city: cities.includes(city) ? city : "Goa",
    date, end: validDate(values.get("end")) || plusDays(date, 2),
    people: Number.isInteger(people) && people >= 1 && people <= (kind === "flight" ? 9 : 4) ? people : 1,
  };
}

export const photos: Record<string, string> = { Goa: "goa", Jaipur: "jaipur", Srinagar: "srinagar", Kochi: "kerala",
  Agra: "agra", Manali: "manali", Mumbai: "mumbai", Delhi: "delhi", Bengaluru: "bengaluru" };
export const imageUrl = (name: string) => 'url("/travel/' + name + '.jpg")';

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
