package com.waypoint.travel;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

record Checkout(@NotBlank @Size(max = 12) String productId, @NotNull UUID requestId,
                @NotNull @Size(max = 100) String from, @NotBlank @Size(max = 100) String city,
                @NotNull LocalDate date, LocalDate end, @Min(1) @Max(9) int people,
                @NotBlank @Size(max = 80) String traveller, @NotNull Boolean deluxe) {

    record Product(String kind, String name, String city, String time, int price) {}
    record Reservation(int amount, Map<String, Object> details) {}

    Reservation quote(Product product, Set<String> cities, LocalDate today) {
        boolean hotel = product.kind().equals("hotel");
        boolean flight = product.kind().equals("flight");
        if (date.isBefore(today) || !cities.contains(city) || (!flight && people > 4)
                || (flight && (from.equals(city) || !cities.contains(from)))
                || (!product.city().isEmpty() && !city.equals(product.city()))
                || (hotel && (end == null || !end.isAfter(date)))
                || (product.kind().equals("cab") && !from.equals(city + " airport"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        long units = hotel ? ChronoUnit.DAYS.between(date, end) : flight ? people : 1;
        long base = units * product.price();
        if (base <= 0 || base > Integer.MAX_VALUE) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long amount = hotel && deluxe ? (base * 13 + 5) / 10 : base;
        if (amount > Integer.MAX_VALUE) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);

        // Preserve the JSON contract consumed by the existing support tools and booking_records view.
        var details = new HashMap<String, Object>();
        var room = hotel ? (deluxe ? " · Deluxe" : " · Standard") : "";
        details.put("meta", Map.of("productId", productId, "kind", product.kind(), "name", product.name() + room,
            "from", from, "city", city, "people", people, "traveller", traveller, "time", product.time()));
        details.put("booking", Map.of("status", "confirmed", "start", date.toString(), "end", (hotel ? end : date).toString()));
        var arrival = Map.of("date", date.toString(), "place", city);
        var origin = Map.of("date", date.toString(), "place", from);
        details.put("itinerary", Map.of("stops", hotel ? List.of(arrival) : List.of(origin, arrival)));
        String time = date + "T" + product.time() + ":00+05:30";
        switch (product.kind()) {
            case "flight" -> details.put("flight", Map.of("number", product.name().split(" · ")[1], "departure", time, "status", "on time"));
            case "hotel" -> details.put("hotel", Map.of("property", product.name(), "confirmation", "confirmed"));
            case "cab" -> details.put("driver", Map.of("scheduled", time, "state", "scheduled"));
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        return new Reservation((int) amount, details);
    }
}
