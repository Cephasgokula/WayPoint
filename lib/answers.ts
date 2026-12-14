import { type Usage, usage } from "./routing";
import { registry, type ReadTool } from "./tools";

type Output<K extends ReadTool> = Extract<ReturnType<typeof registry[K]["execute"]>, { ok: true }>["data"];
const answers: { [K in ReadTool]: (value: Output<K>) => string } = {
  listTrips: d => d.trips.length ? d.trips.map(t => `${t.id} · ${t.name} in ${t.city} on ${t.date} (${t.status})`).join("\n") :
    "I couldn’t find any matching trips on your account.",
  getOfferDetails: d => `${d.name} starts at INR ${d.price}. ${d.description} ${[d.time, d.duration, ...d.features].filter(Boolean).join(" · ")}`,
  getBookingDetails: d => `Booking ${d.status}, ${d.start}${d.end === d.start ? "" : " to " + d.end}.`,
  getPaymentStatus: d => `Payment ${d.status} for ${d.currency} ${d.amount}. Balance ${d.currency} ${d.balance}.`,
  getRefundStatus: d => `Refund status is ${d.state}${d.date ? " on " + d.date : ""}.`,
  getHotelDetails: d => `${d.property} shows your reservation as ${d.confirmation}.`,
  getFlightDetails: d => `Flight ${d.number} departs ${d.departure} and is ${d.status}.`,
  getDriverStatus: d => `Pickup time ${d.scheduled}. Driver status is ${d.state}.${d.eta ? " Verified ETA " + d.eta + "." : ""}`,
  getItinerary: d => d.stops.map(s => s.date + " · " + s.place).join(", ") + ".",
  getTicketStatus: d => `Your ticket is ${d.status}. ${d.publicUpdate}`,
  searchPolicies: d => `${d.policy} (${d.id})`,
};

// The caller uses the same registry key for execution and formatting.
export function answer<K extends ReadTool>(name: K, value: Output<K>) {
  return answers[name](value);
}

// A model can frame the response, but cannot edit, omit or invent booking facts.
export async function composeReply(facts: string[], tokens: Usage, intents: string[], message: string, signal: AbortSignal) {
  const frustrated = /\b(worried|upset|frustrated|angry|confused|stressed|annoyed)\b/i.test(message);
  const introductions: Record<string, string> = {
    payment: "I checked both your payment and your reservation.",
    refund: "I checked your refund record.",
    offer: "Here’s what this option includes.",
    flight: "Here are your flight details.",
    pickup: "Here’s the latest pickup information.",
    itinerary: "Here’s your trip in date order.",
    trips: "I checked the trips on your account.",
  };
  const openings = ["Here’s what I found.", "I checked that for you.", "Thanks for checking in."];
  if (intents.length === 1 && introductions[intents[0]]) openings.unshift(introductions[intents[0]]);
  if (frustrated) openings.unshift("I understand how frustrating this can be.");
  const closings = ["", "Can I help with anything else?", "Is there anything else you’d like me to check?"];
  if (intents.includes("flight")) closings.push("Would you like me to check the baggage policy?");
  if (intents.includes("booking")) closings.push("Would you like me to check the payment too?");
  const verified = facts.join("\n");
  const fallback = openings[0] + "\n" + verified;
  if (process.env.AGENT_MODE !== "openai" || !process.env.OPENAI_API_KEY || tokens.source === "fallback")
    return { reply: fallback, tokens };

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.OPENAI_API_KEY },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini", store: false,
        messages: [
          { role: "system", content: "Compose a short friendly travel response. Choose one opening and an optional closing from the supplied choices that fit the customer's mood and intents. Output the opening, then the literal {{facts}} placeholder, then the closing. Separate each part with a newline. Do not add anything else." },
          { role: "user", content: JSON.stringify({ intents, frustrated, openings, closings }) },
        ],
      }),
    });
    if (!response.ok) throw new Error();
    const body = await response.json();
    const input = body.usage?.prompt_tokens, output = body.usage?.completion_tokens;
    if (Number.isSafeInteger(input) && input >= 0 && Number.isSafeInteger(output) && output >= 0)
      tokens = usage("openai", tokens.input + input, tokens.output + output);
    const [opening, placeholder, closing = "", ...extra] = body.choices[0].message.content.trim().split(/\s*\n\s*/);
    if (extra.length || !openings.includes(opening) || !closings.includes(closing) || placeholder !== "{{facts}}") throw new Error();
    return { reply: [opening, verified, closing].filter(Boolean).join("\n"), tokens: { ...tokens, source: "openai" as const } };
  } catch {
    return { reply: fallback, tokens: { ...tokens, source: "fallback" as const } };
  }
}
