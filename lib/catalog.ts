export const cities = [
  "Delhi", "Mumbai", "Bengaluru", "Goa", "Jaipur", "Kochi", "Udaipur", "Manali",
  "Agra", "Hyderabad", "Chennai", "Pune", "Kolkata", "Srinagar", "Varanasi",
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

// Flights and transfers are recurring mock services available on each selected route.
const airlines = ["Skyline", "Air Indigo", "Vista Air", "Cloud Nine", "Saffron Air"];
const flights: Product[] = Array.from({ length: 40 }, (_, i) => {
  const airline = airlines[i % airlines.length];
  const number = airline.slice(0, 2).toUpperCase() + " " + (482 + i);
  const direct = i % 4 !== 3;
  return {
    id: productId("F", i), kind: "flight", name: airline + " · " + number, city: "",
    price: 2850 + (i * 853) % 4700, description: direct ? "Nonstop economy flight" : "One stop · Economy",
    features: [direct ? "Nonstop" : "1 stop", "7 kg cabin bag", i % 2 ? "Meal included" : "15 kg checked bag"],
    time: String(5 + Math.floor(i * 0.45)).padStart(2, "0") + (i % 2 ? ":45" : ":15"),
    duration: (direct ? 1 + i % 2 : 4) + "h " + (10 + (i % 5) * 10) + "m", rating: (42 + i % 7) / 10,
  };
});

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
]);

const drivers = ["Arun", "Vijay", "Meera", "Asha", "Dev", "Kiran", "Aman", "Nila", "Rohit", "Neha", "Isha", "Priya", "Ali", "Sam", "Maya"];
const cabs: Product[] = drivers.map((driver, i) => ({
  id: productId("C", i), kind: "cab", city: "", name: ["City sedan", "Premium SUV", "Electric sedan"][i % 3],
  description: "Private airport transfer with " + driver, price: [790, 1250, 990][i % 3] + (i % 5) * 20,
  features: ["4 seats", "Air conditioning", "Meet & greet"],
  time: String(6 + i).padStart(2, "0") + ":00", duration: (30 + (i % 6) * 5) + " min", rating: (45 + i % 6) / 10,
}));

export const products = [...flights, ...hotels, ...cabs];

export function quote(product: Product, people: number, date: string, end: string, deluxe: boolean) {
  if (product.kind === "flight") return product.price * people;
  if (product.kind === "cab") return product.price;
  const nights = (Date.parse(end) - Date.parse(date)) / 86400000;
  return Math.round(product.price * (deluxe ? 1.3 : 1) * nights);
}
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
