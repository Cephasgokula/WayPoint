export const cities = [
  "Delhi", "Mumbai", "Bengaluru", "Goa", "Jaipur", "Kochi", "Udaipur", "Manali",
  "Agra", "Hyderabad", "Chennai", "Pune", "Kolkata", "Srinagar", "Varanasi",
  "Ahmedabad", "Amritsar", "Bhopal", "Coimbatore", "Guwahati", "Indore", "Jodhpur", "Lucknow",
  "Madurai", "Nagpur", "Patna", "Raipur", "Ranchi", "Surat", "Visakhapatnam",
];

export type Product = {
  id: string;
  kind: "flight" | "hotel" | "cab";
  name: string;
  city: string;
  price: number;
  description: string;
  features: string[];
  time: string;
  duration: string;
  rating: number;
  photo?: string;
};

export type Profile = { name: string; email: string; phone: string; travellers: string[] };
export type Trip = {
  id: string;
  productId: string;
  kind: Product["kind"];
  name: string;
  from: string;
  city: string;
  date: string;
  end: string;
  people: number;
  amount: number;
  status: string;
  payment: string;
  refund: string;
  time: string;
  traveller: string;
};
export type TravelData = { profile: Profile; trips: Trip[]; adminTrips: Trip[] };

function productId(prefix: string, index: number) {
  return prefix + String(index + 1).padStart(3, "0");
}

// Keep the original flexible services and IDs. New departures and rides recur daily at one destination.
function destination(index: number, flexible: number) {
  return index < flexible ? "" : cities[(index - flexible) % cities.length];
}

function time(minutes: number) {
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}
const airlines = ["Skyline", "Air Indigo", "Vista Air", "Cloud Nine", "Saffron Air"];
const flights: Product[] = Array.from({ length: 500 }, (_, i) => {
  const airline = airlines[(i + Math.floor(i / 40)) % airlines.length];
  const number = airline.slice(0, 2).toUpperCase() + " " + (482 + i);
  const direct = i % 4 !== 3;
  const city = destination(i, 40);
  return {
    id: productId("F", i), kind: "flight", name: airline + " · " + number, city,
    price: (city ? 2150 : 2850) + (i * 853) % 4700,
    description: (direct ? "Nonstop economy flight" : "One stop · Economy") + (city ? " to " + city : ""),
    features: [direct ? "Nonstop" : "1 stop", "7 kg cabin bag", i % 2 ? "Meal included" : "15 kg checked bag"],
    time: city ? time(300 + i * 35 % 1100) : time(315 + Math.floor(i * 0.45) * 60 + (i % 2) * 30),
    duration: (direct ? 1 + i % 2 : 4) + "h " + (10 + (i % 5) * 10) + "m", rating: (42 + i % 7) / 10,
  };
});

const properties = [
  { name: "Fern House", photo: "room", price: 2190, rating: 4.1,
    description: "Compact double rooms in the market district.", features: ["Free Wi-Fi", "Work desk", "Laundry"] },
  { name: "Ochre Villas", photo: "villa", price: 4950, rating: 4.6,
    description: "Garden villas with a private patio and two bedrooms.", features: ["Kitchen", "Breakfast", "Parking"] },
  { name: "Meridian Retreat", photo: "resort", price: 7400, rating: 4.9,
    description: "A hillside resort with a wellness centre and family suites.", features: ["Pool", "Spa", "Airport shuttle"] },
];

const hotels: Product[] = cities.flatMap((city, i) => [
  {
    id: productId("H", 2 * i), kind: "hotel", name: "The Courtyard, " + city, city,
    price: 3250 + (i * 490) % 2300, description: "A quiet boutique stay near the city centre.",
    features: ["Breakfast", "Free Wi-Fi", "Air conditioning"], time: "14:00", duration: "Per night", rating: 4.4,
  },
  {
    id: productId("H", 2 * i + 1), kind: "hotel", name: "Juniper Grand, " + city, city,
    price: 6100 + (i * 350) % 2100, description: "Spacious suites with a rooftop restaurant and garden terrace.",
    features: ["Pool", "Spa", "Breakfast", "Free Wi-Fi"], time: "14:00", duration: "Per night", rating: 4.8,
  },
  ...properties.map((property, j): Product => ({
    ...property, kind: "hotel", city, id: productId("H", 60 + i * properties.length + j),
    name: property.name + ", " + city, price: property.price + (i * 170) % 1300,
    time: "14:00", duration: "Per night",
  })),
]);

const drivers = ["Arun", "Vijay", "Meera", "Asha", "Dev", "Kiran", "Aman", "Nila", "Rohit", "Neha", "Isha", "Priya", "Ali", "Sam", "Maya"];
const vehicles = [
  { name: "City sedan", bags: 2, price: 790 },
  { name: "Premium SUV", bags: 4, price: 1250 },
  { name: "Electric sedan", bags: 2, price: 990 },
];
const cabs: Product[] = Array.from({ length: 100 }, (_, i) => {
  const city = destination(i, drivers.length);
  const vehicle = vehicles[(i + Math.floor(i / cities.length)) % vehicles.length];
  const driver = drivers[(i + Math.floor(i / cities.length)) % drivers.length];
  return {
    id: productId("C", i), kind: "cab", city, name: vehicle.name,
    description: "Private " + (city ? city + " " : "") + "airport transfer with " + driver,
    price: vehicle.price + (i % 5) * 20,
    features: ["4 seats", vehicle.bags + " bags", "Air conditioning", "Meet & greet"],
    time: city ? time(300 + i * 25 % 1100) : time((6 + i) * 60),
    duration: (30 + (i % 6) * 5) + " min", rating: (45 + i % 6) / 10,
  };
});

export function serves(item: Product, city: string) {
  return !item.city || item.city === city;
}

export const products = [...flights, ...hotels, ...cabs];

export function quote(product: Product, people: number, date: string, end: string, deluxe: boolean) {
  if (product.kind === "flight") return product.price * people;
  if (product.kind === "cab") return product.price;
  const nights = (Date.parse(end) - Date.parse(date)) / 86400000;
  return Math.round(product.price * (deluxe ? 1.3 : 1) * nights);
}
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
