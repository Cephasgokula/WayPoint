import { expect, it } from "vitest";
import { airports, availableOffers, collections, limits, matchCities, matches, offerSearch, query, readSearch, searchError } from "../app/travel";
import { cities, products, quote } from "../lib/catalog";

const day = "2030-04-01";
const initial = readSearch("", day);

it("finds every catalogue city by name or airport code, ignoring case and spaces", () => {
  expect(matchCities("")).toEqual(cities);
  for (const city of cities) {
    expect(matchCities(city.toLowerCase())).toEqual([city]);
    expect(matchCities(" " + airports[city].toLowerCase())).toEqual([city]);
  }
  expect(matchCities("xyz")).toEqual([]);
});

it("rejects matching airports, impossible dates, past departures and invalid stays", () => {
  expect(searchError({ ...initial, from: initial.city }, day)?.field).toBe("city");
  for (const date of ["", "2030-03-31", "2030-04-31"]) {
    expect(searchError({ ...initial, date }, day)?.field).toBe("date");
  }
  const stay = { ...initial, kind: "hotel" as const };
  expect(searchError({ ...stay, end: stay.date }, day)?.field).toBe("end");
  expect(searchError(stay, day)).toBeUndefined();
});

it("keeps deep links within service limits and picks a distinct origin", () => {
  for (const [kind, max] of Object.entries(limits)) {
    const params = "kind=" + kind + "&city=Mumbai&people=";
    expect(readSearch(params + max, day)).toMatchObject({ kind, people: max, from: "Delhi" });
    expect(readSearch(params + (max + 1), day).people).toBe(1);
  }
  expect(readSearch("kind=hotel&filter=Nonstop&sort=time", day)).toMatchObject({ filter: "", sort: "price" });
});

it("covers every destination with valid schedules, collections and priced offers", () => {
  expect(new Set(Object.values(collections).flat())).toEqual(new Set(cities));
  expect(new Set(availableOffers.map(o => o.city))).toEqual(new Set(cities));
  for (const item of products) {
    expect(item.time).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    expect(item.price).toBeGreaterThan(0);
    if (item.city) expect(cities).toContain(item.city);
  }
});

it.each(availableOffers)("opens $heading with matching inventory and preserves review totals", offer => {
  const search = offerSearch({ ...initial, people: 2 }, offer);
  expect(search.from).not.toBe(search.city);
  const restored = readSearch(query(search), day);
  expect(restored).toEqual(search);
  const list = matches(restored);
  expect(list.length).toBeGreaterThan(0);
  expect(offer.price).toBe(Math.min(...list.map(p => p.price)));
  for (const item of list) {
    expect(item.kind).toBe(offer.kind);
    expect(item.city || offer.city).toBe(offer.city);
    expect([item.name, ...item.features]).toContain(offer.filter);
    expect(quote(item, restored.people, restored.date, restored.end, false)).toBe(item.price * (item.kind === "cab" ? 1 : 2));
  }
});
